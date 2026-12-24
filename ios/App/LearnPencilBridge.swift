import UIKit
import UIKit.UIGestureRecognizerSubclass
import WebKit

struct PencilRegion: Codable, Equatable {
    let id: String
    let epoch: Int
    let left: Double, top: Double, width: Double, height: Double
    let clipLeft: Double, clipTop: Double, clipWidth: Double, clipHeight: Double
    var isValid: Bool {
        let values = [left, top, width, height, clipLeft, clipTop, clipWidth, clipHeight]
        return id.range(of:#"^[A-Za-z0-9_-]{1,80}$"#,options:.regularExpression) != nil &&
            epoch > 0 && values.allSatisfy { $0.isFinite && abs($0) <= 1_000_000 } &&
            width > 0 && height > 0 && clipWidth > 0 && clipHeight > 0 &&
            clipLeft >= left-1 && clipTop >= top-1 &&
            clipLeft+clipWidth <= left+width+1 && clipTop+clipHeight <= top+height+1
    }
    func contains(_ point: CGPoint) -> Bool {
        CGRect(x:clipLeft,y:clipTop,width:clipWidth,height:clipHeight).contains(point)
    }
    func normalized(_ point: CGPoint) -> CGPoint {
        CGPoint(x:max(0,min(1,(point.x-left)/width)),y:max(0,min(1,(point.y-top)/height)))
    }
}
struct PencilRegionUpdate: Codable {
    let kind: String
    let token: String
    let generation: Int
    let width: Double
    let height: Double
    let regions: [PencilRegion]
    var isValid: Bool {
        kind == "regions" && UUID(uuidString:token) != nil && generation > 0 && width.isFinite && height.isFinite &&
        (1...10000).contains(width) && (1...10000).contains(height) &&
        regions.count <= 64 && Set(regions.map(\.id)).count == regions.count && regions.allSatisfy { $0.isValid && $0.clipLeft >= -1 && $0.clipTop >= -1 && $0.clipLeft+$0.clipWidth <= width+1 && $0.clipTop+$0.clipHeight <= height+1 }
    }
}

@MainActor
final class LearnPencilBridge: NSObject, WKScriptMessageHandlerWithReply, UIGestureRecognizerDelegate {
    private let policy: LearnWebPolicy
    private weak var webView: WKWebView?
    private var capture: NativePencilCapture?
    private var generation = 0
    private var accepting=false
    private var token:String?
    init(policy: LearnWebPolicy) { self.policy=policy }
    func install(in content: WKUserContentController) {
        content.addScriptMessageHandler(self, contentWorld:.page, name:"learnPencil")
        if let url=Bundle.main.url(forResource:"native-pencil",withExtension:"js"),
           let source=try? String(contentsOf:url,encoding:.utf8) {
            content.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
    }
    func attach(webView: WKWebView) {
        self.webView=webView
        let recognizer=NativePencilCapture(target:nil,action:nil)
        recognizer.delegate=self
        recognizer.allowedTouchTypes=[NSNumber(value:UITouch.TouchType.pencil.rawValue)]
        recognizer.cancelsTouchesInView=true
        recognizer.delaysTouchesBegan=false
        recognizer.delaysTouchesEnded=false
        recognizer.output={ [weak self] batch in self?.emit(batch) }
        webView.addGestureRecognizer(recognizer)
        capture=recognizer
    }
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard accepting,message.name=="learnPencil", policy.trustedFrame(message.frameInfo),
              let webView, policy.isTrustedURL(webView.url),
              let data=try? JSONSerialization.data(withJSONObject:message.body),data.count<128_000,
              let update=try? JSONDecoder().decode(PencilRegionUpdate.self,from:data),update.isValid,
              update.token==token,update.generation>generation else { replyHandler(nil,"Native Pencil registration rejected"); return }
        generation=update.generation
        capture?.setRegions(update.regions,viewport:CGSize(width:update.width,height:update.height))
        replyHandler(["ok":true,"generation":generation],nil)
    }
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool { true }
    private func emit(_ batch: [String:Any]) {
        guard let webView,let token,policy.isTrustedURL(webView.url) else { return }
        var scoped=batch;scoped["token"]=token
        // callAsyncJavaScript passes data as arguments rather than interpolating
        // native samples into JavaScript source.
        webView.callAsyncJavaScript("window.learnPencilHost?.receive(batch); return true",
                                    arguments:["batch":scoped],in:nil,in:.page) { _ in }
    }
    func cancel() { capture?.cancelActive() }
    func cancelAndClear() { capture?.cancelActive();accepting=false;token=nil;capture?.setRegions([],viewport:.zero);generation=0 }
    private func activate(){
        guard let webView,let token,policy.isTrustedURL(webView.url)else{return}
        webView.callAsyncJavaScript("window.learnPencilHost?.activate(token); return true",arguments:["token":token],in:nil,in:.page){_ in}
    }
    func navigationDidCommit(){accepting=true;token=UUID().uuidString;generation=0;activate()}
    func navigationDidFinish(){activate()}
    func navigationDidFail(){navigationDidCommit()}
}

@MainActor
final class NativePencilCapture: UIGestureRecognizer {
    var output: (([String:Any])->Void)?
    private var regions: [PencilRegion]=[]
    private var viewport: CGSize = .zero
    private var active: PencilRegion?
    private weak var tracked: UITouch?
    private var pointerId = -1000
    private var lastTime: TimeInterval = -1
    func setRegions(_ next:[PencilRegion],viewport size:CGSize) {
        if let active, !next.contains(active) || size != viewport { cancelActive() }
        regions=next;viewport=size
    }
    private func point(_ touch:UITouch) -> CGPoint? {
        guard let view,view.bounds.width>0,view.bounds.height>0,viewport.width>0,viewport.height>0 else{return nil}
        let p=touch.location(in:view)
        return CGPoint(x:p.x*viewport.width/view.bounds.width,y:p.y*viewport.height/view.bounds.height)
    }
    private func sample(_ touch:UITouch,region:PencilRegion) -> [String:Any]? {
        guard let p=point(touch),let view else{return nil}
        let n=region.normalized(p)
        let time=touch.timestamp*1000
        guard time.isFinite,time>=lastTime else{return nil}
        lastTime=time
        let force = touch.maximumPossibleForce>0 ? Double(touch.force/touch.maximumPossibleForce) : 0.5
        return ["x":n.x,"y":n.y,"pressure":max(0,min(1,force)),"time":time,
                "altitude":Double(touch.altitudeAngle),"azimuth":Double(touch.azimuthAngle(in:view))]
    }
    private func send(_ phase:String,_ touches:[UITouch]=[]) {
        guard let region=active else{return}
        let samples=touches.prefix(256).compactMap { sample($0,region:region) }
        output?(["phase":phase,"regionId":region.id,"epoch":region.epoch,"pointerId":pointerId,"samples":samples])
    }
    override func touchesBegan(_ touches:Set<UITouch>,with event:UIEvent) {
        guard active==nil,let touch=touches.first(where:{$0.type == .pencil}),let p=point(touch),
              let region=regions.reversed().first(where:{$0.contains(p)}) else {state = .failed;return}
        pointerId = pointerId <= -1_000_000 ? -1000 : pointerId-1
        active=region;tracked=touch;lastTime = -1
        state = .began
        send("begin",[touch])
    }
    override func touchesMoved(_ touches:Set<UITouch>,with event:UIEvent) {
        guard let tracked,touches.contains(tracked),active != nil else{return}
        state = .changed
        send("move",event.coalescedTouches(for:tracked) ?? [tracked])
    }
    override func touchesEnded(_ touches:Set<UITouch>,with event:UIEvent) {
        guard let tracked,touches.contains(tracked),active != nil else{return}
        send("end",event.coalescedTouches(for:tracked) ?? [tracked])
        active=nil;self.tracked=nil;state = .ended
    }
    override func touchesCancelled(_ touches:Set<UITouch>,with event:UIEvent) { cancelActive() }
    func cancelActive() {
        guard active != nil else{return}
        send("cancel");active=nil;tracked=nil
        if state == .began || state == .changed { state = .cancelled }
    }
    override func reset() { active=nil;tracked=nil;lastTime = -1;super.reset() }
}
