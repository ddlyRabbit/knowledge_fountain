import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, rename, writeFile, unlink, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildHostedCourseCatalog, checkPublishedCatalog, promoteCourses } from "../course-catalog-build.mjs";

const root = new URL("../", import.meta.url);
const artifactPath = "worker/published/course-catalog-v1.json";
const output = new URL(artifactPath, root);
const args = process.argv.slice(2);
const previous = checkPublishedCatalog(JSON.parse(await readFile(output, "utf8")));
const readSource = file => readFile(new URL(file, root), "utf8");
async function checkReadFiles(snapshot) {
  for (const course of snapshot.courses) {
    if (course.status !== "available") continue;
    for (const day of course.plan.days) for (const concept of day.concepts) {
      if (!concept.slug) continue;
      const folder = course.id === "cpp" ? "" : course.path.slice(1);
      const path = folder + "read/lessons/" + concept.slug + ".html";
      const info = await stat(new URL(path, root)).catch(() => null);
      assert.ok(info?.isFile() && info.size > 0, "Course " + course.id + " day " + day.num + ": missing Read file " + path);
    }
  }
}

if (args.length === 1 && args[0] === "--check") {
  await checkReadFiles(previous);
  console.log("Published catalog is valid for installed v1 clients:", previous.courses.map(c => c.id).join(", "));
} else if (args.length === 2 && args[0] === "--review" && /^[a-f0-9]{40}$/.test(args[1])) {
  await checkReadFiles(previous);
  const base = args[1];
  const git = (...cmd) => execFileSync("git", cmd, { cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const tree = /^0+$/.test(base) ? "" : git("ls-tree", base, "--", artifactPath);
  if (!tree) {
    assert.deepEqual(previous, await buildHostedCourseCatalog(readSource), "Initial publication must exactly match reviewed course sources");
  } else {
    const prior = checkPublishedCatalog(JSON.parse(git("show", base + ":" + artifactPath)));
    const active = new Map(previous.courses.map(c => [c.id, c]));
    for (const course of prior.courses) assert.ok(active.has(course.id), "Published course removal requires a migration: " + course.id);
    const old = new Map(prior.courses.map(c => [c.id, c]));
    const changed = previous.courses.filter(c => JSON.stringify(c) !== JSON.stringify(old.get(c.id))).map(c => c.id);
    const result = await promoteCourses(prior, changed, readSource);
    assert.deepEqual(result.rejected, [], "A changed snapshot must come from a valid course promotion");
    assert.deepEqual(previous, result.catalog, "Publish using node scripts/publish-course.mjs <course-id>; don't edit the generated catalog");
  }
  console.log("Published changes match validated source promotions.");
} else if (!args.length || args.some(id => !/^[a-z][a-z0-9-]{0,39}$/.test(id))) {
  console.error("Usage: node scripts/publish-course.mjs <course-id> [more-course-ids] | --check");
  process.exitCode = 1;
} else {
  const result = await promoteCourses(previous, args, readSource, undefined, checkReadFiles);
  if (result.published.length && JSON.stringify(result.catalog) !== JSON.stringify(previous)) {
    const temp = new URL(output.href + "." + process.pid + ".tmp");
    try {
      await writeFile(temp, JSON.stringify(result.catalog, null, 2) + "\n", { flag: "wx" });
      await rename(temp, output);
    } finally {
      await unlink(temp).catch(error => { if (error.code !== "ENOENT") throw error; });
    }
  }
  for (const id of result.published) console.log("Ready to publish:", id);
  for (const { id, reason } of result.rejected) {
    console.error("Not published:", id + ".", reason, "Previous published version, if any, is unchanged.");
  }
  // A partial promotion writes successes but returns nonzero so the author sees the rejected edits.
  if (result.rejected.length) process.exitCode = 1;
}
