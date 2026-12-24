import UIKit
import Foundation

// One bounded, private, append-only transfer. No chooser until the trusted
// parent has checked current notebook authority after all IO and preparation.
@MainActor final class LearnScopedExport: NSObject, UIDocumentPickerDelegate {
    static let maximum = 200 * 1024 * 1024
    static let chunkLimit = 192 * 1024
    struct Stage {
        let token: String
        let directory: URL
        let file: URL
        let size: Int
        let mime: String
        var offset: Int
        var prepared: Bool
        let deadline: Date
    }
    private var stage: Stage?
    private var activeDirectory: URL?
    private weak var controller: UIViewController?
    init(controller: UIViewController?) { self.controller = controller }
    static func validName(_ name: String, mime: String)->Bool {
        let ext=(name as NSString).pathExtension.lowercased()
        return !name.isEmpty && name.count<=160 && name==(name as NSString).lastPathComponent &&
        name.unicodeScalars.allSatisfy{!CharacterSet.controlCharacters.contains($0)} &&
        ((mime=="application/pdf"&&ext=="pdf")||(mime=="application/zip"&&["somnb","zip"].contains(ext)))
    }
    func invalidate() {
        if let stage { try? FileManager.default.removeItem(at:stage.directory) }
        stage=nil
    }
    private func current(_ token:String)throws->Stage {
        guard let stage,stage.token==token,stage.deadline>Date() else{throw CocoaError(.fileReadNoSuchFile)}
        return stage
    }
    func start(name:String,mime:String,size:Int)throws->String {
        guard Self.validName(name,mime:mime),size>0,size<=Self.maximum,activeDirectory==nil else{throw CocoaError(.fileWriteInvalidFileName)}
        invalidate()
        let token=UUID().uuidString
        let directory=FileManager.default.temporaryDirectory.appendingPathComponent("learn-scoped-export-"+token,isDirectory:true)
        try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication])
        let file=directory.appendingPathComponent(name)
        guard FileManager.default.createFile(atPath:file.path,contents:nil,attributes:[.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication]) else{try? FileManager.default.removeItem(at:directory);throw CocoaError(.fileWriteUnknown)}
        stage=Stage(token:token,directory:directory,file:file,size:size,mime:mime,offset:0,prepared:false,deadline:Date().addingTimeInterval(300))
        DispatchQueue.main.asyncAfter(deadline:.now()+300){[weak self] in self?.discard(token:token)}
        return token
    }
    func append(token:String,offset:Int,data:Data)throws {
        var entry=try current(token)
        guard !entry.prepared,offset==entry.offset,data.count>0,data.count<=Self.chunkLimit,data.count<=entry.size-entry.offset else{throw CocoaError(.fileWriteUnknown)}
        let handle=try FileHandle(forWritingTo:entry.file);defer{try? handle.close()}
        try handle.seek(toOffset:UInt64(offset));try handle.write(contentsOf:data)
        entry.offset+=data.count;stage=entry
    }
    func prepare(token:String)throws {
        var entry=try current(token)
        guard entry.offset==entry.size,!entry.prepared else{throw CocoaError(.fileReadCorruptFile)}
        let handle=try FileHandle(forReadingFrom:entry.file);defer{try? handle.close()}
        let magic=entry.mime=="application/pdf" ? Data("%PDF-".utf8):Data([0x50,0x4b,0x03,0x04])
        guard try handle.read(upToCount:magic.count)==magic else{throw CocoaError(.fileReadCorruptFile)}
        entry.prepared=true;stage=entry
    }
    func discard(token:String) { if stage?.token==token { invalidate() } }
    func present(token:String,share:Bool)throws {
        let entry=try current(token)
        guard entry.prepared,let controller,controller.presentedViewController==nil,
              UIApplication.shared.applicationState == .active,activeDirectory==nil else{throw CocoaError(.fileWriteUnknown)}
        stage=nil;activeDirectory=entry.directory
        if share {
            let activity=UIActivityViewController(activityItems:[entry.file],applicationActivities:nil)
            activity.popoverPresentationController?.sourceView=controller.view
            activity.popoverPresentationController?.sourceRect=CGRect(x:controller.view.bounds.midX,y:controller.view.bounds.midY,width:1,height:1)
            activity.completionWithItemsHandler={[weak self] _,_,_,_ in DispatchQueue.main.async{self?.finish()} }
            controller.present(activity,animated:true)
        } else {
            let picker=UIDocumentPickerViewController(forExporting:[entry.file],asCopy:true)
            picker.delegate=self
            controller.present(picker,animated:true)
        }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish() }
    func documentPicker(_ controller:UIDocumentPickerViewController,didPickDocumentsAt urls:[URL]) { finish() }
    private func finish() {
        if let activeDirectory { try? FileManager.default.removeItem(at:activeDirectory) }
        activeDirectory=nil
    }
}
