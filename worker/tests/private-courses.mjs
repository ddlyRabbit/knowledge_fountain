import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sha256Hex } from "../src/s3.js";
import worker from "../src/index.js";
import published from "../published/course-catalog-v1.json" with { type: "json" };
import { PRIVATE_CATALOG_PATH } from "../src/private-courses.mjs";

const sqlite = new DatabaseSync(":memory:");
const DB = {
  prepare(sql) {
    function statement(args) {
      return {
        bind(...values) { return statement(values); },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { return sqlite.prepare(sql).run(...args); },
      };
    }
    return statement([]);
  },
  async batch(statements) { return Promise.all(statements.map(s => s.run())); },
};
const env = { DB };
const a = "fixture_user_00000000000001";
const b = "fixture_user_00000000000002";
const req = (path, token, host = "api.societyofmind.co", origin = null) => worker.fetch(
  new Request("https://" + host + path, {
    headers: { ...(token && {Authorization: "Bearer " + token}), ...(origin && {Origin: origin}) },
  }), env
);
const row = structuredClone(published.courses.find(c => c.id === "python-robotics"));
Object.assign(row, {id:"private-fixture", path:"/private-fixture/", progressKey:"som-private-fixture-progress-v1",title:"Private fixture title"});
const oldPath = "https://learn.societyofmind.co/python-robotics/";
const newPath = "https://learn.societyofmind.co/private-fixture/";
for (const day of row.plan.days) for (const concept of day.concepts) {
  if (concept.slug) concept.read = concept.read.replace(oldPath, newPath);
}

assert.equal((await req(PRIVATE_CATALOG_PATH, null)).status, 401);
for (const [id, token] of [[1,a],[2,b]]) {
  sqlite.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(id,"fixture"+id,0,0);
  sqlite.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(await sha256Hex(token),id,0,Date.now()+360_000);
}
sqlite.prepare("INSERT INTO private_courses VALUES (?,?)").run(row.id,JSON.stringify(row));
sqlite.prepare("INSERT INTO private_courses VALUES ('private-broken','invalid')").run();
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (1,?)").run(row.id);
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (1,'private-broken')").run();
const enrolled = await req(PRIVATE_CATALOG_PATH, a);
assert.equal(enrolled.status,200);
assert.equal(enrolled.headers.get("Cache-Control"),"no-store");
assert.deepEqual((await enrolled.json()).courses,[row]);
assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH+"?uid=1",b)).json()).courses,[]);
assert.equal((await req(PRIVATE_CATALOG_PATH,a,"api.societyofmind.co","https://ddlyrabbit.github.io")).status,403);
assert.equal((await req(PRIVATE_CATALOG_PATH,a,"learn.societyofmind.co")).status,404);
assert.equal((await req("/courses/private-fixture/state",a)).status,200);
assert.equal((await req("/courses/private-fixture/state",b)).status,404);
assert.equal((await req("/courses/private-fixture/books",b)).status,404);
assert.doesNotMatch(await (await req("/course-catalog/v1.json",a,"learn.societyofmind.co")).text(),/Private fixture title/);
sqlite.prepare("DELETE FROM private_course_enrollment WHERE uid=1 AND course=?").run(row.id);
assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH,a)).json()).courses,[]);
assert.equal((await req("/courses/private-fixture/state",a)).status,404);
console.log("PASS: private manifests and sync are enrollment-scoped, revocable and never in the guest catalog");

// One ID-scoped policy opens the exact same authenticated catalog and routes
// to existing and future accounts, without adding enrollment records.
sqlite.prepare("INSERT INTO private_course_signed_in_access VALUES (?)").run(row.id);
for (const token of [a,b]) {
  assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH,token)).json()).courses,[row]);
  assert.equal((await req("/courses/private-fixture/state",token)).status,200);
  assert.equal((await req("/courses/private-fixture/books",token)).status,200);
  assert.equal((await req("/courses/private-broken/state",token)).status,404);
}
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM private_course_enrollment WHERE course=?").get(row.id).n,0);
const newToken = "fixture_user_00000000000003";
sqlite.prepare("INSERT INTO users VALUES (3,'fixture3',NULL,0,0)").run();
sqlite.prepare("INSERT INTO sessions VALUES (?,?,0,?)").run(await sha256Hex(newToken),3,Date.now()+360_000);
assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH,newToken)).json()).courses,[row]);
assert.equal((await req(PRIVATE_CATALOG_PATH,null)).status,401);
assert.equal((await req("/courses/private-fixture/books",null)).status,401);
assert.equal((await req("/courses/private-fixture/books",a,"api.societyofmind.co","https://ddlyrabbit.github.io")).status,403);
assert.doesNotMatch(await (await req("/course-catalog/v1.json",null,"learn.societyofmind.co")).text(),/Private fixture title/);
sqlite.prepare("DELETE FROM private_course_signed_in_access WHERE course=?").run(row.id);
assert.equal((await req("/courses/private-fixture/state",a)).status,404);
console.log("PASS: sign-in grants this course immediately to any authenticated account and no guests");

// Operator uploads may use one private folder while old immutable keys
// and book IDs/revisions are unchanged for every existing course.
const {courseMasters} = await import("../src/private-courses.mjs");
const shape = row.plan.booklist[0];
sqlite.prepare("INSERT INTO private_course_documents VALUES (?,?,?,?,?)")
  .run(row.id, shape.id, 100, "Fixture.pdf", 1024);
const original = await courseMasters(env, row);
assert.equal(original[0].objectKey, "private-course-masters/"+row.id+"/"+shape.id+"/1024.pdf");
sqlite.prepare("INSERT INTO private_course_master_layout VALUES (?,'flat-v1')").run(row.id);
const flat = await courseMasters(env, row);
assert.deepEqual(flat, [{...original[0],objectKey:"private-course-masters/"+row.id+"/"+shape.id+"--1024.pdf"}]);
assert.throws(() => sqlite.prepare("UPDATE private_course_master_layout SET layout='arbitrary' WHERE course=?").run(row.id));
assert.equal((await req("/courses/private-fixture/books",null)).status,401);
assert.equal((await req("/courses/private-fixture/books",b)).status,404);
console.log("PASS: opt-in flat private master keys are scoped, stable, and not accessible anonymously");

// The Stanford origin is an alternative master for this one course only.
// Guest, other user, and malformed sources must never trigger an upstream fetch.
const stanford = structuredClone(row);
const stanfordId = "private-cs224r-sp25";
Object.assign(stanford,{id:stanfordId,path:"/"+stanfordId+"/",progressKey:"som-"+stanfordId+"-progress-v1"});
for (const day of stanford.plan.days) for (const concept of day.concepts) {
  if (concept.slug) concept.read = concept.read.replace(newPath,"https://learn.societyofmind.co/"+stanfordId+"/");
}
const bookRoute = "/courses/"+stanfordId+"/books/"+shape.id;
const url = "https://cs224r.stanford.edu/spring_2025/slides/01_cs224r_intro_2025.pdf";
const data = new TextEncoder().encode("%PDF-1.7\nsource fixture");
const digest = await sha256Hex(data);
sqlite.prepare("INSERT INTO private_courses VALUES (?,?)").run(stanfordId,JSON.stringify(stanford));
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (1,?)").run(stanfordId);
sqlite.prepare("INSERT INTO private_course_documents VALUES (?,?,?,?,?)").run(stanfordId,shape.id,data.length,"Stanford.pdf",1);
const putSource = (u,h=digest) => sqlite.prepare("INSERT OR REPLACE INTO private_course_originals VALUES (?,?,?,?,?)").run(stanfordId,shape.id,1,u,h);
const originalFetch = globalThis.fetch;
let calls=0, reply;
globalThis.fetch = async (target,init) => {
  calls++;
  assert.equal(target,url);
  assert.equal(init.redirect,"error");
  assert.equal(init.credentials,"omit");
  assert.deepEqual(init.headers,{Accept:"application/pdf"});
  return reply();
};
try {
  putSource(url);
  assert.equal((await req(bookRoute,null)).status,401);
  assert.equal((await req(bookRoute,b)).status,404);
  assert.equal((await req(bookRoute,a,"api.societyofmind.co","https://invalid.example")).status,403);
  assert.equal(calls,0);
  const listed = await (await req("/courses/"+stanfordId+"/books",a)).json();
  assert.deepEqual(listed.books,[{book:shape.id,size:data.length,name:"Stanford.pdf",updated:1}]);
  assert.equal(calls,0);
  reply=()=>new Response(data,{headers:{"Content-Type":"application/pdf","Content-Length":String(data.length)}});
  const ok=await req(bookRoute,a);
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get("Cache-Control"),"private, no-store");
  assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),data);
  for (const u of [url+"?other",url+"#anything","https://evil.example/f.pdf",url.replace("/slides/","/../slides/")]) {
    putSource(u); assert.equal((await req(bookRoute,a)).status,404);
  }
  assert.equal(calls,1);
  putSource(url);
  for (const response of [
    () => Response.redirect("https://evil.example/f.pdf"),
    () => new Response(data,{headers:{"Content-Type":"text/html"}}),
    () => new Response(new Uint8Array(data.length+1),{headers:{"Content-Type":"application/pdf"}}),
    () => new Response(data.subarray(0,data.length-1),{headers:{"Content-Type":"application/pdf"}}),
    () => new Response(new Uint8Array(data).fill(0,6),{headers:{"Content-Type":"application/pdf"}}),
  ]) {
    reply=response;
    assert.equal((await req(bookRoute,a)).status,502);
  }
} finally {
  globalThis.fetch = originalFetch;
}
console.log("PASS: owner-only Stanford original PDFs load without a mirror and reject redirects, invalid sources, and changed bytes");
