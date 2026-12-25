import UIKit
import WebKit
import SafariServices

@MainActor
final class LearnWebController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let policy = LearnWebPolicy()
    private var webView: WKWebView!
    private var auth: LearnAuthCoordinator!
    private var pencil: LearnPencilBridge!
    private var handwriting: LearnHandwritingBridge!
    private var membership: MembershipNative!
    private var workspace:LearnWorkspaceNative!
    private var download: LearnDownloadCoordinator!
    private var failedOverlay: UIView?
    private var nativeRequest: URL?
    private var lastGoodURL: URL?
    private var darkSurface = false
    private let topSurface=UIView(),bottomSurface=UIView()
    override var preferredStatusBarStyle: UIStatusBarStyle { darkSurface ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "LaunchColor") ?? .systemBackground
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.applicationNameForUserAgent = "SoMLearnIOS/1"
        configuration.limitsNavigationsToAppBoundDomains = true
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        // The trusted main Learn document receives the actual installed
        // monotonic build number; no policy decision or network request here.
        if let raw=Bundle.main.object(forInfoDictionaryKey:"CFBundleVersion") as? String,
           raw.range(of:"^[1-9][0-9]{0,14}$",options:.regularExpression) != nil,
           let build=Int64(raw),build>0 {
            #if DEBUG
            let channel="development"
            #else
            let channel="appstore"
            #endif
            let info:[String:Any]=["app":"learn","platform":"ios","build":build,"channel":channel]
            if let data=try? JSONSerialization.data(withJSONObject:info,options:.sortedKeys),let json=String(data:data,encoding:.utf8){
                let script="if(window.top===window&&location.origin==='https://learn.societyofmind.co'){Object.defineProperty(window,'somReleasePolicyInfo',{value:Object.freeze("+json+"),writable:false,configurable:false});}"
                configuration.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            }
        }
        auth = LearnAuthCoordinator(policy: policy, anchor: { [weak self] in
            self?.view.window ?? UIWindow()
        }, presentingViewController: { [weak self] in self }, reloadTrusted: { [weak self] url in
            self?.load(url,cachePolicy:.reloadIgnoringLocalCacheData) ?? false
        })
        auth.install(in: configuration.userContentController)
        pencil = LearnPencilBridge(policy: policy)
        pencil.install(in: configuration.userContentController)
        handwriting = LearnHandwritingBridge(policy: policy)
        handwriting.install(in: configuration.userContentController)
        membership=MembershipNative(bundle:"co.societyofmind.learn.ios",origin:"https://learn.societyofmind.co",trusted:{ [policy] in policy.trustedFrame($0) })
        membership.install(in:configuration.userContentController)
        workspace=LearnWorkspaceNative(policy:policy,controller:self)
        workspace.install(in:configuration.userContentController)
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.accessibilityIdentifier = "LearnWebView"
        webView.navigationDelegate = self; webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        for surface in [topSurface,bottomSurface]{surface.translatesAutoresizingMaskIntoConstraints=false;surface.backgroundColor=view.backgroundColor;view.addSubview(surface)}
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            topSurface.topAnchor.constraint(equalTo:view.topAnchor),
            topSurface.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor),
            topSurface.leadingAnchor.constraint(equalTo:view.leadingAnchor),
            topSurface.trailingAnchor.constraint(equalTo:view.trailingAnchor),
            bottomSurface.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor),
            bottomSurface.bottomAnchor.constraint(equalTo:view.bottomAnchor),
            bottomSurface.leadingAnchor.constraint(equalTo:view.leadingAnchor),
            bottomSurface.trailingAnchor.constraint(equalTo:view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])
        auth.attach(webView: webView)
        pencil.attach(webView: webView)
        workspace.attach(webView:webView)
        download = LearnDownloadCoordinator(controller: self)
        NotificationCenter.default.addObserver(self, selector: #selector(willBackground), name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(didForeground), name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self,selector:#selector(workspaceBackground),name:UIApplication.didEnterBackgroundNotification,object:nil)
        load(policy.startURL)
    }
    deinit { NotificationCenter.default.removeObserver(self) }
    @objc private func willBackground() { pencil.cancel() }
    @objc private func workspaceBackground(){workspace.background()}
    @objc private func didForeground() {
        guard let url = webView?.url, policy.isTrustedURL(url) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new Event('som-catalog-resume'))",completionHandler:nil)
    }
    func handleProviderCallback(_ url: URL) -> Bool { auth?.handleProviderCallback(url) ?? false }
    @discardableResult private func load(_ url: URL,cachePolicy:URLRequest.CachePolicy = .useProtocolCachePolicy)->Bool {
        guard policy.allowedTopPath(url) else { return false }
        failedOverlay?.removeFromSuperview(); failedOverlay = nil
        nativeRequest = url
        webView.load(URLRequest(url: url, cachePolicy: cachePolicy, timeoutInterval: 35))
        return true
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let sourceTrusted = policy.trustedFrame(action.sourceFrame) || policy.trustedEditor(action.sourceFrame)
        // Providers are sandboxed by the shared viewer. Never honor a child
        // frame's request to navigate the privileged top-level window.
        // Embedded locked documents use the guarded explicit export bridge;
        // never allow an asynchronous WKDownload to bypass its current lock.
        if policy.trustedEditor(action.sourceFrame) && action.shouldPerformDownload { decisionHandler(.cancel);return }
        if sourceTrusted && action.shouldPerformDownload && policy.trustedDownloadURL(url) {
            decisionHandler(.download); return
        }
        if action.targetFrame == nil {
            decisionHandler(.cancel)
            if sourceTrusted && !policy.isLogin(url) { openUserLink(url) }
            return
        }
        if action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
            return
        }
        if policy.isLogin(url), action.sourceFrame.isMainFrame, sourceTrusted {
            decisionHandler(.cancel); auth.beginSignIn(requestDrive: !((URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems ?? []).contains { $0.name == "drive" && $0.value == "0" })); return
        }
        if policy.allowsTopNavigation(to:url,sourceTrusted:sourceTrusted,pendingNative:nativeRequest,initial:webView.url==nil) {
            nativeRequest = nil
            if action.shouldPerformDownload { decisionHandler(.download) }
            else { decisionHandler(.allow) }
            return
        }
        decisionHandler(.cancel)
        if sourceTrusted && action.navigationType == .linkActivated { openUserLink(url) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, !policy.isTrustedURL(response.response.url) {
            decisionHandler(.cancel); return
        }
        decisionHandler(response.canShowMIMEType ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        auth.navigationDidStart(); pencil.cancelAndClear(); handwriting.navigationDidStart();membership.navigationDidStart();workspace.navigationDidStart()
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { auth.navigationDidCommit();pencil.navigationDidCommit();handwriting.navigationDidCommit();membership.navigationDidCommit();workspace.navigationDidCommit() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, policy.isTrustedURL(url) else { return }
        lastGoodURL = url
        pencil.navigationDidFinish()
        failedOverlay?.removeFromSuperview(); failedOverlay = nil
        updateTheme()
    }
    private func updateTheme() {
        webView.evaluateJavaScript("""
            (()=>{const header=document.querySelector('body > header')||document.querySelector('header'),body=document.body;
            return {dark:matchMedia('(prefers-color-scheme: dark)').matches,top:header?getComputedStyle(header).backgroundColor:'',
            bottom:body?getComputedStyle(body).backgroundColor:''}})()
            """) { [weak self] value, _ in
            guard let self,let palette=value as? [String:Any] else{return}
            let fallback=UIColor(named:"LaunchColor") ?? .systemBackground
            let top=self.cssColor(palette["top"] as? String) ?? fallback
            let bottom=self.cssColor(palette["bottom"] as? String) ?? fallback
            self.topSurface.backgroundColor=top;self.bottomSurface.backgroundColor=bottom
            self.view.backgroundColor=bottom;self.webView.scrollView.backgroundColor=bottom
            var red:CGFloat=0,green:CGFloat=0,blue:CGFloat=0,alpha:CGFloat=0
            self.darkSurface=top.getRed(&red,green:&green,blue:&blue,alpha:&alpha) ?
                (red*0.2126+green*0.7152+blue*0.0722)<0.52 : (palette["dark"] as? Bool)==true
            self.setNeedsStatusBarAppearanceUpdate()
        }
    }
    private func cssColor(_ value:String?)->UIColor?{
        guard let value,value.hasPrefix("rgb"),let start=value.firstIndex(of:"("),let end=value.lastIndex(of:")")else{return nil}
        let values=value[value.index(after:start)..<end].split(separator:",").compactMap{Double($0.trimmingCharacters(in:.whitespaces))}
        guard values.count==3||values.count==4,values.prefix(3).allSatisfy({$0>=0&&$0<=255}),values.count==3||values[3]>=0.9 else{return nil}
        return UIColor(red:values[0]/255,green:values[1]/255,blue:values[2]/255,alpha:1)
    }
    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.userInterfaceStyle != traitCollection.userInterfaceStyle { updateTheme() }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        auth.navigationDidFail();pencil.navigationDidFail();handwriting.navigationDidFail();membership.navigationDidFail();workspace.navigationDidFail()
        if (error as NSError).code != NSURLErrorCancelled { showRetry() }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        auth.navigationDidStart(); pencil.cancelAndClear(); handwriting.navigationDidStart();membership.navigationDidStart();workspace.navigationDidStart(); showRetry()
    }
    private func showRetry() {
        failedOverlay?.removeFromSuperview()
        let panel = UIView()
        panel.backgroundColor = UIColor(named: "LaunchColor") ?? .systemBackground
        panel.accessibilityIdentifier = "LearnRetry"
        panel.translatesAutoresizingMaskIntoConstraints = false
        let title = UILabel()
        title.text = "Learn is temporarily unavailable"; title.font = .preferredFont(forTextStyle: .title2)
        title.textAlignment = .center; title.numberOfLines = 0
        let detail = UILabel()
        detail.text = "Connect to the internet and retry. Previously saved items may still be available offline."
        detail.textAlignment = .center; detail.numberOfLines = 0
        let retry = UIButton(type: .system)
        retry.setTitle("Retry", for: .normal); retry.accessibilityIdentifier = "LearnRetryButton"
        retry.addTarget(self, action: #selector(retryPage), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews:[title, detail, retry])
        stack.axis = .vertical; stack.spacing = 16; stack.translatesAutoresizingMaskIntoConstraints = false
        panel.addSubview(stack); view.addSubview(panel)
        NSLayoutConstraint.activate([
            panel.leadingAnchor.constraint(equalTo:view.leadingAnchor),
            panel.trailingAnchor.constraint(equalTo:view.trailingAnchor),
            panel.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor),
            panel.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor),
            stack.centerYAnchor.constraint(equalTo:panel.centerYAnchor),
            stack.centerXAnchor.constraint(equalTo:panel.centerXAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualTo:panel.widthAnchor,multiplier:0.85)
        ])
        failedOverlay=panel
    }
    @objc private func retryPage() { load(lastGoodURL ?? policy.startURL) }
    private func openUserLink(_ url: URL) {
        if policy.allowedTopPath(url) { load(url); return }
        if policy.isLogin(url) { return }
        guard policy.externalURL(url) else { return }
        let browser = SFSafariViewController(url:url)
        present(browser, animated:true)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url, policy.trustedFrame(action.sourceFrame) || policy.trustedEditor(action.sourceFrame) else { return nil }
        if !policy.isLogin(url) { openUserLink(url) }
        return nil
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let valid = origin.protocol=="https" && origin.host==LearnWebPolicy.canonicalHost && (origin.port==0 || origin.port==443)
        decisionHandler(valid && policy.trustedEditor(frame) && type == .microphone ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self.download
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self.download
    }
}
