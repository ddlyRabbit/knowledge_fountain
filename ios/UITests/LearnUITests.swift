import XCTest

final class LearnUITests: XCTestCase {
    private func launch(_ path:String)->XCUIApplication {
        let app=XCUIApplication()
        app.launchArguments=["--learn-fixture-origin=http://localhost:18765","--learn-fixture-path="+path]
        app.launch()
        return app
    }
    private func button(_ app:XCUIApplication,_ title:String)->XCUIElement{
        app.webViews.firstMatch.buttons.matching(NSPredicate(format:"label == %@",title)).firstMatch
    }
    private func text(_ app:XCUIApplication,_ title:String)->XCUIElement{
        app.webViews.firstMatch.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] %@",title)).firstMatch
    }
    private func fixtureStatus(_ app:XCUIApplication)->String{
        app.webViews.firstMatch.staticTexts.allElementsBoundByIndex.map(\.label).filter{!$0.isEmpty}.prefix(20).joined(separator:" | ")
    }
    override func setUpWithError() throws { continueAfterFailure=false }
    func testCandidateCatalogAndCourseViewer(){
        let app=launch("/")
        XCTAssertTrue(text(app,"C++ refresh").waitForExistence(timeout:25))
        XCTAssertTrue(text(app,"Python for robotics").waitForExistence(timeout:15))
        app.terminate()
        let day=launch("/c++/?course=cpp&fixturePencil=1#/day/1")
        let watch=button(day,"Watch Compilation and linking · Compiler")
        XCTAssertTrue(watch.waitForExistence(timeout:30),fixtureStatus(day))
        watch.tap()
        XCTAssertTrue(text(day,"Compilation and linking").waitForExistence(timeout:15))
        let notes=button(day,"My notebook")
        XCTAssertTrue(notes.waitForExistence(timeout:15))
        notes.tap()
        let connect=button(day,"Connect Google Drive")
        if connect.waitForExistence(timeout:8){connect.tap()}
        XCTAssertTrue(button(day,"Close notebook").waitForExistence(timeout:15))
        let embedded=button(day,"Test embedded Pencil")
        XCTAssertTrue(embedded.waitForExistence(timeout:10));let enabled=NSPredicate(format:"enabled == true");expectation(for:enabled,evaluatedWith:embedded);waitForExpectations(timeout:20);embedded.tap()
        XCTAssertTrue(text(day,"Embedded Pencil verified").waitForExistence(timeout:20))
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(button(day,"Close notebook").waitForExistence(timeout:10))
        XCUIDevice.shared.orientation = .portrait
        button(day,"Close notebook").tap()
        XCTAssertTrue(text(day,"Compilation and linking").waitForExistence(timeout:10))
        XCTAssertTrue(button(day,"Close viewer").waitForExistence(timeout:10))
    }
    func testActualWebKitPencilRegistrationAndReader(){
        let app=launch("/__test/pencil")
        let ready=text(app,"Native Pencil region acknowledged")
        XCTAssertTrue(ready.waitForExistence(timeout:40))
        let stroke=button(app,"Test Pencil batch")
        XCTAssertTrue(stroke.waitForExistence(timeout:10));stroke.tap()
        XCTAssertTrue(text(app,"Pencil geometry verified").waitForExistence(timeout:20))
        XCTAssertTrue(button(app,"Undo").isEnabled)
        let cleanup=button(app,"Clean handwriting");XCTAssertTrue(cleanup.waitForExistence(timeout:10));cleanup.tap()
        XCTAssertTrue(text(app,"Original ink is unchanged").waitForExistence(timeout:20))
        XCTAssertTrue(button(app,"Undo").isEnabled)
        button(app,"Undo").tap()
        XCTAssertTrue(button(app,"Close PDF editor").waitForExistence(timeout:10))
    }
    func testGoogleIdentityPresentationAndDeclinePath(){
        let app=launch("/__test/auth-state?mode=guest")
        let google=app.webViews.firstMatch.links.matching(NSPredicate(format:"label == %@", "Sign in with Google"))
        XCTAssertTrue(google.firstMatch.waitForExistence(timeout:30))
        XCTAssertTrue(app.webViews.firstMatch.links["Sign in without Drive access"].waitForExistence(timeout:10))
        XCTAssertFalse(app.webViews.firstMatch.links["Sign in with GitHub"].exists)
        app.terminate()
        let signed=launch("/__test/auth-state?mode=signed")
        XCTAssertTrue(text(signed,"Signed in as").waitForExistence(timeout:30))
        XCTAssertTrue(text(signed,"ios-fixture").waitForExistence(timeout:10))
    }
    func testNativeFrameAndVisionBoundary(){
        let app=launch("/__test/security")
        let boundary=button(app,"Test native frame boundary")
        XCTAssertTrue(boundary.waitForExistence(timeout:20));boundary.tap()
        XCTAssertTrue(text(app,"Native frame boundary verified").waitForExistence(timeout:20),fixtureStatus(app))
        let vision=button(app,"Test native handwriting bridge")
        XCTAssertTrue(vision.waitForExistence(timeout:10));vision.tap()
        // This demonstrates the real Vision pipeline, not real handwriting
        // accuracy: the fixture raster is rendered locally from test text.
        XCTAssertTrue(text(app,"Native Vision response verified").waitForExistence(timeout:30))
    }
    func testCanonicalLaunchOrExplicitOfflineFallback(){
        let app=XCUIApplication();app.launch()
        if text(app,"Society of Mind").waitForExistence(timeout:30) {
            XCTAssertTrue(app.webViews.firstMatch.exists)
            print("Canonical public Learn loaded in actual iOS WebKit")
        }else{
            XCTAssertTrue(app.buttons["LearnRetryButton"].waitForExistence(timeout:15))
            print("Canonical network unavailable; explicit native Retry fallback verified")
        }
    }
    func testCachedPublicCourseOffline(){
        let app=launch("/c++/?course=cpp&fixtureOffline=1#/day/1")
        XCTAssertTrue(text(app,"Saved course ready").waitForExistence(timeout:40),fixtureStatus(app))
        let offline=button(app,"Reload offline fixture")
        XCTAssertTrue(offline.waitForExistence(timeout:10));offline.tap()
        XCTAssertTrue(text(app,"Fixture offline course reloaded").waitForExistence(timeout:30))
        XCTAssertTrue(text(app,"Diagnostic, compilation and tooling").waitForExistence(timeout:10))
        let restore=button(app,"Restore fixture online")
        XCTAssertTrue(restore.waitForExistence(timeout:10));restore.tap()
        XCTAssertTrue(text(app,"Fixture online restored").waitForExistence(timeout:10))
    }
}
