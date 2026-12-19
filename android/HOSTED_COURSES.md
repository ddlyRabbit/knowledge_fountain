# Hosted courses in the Android app

The app keeps its existing native shell, PDF renderer without bundling course content. Public course data comes from the Learn site's fixed anonymous endpoint, `https://learn.societyofmind.co/course-catalog/v1.json`. The catalog is validated before one atomic IndexedDB update. First launch needs a connection and a successful download. The Courses screen checks automatically on opening, returning to the app, or reconnecting. Temporary online failures retry automatically; a saved course list stays available and there is no manual update button. Previously saved progress and PDFs are not deleted. A later offline launch uses its last complete, valid snapshot. Opening a course takes a snapshot; a refresh never replaces the reader in the middle of a session. Reopen the course from Courses to see new or edited material.

## Register and publish

1. Edit the existing plan data file, or register a stable lowercase course ID and its compatible plan in the root `courses.mjs` registry. For a new course, publish its compatible `data.js` and web files under its registered path on GitHub Pages; use that relative data file as its registry source. Android uses the bundled shared template, not the published HTML page as an app shell. Keep day, exercise, and book IDs stable across copy edits or reorderings; the app uses them to retain completed work and PDFs.
2. Use the existing C++ course layout and fields. Mark a card available only once its plan and hosted resources are ready. Avoid unsupported document/markup types and arbitrary scripts. New layout types, new schema versions and new native features require an APK update.
3. Run the catalog schema tests and publish the Learn site/Worker using the normal reviewed deployment process. Verify the public endpoint serves valid complete JSON; do not stage partial JSON or enable courses separately from the registered source. No direct Android upload is needed for later compatible content edits.
4. Check the existing installed app online, then reopen the course offline. Optional external videos and linked readings still need connectivity; your own cached PDFs remain offline.

## Data and account boundaries

C++ keeps its existing owner-scoped keys, native shelf, annotations, and upload/progress sync. A newly registered compatible course stores independent progress and PDF annotations locally on the current device, scoped to the current local account. No cross-device sync for new courses yet. Guest and signed-in progress are separate; use the C++ Settings link to manage the account. New courses cannot write to the existing C++ cloud state or PDF endpoints.

The debug test APK is for an emulator or spare test device. Its development signature cannot replace the signed preview; do not uninstall your current app to try it.


The Android preview workflow checks the unsigned release assets and the anonymous
production catalog before signing or publishing any downloadable artifact.
The public catalog must validate and match the checkout's exact SHA-256
snapshot. If the Worker or GitHub Pages is still rolling out when the check
times out, wait until it is verified and rerun **Android preview** on main.
