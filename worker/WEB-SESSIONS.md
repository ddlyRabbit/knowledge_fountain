# Canonical Learn browser sessions

The cookie route is **disabled by default**. No new production secrets are
needed. Public GitHub Pages, installed Android (including background sync),
and other legacy clients still speak the existing bearer API. The canonical
Learn browser client uses a different endpoint when enabled. The new
`web_sessions` table is created additively; it does not modify native sessions
or progress records.

## Rollout and rollback

1. Deploy browser-bound GitHub OAuth state protection first. Do not activate
   this change before that protection and the native App Link are verified.
2. Deploy Worker and web assets while `LEARN_WEB_COOKIE` is unset. Verify the
   new course asset versions reach the canonical Learn site and both existing
   web and Android logins still work. Enable only after checking CDN caches.
3. Test on an isolated/staged deployment using its own exact allowed origins
   and fixtures, not the live D1. In production set Worker variable
   `LEARN_WEB_COOKIE=1` when ready. Check the canonical homepage and course
   startup, GitHub redirect, remembered login on reload, logout, a normal
   progress edit, PDF list, and refresh in a second tab. Repeat on desktop and
   mobile; verify that Android still signs in and synchronizes as before.
4. Confirm localStorage for the canonical web account retains only metadata,
   never the new session secret. The API sets a host-only Secure, HttpOnly,
   SameSite=Lax cookie; only exact Learn Origin requests receive credentials
   support. Course API requests must also identify their expected account; an
   account switch in another tab cannot make a stale request operate on its
   data. Account metadata is used for namespaces, not as authentication.
5. Already loaded or stale cached clients may retain or continue using legacy
   credentials until refreshed. Do not block legacy requests solely by
   `Origin`: the Android WebView deliberately uses the same origin. The new
   browser revokes a migrated bearer and does not store the replacement.
6. If required, roll back the flag and Worker/web assets together; existing
   migrated browser sessions will stop working and those visitors must sign
   in again. Progress and PDFs remain in their original account namespaces;
   never clear localStorage/IndexedDB to recover from rollback. Prefer fixing
   forward if cookie sessions have already been issued.
