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
    // WKWebView exposes aria-pressed source and notebook controls as
    // accessibility Switches on iOS 26, despite their HTML button element.
    // Keep exact label and type checks rather than weakening to arbitrary text.
    private func pressedControl(_ app:XCUIApplication,_ title:String)->XCUIElement{
        app.webViews.firstMatch.descendants(matching:.any).matching(NSPredicate(format:"label == %@",title)).firstMatch
    }
    private func assertPressedControl(_ control:XCUIElement,_ app:XCUIApplication,timeout:TimeInterval=15){
        XCTAssertTrue(control.waitForExistence(timeout:timeout),fixtureStatus(app))
        XCTAssertTrue(control.elementType == .button || control.elementType == .switch,"Expected real interactive Button/Switch, got \(control.elementType)")
    }
    private func text(_ app:XCUIApplication,_ title:String)->XCUIElement{
        app.webViews.firstMatch.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] %@",title)).firstMatch
    }
    private func fixtureStatus(_ app:XCUIApplication)->String{
        app.webViews.firstMatch.staticTexts.allElementsBoundByIndex.map(\.label).filter{!$0.isEmpty}.prefix(20).joined(separator:" | ")
    }
    private func assertVisibleSafeArea(_ app:XCUIApplication,_ label:String) {
        let web=app.webViews.firstMatch
        XCTAssertTrue(web.exists)
        let frame=web.frame,screen=app.frame
        XCTAssertGreaterThan(frame.height,100)
        XCTAssertGreaterThanOrEqual(frame.minY,screen.minY-1)
        XCTAssertGreaterThanOrEqual(frame.minX,screen.minX-1)
        XCTAssertLessThanOrEqual(frame.maxX,screen.maxX+1)
        XCTAssertLessThanOrEqual(frame.maxY,screen.maxY+1)
        let status=app.statusBars.firstMatch
        if status.exists && status.frame.height>0 && status.frame.height<screen.height/3 {
            XCTAssertGreaterThanOrEqual(frame.minY,status.frame.maxY-1,"Web content overlaps visible native status area")
        }
        let shot=XCTAttachment(screenshot:app.screenshot());shot.name=label;shot.lifetime = .keepAlways;add(shot)
        print("Safe area "+label+" web="+String(describing:frame)+" status="+String(describing:status.exists ? status.frame : .zero))
    }
    override func setUpWithError() throws { continueAfterFailure=false }
    func testCandidateCatalogAndCourseViewer(){
        let app=launch("/")
        XCTAssertTrue(text(app,"C++ refresh").waitForExistence(timeout:25))
        XCTAssertTrue(text(app,"Python for robotics").waitForExistence(timeout:15))
        app.terminate()
        let day=launch("/c++/?course=cpp&fixturePencil=1#/day/1")
        let watch=pressedControl(day,"Watch Compilation and linking · Compiler")
        assertPressedControl(watch,day,timeout:30)
        watch.tap()
        XCTAssertTrue(button(day,"Close viewer").waitForExistence(timeout:15),fixtureStatus(day))
        XCTAssertTrue(text(day,"Compilation and linking").waitForExistence(timeout:15))
        let notes=pressedControl(day,"My notebook")
        assertPressedControl(notes,day)
        notes.tap()
        let connect=button(day,"Connect Google Drive")
        if connect.waitForExistence(timeout:8){connect.tap()}
        XCTAssertTrue(button(day,"Close notebook").waitForExistence(timeout:15))
        let embedded=button(day,"Test embedded Pencil")
        XCTAssertTrue(embedded.waitForExistence(timeout:10));let enabled=NSPredicate(format:"enabled == true");expectation(for:enabled,evaluatedWith:embedded);waitForExpectations(timeout:20);embedded.tap()
        XCTAssertTrue(text(day,"Embedded Pencil verified").waitForExistence(timeout:20))
        assertVisibleSafeArea(day,"LearnStudyPortrait")
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(button(day,"Close notebook").waitForExistence(timeout:10))
        assertVisibleSafeArea(day,"LearnStudyLandscape")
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
        let app=launch("/c++/?course=cpp&fixtureAuthMode=guest#/settings")
        let googleLinks=app.webViews.firstMatch.links.matching(NSPredicate(format:"label == %@", "Sign in with Google"))
        XCTAssertTrue(googleLinks.firstMatch.waitForExistence(timeout:30),fixtureStatus(app))
        // The store-ready account card now makes the branded Google CTA
        // identity-only by default; a separate optional link requests Drive.
        // Assert actual visible controls and both exact activated request modes.
        let connectDrive=app.webViews.firstMatch.links["Sign in and connect Drive (optional)"]
        XCTAssertTrue(connectDrive.waitForExistence(timeout:10),fixtureStatus(app))
        XCTAssertFalse(app.webViews.firstMatch.links["Sign in with GitHub"].exists)
        // On iOS the top-bar link and the branded account CTA intentionally
        // share a label. The former opens Settings; it is not OAuth. Assert
        // both exist, then exercise the later account-card link (DOM order).
        XCTAssertEqual(googleLinks.count,2,app.webViews.firstMatch.debugDescription)
        let header=googleLinks.element(boundBy:0), google=googleLinks.element(boundBy:1)
        XCTAssertTrue(header.exists && google.exists)
        XCTAssertFalse(text(app,"Identity-only Google action verified").exists)
        google.tap()
        XCTAssertTrue(text(app,"Identity-only Google action verified").waitForExistence(timeout:10),fixtureStatus(app))
        connectDrive.tap()
        XCTAssertTrue(text(app,"Google sign-in and Drive action verified").waitForExistence(timeout:10),fixtureStatus(app))
        app.terminate()
        let signed=launch("/c++/?course=cpp&fixtureAuthMode=signed#/settings")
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
    func testHostedPaperCacheAcrossReload(){
        let app=launch("/c++/?course=deep-learning-foundations&fixturePdfCache=1&fixtureAuthMode=signed&fixturePdfRun="+UUID().uuidString+"#/day/1")
        let read=app.webViews.firstMatch.descendants(matching:.any).matching(NSPredicate(format:"label BEGINSWITH %@ AND label CONTAINS[c] %@", "Read ", "InstructGPT")).firstMatch
        assertPressedControl(read,app,timeout:40)
        read.tap()
        let close=button(app,"Close PDF editor")
        XCTAssertTrue(close.waitForExistence(timeout:45),fixtureStatus(app))
        assertPressedControl(pressedControl(app,"Pen"),app,timeout:15)
        close.tap()
        XCTAssertTrue(text(app,"Hosted PDF downloads: 1 · online").waitForExistence(timeout:15),fixtureStatus(app))
        let block=button(app,"Block hosted PDF network")
        XCTAssertTrue(block.waitForExistence(timeout:10));block.tap()
        XCTAssertTrue(text(app,"Hosted PDF downloads: 1 · blocked").waitForExistence(timeout:30),fixtureStatus(app))
        assertPressedControl(read,app,timeout:25)
        read.tap()
        XCTAssertTrue(close.waitForExistence(timeout:30),fixtureStatus(app))
        assertPressedControl(pressedControl(app,"Pen"),app,timeout:15)
        close.tap()
        XCTAssertTrue(text(app,"Hosted PDF downloads: 1 · blocked").waitForExistence(timeout:10),fixtureStatus(app))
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
