# Learn sign-in hardening

The GitHub state and a separate browser nonce now expire after 15 minutes. The nonce is in a host-only, secure, HTTP-only Lax cookie so the OAuth GET redirect can return to the originating browser. Each attempt has its own cookie to avoid invalidating an unrelated open sign-in tab. The Worker stores a digest of the state and nonce in the existing D1 table and consumes the row atomically. No database migration is required. On rollout, a login started before the deployment must be restarted; established sessions are unchanged.

Run the mock-provider workflow locally with Node 24:

```sh
node worker/tests/oauth-attempt.mjs
node worker/tests/progress-cas.mjs
```

Before production rollout, use a preview configured with its own OAuth credentials, or a dedicated test account for a normal sign-in after release. Check the Learn homepage, C++ course, cancellation/retry, and Android handoff from the system browser, followed by progress sync. Verify web and Android do not lose existing study data. The automated tests cover the current HTTPS return URLs, including the Android nonce and fragment, but do not use the real OAuth provider or device intent handler.

## Follow-up: web session storage

This change does not convert the Learn browser's existing bearer session to cookies. To do that safely:

1. Adopt a same-origin web session endpoint with a host-only secure HTTP-only cookie. Return user metadata only, not a bearer token, to the browser. Apply an exact Origin check and CSRF defenses to cookie-authenticated writes.
2. Carry a purpose marker on single-use sign-in handoffs so Android retains its bearer contract for queued native sync, while the browser exchanges its handoff only for a cookie. Keep the GitHub Pages fallback in scope when determining where the web session can be supported.
3. Move progress and PDF browser traffic to the web endpoint before removing the previous web token from local storage. Verify import and sync with guest, signed-in, and existing Android installations before deleting that compatibility path. Rotate or revoke old web tokens during the migration without invalidating Android tokens.
