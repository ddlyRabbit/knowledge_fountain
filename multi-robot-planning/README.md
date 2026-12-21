# Multi-robot planning (private course)

A 25-day course that follows the lecture order of CMU 16-891 (Spring 2026, Jiaoyang Li) with public papers, lectures and code, from multi-agent path finding to multi-agent learning. CMU's own slides, recordings and assignments are not public, so every Read, Watch and Build comes from other public sources.

It is a private course (`private-multi-robot-planning`) so that Learn can host every reading as an annotatable PDF. It replaces the public course `multi-robot-planning`, which is retired in [`courses.mjs`](../courses.mjs) (`RETIRED_COURSES`).

| File | What it holds |
|---|---|
| [`data.js`](data.js) | The plan: days, Read/Watch/Build, quiz bank and course notes. |
| [`sources.json`](sources.json) | Each hosted PDF's open source URL, byte size, SHA-256 and page count. |
| [`concept-map.json`](concept-map.json) | The course's [concept map](../CONCEPTS.md). |
| [`tools/build-course.mjs`](tools/build-course.mjs) | Builds the private bundle and the import staging SQL. |

## Readings

- **Hosted PDFs (41).** Every Read opens in Learn's PDF reader at the right page. Lectures that share a document, such as the MARL book or the AAAI-22 MAPF tutorial decks, link to different pages of the same PDF (`#page=N`).
- **MARL slides.** The nine [original decks](https://github.com/marl-book/slides) for *Multi-Agent Reinforcement Learning* by Stefano V. Albrecht, Filippos Christianos and Lukas Schäfer are included unchanged under the [MIT license](MARL-SLIDES-LICENSE). Lecture 17 covers Chapters 1–6 and Lecture 18 covers Chapters 7–9 across two days.
- **Your copies (2).** The Springer Handbook of Robotics (Chapter 53, Lecture 0) and Korsah et al.'s MRTA taxonomy (Lecture 6) can't be hosted. They are booklist entries with `unit: "your copy"`. Each learner adds a PDF under **Course PDFs**, and it syncs to their account like a public course's book.
- Only open-access sources are hosted: arXiv versions, the authors' own copies, the AAAI-22 tutorial decks and the free MARL book PDF. Publishers' pages that block automated downloads (AAAI's OJS) stay as optional links.

## Build and publish

1. **Build the bundle** (downloads every PDF and checks it against `sources.json`; a changed source stops the build):
   ```sh
   node multi-robot-planning/tools/build-course.mjs /private/mrp-bundle
   node worker/scripts/prepare-private-course.mjs /private/mrp-bundle /private/mrp-out --all-signed-in
   ```
   This writes `initial-import.sql` and `grant-all-signed-in.sql` to `/private/mrp-out`, and `stage-imports.sql` to the bundle.
2. **Deploy the Worker** with this course's sources on the import allowlist and the `*/3` import trigger (see [`worker/src/private-master-import.mjs`](../worker/src/private-master-import.mjs) and [`worker/wrangler.toml`](../worker/wrangler.toml)).
3. **Apply, in order**, from `worker/`:
   ```sh
   npx wrangler d1 execute cpp-refresh --remote --file=/private/mrp-out/initial-import.sql
   npx wrangler d1 execute cpp-refresh --remote --file=/private/mrp-bundle/stage-imports.sql
   ```
   The Worker then fetches each PDF from its source, checks size and SHA-256, and stores it privately, six at a time every three minutes.
4. **Wait for all 41 imports** to show `verified`:
   ```sh
   npx wrangler d1 execute cpp-refresh --remote --command "SELECT state, COUNT(*) FROM private_master_import WHERE course='private-multi-robot-planning' GROUP BY state"
   ```
   A `failed` row can be queued again with `UPDATE private_master_import SET state='queued' WHERE course='private-multi-robot-planning' AND state='failed'`.
5. **Open the course** to every signed-in account:
   ```sh
   npx wrangler d1 execute cpp-refresh --remote --file=/private/mrp-out/grant-all-signed-in.sql
   ```
6. **Remove the `*/3` trigger** from `wrangler.toml` once every row is verified.

## Changing the course

- **Plan or Build text:** edit `data.js`, update `concept-map.json` for any added or removed item, then update the live course. Changing only text or tags: `node scripts/concept-map.mjs sql …` writes a tags-only update. For other changes, rebuild the bundle and update the manifest row.
- **A new or changed PDF:** add or update its row in `sources.json` (URL, size, SHA-256, pages). A new revision gets a new storage key, so the old file is never overwritten. `prepare-private-course.mjs` writes SQL for a first import only. For the live course, stage the new row, then update its `private_course_documents` row and the manifest by hand once the import is verified.
- **Checks:** `node scripts/concept-map.mjs check` and `node tests/mrp-private.cjs`.

### Upgrade an existing 32-PDF installation from PR #82

Run `node multi-robot-planning/tools/build-course.mjs /private/mrp-slides --slides-only` to verify the nine decks without fetching the textbook again. After deploying the updated Worker with its import trigger, apply the generated `stage-imports.sql` as in step 3. Once all nine slide imports are verified, apply `activate-slides.sql` using the same D1 command. Expect `upgraded = 1` on the first successful update. If it returns zero, check the current manifest and import states. The update requires the original course layout and all 41 expected document revisions. It leaves enrollment, learner uploads and progress intact. Remove the import trigger after verification.
