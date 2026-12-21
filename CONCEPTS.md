# Concept maps

Concept Mind draws one map across every course a learner can open. Every course is mapped by hand onto one **shared concept list**. Concepts are no longer guessed from lesson titles. Links between concepts come from the list, so two courses that teach the same idea meet on the same node.

| File | What it holds |
|---|---|
| [`concept-registry.mjs`](concept-registry.mjs) | The shared concept list: subjects, topics, concepts, definitions and links. Public: names and definitions only. |
| [`concept-maps/<course-id>.json`](concept-maps/) | The map for each public course. |
| [`manipulation/concept-map.json`](manipulation/concept-map.json) | The map for the MIT 6.4210 course, applied by its generator. |
| [`multi-robot-planning/concept-map.json`](multi-robot-planning/concept-map.json) | The map for the private Multi-robot planning course, applied by its generator. |
| `concept-map.json` in a private bundle | The map for any other private course. It stays with the private bundle, not in this repository. |
| [`concept-map-tools.mjs`](concept-map-tools.mjs) | Checking, applying, drafting and reviewing maps (Node only). |
| [`scripts/concept-map.mjs`](scripts/concept-map.mjs) | The command-line tool for the above. |
| [`concept-graph.mjs`](concept-graph.mjs) | Builds the map in the app, on the web and on Android. |

## The shared concept list

Each concept is one row:

```js
["kalman","Kalman filters","estimation","Recursive estimation by predicting and updating with a gain, including the extended and unscented filters.",
 "Extended Kalman filter|ekf|Unscented Kalman filter|ukf|…", "estimation gaussian space jacobian", "", "bayes",
 "Extended Kalman filter|Unscented Kalman filter"]
// id, name, topic, definition, aliases (|), requires, part of, related (space-separated IDs), covers (|)
```

- **Subject and topic.** The topic (for example *State estimation*) belongs to a subject (*Perception & estimation*). The subject sets the node's colour, and nodes in the same topic sit together on the map.
- **Definition.** One sentence of at most 200 characters, shown in the drawer.
- **Aliases.** Alternative names. Search uses them. They also let the keyword fallback (below) recognise the concept.
- **Covers.** The narrower ideas the concept includes, shown in its drawer ("Covers Extended Kalman filter, Unscented Kalman filter") and also searchable, so a search for EKF still finds *Kalman filters*.
- **Requires.** Concepts a learner needs first. These links draw as arrows and drive **Show learning path**. They must never form a loop.
- **Part of.** The broader concept this one belongs to, for example *Extended Kalman filter* part of *Kalman filter*. These links draw as dotted arrows.
- **Related.** Reviewed associations that are neither of the above. They draw as solid lines and show as chips in both concepts' drawers.

A concept appears on the map only when a selected course teaches it. Where a prerequisite isn't on the map, the link skips over it: if A requires B and B requires C, and no selected course teaches B, the map draws C → A.

### Rules for changing the list

- **IDs are permanent.** They key saved map positions and every course map. To rename a concept, change its name and keep the old name as an alias.
- **Merging or retiring a concept.** Delete its row, add its name to the broader concept's covers and aliases, and add `oldId: "newId"` to `moved`. Old maps, published tags and caches then resolve to the new concept, but `check` asks for committed maps to use the new ID.
- **Keep concepts broad.** A concept is roughly what one lecture or chapter teaches, such as *Kalman filters* or *Sampling-based planning*. It is not a single technique (*RRT\**), not *Lecture 4*, and not a whole field (*Robotics*). List the narrower techniques under **covers**. The list holds 128 concepts; with all six courses selected, the map shows about 120.
- **Reuse before adding.** Check whether an existing concept or alias already covers the idea.
- **Only link with a reason.** Add a *requires* link only when a learner truly needs the other concept first. A *related* link should help someone studying either concept.

## Course maps

A map assigns each lesson item one to six concepts, each with an optional role:

```json
{
  "version": 1,
  "course": "cpp",
  "items": {
    "concept-16-1": "ekf ukf jacobian:u",
    "dv2-16-depth-pr:section:3.3": "ekf jacobian",
    "dv2-16-build-0": "kalman uncertainty sensors"
  }
}
```

| Role | Meaning | Default for |
|---|---|---|
| `i` | Introduces the concept | Reading, Video |
| `u` | Uses a concept taught elsewhere | — |
| `d` | Deepens it | Book chapter |
| `p` | Practises it | Project, Exercise, Notebook |

- **Item keys** are the lesson item IDs: concept IDs (`concept-16-1`), Depth book references (`dv2-16-depth-pr:section:3.3`), Build projects (`dv2-16-build-0`) and Problems (`dv2-16-problems-leetcode-1232`). The draft command lists them all.
- **Every item must be mapped.** Write `"-"` for an item reviewed as teaching no concept, such as "No Build today" or project logistics; it is left off the map. The draft fills `"-"` in for obvious placeholders. Quizzes are the exception: they are matched against the concept list by keyword.
- **Map what the item actually teaches.** Use its content (the lesson, chapter, problem statement or video), not just its title. Mark a concept `:u` when the item relies on it without teaching it.

When a course is published, its map is written into the course itself as `cm2|<item>|<id>[:role]|…` tags in the days' `topics`. So the map travels with the course, private access control is unchanged, and the app needs no update. Courses still published without a map (older private courses) fall back to keyword matching against the concept list. Their map can then also show *inferred* links (dashed) from repeated co-occurrence.

## Adding a new course

1. **Draft the map.**
   ```sh
   node scripts/concept-map.mjs draft <course-id>              > concept-maps/<course-id>.json   # public
   node scripts/concept-map.mjs draft /private/input/manifest.json > /private/input/concept-map.json # private
   ```
   The draft lists every item, with keyword suggestions where there are any. It also prints phrases that look like concepts the list lacks.
2. **Edit the map.** Go through the items in course order and fix every entry, using the item's content. Map to existing concepts wherever they fit.
3. **Propose new concepts.** Add a row for each new concept to `concept-registry.mjs`: name, topic, definition, aliases and links. Add a topic or subject only when no existing one fits. A new subject also needs a colour in [`concept-layout.mjs`](concept-layout.mjs).
4. **Review.** Read the sheet, which shows the course's concepts by day, every bridge to the other courses and anything unmapped or unconnected:
   ```sh
   node scripts/concept-map.mjs review <course-id | manifest.json> > review.md
   ```
5. **Check.**
   ```sh
   node scripts/concept-map.mjs check
   node tests/concept-graph.mjs
   ```
   For a course that should meet another course, add the expected bridge to the bridge list in `tests/concept-graph.mjs`.
6. **Publish as usual.** The map is applied automatically, and publishing fails until the map is complete and valid:
   - Public course: `node scripts/publish-course.mjs <course-id>` (see [README](README.md#publish-a-course-without-an-app-update)).
   - MIT 6.4210: rebuild with the generator (see [manipulation/README.md](manipulation/README.md)).
   - Other private courses: put `concept-map.json` beside `manifest.json` and run [`prepare-private-course.mjs`](worker/scripts/PRIVATE_COURSE_PREPARATION.md).

### Changing an existing course

- **Changing a course's content.** Update its map in the same change. Publishing reports new items as unmapped and removed items as no longer in the course.
- **Changing only a map.** Republish the course. CI fails if a public course's published map differs from `concept-maps/<course-id>.json`.
- **Private courses already in D1.** Generate a statement that rewrites only the course's concept tags and keeps every other part of the live course:
  ```sh
  node scripts/concept-map.mjs sql /private/input/manifest.json /private/input/concept-map.json > concept-map-update.sql
  ```
  It writes nothing unless the live course still has the same days in the same order, and its closing `SELECT` shows how many tags were written. Back up the live manifest first, then apply it with `npx wrangler d1 execute cpp-refresh --remote --file=concept-map-update.sql` from `worker/`. For MIT 6.4210, use the manifest the generator writes.

## Checks

| Where | What runs |
|---|---|
| `node scripts/concept-map.mjs check` | Concept list valid: unique IDs, known topics, definitions, no unknown links, no loops, every moved ID pointing at a concept. Every committed map complete and valid. |
| `node tests/concept-graph.mjs` | Every published item mapped. Each course one connected map. No invented concepts. Expected bridges between courses. The fallback for unmapped courses. Layout performance. |
| `scripts/publish-course.mjs`, MIT generator, `prepare-private-course.mjs` | Refuse to publish an incomplete or invalid map. |
| CI | *Course publishing checks* runs all of the above. *Book quota checks* runs the private packaging test. *Android development checks* runs the graph test. |

## Public Concept Mind library

The Learn Worker serves the searchable directory at `/concepts/` and a permanent page at `/concepts/<registry-id>/` for each term. When adding a registry entry, include a short original worked example in `worker/src/concept-examples.js`. The public definitions, relationships, directory and sitemap come from the registry. Course links come from published cm2 tags. Public courses link to the matching day and item. For a private course with an access grant, D1 checks for matching tags and returns only listing fields. Private lesson titles, resource links, PDFs and user state stay out of public responses.

Run `node worker/tests/site-security.mjs` and `node worker/tests/private-courses.mjs` to check the public pages and authorization boundary.
