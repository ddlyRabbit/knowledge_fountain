# Course-scoped sync

Signed-in clients can use `/courses/:id/state` and `/courses/:id/books` (including `/courses/:id/books/:book`). Response shapes are the same as the previous C++ endpoints. For C++, both URL families map to the exact same progress row, private PDFs, revisions and queued uploads. Old clients keep their current endpoints.

- Only registered, available course IDs are accepted.
- Non-C++ progress is keyed by account and course. Writes require a compare-and-swap `base` revision, including 0 for a first save. Progress bodies are capped at 256 KiB without reading the remainder into memory.
- Files for other courses use internal `course/book` keys. The public response only exposes the unqualified book ID. The registered book allowlist limits known IDs; browser and native clients should use the plan's stable identifiers.
- The 150 MB per-account and 9 GiB shared live/reserved PDF limits apply across courses, not separately to each course. Upload quotas, conditional revisions, atomic replacement, and staged-object cleanup use the existing code and tables. The upload pause switch continues to apply to every course.
- The additive `course_state` D1 table is created by the Worker's existing idempotent schema setup. There is no C++ migration, state rewrite, or PDF copy.

Run the local tests (in-memory SQLite, synthetic accounts, and mocked object storage):

```sh
node worker/tests/progress-cas.mjs
node worker/tests/book-storage.mjs
node worker/tests/web-session.mjs
```
