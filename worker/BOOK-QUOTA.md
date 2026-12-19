# Learn cloud-books quota

A GitHub account can keep at most **150,000,000 bytes (150 MB)** across its synced books. The existing **100 MiB per PDF** and **9 GiB shared logical** caps remain. A failed upload leaves the previously synced book and local copy unchanged. Existing accounts already above 150 MB can read and remove their books and can replace them without increasing usage. The list and download response formats are unchanged.

## Accounting and safe updates

- D1 reserves only growth over the previous version, atomically checking both quotas and serializing writes to the same book. A concurrent upload to another slot includes the pending growth. Shrinking a book does not free quota for anyone else until the new version commits.
- A new PDF uploads under an immutable private object key. A D1 transaction publishes that pointer and metadata, records the old key for cleanup, then releases the reservation. An older client may still omit the optional base revision, but concurrent updates cannot overwrite an in-flight upload.
- The new tables are created idempotently using the Worker's existing D1 schema initialization. Existing books still use their legacy object keys until replaced or removed. A 15-minute scheduled job expires abandoned reservations and retries deferred cleanup. Cloud removals become unavailable to the account immediately; the storage object is retired asynchronously.
- The shared cap measures books in use and pending growth, not retained, hidden, or staged versions in B2. During deployment preflight, check actual usage and lifecycle for the private `users/` prefix, including hidden versions, and confirm the existing bucket key can read/write/delete the versioned paths. Do not change lifecycle automatically: coordinate any retention change with the owner. The [B2 lifecycle guide](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules) explains why an object delete might not reclaim bytes immediately.

## Two-step rollout and rollback


1. Run `node worker/tests/book-storage.mjs` and `node worker/tests/progress-cas.mjs`. CI uses in-memory SQLite and a fake object store. On staging only, set the Worker plain variable `BOOK_SYNC_WRITES=enabled` and validate using a disposable D1 database and private test bucket: unsupported body length, overlapping uploads, a rejected replacement, both quota caps, a legacy-key read and cleanup. Check that scheduled events are enabled.
2. Deploy the production compatibility reader with `BOOK_SYNC_WRITES` **unset**. The default is fail-closed for uploads (503 with a local-copy message); reading and deleting still work. Keep this maintenance window short and verify a legacy read. Verify the correct D1 binding and real B2 permissions/retention before enabling uploads.
3. Only after rollout approval, set the production Worker variable `BOOK_SYNC_WRITES=enabled`. This authorizes immutable-key writes. Verify quota rejection, upload, download, and replace using approved staging/test data. Do not alter existing users' books for smoke tests.

**Rollback:** unset `BOOK_SYNC_WRITES` first to pause new uploads while leaving all reads available. Once a v2 upload completes, a pre-v2 Worker would look up the wrong physical key. The compatibility reader deployed in step 2 is the rollback floor; keep it (or roll forward) even if disabling uploads and the cleanup job.
