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
        let raw = (suggestedFilename as NSString).lastPathComponent
        let allowed = ["pdf","zip","png","jpeg","jpg","json"]
        let ext = (raw as NSString).pathExtension.lowercased()
        guard allowed.contains(ext), raw.count <= 160, response.expectedContentLength <= 200*1024*1024 else {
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
        guard let url=files.removeValue(forKey:ObjectIdentifier(download)), let controller else { return }
        let actual=(try? FileManager.default.attributesOfItem(atPath:url.path)[.size] as? NSNumber)?.int64Value ?? -1
        guard actual>=0, actual<=200*1024*1024 else {try? FileManager.default.removeItem(at:url.deletingLastPathComponent());return}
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
