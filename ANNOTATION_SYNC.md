# Annotation sync v2

This is the deliberate test-data cutover from the old ink protocol. PDF originals,
course content, book uploads, progress and authentication are unchanged. Old
ink API requests are rejected rather than silently writing to a retired store.
The old cloud table and device store are not inputs to v2. They can be retired
after verification; do not mix their cursors or payloads with v2.

## Scope and protocol

The scope is authenticated account, course-qualified book ID, SHA-256 of the
original PDF bytes, and 1-based page. Each ink record has a stable immutable
UUID. A deletion is a persistent tombstone. Undoing a deletion creates a new
UUID. Neither a retry nor an offline device's stale copy can resurrect a
tombstoned ID. A page cursor is the maximum committed monotonic sequence; it
does not advance on a client until its corresponding changes are durably
committed. A different page for an existing ID is a conflict.

Use the existing authenticated book ink route, with `v=2&doc=<sha256>`.

- `GET &index=1&after=<last page>`: JSON page index, `{pages:[{page,seq}],more}`.
- `GET &page=N&after=<last sequence>`: lossless packed binary page delta, decoded to `{changes:[{seq,id,page,mark}],more}`.
- `PUT &page=N`: lossless packed binary body, decoded to `{changes:[{id,mark}]}`; null means erase. Response JSON `{saved:N}` acknowledges the entire atomic, validated batch.
- Binary page response and request use `application/octet-stream`; the packed
  record keeps each IEEE-754 double exactly and avoids server recompression.
  Bounds apply before and after decoding. Queries
  always include account, book, document and, for changes, page.
- New clients persist locally before network sync and acknowledge only the
  exact version they sent. No full-PDF annotation binary is synced.
- Only visible/nearby pages are rendered and loaded into live memory. PDF
  export is a separate deliberate operation.

The full wire and D1 implementation details are in [worker/INK_V2.md](worker/INK_V2.md).

The production Worker is bound to `learn-annotations` (D1), separate from the
account/course/progress database. Local tests and guest-only PR previews can
use the test database binding. Do not route preview annotations to live data.
The old ink endpoint is not a fallback. Do not erase the original PDF or
personal upload when clearing test ink.

## Rollout gate

Run backend, browser, Android emulator, existing PDF and course regressions
against the exact branch; measure large documents without contacting external
accounts. Verify lossless round-trip, page jump, local-first reopen, stale
retries, competing devices, erasure, offline/restart recovery, account isolation,
export and bounded load. Confirm proportional network work for 300 annotated
pages on cold/warm open and test 100/1,000/10,000/50,000 strokes. Hardware pen
latency and battery on a physical device need a physical-device benchmark;
emulator measurements are not a hardware-performance claim.

Deploy the Worker and site, confirm v2 availability and the signed Android
release before resuming annotation. No legacy ink migration is required:
the owner confirmed the old annotations were test data. Keep rollback data
isolated until the new release has been verified. If a rollback is required
after v2 editing starts, preserve the v2 local and cloud queues rather than
silently sending them to the incompatible v1 endpoint.

### Handwriting cleanup (web and Android)

The reader's **Clean handwriting** control opens a review of the page's pen
strokes (highlighters and previously generated copies are excluded from
recognition). Drag to select an area. On Android, recognition uses Google
ML Kit Digital Ink Recognition locally after the optional language model
download. The web reader offers manual transcription, not a simulated OCR
result. Review the text and choose the copy's size and destination on the
ink-only page preview. The bundled Caveat-derived vector outlines support
Latin-script text; unsupported glyphs are reported instead of dropped.

Insert creates additive ordinary annotation ink with new IDs and grouped undo.
The source handwriting is untouched. The approved text becomes vector ink
rather than a saved editable text field; erase/undo the generated copy and
insert a revised version if needed. Native partial erasing removes complete
generated lines rather than converting their font contours into pen caps.
This follows the existing v2 page journal, tombstone rules and PDF export
without a data migration or additional backend. Normal account sync can
synchronize the resultant vectors. Handwriting recognition itself sends no
ink to an external OCR service. Google's SDK may collect diagnostic metrics;
see the privacy notice.

Real-device recognition quality and model installation are separate from the
automated browser/SDK-bridge fixtures. Native CI tests the shared review and
copy insertion/undo in the PDF reader without needing a downloaded model.
