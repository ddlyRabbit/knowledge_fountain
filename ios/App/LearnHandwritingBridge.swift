import Foundation
import WebKit
import Vision
import ImageIO

/// The native recognizer receives only the user's isolated ink crop, never a
/// PDF page, source URL, account identifier or raw Drive data. It performs no
/// network requests. The shared editor decides whether confidence is adequate.
@MainActor
final class LearnHandwritingBridge: NSObject, WKScriptMessageHandlerWithReply {
    private let policy:LearnWebPolicy
    private var epoch=0
    private var running=false
    private var accepting=false
    private let queue=DispatchQueue(label:"co.societyofmind.learn.ios.vision",qos:.userInitiated)
    init(policy:LearnWebPolicy){self.policy=policy}
    func install(in content:WKUserContentController){
        content.addScriptMessageHandler(self,contentWorld:.page,name:"learnHandwriting")
        let script="""
        (()=>{if(window.top!==window)return;const h=window.webkit?.messageHandlers?.learnHandwriting;if(!h)return;
        if(location.origin!=='https://learn.societyofmind.co'&&!(location.protocol==='http:'&&location.hostname==='localhost'))return;
        Object.defineProperty(window,'learnIOSHandwritingBridge',{value:Object.freeze({
          status:(options={})=>h.postMessage({method:'status',language:options.language||'en-US'}),
          recognizeImage:options=>h.postMessage({method:'recognizeImage',language:options.language||'en-US',png:options.png})
        }),writable:false,configurable:false});})();
        """
        content.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    }
    func navigationDidStart(){epoch+=1;running=false;accepting=false}
    func navigationDidCommit(){accepting=true}
    func navigationDidFail(){accepting=true}
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,
                               replyHandler:@escaping(Any?,String?)->Void){
        guard accepting,message.name=="learnHandwriting",policy.trustedFrame(message.frameInfo),
              let body=message.body as? [String:Any],let method=body["method"] as? String,
              let requested=body["language"] as? String,requested.count<24 else{
            replyHandler(nil,"Handwriting request rejected");return
        }
        let language=requested=="en"||requested=="en-IN" ? "en-US" : requested
        let supported=(try? VNRecognizeTextRequest.supportedRecognitionLanguages(for:.accurate,revision:VNRecognizeTextRequestRevision3)) ?? []
        let available=supported.contains(language)
        if method=="status"{
            replyHandler(["available":available,"ready":available,"requiresDownload":false,"engine":"ios-vision"],nil);return
        }
        guard method=="recognizeImage",available,!running,
              let encoded=body["png"] as? String,encoded.utf8.count<=4*1024*1024,
              let bytes=Data(base64Encoded:encoded),bytes.prefix(8)==Data([137,80,78,71,13,10,26,10]),
              let source=CGImageSourceCreateWithData(bytes as CFData,nil),
              let properties=CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [CFString:Any],
              let width=properties[kCGImagePropertyPixelWidth] as? Int,
              let height=properties[kCGImagePropertyPixelHeight] as? Int,
              (1...1600).contains(width),(1...1600).contains(height) else{
            replyHandler(nil,"Invalid or unavailable handwriting image");return
        }
        running=true;let requestEpoch=epoch
        queue.async{[weak self] in
            let request=VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages=[language]
            request.usesLanguageCorrection=false
            request.revision=VNRecognizeTextRequestRevision3
            do {
                try VNImageRequestHandler(data:bytes,options:[:]).perform([request])
                let observations=(request.results ?? []).sorted{$0.boundingBox.minX<$1.boundingBox.minX}
                let recognized=observations.compactMap{$0.topCandidates(1).first}
                let rows=observations.map{$0.boundingBox.midY}
                let singleRow=(rows.max() ?? 0)-(rows.min() ?? 0)<=0.28
                let text=recognized.map(\.string).joined(separator:" ").trimmingCharacters(in:.whitespacesAndNewlines)
                let confidence=Double(recognized.map(\.confidence).min() ?? 0)
                let result:[String:Any]=singleRow && !text.isEmpty && text.count<=300 &&
                    recognized.count==observations.count && confidence.isFinite ?
                    ["candidates":[text],"confidence":max(0,min(1,confidence))] : ["candidates":[],"confidence":0]
                DispatchQueue.main.async{
                    guard let self,self.epoch==requestEpoch else{replyHandler(nil,"Page changed during recognition");return}
                    self.running=false;replyHandler(result,nil)
                }
            }catch{
                DispatchQueue.main.async{
                    guard let self,self.epoch==requestEpoch else{replyHandler(nil,"Page changed during recognition");return}
                    self.running=false;replyHandler(nil,"On-device handwriting recognition could not complete")
                }
            }
        }
    }
}
