# Prepare a private course without publishing it

This tool is for the authenticated private-course feature. It is an offline preparation step, not a deployment. Do not put real private manifests, PDFs, account identities, generated paperwork, or credentials in Git, GitHub Pages, CI artifacts, or a public bucket.

Keep the input in a separate private directory. Use a hosted-course-shaped `manifest.json` with a `private-` ID, matching path and progress key. Put each PDF at `pdfs/<book-id>.pdf`. The `documents.json` array records `book`, `name`, exact byte `size`, `pages` verified with a PDF parser, and optionally the expected `sha256`. Every bookshelf entry needs one distinct PDF. Pin media titles and URLs to the source offering; link material that is not being hosted.

A booklist entry with `unit: "your copy"` is a book Learn can't host, such as a paywalled handbook. It needs no PDF or `documents.json` entry: each learner adds their own copy under **Course PDFs**, and it syncs to their account like a public course's book. Read links must point to hosted PDFs; use these books from Depth.

Hosted PDFs can also be imported by the Worker itself from an exact, reviewed source URL instead of being uploaded by hand. See [multi-robot-planning/README.md](../../multi-robot-planning/README.md) for the staging SQL and the temporary import trigger.

Add `concept-map.json` beside `manifest.json`: the course's reviewed map onto the shared concept list. Every lesson item must be mapped, or the tool refuses the course. Draft one with `node scripts/concept-map.mjs draft /private/input/manifest.json > /private/input/concept-map.json`, then edit and review it as described in [CONCEPTS.md](../../CONCEPTS.md). The map is written into the manifest as `cm2|…` day tags, so it is only visible to people who can open the course.

From the repository root, run:

```sh
node worker/scripts/prepare-private-course.mjs /private/input /private/new-output GITHUB_ID GITHUB_LOGIN
node worker/scripts/prepare-private-course.mjs /private/input /private/new-output --all-signed-in
node worker/tests/private-course-publish.mjs
```

Use exactly one access mode. For the single-account mode, verify the authenticated production account's immutable numerical GitHub ID and current login independently. Never obtain enrollment identity from a learner-supplied request or infer it from a display name. Test with synthetic accounts and a nonproduction store first.

The new output directory contains only local review files:
- `masters.json`: source filenames, immutable private object keys, byte counts, and SHA-256 values.
- `initial-import.sql`: one initial registry import; it neither enrolls anyone nor updates an existing course. If interrupted, inspect actual D1 state before any retry. Do not overwrite existing immutable objects or a previously published manifest.
- `enroll-one-account.sql`: a separate, conditional insert. It requires the exact UID and login and the complete expected document count. Verify exactly one expected row afterward.
- `grant-all-signed-in.sql`: generated **instead of** the single-account script with `--all-signed-in`. It grants one specific course to all authenticated Learn accounts after verifying the document count. It creates no per-user enrollment rows.

Only after the compatible app and backend are deployed and the release is authorized: upload all masters to the private storage backend, refuse nonidentical existing keys, verify size and full digest, apply the initial import as one transaction, then apply only the selected access grant. Verify authenticated discovery and a Read PDF on the new app and web, and confirm that the anonymous catalog, unauthenticated API, cannot access them. In single-account mode, check a nonmember is denied. In all-signed-in mode, check a second authenticated account can open without enrollment, while restricted courses remain restricted. No storage or database writes are performed by the preparation tool.
