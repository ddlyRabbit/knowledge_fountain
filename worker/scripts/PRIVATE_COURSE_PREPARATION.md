# Prepare a private course without publishing it

This tool is for the authenticated private-course feature. It is an offline preparation step, not a deployment. Do not put real private manifests, PDFs, account identities, generated paperwork, or credentials in Git, GitHub Pages, CI artifacts, or a public bucket.

Keep the input in a separate private directory. Use a hosted-course-shaped `manifest.json` with a `private-` ID, matching path and progress key. Put each PDF at `pdfs/<book-id>.pdf`. The `documents.json` array records `book`, `name`, exact byte `size`, `pages` verified with a PDF parser, and optionally the expected `sha256`. Every bookshelf entry needs one distinct PDF. Pin media titles and URLs to the source offering; link material that is not being hosted.

From the repository root, run:

```sh
node worker/scripts/prepare-private-course.mjs /private/input /private/new-output GITHUB_ID GITHUB_LOGIN
node worker/tests/private-course-publish.mjs
```

Verify the authenticated production account's immutable numerical GitHub ID and current login independently. Never obtain enrollment identity from a learner-supplied request or infer it from a display name. Test with synthetic accounts and a nonproduction store first.

The new output directory contains only local review files:
- `masters.json`: source filenames, immutable private object keys, byte counts, and SHA-256 values.
- `initial-import.sql`: one initial registry import; it neither enrolls anyone nor updates an existing course. If interrupted, inspect actual D1 state before any retry. Do not overwrite existing immutable objects or a previously published manifest.
- `enroll-one-account.sql`: a separate, conditional insert. It requires the exact UID and login and the complete expected document count. Verify exactly one expected row afterward.

Only after the compatible app and backend are deployed and the release is authorized: upload all masters to the private storage backend, refuse nonidentical existing keys, verify size and full digest, apply the initial import as one transaction, then enroll the single approved account. Verify authenticated discovery and a Read PDF on the new app and web, and confirm that the anonymous catalog, unauthenticated API, and a synthetic nonmember cannot access them. No storage or database writes are performed by the preparation tool.
