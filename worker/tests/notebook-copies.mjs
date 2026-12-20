// Local only: the real Worker routes and statements against in-memory SQLite.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createWorker } from "../src/index.js";
import { sha256Hex } from "../src/s3.js";
import { publishedRuntimeCourses } from "../src/course-catalog.js";
import { validCopies } from "../src/notebook-copies.js";

const worker = createWorker([...publishedRuntimeCourses, { id: "public-notebooks", status: "available", syncBooks: [] }]);
const sqlite = new DatabaseSync(":memory:");
const DB = {
  prepare(sql) {
    const stmt = () => sqlite.prepare(sql);
    const binding = args => ({
      bind: (...values) => binding(values),
      first: async () => stmt().get(...args) ?? null,
      run: async () => stmt().run(...args),
      all: async () => ({ results: stmt().all(...args) }),
    });
    return binding([]);
  },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try { for (const s of statements) await s.run(); sqlite.exec("COMMIT"); }
    catch (e) { sqlite.exec("ROLLBACK"); throw e; }
  },
};
const env = { DB };
const tokenA = "notebook_account_A_000000000000000";
const tokenB = "notebook_account_B_000000000000000";
async function call(method, token, course, body, origin) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (origin) headers.Origin = origin;
  const r = await worker.fetch(new Request("https://api.example.test/courses/" + course + "/notebooks", {
    method, headers, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  }), env);
  return { status: r.status, json: await r.json().catch(() => null) };
}
const key = name => "RussTedrake/manipulation:book/pose/exercises/" + name + ".ipynb";
const id = n => "1AbCdEfGhIjKlMnOp_" + n;

assert.equal((await call("GET", null, "public-notebooks")).status, 401);
for (const [uid, token] of [[1, tokenA], [2, tokenB]]) {
  sqlite.prepare("INSERT INTO users VALUES (?, ?, NULL, ?, ?)").run(uid, "test" + uid, Date.now(), Date.now());
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await sha256Hex(token), uid, Date.now(), Date.now() + 60000);
}

// Course access: public non-C++ courses, and private courses only when enrolled.
assert.deepEqual(await call("GET", tokenA, "public-notebooks"), { status: 200, json: { copies: {} } });
assert.equal((await call("GET", tokenA, "cpp")).status, 404);
assert.equal((await call("GET", tokenA, "unknown-course")).status, 404);
assert.equal((await call("GET", tokenA, "private-notebooks")).status, 404);
const published = (await import("../published/course-catalog-v1.json", { with: { type: "json" } })).default;
const privateCourse = structuredClone(published.courses.find(c => c.id === "python-robotics"));
Object.assign(privateCourse, { id: "private-notebooks", path: "/private-notebooks/", progressKey: "som-private-notebooks-progress-v1" });
for (const day of privateCourse.plan.days) for (const concept of day.concepts)
  if (concept.slug) concept.read = concept.read.replace("/python-robotics/", privateCourse.path);
sqlite.prepare("INSERT INTO private_courses(id,manifest) VALUES (?,?)").run("private-notebooks", JSON.stringify(privateCourse));
sqlite.prepare("INSERT INTO private_course_enrollment(uid,course) VALUES (1,'private-notebooks')").run();
assert.equal((await call("GET", tokenA, "private-notebooks")).status, 200);
assert.equal((await call("GET", tokenB, "private-notebooks")).status, 404);
assert.equal((await call("PUT", tokenB, "private-notebooks", { copies: { [key("ransac")]: id(1) } })).status, 404);
assert.equal((await call("GET", tokenA, "private-notebooks", undefined, "https://evil.example")).status, 403);

// Validation.
assert.equal((await call("PUT", tokenA, "private-notebooks", "{")).status, 400);
for (const copies of [null, [], { "not a key": id(1) }, { [key("x")]: "short" }, { [key("x")]: "bad id with spaces!!" },
  Object.fromEntries(Array.from({ length: 301 }, (_, i) => [key("n" + i), id(i)]))]) {
  assert.equal(validCopies(copies), null);
  assert.equal((await call("PUT", tokenA, "private-notebooks", { copies })).status, 400);
}

assert.equal((await call("PUT", tokenA, "private-notebooks", { copies: {}, padding: "x".repeat(70000) })).status, 413);

// Save, read back, replace; another account and course stay separate.
assert.deepEqual(await call("PUT", tokenA, "private-notebooks", { copies: { [key("bunny_icp")]: id(1), [key("ransac")]: id(2) } }),
  { status: 200, json: { saved: 2 } });
assert.deepEqual((await call("GET", tokenA, "private-notebooks")).json, { copies: { [key("bunny_icp")]: id(1), [key("ransac")]: id(2) } });
await call("PUT", tokenA, "private-notebooks", { copies: { [key("bunny_icp")]: id(3) } });
assert.deepEqual((await call("GET", tokenA, "private-notebooks")).json, { copies: { [key("bunny_icp")]: id(3) } });
assert.deepEqual((await call("GET", tokenA, "public-notebooks")).json, { copies: {} });
await call("PUT", tokenB, "public-notebooks", { copies: { [key("ransac")]: id(9) } });
assert.deepEqual((await call("GET", tokenA, "public-notebooks")).json, { copies: {} });
assert.deepEqual((await call("GET", tokenB, "public-notebooks")).json, { copies: { [key("ransac")]: id(9) } });
assert.equal((await call("DELETE", tokenA, "public-notebooks")).status, 405);
console.log("notebook copies API: ok");
