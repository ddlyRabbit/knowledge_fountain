import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { compatibleHostedCourseCatalog, validateHostedCourseCatalog, COURSE_CATALOG_PATH, OPTIONAL_READ_CATALOG_PATH, MAX_CATALOG_BYTES } from "../../course-catalog.mjs";
import { promoteCourses, retainLegacyCourses } from "../../course-catalog-build.mjs";
import { COURSES } from "../../courses.mjs";
import { createHostedCourseCatalogResponse, publishedRuntimeCourses } from "../src/course-catalog.js";
import worker from "../src/index.js";
import catalog from "../published/course-catalog-v1.json" with { type: "json" };
import { homePage } from "../src/home.js";
import { courseNotebooks } from "../../notebook-copies.mjs";

const sources=new Map(await Promise.all(["data.js","python-robotics/data.js","multi-robot-planning/data.js"].map(async file=>
  [file,await readFile(new URL("../../"+file,import.meta.url),"utf8")])));
const request = method => new Request("https://learn.societyofmind.co" + COURSE_CATALOG_PATH, { method });
const readEdited = (edits = {}) => async file => {
  assert.ok(sources.has(file));
  const src = sources.get(file);
  const value = JSON.parse(src.match(/^\s*window\.PLAN\s*=\s*(\{[\s\S]*\})\s*;?\s*$/)[1]);
  edits[file]?.(value);
  return "window.PLAN=" + JSON.stringify(value) + ";";
};
test("shared web and offline snapshot loads C++ and the real five-day Python course", () => {
  const [cpp, python] = catalog.courses;
  assert.equal(cpp.id, "cpp");
  assert.equal(cpp.plan.days.length, 21);
  assert.equal(cpp.progressKey, "cpp-refresh-progress-v1");
  assert.ok(!Object.hasOwn(cpp.plan, "curriculumEvidence"));
  assert.equal(python.status, "available");
  assert.equal(python.plan.days.length,5);
  assert.ok(!Object.hasOwn(cpp,"syncBooks")&&!Object.hasOwn(python,"syncBooks"));
  const html = homePage(publishedRuntimeCourses);
  assert.match(html, /href="\/c\+\+\/".*data-key="cpp-refresh-progress-v1"/);
  assert.match(html, /Python for robotics/);
  assert.match(html, /href="\/python-robotics\/"/);
  assert.equal(validateHostedCourseCatalog(catalog), catalog);
});

test("Python labs use the existing per-course Drive copy path", async () => {
  const python = catalog.courses.find(c => c.id === "python-robotics");
  assert.equal(python.progressKey, "python-robotics-progress-v1");
  assert.deepEqual(python.plan.days.map(d => d.n),
    ["py-telemetry-day-1", "py-telemetry-day-2", "py-telemetry-day-3", "py-telemetry-day-4", "py-telemetry-day-5"]);
  const notebooks = courseNotebooks(python.plan.days);
  assert.deepEqual(notebooks.map(n => n.name),
    ["01-python-files.ipynb", "02-numpy-arrays.ipynb", "03-environment-loops.ipynb", "04-pytorch-training.ipynb", "05-experiment-scripts.ipynb"]);
  assert.equal(new Set(notebooks.map(n => n.ref)).size, 1);
  for (const notebook of notebooks) {
    assert.match(notebook.ref, /^[a-f0-9]{40}$/);
    const starter = JSON.parse(await readFile(new URL("../../" + notebook.path, import.meta.url), "utf8"));
    assert.equal(starter.nbformat, 4);
    const cells = starter.cells.map(cell => cell.source.join(""));
    if (notebook.name.startsWith("05-")) {
      assert.ok(cells.some(cell => cell.startsWith("%%writefile lab_run.py")));
      assert.ok(cells.some(cell => cell.startsWith("!python lab_run.py")));
    } else assert.ok(cells.some(cell => cell.includes("episodes.csv") && cell.includes("config.json")));
    assert.ok(cells.some(cell => cell.includes("raise NotImplementedError")));
  }
});

test("Python lab Read examples match the check cells in their linked notebooks", async () => {
  const python = catalog.courses.find(c => c.id === "python-robotics");
  for (const day of python.plan.days) {
    const lab = day.concepts.find(c => c.readTitle === "Hands-on lab");
    const [notebook] = courseNotebooks([day]);
    const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
    const page = await read(new URL(lab.read).pathname.slice(1));
    const { cells } = JSON.parse(await read(notebook.path));
    const examples = [...page.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)];
    const checks = cells.filter((cell, i) => cell.cell_type === "code" &&
      cells[i - 1]?.source.join("").includes("# TODO"));
    assert.equal(examples.length, day.num === 4 ? 11 : 10);
    assert.equal(checks.length, examples.length);
    examples.forEach(([, example], i) => {
      assert.ok(checks[i].source.join("").includes(example.trim().replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&amp;","&")), lab.slug + " exercise " + (i + 1));
    });
  }
});

test("Watch-only concepts use the common schema; legacy public v1 stays compatible", async () => {
  const edited = structuredClone(catalog);
  const concept = edited.courses[1].plan.days[0].concepts[0];
  delete concept.read; delete concept.readTitle; delete concept.slug;
  concept.readOptions = [];
  concept.watch = "https://www.youtube.com/watch?v=NrfIikpUVXQ";
  assert.equal(validateHostedCourseCatalog(edited), edited);
  assert.throws(() => createHostedCourseCatalogResponse(edited), /Invalid course catalog/);
  const fallback = retainLegacyCourses(catalog, edited);
  assert.deepEqual(fallback,[catalog.courses[1]]);
  assert.deepEqual(compatibleHostedCourseCatalog(edited,fallback), catalog);
  assert.equal(compatibleHostedCourseCatalog(edited,[]).courses.length,catalog.courses.length-1);
  assert.throws(()=>compatibleHostedCourseCatalog({...edited,courses:[{...edited.courses[1],id:"cpp",path:"/c++/",progressKey:"cpp-refresh-progress-v1"}]}),/C\+\+ missing/);
  assert.equal(createHostedCourseCatalogResponse(edited,{requireRead:false})(request("GET")).status,200);
  const capable = await worker.fetch(new Request("https://learn.societyofmind.co"+OPTIONAL_READ_CATALOG_PATH),{});
  assert.equal(capable.status,200);
  assert.deepEqual(await capable.json(),catalog);
  concept.watch = ""; delete concept.watchSteps;
  assert.throws(() => validateHostedCourseCatalog(edited), /concept has no available resource/);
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
  const response = await worker.fetch(request("GET"), {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.deepEqual(await response.json(), catalog);
  const head = await worker.fetch(request("HEAD"), {});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const rejected = await worker.fetch(request("POST"), {});
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get("allow"), "GET, HEAD");
});


test("a broken Python edit keeps last-good Python while C++ updates for a fresh client", async () => {
  const edit = readEdited({
    "data.js": plan => { plan.days[0].build = "First step<br />Second step"; },
    "python-robotics/data.js": plan => { plan.days[0].badAuthorField = "not part of v1"; },
  });
  const result = await promoteCourses(catalog, ["python-robotics", "cpp"], edit);
  assert.deepEqual(result.published, ["cpp"]);
  assert.equal(result.rejected.length, 1);
  assert.match(result.rejected[0].reason, /python-robotics.*plan\.days\[0\]\.badAuthorField.*unexpected/);
  assert.equal(result.catalog.courses[0].plan.days[0].build, "<p>First step</p><p>Second step</p>");
  assert.deepEqual(result.catalog.courses[1], catalog.courses[1]);
  assert.notEqual(result.catalog.courses[0].plan.days[0].build, catalog.courses[0].plan.days[0].build);
  const fetchWithoutSource = createHostedCourseCatalogResponse(result.catalog);
  const response = await fetchWithoutSource(request("GET"));
  assert.equal(response.status, 200);
  const fresh = validateHostedCourseCatalog(await response.json());
  assert.deepEqual(fresh, result.catalog);
  const warm = structuredClone(catalog);
  assert.notDeepEqual(warm, fresh);
  assert.deepEqual(warm.courses[1], fresh.courses[1]);
});

test("malformed markup and new invalid courses cannot replace a published course", async () => {
  const broken = readEdited({ "python-robotics/data.js": plan => {
    plan.days[0].build = "First<br onload=x>Second";
  }});
  const py = COURSES.find(course => course.id === "python-robotics");
  const registry = [...COURSES, { ...py, id: "new-course", path: "/new-course/", progressKey: "new-course-v1" }];
  const result = await promoteCourses(catalog, ["python-robotics", "new-course"], broken, registry);
  assert.deepEqual(result.published, []);
  assert.deepEqual(result.rejected.map(item => item.id), ["python-robotics", "new-course"]);
  assert.match(result.rejected[0].reason, /plan\.days\[0\]\.build.*markup element/);
  assert.equal(result.catalog, catalog);
  assert.ok(!result.catalog.courses.some(c => c.id === "new-course"));
});

test("a published course cannot change its URL, progress identity or status implicitly", async () => {
  for (const overrides of [{ progressKey: "new-progress-key" }, { status: "coming-soon", path: undefined }]) {
    const registry = COURSES.map(c => c.id === "python-robotics" ? { ...c, ...overrides } : c);
    const result = await promoteCourses(catalog, ["python-robotics"], readEdited(), registry);
    assert.equal(result.published.length, 0);
    assert.equal(result.rejected.length, 1);
    assert.equal(result.catalog, catalog);
  }
});

test("oversized or invalid published artifacts fail before the endpoint can serve them", () => {
  const garbage=structuredClone(catalog);
  garbage.courses[1].plan.days[0].build="<button>Invalid</button>";
  assert.throws(() => createHostedCourseCatalogResponse(garbage), /markup element/);
  const oversized=structuredClone(catalog);
  for (const day of oversized.courses[0].plan.days) day.topics.push(...Array(12).fill("x".repeat(16000)));
  assert.ok(Buffer.byteLength(JSON.stringify(oversized)) > MAX_CATALOG_BYTES);
  assert.throws(() => createHostedCourseCatalogResponse(oversized), /exceeds v1 size limit/);
});
