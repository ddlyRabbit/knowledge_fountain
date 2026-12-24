import UIKit
import WebKit

@MainActor
final class LearnDownloadCoordinator: NSObject, WKDownloadDelegate {
    private weak var controller: UIViewController?
    private var files: [ObjectIdentifier: URL] = [:]
    init(controller: UIViewController) { self.controller = controller }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        // Only bounded PDF/ZIP/image exports from the trusted Learn surface.
        let raw = (suggestedFilename as NSString).lastPathComponent.replacingOccurrences(of:"[^\\p{L}\\p{N}._ -]",with:"_",options:.regularExpression).trimmingCharacters(in:.whitespacesAndNewlines)
        let allowed = ["pdf","zip","somnb","png","jpeg","jpg","json"]
        let ext = (raw as NSString).pathExtension.lowercased()
        guard allowed.contains(ext), !raw.isEmpty,raw.count <= 160, response.expectedContentLength <= 200*1024*1024 else {
            completionHandler(nil); return
        }
        do {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("learn-export-"+UUID().uuidString, isDirectory:true)
            try FileManager.default.createDirectory(at:dir, withIntermediateDirectories:true)
            let dest = dir.appendingPathComponent(raw)
            files[ObjectIdentifier(download)] = dest
            completionHandler(dest)
        } catch { completionHandler(nil) }
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let url=files.removeValue(forKey:ObjectIdentifier(download)) else{return}
        let dir=url.deletingLastPathComponent()
        let actual=(try? FileManager.default.attributesOfItem(atPath:url.path)[.size] as? NSNumber)?.int64Value ?? -1
        guard let controller,controller.presentedViewController==nil,actual>0,actual<=200*1024*1024 else {
            try? FileManager.default.removeItem(at:dir);return
        }
        let ext=url.pathExtension.lowercased()
        if ["pdf","zip","somnb"].contains(ext){
            guard let handle=try? FileHandle(forReadingFrom:url) else{try? FileManager.default.removeItem(at:dir);return}
            let magic=try? handle.read(upToCount:ext=="pdf" ? 5 : 4);try? handle.close()
            guard magic==(ext=="pdf" ? Data("%PDF-".utf8) : Data([0x50,0x4b,0x03,0x04])) else{try? FileManager.default.removeItem(at:dir);return}
        }
        // Native activity sheet offers email/WhatsApp if installed, AirDrop,
        // Save to Files (including available Drive providers), and Cancel.
        let activity=UIActivityViewController(activityItems:[url],applicationActivities:nil)
        activity.popoverPresentationController?.sourceView=controller.view
        activity.popoverPresentationController?.sourceRect=CGRect(x:controller.view.bounds.midX,y:controller.view.bounds.midY,width:1,height:1)
        activity.completionWithItemsHandler={_,_,_,_ in try? FileManager.default.removeItem(at:url.deletingLastPathComponent()) }
        controller.present(activity,animated:true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file=files.removeValue(forKey:ObjectIdentifier(download)) { try? FileManager.default.removeItem(at:file.deletingLastPathComponent()) }
    }
}
