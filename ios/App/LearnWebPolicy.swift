import Foundation
import WebKit

/// The production WebView is only the real Learn origin. Loopback candidate
/// testing is compile-time DEBUG-only, opt-in via one exact launch argument.
struct LearnWebPolicy {
    static let canonicalOrigin = "https://learn.societyofmind.co"
    static let canonicalHost = "learn.societyofmind.co"
    let fixtureOrigin: URL?
    let fixturePath: String?
    init(arguments: [String] = ProcessInfo.processInfo.arguments) {
        #if DEBUG
        let key = "--learn-fixture-origin="
        let values = arguments.filter { $0.hasPrefix(key) }.map { String($0.dropFirst(key.count)) }
        if values.count == 1, let url = URL(string: values[0]),
           url.scheme == "http", url.host == "localhost",
           let port = url.port, (1024...65535).contains(port),
           url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
           url.path.isEmpty || url.path == "/" {
            fixtureOrigin = url
        } else { fixtureOrigin = nil }
        let paths=arguments.filter{$0.hasPrefix("--learn-fixture-path=")}.map{String($0.dropFirst("--learn-fixture-path=".count))}
        if fixtureOrigin != nil, paths.count==1, paths[0].hasPrefix("/"), !paths[0].hasPrefix("//"),
           !paths[0].contains("\\"),paths[0].count<512 {fixturePath=paths[0]}else{fixturePath=nil}
        #else
        fixtureOrigin = nil
        fixturePath = nil
        #endif
    }
    var startURL: URL {
        if let fixtureOrigin,let url=URL(string:fixturePath ?? "/",relativeTo:fixtureOrigin)?.absoluteURL,allowedTopPath(url){return url}
        return fixtureOrigin.map{ URL(string:$0.absoluteString.hasSuffix("/") ? $0.absoluteString : $0.absoluteString+"/")! } ?? URL(string:Self.canonicalOrigin+"/")!
    }
    static func isCanonical(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme == "https" && url.host == canonicalHost &&
            (url.port == nil || url.port == 443) && url.user == nil && url.password == nil
    }
    func isTrustedURL(_ url: URL?) -> Bool {
        guard let url else { return false }
        if let fixtureOrigin {
            return url.scheme == fixtureOrigin.scheme && url.host == fixtureOrigin.host &&
                url.port == fixtureOrigin.port && url.user == nil && url.password == nil
        }
        return Self.isCanonical(url)
    }
    func trustedFrame(_ frame: WKFrameInfo, mainOnly: Bool = true) -> Bool {
        guard !mainOnly || frame.isMainFrame, isTrustedURL(frame.request.url) else { return false }
        let o = frame.securityOrigin
        if let fixtureOrigin {
            return o.protocol == "http" && o.host == "localhost" && o.port == fixtureOrigin.port
        }
        return o.protocol == "https" && o.host == Self.canonicalHost && (o.port == 0 || o.port == 443)
    }
    func trustedEditor(_ frame: WKFrameInfo) -> Bool {
        trustedFrame(frame, mainOnly: false) && frame.request.url?.path == "/c++/notebooks/index.html"
    }
    func trustedDownloadURL(_ url:URL) -> Bool {
        if isTrustedURL(url) { return true }
        guard url.scheme=="blob" else{return false}
        let expected=fixtureOrigin?.absoluteString.trimmingCharacters(in:CharacterSet(charactersIn:"/")) ?? Self.canonicalOrigin
        return url.absoluteString.hasPrefix("blob:"+expected+"/")
    }
    func isLogin(_ url: URL) -> Bool {
        fixtureOrigin == nil && url.scheme == "https" && url.host == "api.societyofmind.co" &&
            (url.port == nil || url.port == 443) && url.path == "/login" && url.user == nil && url.password == nil
    }
    func externalURL(_ url: URL) -> Bool {
        url.scheme == "https" && url.user == nil && url.password == nil
    }
    func allowsTopNavigation(to url:URL,sourceTrusted:Bool,pendingNative:URL?,initial:Bool)->Bool {
        allowedTopPath(url) && (sourceTrusted || pendingNative==url || initial)
    }
    func allowedTopPath(_ url: URL) -> Bool {
        guard isTrustedURL(url) else { return false }
        // Foundation URL.path may trim a terminal slash (iOS 26). Use the
        // actual URLComponents path and accept canonical redirects without a
        // slash as well. Only '+' may be percent-encoded in known Learn
        // routes; don't decode arbitrary separators or traversal.
        guard let components=URLComponents(url:url,resolvingAgainstBaseURL:true) else{return false}
        let p=components.percentEncodedPath.replacingOccurrences(of:"%2B",with:"+",options:.caseInsensitive)
        guard !p.contains("%"),!p.contains("\\"),!p.contains("//") else{return false}
        #if DEBUG
        if fixtureOrigin != nil && p.hasPrefix("/__test/") { return true }
        #endif
        if ["","/","/index.html","/privacy","/privacy/","/privacy/index.html","/account/delete","/account/delete/","/support","/support/"].contains(p){return true}
        if p.range(of:#"^/[a-z0-9][a-z0-9+_-]{0,79}(?:/(?:index\.html)?)?$"#,options:.regularExpression) != nil{return true}
        // Public discovery summaries and Concept Mind describe a course or
        // concept without exposing protected course content.
        return p.range(of:#"^/(?:courses|concepts)/[a-z0-9][a-z0-9_-]{0,79}/?$"#,options:.regularExpression) != nil
    }
}
