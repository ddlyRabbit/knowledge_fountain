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
