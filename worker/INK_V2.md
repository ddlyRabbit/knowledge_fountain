# Learn ink v2
A PDF stays unchanged. Its reader has one private annotation layer keyed by the
authenticated user, course-qualified book and SHA-256 fingerprint of the PDF.
Stroke records are grouped and synchronized by one-based page number. The
immutable stroke ID is unique within that user's book and fingerprint. A
tombstone records an erasure, including erasures arriving before a delayed
addition. A new stroke, including restoring an erased mark, needs a new ID.

## Wire contract
All requests use the existing authorized `/books/<id>/ink` or
`/courses/<course>/books/<id>/ink` endpoint with `v=2&doc=<sha256>`.
Old API requests receive 426; the old test data is not silently imported.

* `GET &index=1&after=0` returns JSON `{pages:[{page,seq}],more}` in ascending
  page order (cursor is the last page number, not a stroke sequence). Maximum
  4,096 page heads per response; repeat with the last page if `more` is true.
* `GET &page=N&after=S` returns `application/octet-stream`.
  `decodeInkPage(bytes)` decodes `{changes:[{seq,id,page,mark}],more}` with
  ascending sequences, `mark=null` for a tombstone. Store the last sequence
  only after the corresponding records are durably applied. Sequence numbers
  may have gaps and are not independent counters incremented exactly by one.
  Normal response budget is 256,000 bytes (one larger record is permitted),
  max 256 changes and absolute ≤2,000,000 bytes. Repeat when `more` is true.
* `PUT &page=N` with body `encodeInkChanges([{id,mark},...])`, content-type
  `application/octet-stream`. A deletion has `mark:null`. Use small batches
  (target ≤8 changes and ≤64 KiB) for the Free Worker CPU limits. Absolute
  request cap 1,500,000 bytes and 256 changes, including one large mark.
  All stroke operations and the page head commit together. Only after exact
  JSON acknowledgement `{saved:N}` should local queued versions be cleared.
  Retrying the same operation preserves the cursor, is idempotent and cannot
  resurrect an erased mark. Reusing a live ID for different geometry or page
  receives 409 and rolls the entire batch back.
* The binary codec lives in `ink-wire.mjs`. It preserves coordinate and
  sample precision as little-endian Float64 values, with small JSON metadata
  and length-prefixed outline arrays. The packed bytes are validated and
  inserted unchanged, without server-side gzip, precision loss, base64 or a
  whole-document rewrite. `encodeInkMark`/`decodeInkMark` are also suitable
  for local caching. `decodeInkPage(...,{packed:true})` exposes its packed
  records for caching without encoding again.

## Storage and operations
`INK_DB` may be separately bound. If absent, the main `DB` is used (preview
and development can use an empty preview database). The first authenticated
ink request lazily creates `ink_v2` and `ink_v2_heads` on the intended database.
Do not switch a production binding to an empty database after real v2 marks
have been written. No deployment automatically drops the old `ink` table.

BLOBs are stored compactly; for ordinary sized strokes the Worker uses native
V8 hex conversion and D1's SQL `hex`/`unhex` functions to avoid costly
per-byte JS number-array transport in the D1 binding. Exceptional strokes
larger than 900KB use direct BLOB binding to avoid oversized SQL strings.
There is no server gzip CPU overhead on reads or writes.

The page head table lets a 300-page book index read one record per annotated
page instead of every stroke. Each changed stroke still writes a table row and
its indexes; a head is written at most once per changed page batch. The Free
plan's 500 MB per-database limit and 100,000 account-wide daily row write limit
are separate considerations, not a per-user allocation. Observe actual D1
metrics rather than treating local estimates as Cloudflare billing. Existing
PDF book quotas are unchanged. Cloud storage limit or daily capacity errors
do not acknowledge uncommitted annotations (507/429); devices must retain the
local durable outbox. No arbitrary per-user annotation cap is imposed in v2.

For operators, inspect private storage totals using aggregate-only queries:
```sql
SELECT COUNT(*) AS records, SUM(CASE WHEN data IS NULL THEN 1 ELSE 0 END) AS tombstones,
       COALESCE(SUM(data_bytes),0) AS packed_bytes FROM ink_v2;
SELECT COUNT(*) AS annotated_pages FROM ink_v2_heads;
```
D1 allocated storage also includes indexes, SQLite page allocation and
tombstones. Never run user-content dumps for ordinary capacity checks.

## Local verification
`node worker/tests/ink-v2.mjs` exercises the authorized API with a synthetic
D1 SQLite adapter, including atomic rollback, duplicate retries, account/book/
course/document/page isolation, exact web/native geometry, tombstone races,
malformed and oversized requests, storage-full errors, and a dense 300-page
book (50 variable-pressure strokes/page). It records packed vs JSON bytes,
actual local SQLite allocation and bounded random page fetches.
`node worker/tests/ink-v2-cpu.mjs` is an optional reproducible CPU profile;
do not enforce hardware-specific timing in CI or equate local Node CPU with
measurements on deployed Cloudflare Workers.
