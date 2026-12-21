#!/usr/bin/env node
// Builds the private Multi-robot planning course bundle for
// worker/scripts/prepare-private-course.mjs, plus the staging SQL that lets
// the Learn Worker import each PDF from its open source.
//
//   node multi-robot-planning/tools/build-course.mjs /private/mrp-bundle
//   node worker/scripts/prepare-private-course.mjs /private/mrp-bundle /private/mrp-out --all-signed-in
//
// The bundle holds manifest.json, documents.json, concept-map.json, pdfs/ and
// stage-imports.sql. Every PDF is downloaded and checked against the size
// and SHA-256 in sources.json; a changed source stops the build. Books with
// unit "your copy" are not hosted: each learner adds their own copy.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyMap } from "../../concept-map-tools.mjs";
import { OWN_COPY_UNIT, validateHostedCourse } from "../../course-catalog.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
export const COURSE_ID = "private-multi-robot-planning";

export const CARD = {
  id: COURSE_ID, status: "available", mark: "MRP",
  eyebrow: "CMU 16-891 · Spring 2026 · Jiaoyang Li",
  title: "Multi-robot planning",
  tagline: "Follow CMU 16-891's lecture order with annotatable papers, public lectures and code, from multi-agent path finding to multi-agent learning.",
  stats: [["25", "days"], ["21", "lectures"], ["41", "course PDFs"], ["1", "capstone"]],
  topics: ["Multi-agent path finding", "Conflict-based search", "PIBT and LaCAM", "Task allocation", "Robust execution",
    "Robot dynamics", "Decentralized planning", "Lifelong planning", "Multi-agent RL", "Learning and search"],
  code: "paths = cbs(starts, goals)\nassert conflict_free(paths)",
  path: "/" + COURSE_ID + "/", progressKey: "som-" + COURSE_ID + "-progress-v1",
};

export async function plan() {
  const source = await readFile(join(ROOT, "data.js"), "utf8");
  const window = {};
  new Function("window", source)(window);
  return window.PLAN;
}

export async function manifest() {
  const course = { ...CARD, plan: await plan() };
  const map = JSON.parse(await readFile(join(ROOT, "concept-map.json"), "utf8"));
  return validateHostedCourse(applyMap(course, map), { maxBooks: 100 });
}

export async function sources() {
  return JSON.parse(await readFile(join(ROOT, "sources.json"), "utf8"));
}

// The revision prepare-private-course.mjs derives from a PDF's digest.
export const revisionOf = sha256 => parseInt(sha256.slice(0, 10), 16) + 1;

const q = value => "'" + String(value).replaceAll("'", "''") + "'";

// Existing PR #82 courses already have the textbook. Stage just the new
// decks and expose them only after every revision has passed read-back.
export function slideUpdate(course, rows, decks) {
  const id = q(COURSE_ID);
  const sql = decks.map(({id:book}) => {
    const {sha256, size} = rows[book];
    return `INSERT OR IGNORE INTO private_course_documents(course,book,size,name,revision)
SELECT course,book,size,book || '.pdf',revision FROM private_master_import
WHERE course=${id} AND book=${q(book)} AND revision=${revisionOf(sha256)}
AND size=${size} AND sha256=${q(sha256)} AND state='verified';`;
  });
  const fields = [], guards = [];
  function patch(path, value) { fields.push(q(path), "json(" + q(JSON.stringify(value)) + ")"); }
  patch("$.stats[2]", course.stats[2]);
  patch("$.plan.booklist", course.plan.booklist);
  patch("$.plan.books.rows[#]", course.plan.books.rows.at(-1));
  for (const [i, day] of course.plan.days.entries()) {
    const path = "$.plan.days["+i+"]";
    if (day.refs.some(r => r.b === "springer-handbook" || r.b === "korsah-2013")) {
      guards.push("json_extract(manifest,"+q(path+".n")+")="+q(day.n));
      patch(path+".depth", day.depth);
    }
    const lesson = day.concepts[0];
    if (!lesson?.readOptions.some(o => o.url.includes("/books/marl-"))) continue;
    guards.push("json_extract(manifest,"+q(path+".concepts[0].id")+")="+q(lesson.id));
    patch(path+".concepts[0].readTitle", lesson.readTitle);
    patch(path+".concepts[0].readOptions", lesson.readOptions);
  }
  const expected = Object.entries(rows).map(([key,row]) => "("+q(key)+","+revisionOf(row.sha256)+")");
  sql.push(`WITH expected(book, revision) AS (VALUES ${expected.join(",")})
UPDATE private_courses SET manifest=json_set(manifest,${fields.join(",")})
WHERE id=${id} AND json_array_length(manifest,'$.plan.booklist')=34
AND ${guards.join(" AND ")}
AND NOT EXISTS (SELECT book,revision FROM expected EXCEPT SELECT book,revision FROM private_course_documents WHERE course=${id});
SELECT changes() AS upgraded;`);
  return sql.join("\n")+"\n";
}

async function download(book, row) {
  let response;
  // Publishers' CDNs sometimes fail a request (HTTP 5xx); retry those briefly.
  for (let attempt = 1; ; attempt++) {
    response = await fetch(row.source, { headers: { Accept: "application/pdf", "User-Agent": "Mozilla/5.0 (compatible; Learn course builder)" } });
    if (response.ok || response.status < 500 || attempt === 4) break;
    await new Promise(done => setTimeout(done, 2000 * attempt));
  }
  if (!response.ok) throw Error(book + ": HTTP " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (bytes.length !== row.size || digest !== row.sha256) throw Error(book + ": the source changed (size or SHA-256); review it and update sources.json");
  return bytes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const out = process.argv[2];
  if (!out) { console.error("Usage: node multi-robot-planning/tools/build-course.mjs <new-bundle-dir>"); process.exit(2); }
  const course = await manifest();
  const rows = await sources();
  const hosted = course.plan.booklist.filter(book => book.unit !== OWN_COPY_UNIT);
  const missing = hosted.filter(book => !rows[book.id]).map(book => book.id);
  if (missing.length) throw Error("No source for " + missing.join(", "));
  await mkdir(join(out, "pdfs"), { recursive: true });
  const slidesOnly = process.argv[3] === "--slides-only";
  const selected = slidesOnly ? hosted.filter(book => book.id.startsWith("marl-")) : hosted;
  const documents = [], staging = [];
  for (const book of selected) {
    const row = rows[book.id];
    await writeFile(join(out, "pdfs", book.id + ".pdf"), await download(book.id, row));
    documents.push({ book: book.id, name: book.id + ".pdf", size: row.size, pages: row.pages, sha256: row.sha256 });
    staging.push("INSERT OR IGNORE INTO private_master_import(course,book,revision,source,size,sha256,state) VALUES (" +
      [q(COURSE_ID), q(book.id), revisionOf(row.sha256), q(row.source), row.size, q(row.sha256), q("queued")].join(",") + ");");
    console.log("ok", book.id);
  }
  await writeFile(join(out, "stage-imports.sql"), [
    "-- Queue each course PDF for the Worker's verified import from its open source.",
    "-- Apply after the Worker with the MRP source allowlist is deployed.",
    ...staging,
    "SELECT state, COUNT(*) AS n FROM private_master_import WHERE course='" + COURSE_ID + "' GROUP BY state;",
    "",
  ].join("\n"));
  if (slidesOnly) {
    await writeFile(join(out, "activate-slides.sql"), slideUpdate(course, rows, selected));
    console.log("Slide update ready:", selected.length, "decks");
  } else {
    await writeFile(join(out, "manifest.json"), JSON.stringify(course));
    await writeFile(join(out, "documents.json"), JSON.stringify(documents, null, 1));
    await writeFile(join(out, "concept-map.json"), await readFile(join(ROOT, "concept-map.json")));
    console.log("Bundle ready:", documents.length, "hosted PDFs,", course.plan.booklist.length - documents.length, "learner copies");
  }
}
