# Optional Study Mode

Study Mode adds one notebook icon to an open resource viewer. It does not
replace the resource viewer, change progress, or move lesson content to a new
iframe. With the notebook closed, there is no notebook column or sheet.
Desktop defaults to 60% lesson / 40% notebook; the divider is draggable and
keyboard-accessible, the lesson checklist can be collapsed, and the surfaces
can be swapped or maximized. Portrait uses a resizable bottom sheet; short
phones start in notebook focus with one-tap Split. The active resource iframe
stays mounted when opening, closing and resizing. Android's existing native
PDF reader follows the actual surface bounds and is hidden while notes are
maximized; no new journal or annotation database is introduced.

## Identity and data

The shared browser editor is a reproducibly pinned build of SoM Notebooks
(see `notebooks-vendor.json`, `scripts/vendor-notebooks.mjs`). Only its
public browser source and fonts are included. PDF.js/pdf-lib reuse identical
Learn assets. The Learn-only transforms are paths, theme/chrome, trusted
native handwriting recognition, and a transparent limitation on native
voice recording. Shared notebook folders, mixed sections, task/time trackers
and existing meeting metadata/transcripts remain accessible in the embedded
editor. For new meeting capture, local speech recognition and audio deletion
open standalone Notebooks; Learn adds no new native microphone/background
permissions or speech model/runtime downloads. Existing same-account audio
can be read through the authorized Drive adapter. The editor is generic; neither the course plans nor user
notes are bundled in Android.

Learn uses the same Google Drive private workspace adapter as Notebooks,
not a second synchronization engine. Google Drive uses the limited
`drive.file` grant, with explicit consent and stable account/folder binding.
The host checks the Learn sign-in identity and Google Drive owner. The
first connection discovers an existing workspace, and offers creation only
with explicit confirmation. The existing Colab copy setup reuses this
Google connection. With Google sign-in on, the Learn sign-in already covers it and
the notebook opens without a connect step. OAuth tokens are held in memory, not in the notebook or
message payload; only the validated adapter methods are available to the
trusted embedded editor. Disconnect on this device stops future sync and
keeps local journal and existing files.

Each Google account/course has one canonical notebook. Its template contains
one starter page for every stable course-day and topic/item ID; refresh adds
missing sections, never overwrites existing notes. Existing matching ordinary
Drive notebooks can be selected and new ordinary notebooks created; local-only
and other-account documents are not exposed by Learn. Opening a new lesson
defaults back to the contextual course page. Learn's Concept Mind uses its
authorized resource mapping, deduplicates Read/Watch of the same item, and
offers My notes actions for all relevant course/day/item sections.

Source references store only a canonical Learn HTTPS deep link, a safe label,
and optional PDF page or manually entered video timestamp. They never store
a signed download URL or an access token. The selected source is restored
by validating the course/day/item/source index against the loaded manifest.
PDF reads use the actual current page. External YouTube/Vimeo player time is
not read by injecting a third-party script into the privileged Learn page;
when saving a video moment, the learner enters its timestamp. Valid bounded
video positions are enforced. Source references are durable and deduplicated.

## Trust boundary

The pinned notebook iframe is a deliberately same-origin trusted editor.
All ordinary HTML resource frames are opaque sandboxed. No untrusted frame
has popup escape, camera, or microphone permission. YouTube and Vimeo use
their existing canonical embeds with autoplay/fullscreen permissions but
are similarly isolated. Parent Open in new tab links use
`noopener noreferrer`. Untrusted lesson links can still be opened
externally through these parent controls. Native Drive tokens use a
dedicated origin + main-frame WebMessage listener, not the fallback
JavascriptInterface and never a token-returning Capacitor method.

The embedded editor checks exact parent origin and source window for
`som-notebooks:open`, `som-notebooks:reference`, and `som-notebooks:clear`;
the parent checks exact editor window and origin for ready/opened/referenced,
connect requests and errors. No access tokens cross messages. On profile
change the host clears the old editor and capability calls fail closed.
The service worker caches only named static editor assets; private Drive
content and user journals are not HTTP-cache responses.

Web microphone recording is explicit and permission-based, with cancellation
on close/background; voice notes already saved in shared storage remain
playable in Learn Android. Learn Android does not request microphone
recording permission. Recording remains available in the standalone
Notebooks app and Learn web. Native handwriting recognition uses the
trusted local model from the existing PDF reader; web uses manual
transcription when a native recognizer is unavailable.

## Verification

- `node scripts/vendor-notebooks.mjs --source /path/to/notebooks/web`
  proves every pinned source asset and transformation matches the upstream
  snapshot. Without the source path, CI checks the pin and shared PDF
  assets. Updating requires an explicitly reviewed upstream checkout and
  `--sync --revision <git-sha>`.
- `node --test tests/study-mode.mjs tests/shared-drive-session.mjs`
- `node tests/web-study-mode.cjs` and `node tests/web-study-security.cjs`
  run real Chromium against a fixture catalogue and fake private Drive,
  including ordinary/contextual notebooks, source references, offline
  reopen, resize/focus, actual PDF.js page continuity and opaque
  direct/redirect/video/popup security paths.
- `node tests/notebook-copies-web.cjs` exercises real shared session,
  existing Colab workflow, and fake Google REST without a real grant.
- Existing web/Android packaged parity, 300-page annotations, handwriting
  cleanup, PWA offline and native Android geometry tests remain required.

Real external YouTube/LearnCpp media playback is not proven by the
synthetic browser fixtures; cloud access to those providers was unavailable
during testing. A real device/account smoke test must verify the native
Google account chooser and workspace visibility across the deployed
Learn/Notebooks Google app registrations. Local Android compilation and
physical stylus latency cannot be inferred from browser tests. The native
Android matrix and release signing checks must complete before merging.

## Shared Notebooks workspace

The embedded editor is the Notebooks app's own `web/` (the same one the Ubuntu
app ships), copied by `node scripts/vendor-notebooks.mjs --source <repo>/web
--sync --revision <sha>`. Learn's changes are the exact text edits listed in
`EDITS` in that script and `scripts/notebooks-learn-sync.mjs` (faster Drive sync)
plus five Learn-only files. The files that decide how notebooks are stored in
Drive come from a later revision (`--storage-source`, `storage` in
`notebooks-vendor.json`), so Learn and Notebooks store them alike; see
[SHARED_DRIVE.md](SHARED_DRIVE.md). Either way a sync stops if upstream
text they rely on has changed. Notebooks does not update here by itself.

- **One notebook per course.** Starting a course (first lesson opened or item
  ticked) sets it up in the Learn folder: `course-notebook-setup.mjs`,
  `notebooks/src/learn-folder.js`. Guests and unstarted courses get nothing. A
  notebook moved by the learner, or a deleted Learn folder, is left alone.
- **Headings.** A course notebook is one page per day. The day and each lesson
  start with an ordinary text box, five lines apart (`notebooks/src/learn-headings.js`).
  They are written when a day is first reached, together with the next day's, and
  never again once edited, moved or deleted. Opening from a lesson lands on its
  heading. Notebooks made earlier with a page per lesson keep that layout if
  anything was added to them; untouched ones are started again by day.
- **Which notebook.** A lesson reopens the notebook last chosen there on this
  device (`som-learn-open:*` in local storage).
- **Defaults.** Squared paper, grid size at 50%, text size 12.
- **Space.** Insert, Space: press between two things and pull down. A day's page
  gets longer, up to the format's limit; then, and in other notebooks, what no
  longer fits starts a new page. One Undo closes it. A new course notebook shows
  this with a short animation until it is dismissed or tried.
