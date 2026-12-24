import XCTest
import WebKit
@testable import SoM

@MainActor
final class LearnAuthTests:XCTestCase {
    private let token=String(repeating:"a",count:43)
    private var raw:String { "__Host-learn-session=\(token); Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax" }
    func testProofAndExactCallback() throws {
        let verifier=try LearnIOSAuthProof.random(),nonce=try LearnIOSAuthProof.random()
        XCTAssertTrue(LearnIOSAuthProof.valid(verifier,n:43));XCTAssertNotEqual(verifier,nonce)
        XCTAssertEqual(LearnIOSAuthProof.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        let pending=LearnIOSAuthProof.Pending(verifier:verifier,nonce:nonce,date:Date())
        let code=String(repeating:"b",count:32)
        let base="co.societyofmind.learn.ios://signin/\(nonce)/\(code)"
        XCTAssertEqual(try LearnIOSAuthProof.code(URL(string:base)!,pending:pending),code)
        for invalid in [base+"?redirect=https://example.com",base+"#fragment",base+"/extra",base.replacingOccurrences(of:nonce,with:verifier),base.replacingOccurrences(of:"://signin",with:"://signin.evil"),base.replacingOccurrences(of:"://signin",with:"://user@signin"),base.replacingOccurrences(of:code,with:"%62"+String(code.dropFirst()))] {
            XCTAssertThrowsError(try LearnIOSAuthProof.code(URL(string:invalid)!,pending:pending),invalid)
        }
        XCTAssertThrowsError(try LearnIOSAuthProof.code(URL(string:base)!,pending:pending,now:pending.date.addingTimeInterval(901)))
        XCTAssertThrowsError(try LearnIOSAuthProof.code(URL(string:base)!,pending:pending,now:pending.date.addingTimeInterval(-1)))
        XCTAssertThrowsError(try LearnIOSAuthProof.code(URL(string:"co.societyofmind.learn.ios://signin-error/\(nonce)/cancelled")!,pending:pending))
    }
    func testKeychainPendingProofLocalOnly()throws {
        let pending=LearnIOSAuthProof.Pending(verifier:try LearnIOSAuthProof.random(),nonce:try LearnIOSAuthProof.random(),date:Date())
        defer{LearnIOSAuthProof.forget()}
        try LearnIOSAuthProof.save(pending);XCTAssertEqual(LearnIOSAuthProof.load(),pending)
        LearnIOSAuthProof.forget();XCTAssertNil(LearnIOSAuthProof.load())
    }
    func testExactCookieRejectsWidenedOrInsecureAttributes()throws {
        let c=try LearnIOSAuthProof.cookie(raw)
        XCTAssertEqual(c.domain,"api.societyofmind.co");XCTAssertEqual(c.path,"/");XCTAssertTrue(c.isSecure);XCTAssertTrue(c.isHTTPOnly);XCTAssertEqual(c.sameSitePolicy,.sameSiteLax)
        for invalid in [raw+"; Domain=societyofmind.co",raw+"; Domain=api.societyofmind.co",raw.replacingOccurrences(of:"; Secure",with:""),raw.replacingOccurrences(of:"; HttpOnly",with:""),raw.replacingOccurrences(of:"Path=/",with:"Path=/ios-web-session"),raw.replacingOccurrences(of:"SameSite=Lax",with:"SameSite=None"),raw.replacingOccurrences(of:"2592000",with:"2592001"),raw.replacingOccurrences(of:"2592000",with:"0"),raw+"; Secure",raw+", other=123",raw+"\r\nSet-Cookie: other=123"] {
            XCTAssertThrowsError(try LearnIOSAuthProof.cookie(invalid),invalid)
        }
    }
    func testGooglePriorProjectScopesFailClosed() {
        let drive="https://www.googleapis.com/auth/drive.file"
        XCTAssertTrue(LearnIOSAuthProof.narrowGoogleScopes([drive,"openid","https://www.googleapis.com/auth/userinfo.email"]))
        XCTAssertFalse(LearnIOSAuthProof.narrowGoogleScopes(["openid"]))
        for extra in ["https://www.googleapis.com/auth/drive","https://www.googleapis.com/auth/drive.readonly","https://www.googleapis.com/auth/drive.activity","https://www.googleapis.com/auth/gmail.readonly"] {
            XCTAssertFalse(LearnIOSAuthProof.narrowGoogleScopes([drive,extra]))
        }
    }
    func testActualWebKitCookieStore() async throws {
        let config=WKWebViewConfiguration();config.websiteDataStore = .nonPersistent();config.limitsNavigationsToAppBoundDomains=true
        let webView=WKWebView(frame:.zero,configuration:config)
        let store=webView.configuration.websiteDataStore.httpCookieStore
        let cookie=try LearnIOSAuthProof.cookie(raw)
        await store.setCookie(cookie)
        let cookies=await store.allCookies()
        XCTAssertEqual(cookies.count,1)
        let installed=try XCTUnwrap(cookies.first)
        XCTAssertTrue(LearnIOSAuthProof.acceptable(installed));XCTAssertEqual(installed.value,token)
        await store.deleteCookie(installed)
        let remaining=await store.allCookies()
        XCTAssertTrue(remaining.isEmpty)
    }
}
