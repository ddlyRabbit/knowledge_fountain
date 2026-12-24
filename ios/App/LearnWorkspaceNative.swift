import UIKit
import WebKit
import LocalAuthentication


// Native device credentials are requested only from explicit UI.
// No biometric information or passcodes leave this device.
@MainActor
final class WorkspaceDeviceTools: NSObject {
    private var authentication: LAContext?
    private var authReply: (([String:Any])->Void)?
    static func validScope(challenge:String,doc:String,owner:String)->Bool{
        challenge.range(of:"^[A-Za-z0-9_-]{16,128}$",options:.regularExpression) != nil &&
        !doc.isEmpty&&doc.count<=180 && !owner.isEmpty&&owner.count<=240 &&
        doc.unicodeScalars.allSatisfy{!CharacterSet.controlCharacters.contains($0)} &&
        owner.unicodeScalars.allSatisfy{!CharacterSet.controlCharacters.contains($0)}
    }
    func authenticate(challenge:String,doc:String,owner:String,reply:@escaping ([String:Any])->Void){
        guard Self.validScope(challenge:challenge,doc:doc,owner:owner) else{reply(["error":"Invalid notebook unlock request"]);return}
        guard authReply==nil else{reply(["error":"Another device prompt is open"]);return}
        let context=LAContext();context.localizedCancelTitle="Cancel"
        var error:NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication,error:&error) else{reply(["unavailable":true]);return}
        authentication=context;authReply=reply
        context.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:"Verify on this device to unlock your notebook"){[weak self] success,error in
            DispatchQueue.main.async{
                guard let self,self.authentication===context,let callback=self.authReply else{return}
                self.authentication=nil;self.authReply=nil;context.invalidate()
                if success{
                    callback(["verified":true,"challenge":challenge,"docId":doc,"owner":owner,"expiresAt":Int64(Date().timeIntervalSince1970*1000)+60000])
                }else{
                    let code=(error as? LAError)?.code
                    callback(["verified":false,"cancelled":code == .userCancel || code == .systemCancel || code == .appCancel])
                }
            }
        }
    }
    func invalidate(){let reply=authReply;authReply=nil;authentication?.invalidate();authentication=nil;reply?(["verified":false,"cancelled":true])}
}

@MainActor final class NativeQuickNoteQueue {
    static let shared=NativeQuickNoteQueue()
    static let event=Notification.Name("SoMNativeQuickNoteRequested")
    private var pending:String?
    @discardableResult func receive(_ item:UIApplicationShortcutItem)->Bool{
        guard item.type=="co.societyofmind.learn.ios.quick-note" else{return false}
        pending=UUID().uuidString;NotificationCenter.default.post(name:Self.event,object:nil);return true
    }
    func take()->String?{let id=pending;pending=nil;return id}
}

@MainActor
final class LearnWorkspaceNative:NSObject,WKScriptMessageHandlerWithReply {
    private let policy:LearnWebPolicy
    private let tools=WorkspaceDeviceTools()
    private let exports:LearnScopedExport
    private weak var webView:WKWebView?
    private var epoch=0,accepting=false
    private var observer:NSObjectProtocol?
    init(policy:LearnWebPolicy,controller:UIViewController?=nil){
        self.policy=policy;self.exports=LearnScopedExport(controller:controller);super.init()
        observer=NotificationCenter.default.addObserver(forName:NativeQuickNoteQueue.event,object:nil,queue:.main){[weak self] _ in
            Task{@MainActor [weak self] in
                guard let self,let webView=self.webView,self.policy.isTrustedURL(webView.url) else{return}
                webView.evaluateJavaScript("window.dispatchEvent(new Event('som-quick-note-requested'))",completionHandler:nil)
            }
        }
    }
    deinit{if let observer{NotificationCenter.default.removeObserver(observer)}}
    func install(in content:WKUserContentController){
        content.addScriptMessageHandler(self,contentWorld:.page,name:"learnWorkspace")
        if let url=Bundle.main.url(forResource:"native-workspace",withExtension:"js"),let script=try? String(contentsOf:url,encoding:.utf8){
            content.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
    }
    func attach(webView:WKWebView){self.webView=webView}
    func navigationDidStart(){accepting=false;epoch+=1;tools.invalidate();exports.invalidate()}
    func navigationDidCommit(){accepting=true}
    func navigationDidFail(){accepting=true}
    func background(){tools.invalidate();exports.invalidate()}
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
        guard accepting,message.name=="learnWorkspace",policy.trustedFrame(message.frameInfo),let webView,policy.isTrustedURL(webView.url),
              let request=message.body as? [String:Any],let method=request["method"] as? String,
              let bytes=try? JSONSerialization.data(withJSONObject:request),bytes.count<=(method=="exportChunk" ? 270000 : 4096) else{replyHandler(nil,"Native workspace unavailable");return}
        let current=epoch
        let respond:([String:Any])->Void={[weak self] value in
            guard let self,self.accepting,self.epoch==current,self.policy.isTrustedURL(self.webView?.url) else{replyHandler(nil,"Device action expired");return}
            if let error=value["error"] as? String{replyHandler(nil,error)}else{replyHandler(value,nil)}
        }
        if method=="probe"{respond(["ready":true]);return}
        if method.hasPrefix("export") {
            do {
                if method=="exportStart" {
                    guard let name=request["name"] as? String,let mime=request["mime"] as? String,let size=request["size"] as? Int else{throw CocoaError(.fileWriteUnknown)}
                    respond(["token":try exports.start(name:name,mime:mime,size:size)])
                } else {
                    guard let token=request["token"] as? String,token.count<=64 else{throw CocoaError(.fileWriteUnknown)}
                    switch method {
                    case "exportChunk":
                        guard let offset=request["offset"] as? Int,let b64=request["base64"] as? String,let bytes=Data(base64Encoded:b64) else{throw CocoaError(.fileWriteUnknown)}
                        try exports.append(token:token,offset:offset,data:bytes);respond(["ok":true])
                    case "exportPrepare":try exports.prepare(token:token);respond(["prepared":true])
                    case "exportDiscard":exports.discard(token:token);respond(["ok":true])
                    case "exportPresent":
                        guard policy.fixtureOrigin==nil,let share=request["share"] as? Bool else{throw CocoaError(.fileWriteUnknown)}
                        try exports.present(token:token,share:share);respond(["presented":true])
                    default:throw CocoaError(.fileWriteUnknown)
                    }
                }
            } catch { respond(["error":"Private export could not be completed"]) }
            return
        }
        // DEBUG localhost test harness cannot prompt for real device credentials
        // or scan user material. It can verify bridge isolation and fail-closed.
        if policy.fixtureOrigin != nil{respond(["unavailable":true]);return}
        switch method{
        case "quickNote":
            respond(NativeQuickNoteQueue.shared.take().map{["requestId":$0]} ?? [:])
        case "authenticate":
            guard let challenge=request["challenge"] as? String,let doc=request["docId"] as? String,let owner=request["owner"] as? String else{respond(["error":"Invalid unlock request"]);return}
            tools.authenticate(challenge:challenge,doc:doc,owner:owner,reply:respond)
        default:replyHandler(nil,"Unknown workspace operation")
        }
    }
}
