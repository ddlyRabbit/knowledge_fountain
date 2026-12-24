import UIKit
import WebKit
import AuthenticationServices
import CryptoKit
import Security
import GoogleSignIn

/// The verifier never reaches WebKit. Only the exact API's host-only HttpOnly
/// session cookie is installed into its native cookie store after proof exchange.
enum LearnIOSAuthProof {
    static let callbackScheme = "co.societyofmind.learn.ios"
    static let api = "https://api.societyofmind.co"
    static func random() throws -> String {
        var bytes = [UInt8](repeating:0,count:32)
        guard SecRandomCopyBytes(kSecRandomDefault,bytes.count,&bytes) == errSecSuccess else { throw Failure.invalid }
        return base64(Data(bytes))
    }
    static func base64(_ data:Data)->String {
        data.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
    static func challenge(_ verifier:String)->String { base64(Data(SHA256.hash(data:Data(verifier.utf8)))) }
    static func valid(_ text:String,n:Int)->Bool { text.range(of:"^[A-Za-z0-9_-]{\(n)}$",options:.regularExpression) != nil }
    enum Failure: Error { case invalid, cancelled, unavailable, broadScope }
    struct Pending:Codable,Equatable { let verifier:String; let nonce:String; let date:Date }
    static let keychain:[String:Any] = [
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"co.societyofmind.learn.ios.auth",
        kSecAttrAccount as String:"pending-github-proof"
    ]
    static func forget(){ SecItemDelete(keychain as CFDictionary) }
    static func save(_ pending:Pending)throws {
        forget()
        var item=keychain
        item[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        item[kSecValueData as String]=try JSONEncoder().encode(pending)
        guard SecItemAdd(item as CFDictionary,nil)==errSecSuccess else { throw Failure.unavailable }
    }
    static func load()->Pending? {
        var query=keychain
        query[kSecReturnData as String]=true
        query[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&result)==errSecSuccess, let data=result as? Data else { return nil }
        return try? JSONDecoder().decode(Pending.self,from:data)
    }
    static func code(_ url:URL, pending:Pending, now:Date=Date()) throws -> String {
        let age=now.timeIntervalSince(pending.date)
        guard age>=0, age<900, let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
              parts.scheme==callbackScheme, parts.user==nil, parts.password==nil, parts.port==nil, parts.query==nil, parts.fragment==nil,
              !parts.percentEncodedPath.contains("%") else { throw Failure.invalid }
        let values=parts.percentEncodedPath.components(separatedBy:"/")
        guard values.count==3, values[0].isEmpty, values[1]==pending.nonce else { throw Failure.invalid }
        if parts.host=="signin-error" { throw Failure.cancelled }
        guard parts.host=="signin", valid(values[2],n:32) else { throw Failure.invalid }
        return values[2]
    }
    static func cookie(_ raw:String,now:Date=Date()) throws -> HTTPCookie {
        guard raw.rangeOfCharacter(from:.newlines)==nil, !raw.contains(",") else { throw Failure.invalid }
        let parts=raw.split(separator:";",omittingEmptySubsequences:false).map { $0.trimmingCharacters(in:.whitespaces) }
        let name="__Host-learn-session="
        guard parts.count==6, parts[0].hasPrefix(name), valid(String(parts[0].dropFirst(name.count)),n:43) else { throw Failure.invalid }
        var attributes:[String:String]=[:]
        for part in parts.dropFirst() {
            let v=part.split(separator:"=",maxSplits:1,omittingEmptySubsequences:false)
            let key=String(v[0]).lowercased()
            guard attributes[key]==nil, !["secure","httponly"].contains(key) || v.count==1 else { throw Failure.invalid }
            attributes[key]=v.count==2 ? String(v[1]):""
        }
        guard attributes["secure"]=="",attributes["httponly"]=="",attributes["path"]=="/",attributes["samesite"]?.lowercased()=="lax",
              let age=Int(attributes["max-age"] ?? ""), (1...2592000).contains(age), attributes["domain"]==nil,
              let url=URL(string:api+"/ios-web-session") else { throw Failure.invalid }
        let cookies=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":raw],for:url)
        guard cookies.count==1, let cookie=cookies.first, acceptable(cookie,now:now), cookie.value==String(parts[0].dropFirst(name.count)) else { throw Failure.invalid }
        return cookie
    }
    static func narrowGoogleScopes(_ scopes:[String])->Bool {
        let scope="https://www.googleapis.com/auth/drive.file"
        let allowed=Set([scope,"openid","email","profile","https://www.googleapis.com/auth/userinfo.email","https://www.googleapis.com/auth/userinfo.profile"])
        return scopes.contains(scope) && Set(scopes).isSubset(of:allowed)
    }
    static func acceptable(_ cookie:HTTPCookie,now:Date=Date())->Bool {
        guard cookie.name=="__Host-learn-session",cookie.domain=="api.societyofmind.co",cookie.path=="/",
              cookie.isSecure,cookie.isHTTPOnly,cookie.sameSitePolicy == .sameSiteLax,valid(cookie.value,n:43),let expiry=cookie.expiresDate else {return false}
        let seconds=expiry.timeIntervalSince(now)
        return seconds>0 && seconds<=2592010
    }
}
private final class NoAuthRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping @Sendable (URLRequest?)->Void) { completionHandler(nil) }
}

@MainActor
final class LearnAuthCoordinator:NSObject, WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding {
    private let policy:LearnWebPolicy
    private let anchor:()->ASPresentationAnchor
    private let presentingViewController:()->UIViewController?
    private let reloadTrusted:(URL)->Bool
    private weak var webView:WKWebView?
    private var generation=0
    private var committed=false
    private var bridgeNonce:String?
    private var githubSession:ASWebAuthenticationSession?
    private var pending:LearnIOSAuthProof.Pending?
    private var googleBusy=false
    private var applePrompt:LearnApplePrompt?
    private var lastIssuedToken:String?
    private var exchange:Task<Void,Never>?
    private var logoutInProgress=false
    private var signupGrant:[String:Any]?
    private var signupOwner:String?
    private var signupExpiry=Date.distantPast
    private func clearSignupGrant(){signupGrant=nil;signupOwner=nil;signupExpiry=Date.distantPast}
    private let scope="https://www.googleapis.com/auth/drive.file"
    init(policy:LearnWebPolicy,anchor:@escaping ()->ASPresentationAnchor,presentingViewController:@escaping ()->UIViewController? = { nil },reloadTrusted:@escaping (URL)->Bool) {
        self.policy=policy; self.anchor=anchor; self.presentingViewController=presentingViewController;self.reloadTrusted=reloadTrusted
        super.init()
        LearnIOSAuthProof.forget()
    }
    func install(in content:WKUserContentController) {
        content.addScriptMessageHandler(self,contentWorld:.page,name:"learnAuth")
        content.addUserScript(WKUserScript(source:#"""
          (()=>{const bridge=()=>window.webkit?.messageHandlers?.learnAuth;
          Object.defineProperty(window,"__somIOSNative",{value:true});
          const handshake=async(method,fields={})=>{
            const h=bridge();if(!h)throw Error("Secure native bridge unavailable. Reload Learn.");
            const x=await h.postMessage({method:"hello"});
            if(!x?.nonce)throw Error("Secure native bridge unavailable. Reload Learn.");
            return h.postMessage({method,nonce:x.nonce,...fields});
          };
          Object.defineProperty(window,"__somIOSGoogleAuth",{value:Object.freeze({
            authorize:({interactive,force,selectAccount})=>handshake("google",{interactive:!!interactive,force:!!force,selectAccount:!!selectAccount}),
            disconnect:()=>handshake("disconnect"),
            takeSignupGrant:({owner,googleSub})=>handshake("signupDrive",{owner,googleSub})
          })});
          Object.defineProperty(window,"__somIOSAppleAuth",{value:Object.freeze({signIn:({link=false}={})=>handshake("apple",{link:!!link}),linkGoogle:({proof})=>handshake("linkGoogle",{proof})})});
          Object.defineProperty(window,"__somIOSNativeLogout",{value:()=>handshake("logout")});
          })();
          """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    }
    func attach(webView:WKWebView){self.webView=webView}
    func presentationAnchor(for session:ASWebAuthenticationSession)->ASPresentationAnchor{anchor()}
    func navigationDidStart() {
        generation &+= 1;bridgeNonce=nil;committed=false
        githubSession?.cancel();githubSession=nil;pending=nil
        exchange?.cancel()
        LearnIOSAuthProof.forget()
    }
    func navigationDidCommit(){committed=policy.isTrustedURL(webView?.url)}
    func navigationDidFail(){committed=policy.isTrustedURL(webView?.url)}
    private func validGeneration(_ g:Int)->Bool {
        committed && g==generation && policy.isTrustedURL(webView?.url)
    }
    private func status(_ text:String) {
        guard let data=try? JSONEncoder().encode(text),let json=String(data:data,encoding:.utf8) else{return}
        webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('som-native-auth-status',{detail:\(json)}))",completionHandler:nil)
        guard let controller=presentingViewController(),controller.presentedViewController==nil else{return}
        let alert=UIAlertController(title:"Learn sign-in",message:text,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"OK",style:.default));controller.present(alert,animated:true)
    }
    func beginSignIn(requestDrive:Bool=true,linkProof:String?=nil) {
        guard committed,policy.fixtureOrigin==nil,let source=webView?.url,LearnWebPolicy.isCanonical(source),githubSession==nil,exchange==nil,!logoutInProgress else{return}
        do {
            clearSignupGrant()
            let proof=LearnIOSAuthProof.Pending(verifier:try LearnIOSAuthProof.random(),nonce:try LearnIOSAuthProof.random(),date:Date())
            try LearnIOSAuthProof.save(proof);pending=proof
            var components=URLComponents(string:LearnIOSAuthProof.api+"/ios-login")!
            components.queryItems=[URLQueryItem(name:"challenge",value:LearnIOSAuthProof.challenge(proof.verifier)),URLQueryItem(name:"state",value:proof.nonce)]
            if !requestDrive {components.queryItems?.append(URLQueryItem(name:"drive",value:"0"))}
            if let linkProof {guard LearnIOSAuthProof.valid(linkProof,n:43) else{throw LearnIOSAuthProof.Failure.invalid};components.queryItems?.append(URLQueryItem(name:"link",value:linkProof))}
            let g=generation
            let session=ASWebAuthenticationSession(url:components.url!,callbackURLScheme:LearnIOSAuthProof.callbackScheme){ [weak self] callback,error in
                Task { @MainActor [weak self] in
                    guard let self,self.validGeneration(g),self.pending==proof else{return}
                    self.githubSession=nil
                    defer { self.pending=nil;LearnIOSAuthProof.forget() }
                    guard error==nil,let callback,LearnIOSAuthProof.load()==proof else{self.status("Sign-in cancelled. Try again when ready.");return}
                    do {
                        let code=try LearnIOSAuthProof.code(callback,pending:proof)
                        self.exchange=Task { @MainActor [weak self] in
                            guard let self else{return}
                            defer { self.exchange=nil }
                            do { try await self.complete(code:code,proof:proof,g:g,source:source) }
                            catch { if self.validGeneration(g) && !Task.isCancelled {self.status("Sign-in could not be completed. Please try again.")} }
                        }
                    } catch {self.status("Sign-in could not be completed. Please try again.")}
                }
            }
            session.presentationContextProvider=self
            githubSession=session
            guard session.start() else {githubSession=nil;pending=nil;LearnIOSAuthProof.forget();throw LearnIOSAuthProof.Failure.unavailable}
        } catch {status("Secure sign-in is temporarily unavailable.")}
    }
    private func complete(code:String,proof:LearnIOSAuthProof.Pending,g:Int,source:URL) async throws {
        let url=URL(string:LearnIOSAuthProof.api+"/ios-web-session")!
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieAcceptPolicy = .never;config.httpShouldSetCookies=false;config.httpCookieStorage=nil;config.urlCache=nil;config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session=URLSession(configuration:config,delegate:NoAuthRedirect(),delegateQueue:nil)
        defer{session.finishTasksAndInvalidate()}
        var request=URLRequest(url:url,timeoutInterval:30)
        request.httpMethod="POST";request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody=try JSONSerialization.data(withJSONObject:["code":code,"nonce":proof.nonce,"verifier":proof.verifier])
        let(data,response)=try await session.data(for:request)
        guard !Task.isCancelled,validGeneration(g),let http=response as? HTTPURLResponse,http.url==url,http.statusCode==200,
              let result=try JSONSerialization.jsonObject(with:data) as? [String:Any], result["enabled"] as? Bool==true,result["user"] is [String:Any],
              let raw=http.value(forHTTPHeaderField:"Set-Cookie"),let webView else{throw LearnIOSAuthProof.Failure.invalid}
        let cookie=try LearnIOSAuthProof.cookie(raw)
        let store=webView.configuration.websiteDataStore.httpCookieStore
        await store.setCookie(cookie)
        let installed=await store.allCookies()
        guard !Task.isCancelled,validGeneration(g),installed.contains(where:{LearnIOSAuthProof.acceptable($0) && $0.value==cookie.value}) else {
            if installed.contains(where: { $0.name==cookie.name && $0.domain==cookie.domain && $0.path==cookie.path && $0.value==cookie.value }) {
                await store.deleteCookie(cookie)
            }
            throw LearnIOSAuthProof.Failure.invalid
        }
        // Hold the short-lived signup token only in the coordinator until the
        // trusted main frame confirms the freshly probed cookie account.
        if let user=result["user"] as? [String:Any],let owner=user["id"] as? NSNumber,let sub=user["googleSub"] as? String,
           let grant=result["driveGrant"] as? [String:Any],grant["googleSub"] as? String==sub,
           let expires=grant["expiresIn"] as? Int,expires>0 {
            signupGrant=grant;signupOwner=owner.stringValue;signupExpiry=Date().addingTimeInterval(TimeInterval(min(expires,120)))
        }
        // Route through the controller's exact canonical native load, which
        // grants no arbitrary origin/path privilege even if WebKit supplies
        // an originless sourceFrame for this programmatic navigation.
        guard reloadTrusted(source) else{
            clearSignupGrant()
            let actual=await store.allCookies()
            if actual.contains(where:{ $0.name==cookie.name && $0.domain==cookie.domain && $0.path==cookie.path && $0.value==cookie.value }) {
                await store.deleteCookie(cookie)
            }
            throw LearnIOSAuthProof.Failure.invalid
        }
    }
    private func appleSignIn(link:Bool,g:Int,source:URL) async throws {
        guard validGeneration(g),let webView else{throw LearnIOSAuthProof.Failure.invalid}
        let store=webView.configuration.websiteDataStore.httpCookieStore
        let cookies=await store.allCookies()
        let existing=cookies.first(where:{LearnIOSAuthProof.acceptable($0)})
        guard !link||existing != nil else{throw LearnIOSAuthProof.Failure.invalid}
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieAcceptPolicy = .never;config.httpShouldSetCookies=false;config.httpCookieStorage=nil;config.urlCache=nil;config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session=URLSession(configuration:config,delegate:NoAuthRedirect(),delegateQueue:nil)
        defer{session.finishTasksAndInvalidate()}
        func send(_ path:String,_ body:[String:Any]) async throws -> ([String:Any],HTTPURLResponse) {
            let url=URL(string:LearnIOSAuthProof.api+path)!
            var request=URLRequest(url:url,timeoutInterval:30)
            request.httpMethod="POST";request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            if link,let existing{request.setValue("__Host-learn-session="+existing.value,forHTTPHeaderField:"Cookie")}
            request.httpBody=try JSONSerialization.data(withJSONObject:body)
            let(data,response)=try await session.data(for:request)
            guard !Task.isCancelled,validGeneration(g),let http=response as? HTTPURLResponse,http.url==url,http.statusCode==200,
                  let value=try JSONSerialization.jsonObject(with:data) as? [String:Any] else{throw LearnIOSAuthProof.Failure.invalid}
            return(value,http)
        }
        let (start,_)=try await send("/account/apple/challenge",["platform":"learn-ios","purpose":link ? "link":"sign-in"])
        guard let nonce=start["nonce"] as? String,let proof=start["challenge"] as? String,
              LearnIOSAuthProof.valid(nonce,n:43),LearnIOSAuthProof.valid(proof,n:43) else{throw LearnIOSAuthProof.Failure.invalid}
        let prompt=LearnApplePrompt(anchor:anchor);applePrompt=prompt
        defer{applePrompt=nil}
        let credential=try await prompt.request(nonce:nonce)
        guard !Task.isCancelled,validGeneration(g),let data=credential.identityToken,
              let jwt=String(data:data,encoding:.utf8),let bytes=credential.authorizationCode,
              let code=String(data:bytes,encoding:.utf8) else{throw LearnIOSAuthProof.Failure.invalid}
        let (result,http)=try await send("/account/apple/complete",["platform":"learn-ios","challenge":proof,"identityToken":jwt,"authorizationCode":code])
        guard result["enabled"] as? Bool==true,result["user"] is [String:Any],
              let raw=http.value(forHTTPHeaderField:"Set-Cookie") else{throw LearnIOSAuthProof.Failure.invalid}
        let cookie=try LearnIOSAuthProof.cookie(raw)
        await store.setCookie(cookie)
        guard !Task.isCancelled,validGeneration(g),(await store.allCookies()).contains(where:{LearnIOSAuthProof.acceptable($0)&&$0.value==cookie.value}),reloadTrusted(source) else{
            await store.deleteCookie(cookie);throw LearnIOSAuthProof.Failure.invalid
        }
    }
    func handleProviderCallback(_ url:URL)->Bool {
        // ASWebAuthenticationSession owns GitHub callbacks. Never accept them
        // through a generic application open-URL event.
        guard policy.fixtureOrigin==nil,
              let client=Bundle.main.object(forInfoDictionaryKey:"GIDClientID") as? String,
              !client.hasPrefix("REPLACE"),client.hasSuffix(".apps.googleusercontent.com") else{return false}
        let reverse=client.split(separator:".").reversed().joined(separator:".")
        guard url.scheme==reverse,url.host==nil,url.path=="/oauthredirect",url.user==nil,url.password==nil else{return false}
        return GIDSignIn.sharedInstance.handle(url)
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void) {
        guard committed,message.name=="learnAuth",policy.trustedFrame(message.frameInfo),policy.isTrustedURL(webView?.url),
              let body=message.body as? [String:Any],let method=body["method"] as? String else{replyHandler(nil,"Untrusted Learn frame.");return}
        if method=="hello",body.count==1 {
            do {if bridgeNonce==nil {bridgeNonce=try LearnIOSAuthProof.random()};replyHandler(["nonce":bridgeNonce!],nil)}
            catch {replyHandler(nil,"Secure bridge unavailable.")}
            return
        }
        guard let nonce=bridgeNonce,body["nonce"] as? String==nonce else {replyHandler(nil,"Learn page changed. Reopen and retry.");return}
        let g=generation
        #if DEBUG
        if policy.fixtureOrigin != nil,method=="probe",body.count==2 {replyHandler(["ok":true],nil);return}
        #endif
        guard policy.fixtureOrigin==nil else{replyHandler(nil,"Live OAuth is disabled in the test fixture.");return}
        if method=="apple",body.count==3,let link=body["link"] as? Bool,exchange==nil,githubSession==nil,let source=webView?.url,LearnWebPolicy.isCanonical(source) {
            clearSignupGrant()
            exchange=Task { @MainActor [weak self] in
                guard let self else{replyHandler(nil,"Apple sign-in unavailable.");return}
                defer{self.exchange=nil}
                do{try await self.appleSignIn(link:link,g:g,source:source);replyHandler(["ok":true],nil)}
                catch{replyHandler(nil,"Apple sign-in was cancelled or couldn't be completed. No account was linked.")}
            }
            return
        }
        if method=="linkGoogle",body.count==3,let proof=body["proof"] as? String,LearnIOSAuthProof.valid(proof,n:43),exchange==nil,githubSession==nil {
            beginSignIn(requestDrive:false,linkProof:proof);replyHandler(["ok":true],nil);return
        }
        if method=="signupDrive",body.count==4 {
            guard let grant=signupGrant,Date()<signupExpiry,let owner=body["owner"] as? String,owner==signupOwner,
                  let sub=body["googleSub"] as? String,sub==grant["googleSub"] as? String else{clearSignupGrant();replyHandler(NSNull(),nil);return}
            clearSignupGrant();replyHandler(grant,nil);return
        }
        if method=="disconnect",body.count==2 {clearSignupGrant();bridgeNonce=nil;lastIssuedToken=nil;GIDSignIn.sharedInstance.signOut();replyHandler(["ok":true],nil);return}
        if method=="logout",body.count==2,!logoutInProgress {
            // Called only after the existing authenticated server DELETE has
            // revoked the session. Cancel local work without a project-wide revoke.
            githubSession?.cancel();githubSession=nil;pending=nil
            exchange?.cancel();LearnIOSAuthProof.forget()
            clearSignupGrant();generation &+= 1;bridgeNonce=nil;lastIssuedToken=nil;GIDSignIn.sharedInstance.signOut()
            guard let store=webView?.configuration.websiteDataStore.httpCookieStore else {replyHandler(nil,"Local sign-out unavailable.");return}
            let current=generation;logoutInProgress=true
            Task { @MainActor [weak self] in
                guard let self else {replyHandler(nil,"Learn page changed.");return}
                defer { self.logoutInProgress=false }
                let cookies=await store.allCookies()
                guard self.validGeneration(current) else {replyHandler(nil,"Learn page changed.");return}
                for cookie in cookies where cookie.name=="__Host-learn-session" && cookie.domain=="api.societyofmind.co" && cookie.path=="/" {
                    await store.deleteCookie(cookie)
                }
                replyHandler(["ok":true],nil)
            }
            return
        }
        guard method=="google",body.count==5,let interactive=body["interactive"] as? Bool,let force=body["force"] as? Bool,
              let selectAccount=body["selectAccount"] as? Bool,!googleBusy else {replyHandler(nil,"Google authorization unavailable or already open.");return}
        googleBusy=true
        Task { @MainActor [weak self] in
            guard let self else{replyHandler(nil,"Google authorization unavailable.");return}
            defer{self.googleBusy=false}
            do {
                let result=try await self.google(interactive:interactive,force:force,selectAccount:selectAccount)
                guard self.validGeneration(g),self.bridgeNonce==nonce else{GIDSignIn.sharedInstance.signOut();self.lastIssuedToken=nil;throw LearnIOSAuthProof.Failure.cancelled}
                replyHandler(result,nil)
            } catch LearnIOSAuthProof.Failure.broadScope {
                replyHandler(nil,"Google returned broader permissions than needed. Use a Google account with limited Drive access or review prior project permissions, then reconnect.")
            } catch {replyHandler(nil,"Google Drive authorization failed or requires reconnection. Try Connect again.")}
        }
    }
    private func google(interactive:Bool,force:Bool,selectAccount:Bool) async throws -> [String:Any] {
        guard let client=Bundle.main.object(forInfoDictionaryKey:"GIDClientID") as? String,
              !client.hasPrefix("REPLACE"),client.hasSuffix(".apps.googleusercontent.com") else{throw LearnIOSAuthProof.Failure.unavailable}
        let gid=GIDSignIn.sharedInstance
        gid.configuration=GIDConfiguration(clientID:client)
        if selectAccount {gid.signOut();lastIssuedToken=nil}
        var user=gid.currentUser
        if user==nil && !selectAccount {user=try? await gid.restorePreviousSignIn()}
        if user?.grantedScopes?.contains(scope) != true {
            guard interactive,let controller=presentingViewController() else {throw LearnIOSAuthProof.Failure.unavailable}
            user=try await gid.signIn(withPresenting:controller,hint:nil,additionalScopes:[scope]).user
        }
        guard let user else{throw LearnIOSAuthProof.Failure.unavailable}
        var fresh=try await user.refreshTokensIfNeeded()
        if force && lastIssuedToken==fresh.accessToken.tokenString {
            gid.signOut();lastIssuedToken=nil
            guard interactive,let controller=presentingViewController() else{throw LearnIOSAuthProof.Failure.unavailable}
            fresh=try await gid.signIn(withPresenting:controller,hint:nil,additionalScopes:[scope]).user
        }
        let scopes=fresh.grantedScopes ?? []
        guard scopes.contains(scope) else { gid.signOut(); throw LearnIOSAuthProof.Failure.invalid }
        guard LearnIOSAuthProof.narrowGoogleScopes(scopes) else {
            // The native SDK may union old project grants. Never expose a
            // broader access token to JS and never revoke shared project grants.
            gid.signOut();lastIssuedToken=nil;throw LearnIOSAuthProof.Failure.broadScope
        }
        lastIssuedToken=fresh.accessToken.tokenString
        return ["accessToken":fresh.accessToken.tokenString,"grantedScopes":scopes,
                "expiresIn":max(1,Int(fresh.accessToken.expirationDate?.timeIntervalSinceNow ?? 1800))]
    }
}
