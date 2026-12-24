import XCTest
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
}
