import XCTest
import UIKit
@testable import SoM

@MainActor final class LearnScopedExportTests: XCTestCase {
    func testPrivateBoundedSequentialStageAndDiscard() throws {
        let exports=LearnScopedExport(controller:nil)
        XCTAssertFalse(LearnScopedExport.validName("../notes.pdf",mime:"application/pdf"))
        XCTAssertThrowsError(try exports.start(name:"bad.exe",mime:"application/pdf",size:5))
        XCTAssertThrowsError(try exports.start(name:"notes.pdf",mime:"application/pdf",size:LearnScopedExport.maximum+1))
        let bytes=Data("%PDF-1.7".utf8)
        let token=try exports.start(name:"notes.pdf",mime:"application/pdf",size:bytes.count)
        XCTAssertThrowsError(try exports.append(token:token,offset:1,data:bytes))
        XCTAssertThrowsError(try exports.prepare(token:token))
        try exports.append(token:token,offset:0,data:bytes.prefix(5))
        try exports.append(token:token,offset:5,data:bytes.dropFirst(5))
        try exports.prepare(token:token)
        XCTAssertThrowsError(try exports.append(token:token,offset:bytes.count,data:Data([0])))
        exports.discard(token:token)
        XCTAssertThrowsError(try exports.present(token:token,share:true))
        let bad=try exports.start(name:"notes.pdf",mime:"application/pdf",size:5)
        try exports.append(token:bad,offset:0,data:Data("wrong".utf8))
        XCTAssertThrowsError(try exports.prepare(token:bad))
        exports.invalidate()
        XCTAssertThrowsError(try exports.prepare(token:bad))
        let archive=try exports.start(name:"notes.somnb",mime:"application/zip",size:4)
        try exports.append(token:archive,offset:0,data:Data([0x50,0x4b,0x03,0x04]))
        try exports.prepare(token:archive)
        exports.invalidate()
        XCTAssertThrowsError(try exports.present(token:archive,share:false))
    }
    func testActualSyntheticShareAndSavePickerPresentation() async throws {
        let delegate=try XCTUnwrap(UIApplication.shared.delegate as? LearnAppDelegate)
        let presenter=try XCTUnwrap(delegate.window?.rootViewController as? LearnWebController)
        presenter.view.layoutIfNeeded()
        // Hosted unit-test app is actually visible on each simulator. Do not
        // use a fake controller or call a recipient/picker completion manually.
        XCTAssertNotNil(presenter.view.window)
        let renderer=UIGraphicsPDFRenderer(bounds:CGRect(x:0,y:0,width:100,height:100))
        let bytes=renderer.pdfData{context in
            context.beginPage();UIColor.black.setFill();context.cgContext.fill(CGRect(x:10,y:10,width:20,height:20))
        }
        func prepare(_ exports:LearnScopedExport)throws->String {
            let token=try exports.start(name:"ci-synthetic-export.pdf",mime:"application/pdf",size:bytes.count)
            try exports.append(token:token,offset:0,data:bytes);try exports.prepare(token:token)
            return token
        }
        for share in [true,false] {
            let exports=LearnScopedExport(controller:presenter)
            let stale=try prepare(exports);exports.discard(token:stale)
            XCTAssertThrowsError(try exports.present(token:stale,share:share))
            XCTAssertNil(presenter.presentedViewController,"Discarded token must never open a picker")
            let token=try prepare(exports)
            defer{try? FileManager.default.removeItem(at:FileManager.default.temporaryDirectory.appendingPathComponent("learn-scoped-export-"+token))}
            try exports.present(token:token,share:share)
            // Require an actual on-screen UIKit controller, not merely a
            // requested intent. Wait until its presentation settles.
            for _ in 0..<50 {
                if let presented=presenter.presentedViewController,presented.viewIfLoaded?.window != nil,!presented.isBeingPresented {break}
                try await Task.sleep(nanoseconds:100_000_000)
            }
            let sheet=try XCTUnwrap(presenter.presentedViewController)
            XCTAssertNotNil(sheet.viewIfLoaded?.window)
            XCTAssertTrue(share ? sheet is UIActivityViewController : sheet is UIDocumentPickerViewController)
            // No send, no selected recipient and no storage destination.
            await withCheckedContinuation{(done:CheckedContinuation<Void,Never>) in sheet.dismiss(animated:false){done.resume()}}
            XCTAssertNil(presenter.presentedViewController)
            XCTAssertThrowsError(try exports.present(token:token,share:share),"Presented token must be single use")
            XCTAssertNil(presenter.presentedViewController)
        }
    }

}
