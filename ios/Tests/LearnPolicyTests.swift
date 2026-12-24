import XCTest
import UIKit
import WebKit
@testable import SoM

final class LearnPolicyTests:XCTestCase {
    func testCanonicalOriginAndDebugFixtureIsolation(){
        let p=LearnWebPolicy(arguments:[])
        XCTAssertTrue(p.allowedTopPath(URL(string:"https://learn.societyofmind.co/c++/?course=cpp#/day/1")!))
        XCTAssertTrue(p.allowedTopPath(URL(string:"https://learn.societyofmind.co/c++?course=cpp#/day/2")!))
        let source=URL(string:"https://learn.societyofmind.co/c++/?course=cpp&item=concept-1-1&source=0&notePage=2#/day/1")!
        XCTAssertTrue(p.allowedTopPath(source))
        XCTAssertEqual(source.fragment,"/day/1")
        XCTAssertEqual(URLComponents(url:source,resolvingAgainstBaseURL:true)?.queryItems?.first(where:{$0.name=="notePage"})?.value,"2")
        XCTAssertTrue(p.allowedTopPath(URL(string:"https://learn.societyofmind.co/c%2B%2B/index.html?course=cpp#/day/3")!))
        XCTAssertTrue(p.allowedTopPath(URL(string:"https://learn.societyofmind.co/concepts/coordinate-frames/")!))
        XCTAssertTrue(p.allowedTopPath(URL(string:"https://learn.societyofmind.co/courses/private-manipulation/")!))
        for path in ["/c%2Fc%2F","/c++/%2e%2e/","/c++/notebooks/index.html","/c++/%252f","/c++//index.html","/c++/%5Cfoo"]{
            XCTAssertFalse(p.allowedTopPath(URL(string:"https://learn.societyofmind.co"+path)!),path)
        }
        XCTAssertFalse(p.allowedTopPath(URL(string:"https://learn.societyofmind.co.evil.test/c++/")!))
        XCTAssertFalse(p.allowedTopPath(URL(string:"https://learn.societyofmind.co:444/c++/")!))
        XCTAssertFalse(p.allowedTopPath(URL(string:"https://api.societyofmind.co/login")!))
        XCTAssertTrue(p.isLogin(URL(string:"https://api.societyofmind.co/login?return=malicious")!))
        XCTAssertFalse(p.trustedDownloadURL(URL(string:"blob:https://evil.test/abc")!))
        XCTAssertTrue(p.trustedDownloadURL(URL(string:"blob:https://learn.societyofmind.co/abc")!))
        let invalid=LearnWebPolicy(arguments:["--learn-fixture-origin=http://evil.test:18765"])
        XCTAssertNil(invalid.fixtureOrigin)
        #if DEBUG
        let debug=LearnWebPolicy(arguments:["--learn-fixture-origin=http://localhost:18765","--learn-fixture-path=/c++/?course=cpp#/day/1"])
        XCTAssertEqual(debug.startURL.host,"localhost")
        XCTAssertEqual(debug.startURL.fragment,"/day/1")
        XCTAssertEqual(URLComponents(url:debug.startURL,resolvingAgainstBaseURL:true)?.percentEncodedPath,"/c++/")
        XCTAssertFalse(debug.isLogin(URL(string:"https://api.societyofmind.co/login")!))
        XCTAssertFalse(debug.isTrustedURL(URL(string:LearnWebPolicy.canonicalOrigin)!))
        let escape=LearnWebPolicy(arguments:["--learn-fixture-origin=http://localhost:18765","--learn-fixture-path=//evil.test/"])
        XCTAssertEqual(escape.startURL.host,"localhost")
        #endif
    }
    func testExactOriginlessPostCookieNativeNavigation(){
        let p=LearnWebPolicy(arguments:[])
        let source=URL(string:"https://learn.societyofmind.co/c++/?course=cpp&item=concept-1-1&source=0#/day/1")!
        let other=URL(string:"https://learn.societyofmind.co/c++/?course=cpp#/day/2")!
        XCTAssertTrue(p.allowsTopNavigation(to:source,sourceTrusted:false,pendingNative:source,initial:false))
        XCTAssertFalse(p.allowsTopNavigation(to:other,sourceTrusted:false,pendingNative:source,initial:false))
        XCTAssertFalse(p.allowsTopNavigation(to:source,sourceTrusted:false,pendingNative:nil,initial:false))
        XCTAssertTrue(p.allowsTopNavigation(to:source,sourceTrusted:true,pendingNative:nil,initial:false))
        for bad in ["https://learn.societyofmind.co.evil.test/c++/","https://api.societyofmind.co/login","https://learn.societyofmind.co/c++/notebooks/index.html"]{
            let url=URL(string:bad)!
            XCTAssertFalse(p.allowsTopNavigation(to:url,sourceTrusted:false,pendingNative:url,initial:false),bad)
            XCTAssertFalse(p.allowsTopNavigation(to:url,sourceTrusted:true,pendingNative:nil,initial:true),bad)
        }
    }
    @MainActor func testActualNativeWebViewSafeAreaGeometry() throws {
        let appDelegate=try XCTUnwrap(UIApplication.shared.delegate as? LearnAppDelegate)
        let root=try XCTUnwrap(appDelegate.window?.rootViewController as? LearnWebController)
        root.view.layoutIfNeeded()
        let web=try XCTUnwrap(root.view.subviews.first(where:{$0 is WKWebView}) as? WKWebView)
        let safe=root.view.safeAreaLayoutGuide.layoutFrame
        XCTAssertGreaterThan(safe.width,100)
        XCTAssertGreaterThan(safe.height,100)
        XCTAssertEqual(web.frame.minX,safe.minX,accuracy:0.5)
        XCTAssertEqual(web.frame.minY,safe.minY,accuracy:0.5)
        XCTAssertEqual(web.frame.maxX,safe.maxX,accuracy:0.5)
        XCTAssertEqual(web.frame.maxY,safe.maxY,accuracy:0.5)
        XCTAssertEqual(web.scrollView.contentInsetAdjustmentBehavior,.never)
        print("Actual native WKWebView frame="+String(describing:web.frame)+" safe="+String(describing:safe)+" insets="+String(describing:root.view.safeAreaInsets))
    }
    @MainActor func testNativeDeviceScopeAndPencilPreferenceActions(){
        XCTAssertEqual(LearnPencilBridge.actionName(.switchEraser),"switchEraser")
        XCTAssertEqual(LearnPencilBridge.actionName(.switchPrevious),"switchPrevious")
        XCTAssertEqual(LearnPencilBridge.actionName(.showColorPalette),"showColorPalette")
        XCTAssertNil(LearnPencilBridge.actionName(.ignore))
        if #available(iOS 17.5, *){XCTAssertEqual(LearnPencilBridge.actionName(.showContextualPalette),"showContextualPalette")}
        if #available(iOS 18.0, *){XCTAssertNil(LearnPencilBridge.actionName(.runSystemShortcut))}
        XCTAssertTrue(WorkspaceDeviceTools.validScope(challenge:UUID().uuidString,doc:"notebook-1",owner:"private-account"))
        XCTAssertFalse(WorkspaceDeviceTools.validScope(challenge:"bad",doc:"notebook-1",owner:"private-account"))
        XCTAssertFalse(WorkspaceDeviceTools.validScope(challenge:UUID().uuidString,doc:"",owner:"private-account"))
        XCTAssertFalse(WorkspaceDeviceTools.validScope(challenge:UUID().uuidString,doc:"notebook",owner:"owner\nother"))
        let queue=NativeQuickNoteQueue.shared
        _=queue.take()
        XCTAssertFalse(queue.receive(UIApplicationShortcutItem(type:"forged",localizedTitle:"Forged")))
        XCTAssertNil(queue.take())
        XCTAssertTrue(queue.receive(UIApplicationShortcutItem(type:"co.societyofmind.learn.ios.quick-note",localizedTitle:"Quick Note")))
        XCTAssertNotNil(queue.take());XCTAssertNil(queue.take())
    }
    func testPencilGeometryClipsAndNormalizes(){
        let r=PencilRegion(id:"pencil-1",epoch:3,left:20,top:50,width:400,height:800,clipLeft:30,clipTop:100,clipWidth:380,clipHeight:400)
        XCTAssertTrue(r.isValid)
        XCTAssertTrue(r.contains(CGPoint(x:220,y:250)))
        XCTAssertFalse(r.contains(CGPoint(x:10,y:250)))
        XCTAssertFalse(r.contains(CGPoint(x:220,y:700)))
        XCTAssertEqual(r.normalized(CGPoint(x:220,y:450)).x,0.5,accuracy:1e-8)
        XCTAssertEqual(r.normalized(CGPoint(x:220,y:450)).y,0.5,accuracy:1e-8)
        XCTAssertEqual(r.normalized(CGPoint(x:-100,y:1300)),CGPoint(x:0,y:1))
        let update=PencilRegionUpdate(kind:"regions",token:UUID().uuidString,generation:1,width:1024,height:768,regions:[r])
        XCTAssertTrue(update.isValid)
        XCTAssertFalse(PencilRegionUpdate(kind:"regions",token:UUID().uuidString,generation:2,width:1024,height:768,regions:[r,r]).isValid)
        XCTAssertFalse(PencilRegionUpdate(kind:"regions",token:UUID().uuidString,generation:2,width:.nan,height:768,regions:[r]).isValid)
    }
}
