import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateHostedCourseCatalog, COURSE_CATALOG_PATH, MAX_CATALOG_BYTES } from "../../course-catalog.mjs";
import { buildHostedCourseCatalog } from "../../course-catalog-build.mjs";
import { hostedCourseCatalogResponse } from "../src/course-catalog.js";
import { homePage } from "../src/home.js";

const sources=new Map(await Promise.all(["data.js","python-robotics/data.js"].map(async file=>
  [file,await readFile(new URL("../../"+file,import.meta.url),"utf8")])));
const catalog=await buildHostedCourseCatalog(path=>{
  assert.ok(sources.has(path));
  return sources.get(path);
});
const request = method => new Request("https://learn.societyofmind.co" + COURSE_CATALOG_PATH, { method });
const fetchSource = async (url, options) => {
  assert.equal(url.origin, "https://ddlyrabbit.github.io");
  const file=url.pathname.slice("/knowledge_fountain/".length);
  assert.ok(sources.has(file));
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "manual");
  assert.equal(options.headers, undefined);
  return new Response(sources.get(file));
};

test("shared web and offline snapshot loads C++ and the real two-day Python course", () => {
  const [cpp, python] = catalog.courses;
  assert.equal(cpp.id, "cpp");
  assert.equal(cpp.plan.days.length, 21);
  assert.equal(cpp.progressKey, "cpp-refresh-progress-v1");
  assert.ok(!Object.hasOwn(cpp.plan, "curriculumEvidence"));
  assert.equal(python.status, "available");
  assert.equal(python.plan.days.length,2);
  assert.ok(!Object.hasOwn(cpp,"syncBooks")&&!Object.hasOwn(python,"syncBooks"));
  const html = homePage();
  assert.match(html, /href="\/c\+\+\/".*data-key="cpp-refresh-progress-v1"/);
  assert.match(html, /Python for robotics/);
  assert.match(html, /href="\/python-robotics\/"/);
  assert.equal(validateHostedCourseCatalog(catalog), catalog);
});

test("rejects malformed schema, invalid URLs and unsupported markup", () => {
  for (const change of [
    c => c.schemaVersion = 2,
    c => c.courses[1].plan = {},
    c => c.courses[0].path = "/invalid?path/",
    c => c.courses[0].plan.days[0].build = "<span>Not approved markup</span>",
    c => c.courses[0].plan.days[0].concepts[0].watch = "ftp://example.org/resource",
    c => c.courses[0].plan.days[0].concepts[0].watch = "https://learn.societyofmind.co/",
    c => c.courses[0].plan.days[0].concepts[0].readOptions = {},
    c => c.courses[0].plan = { days: [] },
    c => {const d=c.courses[0].plan.days.find(day=>day.refs.length);d.refs.push(d.refs[0]);},
    c => {const d=c.courses[0].plan.days.find(day=>day.problems.length>1);d.slots.problems=Array(d.problems.length).fill("same-slot");},
    c => {c.courses[0].plan.days[0].concepts[0].slug="incompatible--slug";},
    c => {c.courses.shift();}
  ]) {
    const invalid = structuredClone(catalog);
    change(invalid);
    assert.throws(() => validateHostedCourseCatalog(invalid), /Invalid course catalog/);
  }
});

test("fixed anonymous endpoint returns the same snapshot, knows HEAD, and refuses writes", async () => {
  const response = await hostedCourseCatalogResponse(request("GET"), fetchSource);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.deepEqual(await response.json(), catalog);
  const head = await hostedCourseCatalogResponse(request("HEAD"), fetchSource);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const rejected = await hostedCourseCatalogResponse(request("POST"), () => assert.fail("Unexpected fetch"));
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get("allow"), "GET, HEAD");
});

test("redirected, oversized and invalid upstream responses fail closed", async () => {
  for (const upstream of [
    () => Response.redirect("https://example.org", 302),
    () => new Response("too large", { headers: { "Content-Length": String(MAX_CATALOG_BYTES + 1) } }),
    () => new Response("not a course")
  ]) {
    const result = await hostedCourseCatalogResponse(request("GET"), async () => upstream());
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
});
