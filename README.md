# Knowledge Fountain · Society of Mind Learn

[Society of Mind Learn](https://learn.societyofmind.co/) is a learning library for people returning to technical subjects. Knowledge Fountain is the code and course content behind it. Each course can bring together explanations, practice, and progress tracking, so you can study at your own pace and pick up where you left off.

| Course | Status |
| --- | --- |
| [C++ refresh](https://learn.societyofmind.co/c++/) | First course. A 21-day C++17/20 refresher for returning programmers, with general-purpose engineering practice and conceptual robotics readings. |
| [Python for robotics](https://learn.societyofmind.co/python-robotics/) | Five independent Colab labs with 51 Python exercises covering files, NumPy, Gymnasium, PyTorch and reproducible experiments. |
| Multi-robot planning (signed-in learners) | A 25-day course that follows CMU 16-891's lecture order, from multi-agent path finding to multi-agent learning, with every paper as an annotatable PDF. See [multi-robot-planning/](multi-robot-planning/README.md). |

[Society of Mind](https://societyofmind.co/) is the companion blog. The web library and Android preview are the current ways to use Learn; there is no iOS or Play Store release in this repository.

## Start learning

**On the web:** open the [course library](https://learn.societyofmind.co/), choose **C++ refresh**, then pick a day from **Full plan**. Select **Start the day** for the split lesson viewer. The desktop divider is adjustable by dragging or with the arrow keys and resets on double-click or Enter. **Tick and next** records the current item and moves on. Continue as a guest or sign in with GitHub on **Progress** to sync your account. That page also offers dates, days off, and progress export.

**Install the web app** by opening [Learn](https://learn.societyofmind.co/) online and choosing Install Learn when offered, or using your browser's install or Add to Home Screen option. The first visit saves the public app shell and validated catalog. Open Course downloads in a course plan to save eligible articles and PDFs by day, week or course. External sites, videos and private enrollment checks still need a connection.

In the web PDF reader, use ↑ and ↓ to scroll, and ← and → or Page Up and Page Down to change pages. Toggle **Continuous** to read across page boundaries. Learn remembers the viewing mode on this browser.

The library searches available plans and can reopen your last lesson. The PDF editor keeps local ink drafts by profile and document revision. Save or download important work before clearing browser data. The service worker refreshes public files in the background. Use View update after saving your work to switch to an available update.

**On Android** the preview runs on phones and tablets with Android 13 or newer. Install the signed APK from [GitHub Releases](https://github.com/ddlyRabbit/knowledge_fountain/releases) or download the signed `android-preview-apk` archive from a successful [preview run on main](https://github.com/ddlyRabbit/knowledge_fountain/actions/workflows/android-preview.yml?query=branch%3Amain+is%3Asuccess). Use **App updates** for later versions. Save eligible hosted articles and PDFs from **Course downloads**. External websites, videos, enrollment checks and sync need a connection. See the [Android preview guide](android/README.md) for details.

**Books:** on **Books**, add a PDF you have access to. The reader finds chapter pages using bookmarks or headings, and page matches can be corrected. The **Depth** checklist opens directly at the chosen chapter. Browser PDFs are local unless you sign in and sync an eligible file (up to 100 MB apiece). Android and web save handwriting separately from your PDF. Sign in with the same account and open the same PDF in the same course and book slot to sync marks. The reader checks for changes when you open or refocus it and every 30 seconds while visible and idle. Use **Export PDF** to create a copy with the handwriting embedded. Existing PDF annotations stay in the source file.

## The first course: C++ refresh

The 21 days use 12-hour study windows including two hours of breaks. There are 55 concepts, 48 distinct book anchors and 33 LeetCode practice problems. Start with whichever concept format helps you; you do not have to do both to earn a check.

- **Read / Watch:** two routes for one concept, with one shared completion check.
- **Depth:** independent chapter checks and direct navigation into your own book.
- **Build** shows the problem on the card. Open it while online for the brief, interface contracts and manual acceptance cases. Write the program and your own checks from scratch. The checkbox records completion independently of opening the brief.
- **Problems** provides one or two LeetCode problems per day for separate coding practice.
- **Concept Quiz:** recall prompts with revealable answers and their own completion count.

### Watch coverage and known discrepancies

**Watch** opens the selected source directly. A numbered sequence appears only when separate parts teach distinct steps or when one video has separate useful chapters. Read and all Watch parts share one concept checkbox. For a timed YouTube selection, Learn requests the stated start and end in its embedded player. If you open YouTube separately, it opens at the start time; use the displayed end time as your stopping point.

Watch is not guaranteed to cover the same material as Read. Publisher chapters, transcripts or timestamps are evidence about a passage, not proof of full alignment or all-region player availability. Use Read for anything the selection misses or when playback fails.

The [55-row Watch ledger](CURRICULUM-DRAFT.md#curated-row-ledger) links the current sources in order and records the coverage limits. In particular:

| Day | Topic | Use Read for |
| --- | --- | --- |
| 1 | GDB and ASan | Report anatomy and other memory-error checks; selected Watch passages cover GDB basics and an ASan pointer-error demonstration. |
| 2 | Class design and initialization | Worked invariant tests; selected Watch passages also cover initializer-list declaration order. |
| 4 | Smart pointers | A worked circular-ownership example; the video includes weak ownership and liveness checks. |
| 5 | Lambdas and captured state | Additional reference examples; the selected video includes a dangling capture example. |
| 7 | Hash tables | Implementation exercises; the selected lecture includes tombstones, removal, rehashing and resizing. |
| 10 | Line/voxel traversal | Bresenham and the 3D voxel traversal paper; selected Watch is 2D DDA only. |
| 11 | Fixed step intuition | The full worked fixed-step example; this selection is unchanged. |
| 12 | Threading and cancellation | The full concurrent shutdown scenario in Read/Build; the CV video is unchanged. |
| 14 | Timing, PMR, byte order and RTOS | The worked runtime-timing and portable binary-format examples; distinguish PMR allocation from RTOS scheduling. |
| 17 | Graph search | Interactive comparison; the sequence now includes academic BFS, Dijkstra and A*. |
| 19 | Executors, QoS and DDS | Current Jazzy details and DDS middleware; Watch includes executors/callback groups and a ROSCon 2019 QoS overview. |

### Waypoint robotics capstone

Days 8–21 build one simulated indoor rover. You start with a room and test fixture, add a grid, estimator, planner and waypoint follower, then integrate the modules with telemetry. The final deliverable is a runnable demo, tests, traces and reproducible build instructions. The [Waypoint lab](projects/waypoint/) includes a dependency-free C++20 reference with nominal, missing-observation and blocked-route scenarios. The reference is intentionally discrete; the Read and Watch material goes deeper than the simulator.

## How the platform works

| Layer | Location and role |
| --- | --- |
| Course web app | [`index.html`](index.html), [`app.js`](app.js), [`data.js`](data.js), and [`read/`](read/). Static HTML, CSS and JavaScript, with no root build step. GitHub Pages serves the course files. |
| Library, accounts and API | [`worker/`](worker/README.md). The Cloudflare Worker serves the Learn homepage, routes `/c++/` to the GitHub Pages course, handles GitHub sign-in, stores progress in Cloudflare D1, and uses private Backblaze B2 storage for eligible book PDFs. |
| Android preview | [`android/`](android/README.md). Capacitor packages the shared course shell. Native code provides a PDF shelf and reader, annotation and queued sync, and fetches allowlisted first-party Read pages from the Learn host. |
| Concept Mind | [`concept-registry.mjs`](concept-registry.mjs) (the shared concept list), [`concept-maps/`](concept-maps/) (one map per course) and [`concept-graph.mjs`](concept-graph.mjs). See [CONCEPTS.md](CONCEPTS.md). |
| Shared reading and progress | [`books.js`](books.js), [`annotate.mjs`](annotate.mjs), [`progress-sync.mjs`](progress-sync.mjs), and [PDF.js 4.10.38](vendor/pdfjs/). Browser guest progress is local; signed-in sync depends on the API. |

## Contribute

1. Branch from `main`, make changes in the relevant layer, and open a pull request. For curriculum changes, keep stable progress IDs and record evidence or limitations for learning-resource links.
2. From the repository root, run `python3 -m http.server 8000` and open [localhost:8000](http://localhost:8000). This previews the C++ app, not the Worker library homepage, production sign-in, or Android native features.
3. Using Node.js 24, run the relevant checks below. Use the CI workflows for the complete browser and Android matrices.

```sh
node --check app.js && node --check data.js
node scripts/concept-map.mjs check && node tests/concept-graph.mjs
node tests/depth-progress.cjs
node tests/progress-sync.mjs
node tests/paired-progress.mjs
node worker/tests/progress-cas.mjs
```

For Chromium smoke tests, install Playwright with `npm install --no-save --package-lock=false playwright`, then run `npx playwright install chromium`. Run `node tests/depth-checklist.cjs`, `node tests/depth-checklist.cjs --tablet`, and `node tests/paired-checklist.cjs`. Linux environments may also need Playwright's system dependencies. For Android, use Node.js 24, Java 21, Gradle 8.14.3 and Android SDK 36:

```sh
cd android
npm ci --ignore-scripts
gradle --console=plain :app:assembleRelease :app:testDebugUnitTest
```

Keep the shared [design styles](learn.css), test light and dark modes and narrow layouts, and pair color with a text label. If PDF.js changes, verify that a saved multi-page document reopens with ink and highlights in an independent PDF reader.

## Publish a course without an app update

`data.js`, each course’s `data.js`, and `courses.mjs` are editable sources. The public Learn catalog serves the reviewed [v1 publication snapshot](worker/published/course-catalog-v1.json), not the latest unreviewed source. This keeps a bad edit to one course from blocking every course. Android and the web use the same published snapshot.

1. Edit the course source and add any new Read files. Keep existing progress keys, lesson IDs, and Read URLs stable. If a lesson needs an incompatible rewrite, give it a new slug and keep the previous file until old snapshots no longer use it.
2. Update the course's [concept map](CONCEPTS.md) in `concept-maps/<course-id>.json` for any added, removed or changed lesson item. A new course needs a new map. Publishing refuses a course whose map is missing, incomplete or uses an unknown concept.
3. On Node.js 24, run `node scripts/publish-course.mjs cpp` or `node scripts/publish-course.mjs python-robotics`. You can name more than one course. Valid courses are promoted individually; if one fails validation, the command reports its location, leaves that course untouched, and exits nonzero. A failed new course stays unpublished.
4. Review and commit the source, its concept map and the generated snapshot together. To take a course out of the public catalog, list it with where it moved in `RETIRED_COURSES` in [`courses.mjs`](courses.mjs) and run `node scripts/publish-course.mjs --retire <course-id>`; publishing refuses to drop any other course. The publication workflow verifies changed entries are reproducible from their sources and checks that referenced Read files exist. Merge, then wait for the Learn Worker deployment. No APK installation is needed.

C++ Build cards use one v1 link whose text is the problem statement. Keep the [brief pages](read/build/) static and script-free. The installed Android shell opens the GitHub Pages URL in its existing page viewer because its Learn origin serves bundled assets. The web shell resolves these links on its own origin so PR previews use the branch files. Check both the links and the published catalog when changing a brief.

Simple `<br>`, `<br/>`, and `<br />` in plain Build, Depth, Done, and Problems copy become paragraphs. If the passage already uses markup, use balanced `<p>` blocks directly. Unknown learner fields and unsupported markup still fail validation; editorial `curriculumEvidence` stays out of the published snapshot.

## Deploy and verify

- **Course files:** GitHub Pages serves static lesson pages and assets from `main`; the Learn Worker controls published catalog content. Verify [the public course](https://learn.societyofmind.co/c++/) and a hosted Read lesson after publication. There is no root `npm run build`.
- **Library and API:** Cloudflare Workers Builds runs separately from the [`worker/` directory](worker/README.md). Verify the [library homepage](https://learn.societyofmind.co/), blog link, sign-in and progress capability there. The Worker setup does not require a manual database schema migration.
- **Android:** pushes to `main` start the [Android preview workflow](.github/workflows/android-preview.yml). Distribute the signed artifact from a successful run, not a PR or unsigned fallback. After the web deployment, verify online hosted Read as a guest and the offline retry state in the installed APK. The download is an Android preview, not a production store release.

## Concept Mind

Open **Concept Mind** beside library search. Tick courses to combine their concepts on one map. Search for a concept or acronym and press Enter, or tap a node. Back restores the map. Course selections persist locally per profile. Pinch or scroll to zoom, drag to pan or reposition a node, and use **Fit** to recenter.

- **Nodes.** Each node is a broad concept from the shared [concept list](concept-registry.mjs), roughly one lecture's worth, coloured by subject. Search also finds the narrower ideas it covers (EKF finds *Kalman filters*). Concepts in the same topic sit together. Larger nodes appear in more of the selected courses.
- **Links.** Arrows are prerequisites, dotted arrows point to a broader concept ("part of") and solid lines are reviewed associations. Dashed lines appear only for courses published without a concept map: they are inferred from repeated mentions.
- **Drawer.** Shows the concept's subject, topic and definition, the narrower ideas it covers, and where each course first teaches it. **Show learning path** highlights every prerequisite on the map. Chips jump to the concepts it needs first, belongs to, includes, relates to and leads to. Resources are grouped by course and day, each labelled with what it does for the concept: introduces, uses, deepens or practises.
- **Where the concepts come from.** Every course is mapped by hand onto the shared list, and the map is published inside the course. See **[CONCEPTS.md](CONCEPTS.md)**, including what to do when adding a course. Courses without a map, and the concept quizzes, fall back to matching the list's names and aliases.
- **Offline.** The map only uses available plans. New courses appear on catalog refresh, including offline after caching. Previously excluded courses stay unchecked. The graph runs locally using bundled Cytoscape.js 3.33.1 (MIT, see vendor/cytoscape-LICENSE.txt).
