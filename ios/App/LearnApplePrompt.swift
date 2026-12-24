import UIKit
import AuthenticationServices

/// One visible native Apple sheet. No name or email scope requested; identity
/// proof is exchanged only by native code at the canonical SoM API.
@MainActor
final class LearnApplePrompt:NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private let anchor:()->ASPresentationAnchor
    private var pending:CheckedContinuation<ASAuthorizationAppleIDCredential,Error>?
    private var controller:ASAuthorizationController?
    init(anchor:@escaping ()->ASPresentationAnchor){self.anchor=anchor}
    func presentationAnchor(for controller:ASAuthorizationController)->ASPresentationAnchor{anchor()}
    func request(nonce:String) async throws -> ASAuthorizationAppleIDCredential {
        guard pending==nil,LearnIOSAuthProof.valid(nonce,n:43) else{throw LearnIOSAuthProof.Failure.invalid}
        return try await withCheckedThrowingContinuation { continuation in
            let request=ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes=[];request.nonce=nonce
            let value=ASAuthorizationController(authorizationRequests:[request])
            controller=value;pending=continuation
            value.delegate=self;value.presentationContextProvider=self
            value.performRequests()
        }
    }
    func authorizationController(controller:ASAuthorizationController,didCompleteWithAuthorization authorization:ASAuthorization){
        guard self.controller===controller,let pending else{return}
        self.pending=nil;self.controller=nil
        if let credential=authorization.credential as? ASAuthorizationAppleIDCredential{pending.resume(returning:credential)}
        else{pending.resume(throwing:LearnIOSAuthProof.Failure.invalid)}
    }
    func authorizationController(controller:ASAuthorizationController,didCompleteWithError error:Error){
        guard self.controller===controller,let pending else{return}
        self.pending=nil;self.controller=nil;pending.resume(throwing:error)
    }
}
