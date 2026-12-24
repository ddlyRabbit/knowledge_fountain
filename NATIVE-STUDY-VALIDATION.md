# Native study input, export and device-lock validation

These additions do not change the Learn page-wise ink format or account
authorization. Apple Pencil hardware actions follow the user's Settings action
only on an acknowledged visible region; unsupported actions are inert. S Pen
uses the Android stylus tool/button/hover events, historical samples and the
existing AndroidX Ink pressure/tilt model. OEM Bluetooth Air Actions are not
claimed. The finger gesture is cancelled before a stylus takes ownership.

## Automated coverage
- Actual Chromium PDF reader: normalized coalesced pressure samples, stale
  regions, wrong token, settings action/eraser switch, contextual palette,
  rejection during a stroke, undo, interrupted-stroke preservation and ordinary
  mouse input.
- Actual PDF export UI: range validation, selected-page download, full-file
  browser share fixture, unchanged private ink journal. Vector annotations and
  pressure appearance survive PDF reload; original PDF remains untouched.
- Native Android instrumentation: precise FileProvider export URI, read-only
  grant/ClipData, ACTION_SEND/CREATE_DOCUMENT, MIME, archive/PDF validation,
  exact native workspace main-frame probe and same-origin child rejection,
  malformed unlock and forged Quick Note intent rejection.
- iOS native tests: valid hardware-action mapping, strict challenge scope,
  one-use shortcut queue, app-bound native workspace main-frame probe and
  same-origin/non-app-bound frame rejection. DEBUG fixture cannot prompt real
  authentication. Actual native build/runtime remains a release gate.

## Physical device gate (not simulated)
1. On Samsung S8/S Pen, draw pressure-varied lines/tilt, hold the primary button
   for partial erasing, inspect hover cursor, undo entire erase gesture. With
   tip hovering/held down place palm and move a finger; no stray marks or
   unexpected scrolling. Release then start a new intentional finger pan/pinch.
2. On iPad with Apple Pencil 2 or Pro, set system Double Tap to Eraser and
   Previous Tool; test both on Learn PDF and notebook. For Pencil Pro set Squeeze
   to Contextual Palette. Check inactive/unsupported settings do nothing,
   active stroke never changes tool, rotation/page switch invalidates old epoch,
   exact ink still opens on the same device and peer. Measure real latency only
   on hardware; emulator synthetic samples do not prove it.
3. Long-press app icon and choose Quick Note on cold/warm launch. Learn should
   show an explicit Open Quick Note choice; no course or Drive permission is
   fabricated. Dismiss, sign out, switch accounts, invoke again, and verify no
   note is created without the intentional click and valid Drive connection.
4. On a device with a configured biometric/passcode, lock a test notebook;
   reject wrong/cancelled authentication, verify supported credential fallback,
   unlock exact active document only, then background or change account and
   confirm relock. This is app-level access control, not encryption of Drive
   files; do not claim external Drive access is blocked.
5. Export full and selected annotated course PDF. On Android chooser verify
   actual read-only content URI; on iOS verify iPad activity popover and Save
   to Files. Pick a local test destination, reopen and compare pages/ink.
   Email/WhatsApp appear only if installed; do not send messages as part of
   testing. Cancellation must not alter original or note journal.
6. Scanner belongs to standalone Notebooks, not Learn/server-backed Books.
