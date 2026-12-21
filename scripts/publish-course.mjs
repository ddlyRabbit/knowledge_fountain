import {applyMap} from "../concept-map-tools.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, rename, writeFile, unlink, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildHostedCourseCatalog, checkPublishedCatalog, promoteCourses, retainLegacyCourses } from "../course-catalog-build.mjs";
import { COURSES, RETIRED_COURSES } from "../courses.mjs";

const root = new URL("../", import.meta.url);
const artifactPath = "worker/published/course-catalog-v1.json";
const output = new URL(artifactPath, root);
const legacyPath = "worker/published/legacy-public-courses.json";
const legacyOutput = new URL(legacyPath, root);
const legacy = JSON.parse(await readFile(legacyOutput, "utf8"));
const args = process.argv.slice(2);
const previous = checkPublishedCatalog(JSON.parse(await readFile(output, "utf8")));
const readSource = file => readFile(new URL(file, root), "utf8");
// Every public course needs a reviewed concept map before it can publish.
// See CONCEPTS.md. The map is written into the course as cm2 day tags.
async function conceptMap(course){
  const file="concept-maps/"+course.id+".json";
  const text=await readSource(file).catch(()=>{throw Error("Missing "+file+": every published course needs a concept map (see CONCEPTS.md)")});
  return applyMap(course,JSON.parse(text));
}
async function checkReadFiles(snapshot,index=false) {
  for (const course of snapshot.courses) {
    if (course.status !== "available") continue;
    for (const day of course.plan.days) for (const concept of day.concepts) {
      if (!concept.slug) continue;
      const folder = course.id === "cpp" ? "" : course.path.slice(1);
      const path = folder + "read/lessons/" + concept.slug + ".html";
      const info = await stat(new URL(path, root)).catch(() => null);
      assert.ok(info?.isFile() && info.size > 0, "Course " + course.id + " day " + day.num + ": missing Read file " + path);
    }
    const mapped=await conceptMap(course);
    if(index)course.plan.days.forEach((day,i)=>{day.topics=mapped.plan.days[i].topics});
    else assert.deepEqual(course.plan.days.map(d=>d.topics),mapped.plan.days.map(d=>d.topics),
      "Course "+course.id+": its concept map changed since it was published. Run node scripts/publish-course.mjs "+course.id);
  }
}
const indexReadFiles=snapshot=>checkReadFiles(snapshot,true);
const retired = id => Object.hasOwn(RETIRED_COURSES, id) && !COURSES.some(c => c.id === id);

if (args.length === 1 && args[0] === "--check") {
  await checkReadFiles(previous);
  assert.deepEqual(legacy,retainLegacyCourses(previous,previous,legacy),"Invalid legacy Read compatibility records");
  console.log("Published catalog is valid for current and legacy clients:", previous.courses.map(c => c.id).join(", "));
} else if (args.length === 2 && args[0] === "--review" && /^[a-f0-9]{40}$/.test(args[1])) {
  await checkReadFiles(previous);
  const base = args[1];
  const git = (...cmd) => execFileSync("git", cmd, { cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const tree = /^0+$/.test(base) ? "" : git("ls-tree", base, "--", artifactPath);
  if (!tree) {
    assert.deepEqual(previous, await buildHostedCourseCatalog(readSource), "Initial publication must exactly match reviewed course sources");
    assert.deepEqual(legacy,retainLegacyCourses(previous,previous),"Unexpected legacy snapshot");
  } else {
    const prior = checkPublishedCatalog(JSON.parse(git("show", base + ":" + artifactPath)));
    const active = new Map(previous.courses.map(c => [c.id, c]));
    for (const course of prior.courses) assert.ok(active.has(course.id) || retired(course.id), "Published course removal requires a migration: " + course.id);
    // A retired course leaves the catalog; everything else must still promote unchanged.
    const kept = { ...prior, courses: prior.courses.filter(c => active.has(c.id)) };
    const old = new Map(prior.courses.map(c => [c.id, c]));
    const changed = previous.courses.filter(c => JSON.stringify(c) !== JSON.stringify(old.get(c.id))).map(c => c.id);
    const result = await promoteCourses(checkPublishedCatalog(kept), changed, readSource,undefined,indexReadFiles);
    assert.deepEqual(result.rejected, [], "A changed snapshot must come from a valid course promotion");
    assert.deepEqual(previous, result.catalog, "Publish using node scripts/publish-course.mjs <course-id>; don't edit the generated catalog");
    const legacyTree = git("ls-tree",base,"--",legacyPath);
    const legacyBefore = legacyTree ? JSON.parse(git("show",base+":"+legacyPath)) : [];
    assert.deepEqual(legacy,retainLegacyCourses(kept,result.catalog,legacyBefore),"Legacy records must come from previous reviewed snapshots");
  }
  console.log("Published changes match validated source promotions.");
} else if (args.length === 2 && args[0] === "--retire") {
  // Remove a published course listed in RETIRED_COURSES. Its learners keep
  // their local progress; the replacement course is named there.
  const id = args[1];
  assert.ok(retired(id), "List " + id + " in RETIRED_COURSES (courses.mjs) with where it moved before retiring it");
  assert.ok(previous.courses.some(c => c.id === id), id + " is not in the published catalog");
  const catalog = checkPublishedCatalog({ ...previous, courses: previous.courses.filter(c => c.id !== id) });
  const compatible = retainLegacyCourses(catalog, catalog, legacy);
  await writeFile(output, JSON.stringify(catalog, null, 2) + "\n");
  await writeFile(legacyOutput, JSON.stringify(compatible, null, 2) + "\n");
  console.log("Retired:", id, "·", RETIRED_COURSES[id]);
} else if (!args.length || args.some(id => !/^[a-z][a-z0-9-]{0,39}$/.test(id))) {
  console.error("Usage: node scripts/publish-course.mjs <course-id> [more-course-ids] | --check | --retire <course-id>");
  process.exitCode = 1;
} else {
  const result = await promoteCourses(previous, args, readSource, undefined, indexReadFiles);
  if (result.published.length && JSON.stringify(result.catalog) !== JSON.stringify(previous)) {
    const compatible = retainLegacyCourses(previous,result.catalog,legacy);
    const jobs=[[output,result.catalog],[legacyOutput,compatible]];
    const staged=jobs.map(([dest,data])=>({dest,data,temp:new URL(dest.href+"."+process.pid+".tmp")}));
    try {
      for(const {temp,data} of staged) await writeFile(temp,JSON.stringify(data,null,2)+"\n",{flag:"wx"});
      // Stage both before promoting either. CI reviews both files together.
      for(const {temp,dest} of staged) await rename(temp,dest);
    } finally {
      for(const {temp} of staged) await unlink(temp).catch(error=>{if(error.code!=="ENOENT")throw error;});
    }
  }
  for (const id of result.published) console.log("Ready to publish:", id);
  for (const { id, reason } of result.rejected) {
    console.error("Not published:", id + ".", reason, "Previous published version, if any, is unchanged.");
  }
  // A partial promotion writes successes but returns nonzero so the author sees the rejected edits.
  if (result.rejected.length) process.exitCode = 1;
}
