# cpp-refresh-api

Cloudflare Worker behind the site's GitHub sign-in, progress sync and private book storage.

- Sign-in: GitHub OAuth (no scopes). The GitHub token is used once to learn who you are and is not kept.
- Progress, notes, dates and book page numbers: one JSON record per user in D1.
- Book PDFs: private objects in a Backblaze B2 bucket at `users/<github id>/<book>.pdf`, served only to their owner.

Deployed by Cloudflare Workers Builds from this folder. Settings it expects in the dashboard:

- Variable `GITHUB_CLIENT_ID`
- Secrets `GITHUB_CLIENT_SECRET`, `B2_KEY_ID`, `B2_APP_KEY`

Tables are created on first use, so there is no migration step.

## Learn browser security headers

Public Learn responses add HSTS (one year, host only), an origin-only referrer
on cross-site requests, and a MIME sniffing guard. HTML adds an enforced
same-origin framing rule. The broader candidate CSP is **report-only**:
check the console on the home page, along with signed-in progress, hosted
Read, PDF.js (including a local PDF) and embedded Watch before tightening it.
Run the check on phone-width web and the Android app; do not remove the
YouTube referrer or turn the entire policy on just to remove console reports.
The API responses and native session credentials are unchanged by these
public-site headers.

### Pull-request previews

Workers Builds runs `npx wrangler preview` for non-production branches.
Its `DB` binding uses the empty `cpp-refresh-preview` database, separate
from production. Previews render the public Learn surface from an allowlisted asset bundle built from the exact
branch commit. The assets are not bundled on production `main` builds. Keep preview secrets empty: sign-in, account sync, uploads,
and scheduled maintenance are disabled there. Test those features with
the project's isolated fixtures or a deliberately separate staging setup.
Use the preview URL in the PR to review layout, lessons and catalog before
merging Worker changes. Production deploys still come only from `main`.

## Optional owner sign-up emails

Learn can make one best-effort email delivery attempt when a successful GitHub
OAuth callback creates a new account. It does not email on returning logins,
backfill existing users, or include their numeric account ID, token, avatar,
email address or course data. The message contains only a validated GitHub
username (omitted if malformed) and registration time. A registration and its
login code are committed first; the email
runs in the background and a failure never blocks sign-in. Failures log a
short generic warning; returning logins do not retry or duplicate the alert.

The feature is off by default and needs no data migration or app update.
To enable it, first onboard a sending domain in Cloudflare Email Sending and
verify the owner’s destination address in the same Cloudflare account. Cloudflare
Workers Free supports sending to verified destinations only; these sends are free.
Outbound sending does not require enabling inbound Email Routing.

The **production-only** Worker configuration uses the dedicated sending address
`learn@notify.societyofmind.co`. Keep the binding out of previews:

```toml
[[send_email]]
name = "SIGNUP_EMAIL"
allowed_sender_addresses = ["learn@notify.societyofmind.co"]
```

In production Worker settings set `LEARN_SIGNUP_EMAIL_FROM` to `learn@notify.societyofmind.co`
and `LEARN_SIGNUP_EMAIL_TO` to the owner's verified address as private variables
or Worker secrets. Do not commit the actual addresses. Restrict the binding to
the configured sender and recipient if available in the deployment settings.
Finally set `LEARN_SIGNUP_EMAIL_ENABLED` to `1`. Missing or incomplete config
has no effect on authentication. Leave these settings out of previews; remove
or set the opt-in flag to `0` to stop future notifications immediately.

See [Cloudflare's Email Sending setup](https://developers.cloudflare.com/email-service/get-started/send-emails/)
and [send binding settings](https://developers.cloudflare.com/email-service/configuration/send-bindings/).
Test real delivery using a new, authorized account only after enabling sending;
existing accounts intentionally do not generate an alert when they log in again.

### Standalone Notebooks cross-link

The Learn homepage can show **Society of Mind | Notebooks** alongside the existing Blog link when the public Worker variable `SOM_NOTEBOOKS_WEB_URL` is set to an operator-verified HTTPS standalone Notebooks page on the Society of Mind domain (no credentials, custom port, query or fragment). Leave it unset until a live deployment has been verified; preview and internal course pages do not display it. The current standalone address is not assumed. No secret or OAuth credential belongs in this variable.

The browser **Install app** control on the public home page uses the feature-detected browser installer, retained install prompt or click-to-show browser instructions; the existing Learn PWA manifest and service worker are retained. Embedded Notebooks never inherits the standalone shell installer. Test in localhost Chromium with `node tests/web-pwa-install-controls.cjs` from the root (Playwright available). A synthetic prompt success is not physical OS install verification.
