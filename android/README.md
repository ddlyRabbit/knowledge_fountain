# Society of Mind — Android preview

This Android build now shares the main branch with the web course. It packages the existing web course and keeps the Cloudflare website deployment independent. It targets Android 16, min SDK 33, with the existing preview package ID.

## Native reader
Live S Pen input uses Jetpack Ink. Completed strokes retain their page-relative contours, raw coordinates, elapsed times, pressure, tilt, orientation and brush parameters. Android and web fill those contours with the same winding rule. Screen density and antialiasing can affect edge pixels.

## Offline books

PDF files remain in account-scoped native storage. New ink stays separate. The reader stages edits in its local recovery journal and commits changes to IndexedDB after four idle seconds, on pause and on close. Editing does not change PDF generations or consume book upload bandwidth.

The shared layer uses account, course, book and the SHA-256 digest of the PDF bytes. Guests stay local. The authenticated Worker stores individual strokes and erasures in D1. Opening the document syncs pending offline changes. The foreground reader checks for edits on focus and every 30 seconds while idle. A different PDF in the same slot gets a different layer. Previously embedded test ink is not migrated.

Export PDF makes a copy with standard Ink annotations, using the saved outlines as appearance streams. The offline export module is pdf-lib 1.17.1 (vendor/pdf-lib.mjs, MIT license in vendor/pdf-lib-LICENSE.md). Viewers that regenerate appearances can substitute their own strokes.

## Study progress
The Android profile stores its pending study snapshot and uses three-way merging on foreground reconnect, including unchecks and deleted notes. A native background worker sends progress only when the backend advertises atomic conditional writes. Main retains the authoritative backend revision and its tests. Foreground progress sync remains compatible with older deployments; offline progress stays stored locally. PDF uploads do not need that server change.

## Verification
- Node regression suites: PDF ink serialization, three-way progress merge, exact conditional SQL.
- Android instrumentation: native shelf generation, account boundaries, upload rebasing, conflict retention, progress acknowledgments; reader smoke test on Android 16.
- The main workflow builds and signs preview APKs with the existing encrypted preview keys. The separate PR workflow checks development branches without signing secrets.
- Real Samsung S Pen, sign-in on physical hardware, storage limits, and live multi-device synchronization must still be verified on physical devices.

## Reading and downloads

Use the search box on Courses to find lessons, activities, Depth chapters and quiz questions in courses available to the current profile. Resume learning reopens the last course resource. A regular chapter link opens the mapped page. Resume uses the last stored position and zoom for that book. Embedded websites and videos control their own scroll and playback state.

Open Course downloads on the full plan to save an entire course, week or day. Hosted articles are stored locally and re-sanitized when opened. Download again to refresh them. External sites and videos require a connection. Private catalogs and PDFs still require online enrollment checks. Removal skips unsynced books and open ink journals. A PDF shared by several chapters occupies one slot.


## Google Play

The `release` build type is the Google Play app, `co.societyofmind.learn`. Direct APKs and test builds are `co.societyofmind.learn.preview`, so both can be installed side by side; they do not share offline data. The Play build has no self-updater and no handwriting recognizer. `.github/workflows/android-play.yml` checks every pull request; run it by hand on main for the signed `.aab`. It is signed with the preview key, which is only the *upload* key: Google holds the app signing key. Listing text and Play Console answers are in [PLAY_STORE.md](PLAY_STORE.md).

## Preview distribution and updates

A successful signed build on main publishes the tested APK to [GitHub Releases](https://github.com/ddlyRabbit/knowledge_fountain/releases) and keeps the Actions archive for 30 days. The direct APK's application ID remains `co.societyofmind.learn.preview`. Keep the preview signing key and workflow run numbering stable for in-place updates. The preview version is `0.1.<run number>`.

Install the first release with the updater manually. The App updates panel then lets you check on demand or allow daily checks. The Android worker downloads stable releases over Wi-Fi by default. Mobile downloads require opting in. Android schedules background work so the exact time can vary. Learn verifies the APK package, version and signing certificates against the installed app. Tap Install update to launch Android's installer. If prompted, grant Learn permission to install apps, return to Learn and tap Install update again.
