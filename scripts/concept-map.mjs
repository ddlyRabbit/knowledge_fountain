#!/usr/bin/env node
// Concept map authoring. See CONCEPTS.md.
//
//   node scripts/concept-map.mjs check
//   node scripts/concept-map.mjs draft  <course-id | manifest.json>          > concept-map.json
//   node scripts/concept-map.mjs review <course-id | manifest.json> [map.json] > review.md
//   node scripts/concept-map.mjs sql    <manifest.json> [map.json]               > update.sql
//
// A course ID means a public course (concept-maps/<id>.json) or the MIT
// course (private-manipulation, built offline from the committed exercises) or
// Multi-robot planning (private-multi-robot-planning, from multi-robot-planning/).
// A manifest path means a private course bundle; its map defaults to the
// concept-map.json beside it.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { applyMap, checkMap, checkRegistry, draftMap, mapUpdateSQL, reviewSheet } from "../concept-map-tools.mjs";
import { concepts } from "../concept-registry.mjs";

const root = new URL("../", import.meta.url);
const json = async file => JSON.parse(await readFile(file, "utf8"));
const catalog = await json(new URL("worker/published/course-catalog-v1.json", root));

async function mit(){
  const tools = await import("../manipulation/tools/build-course.mjs");
  return { course: tools.plainManifest(await tools.offlineChapters()), map: tools.CONCEPT_MAP };
}
async function source(name, mapFile){
  if (name === "private-manipulation") return mit();
  if (name === "private-multi-robot-planning") {
    const tools = await import("../multi-robot-planning/tools/build-course.mjs");
    const map = await json(new URL("multi-robot-planning/concept-map.json", root));
    return { course: { ...tools.CARD, plan: await tools.plan() }, map };
  }
  const known = catalog.courses.find(c => c.id === name);
  if (known) {
    const map = await json(new URL("concept-maps/" + name + ".json", root)).catch(() => null);
    return { course: known, map };
  }
  const course = await json(name);
  const map = await json(mapFile || join(dirname(name), "concept-map.json")).catch(() => null);
  return { course, map };
}

const [command, name, mapFile] = process.argv.slice(2);
try {
  if (command === "check") {
    const errors = checkRegistry().map(e => "Concept list: " + e);
    const all = [...catalog.courses.filter(c => c.status === "available").map(c => c.id), "private-manipulation", "private-multi-robot-planning"];
    for (const id of all) {
      const { course, map } = await source(id);
      if (!map) { errors.push(id + ": no concept map"); continue; }
      errors.push(...checkMap(course, map).map(e => id + ": " + e));
    }
    if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
    else console.log("Concept list (" + concepts.length + " concepts) and maps are valid: " + all.join(", "));
  } else if (command === "draft" && name) {
    const { course } = await source(name);
    const { map, proposals } = draftMap(course);
    console.log(JSON.stringify(map, null, 2));
    if (proposals.length) console.error("Possible new concepts (propose them in concept-registry.mjs or map to existing ones):\n" +
      proposals.map(p => "  " + p.name + " — " + p.items.join(", ")).join("\n"));
    const empty = Object.entries(map.items).filter(([, v]) => !v).map(([k]) => k);
    if (empty.length) console.error("No suggestion for " + empty.length + " items; fill them in by hand.");
  } else if (command === "review" && name) {
    const { course, map } = await source(name, mapFile);
    if (!map) throw Error("No concept map found for " + name);
    const errors = checkMap(course, map);
    const mapped = errors.length ? course : applyMap(course, map);
    if (errors.length) console.error("The map is not complete yet:\n  " + errors.join("\n  "));
    const others = [];
    for (const id of [...catalog.courses.filter(c => c.status === "available").map(c => c.id), "private-manipulation", "private-multi-robot-planning"]) {
      if (id === course.id) continue;
      const other = await source(id);
      if (other.map && !checkMap(other.course, other.map).length) others.push(applyMap(other.course, other.map));
    }
    process.stdout.write(reviewSheet(mapped, others, map));
  } else if (command === "sql" && name) {
    // For a private course already in D1: update only its concept tags.
    const { course, map } = await source(name, mapFile);
    if (!map) throw Error("No concept map found for " + name);
    process.stdout.write(mapUpdateSQL(course, map));
  } else {
    console.error("Usage: node scripts/concept-map.mjs check | draft <course> | review <course> [map.json] | sql <manifest.json> [map.json]");
    process.exitCode = 2;
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
