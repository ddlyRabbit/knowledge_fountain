# Society of Mind — Android preview

This Android build now shares the main branch with the web course. It packages the existing web course and keeps the Cloudflare website deployment independent. It targets Android 16, min SDK 33, with the existing preview package ID.

## Native reader
Tablet-first scrolling, pinch zoom, position persistence, direct S Pen ink/highlight/eraser, undo/redo, and PDF.js serialization into standard PDF Ink annotations. Native live strokes respond to pressure; standard exported Ink records use the selected line width. The original document bytes and existing annotations are kept. Opening an unsupported platform PDF falls back to the shared web reader.

## Offline books
PDFs live in app-private, account-scoped native files in the no-backup directory. A generation is flushed before its metadata is replaced; a failed save keeps the prior generation. Tablet annotation changes, including erased marks, autosave offline even as a guest. Guest and oversized files stay local. Signed-in files use WorkManager with network constraints, exponential retry and the existing conditional book revision endpoint. The current account token is wrapped by Android Keystore; it is removed when signing out. Legacy browser data is assigned once to the active local profile rather than automatically copied into a later account.

Conflicts keep the annotated local PDF. Books exposes explicit choices to replace a known remote revision or retrieve the account copy; download edits first when needed. Local edits saved during an older upload are queued against the acknowledged revision without losing their newer bytes. The existing server PDF revision check prevents known conflicts, but a fully atomic multi-device simultaneous object update requires an additional server-side reservation; this integration does not change deployed object storage.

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

The native reader allows scrolling during import and reads annotations on the visible page first. The local ink journal records edits immediately. PDF saves run after four idle seconds, on pause and on close. Sync continues to use the complete annotated PDF. Run `node android/tests/study.mjs` from the repository root for local cache and routing checks.

## Preview distribution and updates

A successful signed build on main publishes the tested APK to [GitHub Releases](https://github.com/ddlyRabbit/knowledge_fountain/releases) and keeps the Actions archive for 30 days. The application ID remains `co.societyofmind.learn.preview`. Keep the preview signing key and workflow run numbering stable for in-place updates. The preview version is `0.1.<run number>`.

Install the first release with the updater manually. The App updates panel then lets you check on demand or allow daily checks. The Android worker downloads stable releases over Wi-Fi by default. Mobile downloads require opting in. Android schedules background work so the exact time can vary. Learn verifies the APK package, version and signing certificates against the installed app. Tap Install update to launch Android's installer. If prompted, grant Learn permission to install apps, return to Learn and tap Install update again.
