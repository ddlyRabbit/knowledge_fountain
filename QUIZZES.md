# Daily scored self-assessment

The same course renderer and `quiz.mjs` handle timed multiple-choice and
numeric questions on web and Android. These are **not** certified or proctored
exams. Answers and explanations are carried in the pack so downloaded
questions can be scored and reviewed on-device. A signed-in user's submitted
answers are regraded against the authoritative version of the quiz on sync.

## Authoring content

Public course question packs live at `quizzes/<course-id>.json`, separate
from the public course catalog and the application package. A pack contains:

- `schemaVersion: 1`, `courseId`, and one `days` item for each current course day.
- `day` (current numeric day.num) and `dayId` (stable day.n from the actual
  course manifest). Keep the existing stable day identity when merely
  renumbering or reordering a day.
- `durationSeconds` (300–3600; 900 recommended for ten questions).
- Each question has a unique stable `id`, `type` (`mcq` or `numeric`),
  plain-text `prompt`, plain-text `explanation`, `source: {label,url}`, and
  one or more `concepts` (prefer existing registry IDs; readable concept
  names are allowed).
- MCQs additionally have exactly four `options: [{id,text},...]` with
  unique IDs and distinct text, and `correctOption` matching an option ID.
- Numeric questions additionally have finite `answer`, nonnegative absolute
  `tolerance` (0 means exact representable answer), and `units` (can be empty).
  Specify requested precision and units in the question. Decimal and
  scientific notation are accepted; incomplete/malformed input earns 0.
  All questions carry 1 mark; no pass mark or negative marking.

Use ten questions where justified by the day's material. Provide original
assessment language, independently resolve each answer and verify it against
the actual assigned reading, lecture or exercise before publication. Confirm
every distractor is wrong under the question's stated assumptions. Do not
introduce later concepts or copy long source passages. Source references and
numerical worked solutions should support the learner's review. Preserve
existing question IDs when changing wording; change IDs when replacing a
question with a different learning objective. The publisher produces new
revision digests whenever content changes.

## Public publication

Public quizzes are versioned independently from course catalogs and are
not baked into an APK. After authoring and reviewing the exact curriculum:

```sh
node scripts/publish-quiz.mjs --stamp-day-ids  # fills IDs when authoring starts; never overwrites mismatched IDs
node scripts/publish-quiz.mjs --public         # validate and generate the reviewed static import/revision index
node scripts/publish-quiz.mjs --check
node worker/tests/quizzes.mjs
```

Review `quizzes/*.json` and the generated
`worker/published/quiz-packs.mjs` together. The generated artifact carries
only public compact immutable day strings plus a full-wire SHA-256; the
Worker lazily assembles and checks these bytes on the quiz route, not on
homepage, login, or ordinary progress requests. Every active public course must
have exactly one validated pack covering every current day, with unique day
and question IDs. A missing or malformed course pack fails publishing checks
and does not make other courses unavailable. The publisher checks structure,
coverage, exact day IDs, options, numerical rules, hashes, and source
association with an assigned resource or the exact inline day link. The
author/reviewer must still verify source relevance and substantive
correctness; software validation cannot prove a teaching answer.
When editing lesson material, also review that day's quiz for continued relevance.
New packs and content corrections follow the same publishing process without
new Android code. The initial feature requires the UI/sync app release.
The existing main-branch Android CI may produce a redundant signed build even
on content-only commits; installing that APK is not required to fetch new
question packs with the compatible quiz renderer.

## Private course publication

The question pack, exact current course manifest and prepared SQL for protected
courses must stay outside this public checkout, GitHub Pages, preview bundles,
and APKs. The same quiz publisher and renderer apply to public and protected
courses. Access to a protected quiz is inherited from current enrollment or
signed-in course grants, not from a user-supplied ID or pack body.

After reviewing every question and obtaining the exact current D1 manifest,
prepare SQL in a private operator-only location:

```sh
node scripts/publish-quiz.mjs --private /private/course-quiz.json /private/course-manifest.json > /private/course-quiz-publish.sql
```

This command is local-only and does not authenticate to, read, or write any
remote database. After the Worker code is deployed and with operator
approval, apply the prepared SQL to the real Learn D1 database using the
authorized administration workflow. A final SELECT reports course, requested
revision, active revision, day count and status. Only `ACTIVE` with matching
requested/active revisions and the expected day count is success. `BLOCKED`
means another revision (or no pack) remains active. `ACTIVE_UNVERIFIED`
means the requested revision was already active, but this import did not
verify against the current curriculum. In either non-success case, review
the current manifest and rerun preparation. Do not expose the SQL or
private pack publicly.

Private import stages each day in a small immutable revision row, and each
reviewed source day in an operator guard row. Activation verifies that every
substantive day field matches the live D1 manifest semantically, excluding
only the independently maintained top-level Concept Mind `topics` tags.
It verifies every staged day payload exactly matches its expected snapshot.
Only activation of the complete pack index exposes these questions to
authorized learners. Repeating the already-active exact SQL is idempotent; old packs
are retained while a changed or incomplete import fails closed. To roll back,
re-review the previous question pack against the actual current curriculum and
generate its guarded SQL again. The previous immutable revision is reactivated
without changing any historical attempts or relying on destructive deletes. Successfully
used temporary guard rows are removed. No course manifest, grants, books,
PDFs, progress or existing account records are modified.

## API and persistence

- Current pack: GET `/quiz-packs/v1/<course-id>.json`. Guest access is only
  for public courses; use the normal signed-in API for protected courses.
  Public guest reads are cached and do not use D1.
- Historical review: signed-in GET to the API with `?day=<original-number>&revision=<digest>`.
  Returns a one-day pack of that exact historical version, subject to current
  course access.
- Signed-in attempts: GET and POST `/courses/<course-id>/quiz-attempts`.
  GET pages through a `nextCursor`, POST accepts an attempt UUID, original
  numeric day, revision, start and submission times (ms since Unix epoch), and
  answer object keyed by question IDs. Server computes score, stable day ID
  and elapsed time; client scores or pass/fail claims are never accepted.
  Elapsed time stops at the authored deadline, including delayed offline
  submission; the timer is for learning discipline, not tamper-proof testing.
- Reposting an identical attempt is idempotent across browser/app retries.
  Conflicting use of an ID returns 409 instead of replacing earlier work.
  A bounded submission body and anti-abuse daily write ceiling protect shared
  storage; normal retakes are not gated by scores.

D1 stores the current protected pack index and immutable day snapshots in
separate additive tables. Signed-in public learners' pack revisions are
archived when fetched, preserving the ability to score later offline
submissions and review old questions from another device. If a guest-only
obsolete version was never archived, a later sync may report that revision
unavailable; keep the local result rather than inventing a score against a
new version. Protected historical questions still require current access.
All database reads and writes of attempts are scoped by authenticated account
and course; this history is independent of legacy checklists, notes and PDF
sync. Only question revisions (which contain no learner data) are shared
between accounts.

Dashboard totals use latest scored attempts across attempted current days,
weighted by number of questions rather than averaging percentages. Quiz
coverage separately reports unattempted days. Old revisions retain scored
marks against the same stable day identity after renumbering. Scores and dates for removed day IDs remain visible in archived history;
they do not count towards current course coverage. Per-question historical
review applies to surviving or reordered day IDs. Concept feedback uses exact current-version attempts only.

A same-browser, same-account, same-course/day session claims one active draft.
Per-question durable edits merge across tabs; for the same question the last
durable edit wins. The first immutable submission grades the merged draft.
Submitted results synchronize across devices; in-progress drafts remain local
to the browser or Android installation.
