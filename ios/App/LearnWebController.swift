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
    private var download: LearnDownloadCoordinator!
    private var failedOverlay: UIView?
    private var nativeRequest: URL?
    private var lastGoodURL: URL?
    private var darkSurface = false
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
        auth = LearnAuthCoordinator(policy: policy, anchor: { [weak self] in
            self?.view.window ?? UIWindow()
        }, presentingViewController: { [weak self] in self })
        auth.install(in: configuration.userContentController)
        pencil = LearnPencilBridge(policy: policy)
        pencil.install(in: configuration.userContentController)
        handwriting = LearnHandwritingBridge(policy: policy)
        handwriting.install(in: configuration.userContentController)
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.accessibilityIdentifier = "LearnWebView"
        webView.navigationDelegate = self; webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])
        auth.attach(webView: webView)
        pencil.attach(webView: webView)
        download = LearnDownloadCoordinator(controller: self)
        NotificationCenter.default.addObserver(self, selector: #selector(willBackground), name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(didForeground), name: UIApplication.didBecomeActiveNotification, object: nil)
        load(policy.startURL)
    }
    deinit { NotificationCenter.default.removeObserver(self) }
    @objc private func willBackground() { pencil.cancel() }
    @objc private func didForeground() {
        guard let url = webView?.url, policy.isTrustedURL(url) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new Event('som-catalog-resume'))",completionHandler:nil)
    }
    func handleProviderCallback(_ url: URL) -> Bool { auth?.handleProviderCallback(url) ?? false }
    private func load(_ url: URL) {
        guard policy.allowedTopPath(url) else { return }
        failedOverlay?.removeFromSuperview(); failedOverlay = nil
        nativeRequest = url
        webView.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 35))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let sourceTrusted = policy.trustedFrame(action.sourceFrame) || policy.trustedEditor(action.sourceFrame)
        // Providers are sandboxed by the shared viewer. Never honor a child
        // frame's request to navigate the privileged top-level window.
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
            decisionHandler(.cancel); auth.beginSignIn(); return
        }
        if policy.allowedTopPath(url),
           sourceTrusted || nativeRequest == url || webView.url == nil {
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
        auth.navigationDidStart(); pencil.cancelAndClear(); handwriting.navigationDidStart()
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { auth.navigationDidCommit();pencil.navigationDidCommit();handwriting.navigationDidCommit() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, policy.isTrustedURL(url) else { return }
        lastGoodURL = url
        failedOverlay?.removeFromSuperview(); failedOverlay = nil
        updateTheme()
    }
    private func updateTheme() {
        webView.evaluateJavaScript("matchMedia('(prefers-color-scheme: dark)').matches") { [weak self] value, _ in
            guard let self else { return }
            self.darkSurface = (value as? Bool) == true
            self.setNeedsStatusBarAppearanceUpdate()
        }
    }
    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.userInterfaceStyle != traitCollection.userInterfaceStyle { updateTheme() }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        auth.navigationDidFail();pencil.navigationDidFail();handwriting.navigationDidFail()
        if (error as NSError).code != NSURLErrorCancelled { showRetry() }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        auth.navigationDidStart(); pencil.cancelAndClear(); handwriting.navigationDidStart(); showRetry()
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
