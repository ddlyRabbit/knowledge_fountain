# Google Learn sign-in cutover and temporary native compatibility

Normal Learn sign-in becomes Google once `LEARN_GOOGLE_AUTH=1` is enabled on the
Worker. For a web-first release, leave the flag unchanged until the actual Google client, secret, browser cookie setting and registered exact callback are configured and verified.
The flag defaults to the historical GitHub flow for compatibility during staging;
turning it off is an operator rollback, not a second visible sign-in option in
Google mode. Existing signed Android previews can temporarily use the original exact
/c++/android-return.html?state=<32 hex> browser-bound GitHub attempt and dedicated
legacy one-time code exchange (only when existing GitHub configuration remains).
No generic web GitHub redemption is available in Google mode. Disable the
compatibility path with LEARN_ANDROID_LEGACY_COMPAT=0 once native users update. This is an additive migration: old users, progress, notes, PDFs and
other records are not deleted, and accounts are never linked by email.

## Switching it on

1. Google Cloud console, the existing **Web application** client: add the redirect
   URI `https://api.societyofmind.co/google/callback` and copy the client secret.
   Keep the consent screen published; in Testing mode Google ends access after 7 days.
2. Cloudflare, Worker `cpp-refresh-api`, Settings, Variables and secrets: add secret
   `LEARN_GOOGLE_CLIENT_SECRET`, then variable `LEARN_GOOGLE_AUTH` = `1`.
   `LEARN_GOOGLE_CLIENT_ID` is set in `wrangler.toml`.
3. Sign in on the web and on Android and open a notebook.

GitHub accounts are not carried over: a Google sign-in starts a new account, and
course access granted to a GitHub account must be granted again.

## Google Cloud OAuth project

Use **the same Google Cloud project** for Learn and Notebooks. Limited `drive.file`
access is to files the app/project created or users selected, not the whole Drive.
Do not assume a different project can retrieve the same files.

1. Enable Google Drive API. Configure the OAuth consent screen with the app name,
   authorized societyofmind.co domain, privacy notice and verified project details.
   If Google's testing mode is still active, add only intended test accounts;
   authorize production publishing separately after testing.
2. Reuse the existing **Web application OAuth client** used by Learn's browser GIS
   library (client ID in `drive-session.mjs`) in this project. Add exact Authorized
   JavaScript origin `https://learn.societyofmind.co` and exact Authorized redirect
   URI `https://api.societyofmind.co/google/callback`. No wildcard or native URI is
   registered on the web client. The requested scopes are `openid profile` and
   optionally `https://www.googleapis.com/auth/drive.file`; email is not needed.
3. Register one Android OAuth client for `co.societyofmind.learn` (Google Play; SHA-1
   from Play Console, App integrity, *App signing key*) and one for
   `co.societyofmind.learn.preview`, with the signing certificate SHA-1 of the direct APK (separate debug/test
   client if needed). The Android Google Identity SDK needs this for later Drive
   reauthorization; the initial identity login uses the registered web OAuth
   client in the user's system browser with native proof.
4. Register iOS OAuth client for `co.societyofmind.learn.ios`, with the matching
   reversed client-ID URL scheme and `GIDClientID` supplied in the project build
   configuration. Initial identity sign-in uses the same proof-bound web client
   through `ASWebAuthenticationSession`; the native iOS SDK handles later Drive
   reauthorization. Verify the app-bound WKWebView and actual callback on device.
   Apple App Store identity/account-deletion review requirements may separately
   apply; Google-only is not a guarantee of store approval.

## Worker variables and secret

- Var `LEARN_GOOGLE_CLIENT_ID`: exact registered **web** client ID (same ID used by
  browser GIS).
- Secret `LEARN_GOOGLE_CLIENT_SECRET`: the web OAuth client secret, supplied as a
  Worker secret, never committed to source or provided to any app/frontend.
- Var `LEARN_WEB_COOKIE=1`: existing host-only HttpOnly browser session.
- Var `LEARN_IOS_AUTH=1`: enable the proof-bound iOS exchange for the iOS candidate.
- Var `LEARN_GOOGLE_AUTH=1`: enable only after the above are correctly registered,
  the new Google-capable APK and iOS candidate are tested, and deployment is ready.
- Leave existing operational signup-email variables/secrets unchanged. Google
  first registration notification includes time, not user's email or subject.

With the flag enabled but missing client ID or secret, sign-in fails closed (not
silently redirected to GitHub). `GET /auth-config` reports the provider and
availability but no secrets. Existing Android APKs that predate the proof-bound
Google exchange cannot complete a new sign-in after cutover. Publish the updated
APK and verify its download/update path first. Existing session storage remains
separate from the new Google identity mapping.

## Privacy and validation

The server uses browser-bound state, S256 PKCE, signed Google ID token verification
(issuer, audience, subject, expiry, nonce) and stable internal numeric UID mapping.
A learner may sign in without Drive; the sign-in asks for it so that notebooks
need no second Google step. A limited-scope signup access token is handed
once to the bound browser/native app; an AES-GCM encrypted D1 one-time record is
invalid after 120 seconds and deleted atomically on redemption (expired records
are purged on later auth/periodic cleanup). A refresh token is kept in
`google_drive_grants`, AES-GCM encrypted with a key derived from the client secret
and bound to the account and Google subject. It never leaves the Worker:
`POST /drive/token` returns short-lived `drive.file` access to the signed-in
account's own session. It is deleted when Google reports it revoked, when scopes
change, and with the account. Rotating the client secret makes stored tokens
unreadable, so learners sign in once more. Access tokens never appear in URLs, JS storage or logs. The app keeps
only limited-lived in-memory Drive access, plus local verified account/root
binding metadata. Reauthorization verifies the same Google OIDC subject and
Drive permission ID; a different account is rejected even if identities look
similar. Native SDKs may inherently return basic profile/email scopes, but the
app does not retain email. A project-wide OAuth grant is never revoked by local
study-workspace disconnect.

`node worker/tests/google-auth.mjs` tests real signed synthetic JWTs and local
transactional D1-like storage; `node --test tests/shared-drive-session.mjs` tests
single consent, account/root isolation and reload/reconnect. These tests do not
validate real Google registration or consent dashboards. Before cutover, test a
new user on web, signed Android and iOS: with Drive grant, without Drive, retry
same account, deliberately select wrong Google account, Colab and shared
Notebooks workspace across devices, sign-out, expiry, and old account rollback.
