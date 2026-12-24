# Society of Mind Learn for iPhone and iPad — candidate

This target uses the existing Learn HTTPS site in an app-bound persistent WKWebView.
Courses, progress, quizzes, PDF.js, page-wise ink and the shared notebook editor
remain the same server/Drive-backed architecture as Learn web. The app is **not**
a new content publication pipeline or a native copy of the course catalog.

## Build/test (macOS and Xcode 26)

```sh
brew install xcodegen
cd ios && xcodegen generate
xcodebuild -project Learn.xcodeproj -scheme Learn -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

The GitHub iOS candidate workflow compiles unsigned Release plus Debug tests,
runs an actual iOS 26 iPhone and iPad simulator, and uses a loopback-only
DEBUG candidate fixture serving the exact source assets (except environment
origin, synthetic authentication/Drive and no production fetch). The Release
plist does not permit localhost or cleartext traffic; no test argument can
enable the DEBUG fixture in Release. The simulator uses standard Xcode ad-hoc signing; actual Keychain behavior is
verified separately from UI tests. No production signing identity is used.

## Security and storage

Production main-frame navigation is limited to canonical Learn HTTPS routes.
External user-initiated links use Safari; existing sandboxed lesson/video
frames remain separate and cannot invoke native message handlers. Native
handlers validate the actual main-frame security origin and request scope.
Google sign-in uses ASWebAuthenticationSession, browser-bound state, a fresh
native nonce + PKCE-style verifier, a separate one-use iOS code table and an
HttpOnly API-host cookie. Legacy identities and progress remain isolated; no account records are removed or automatically linked.
The iOS Worker endpoint remains disabled until explicitly configured. Google
Drive uses the same project's limited drive.file grant, account/root binding
and the shared Notebooks journal. Replace the public client-ID placeholder
with the registered iOS OAuth client and reversed scheme before real testing.
No API secrets, live account tokens or private course manifests ship in this
repository. Native local sign-out does not revoke a shared Google grant.

The first-ever launch without a network shows a Retry view; after a successful
visit, the existing app-bound Learn service worker and account-specific cache
provide offline course/PDF/ink functionality subject to iOS storage retention.
No new course content is packaged. Access to protected courses remains a
server-side current-account check. Native PDF export uses the existing
standard annotated PDF bytes and the system share sheet.

## Pencil and handwriting

The native Pencil recognizer only accepts Apple Pencil touches in the current,
visible editor canvas regions acknowledged by the trusted top-level page.
UIKit coalesced points carry normalized geometry, pressure, native timestamps
and angles into the **existing** shared reader/editor paths, with per-region
epoch and page identity, stale-input cancellation and duplicate WebKit pen
suppression. Finger scrolling and gestures continue through WebKit; if native
registration is unavailable, the existing pointer implementation remains.
The browser fixture proves normalized v2 persistence, undo, page isolation,
stale registration rejection, ordinary pointer fallback and cleanup of regions.
Simulators cannot establish real Pencil latency, force or palm-rejection
quality; physical iPad/iPhone testing is still required.

Vision recognizes isolated bounded pen-text crops locally with actual
confidence, no network transmission; the shared automatic cleanup policy
decides what may be replaced. Native Vision quality on actual handwriting and
cross-device app integration must be validated before public release.
Trusted notebook voice recording prompts for microphone only when the user
chooses it; external origins and camera permission are denied.

## Release gates

This is a draft development target. Actual Xcode build/test results, native
authentication and Drive registrations, release signing/provisioning,
physical devices, real cross-app account sync, privacy/store review, and the
user-requested four-hour integrated test window must all be reported
separately. Do not describe simulator fixtures as real production OAuth,
device performance or App Store readiness.
