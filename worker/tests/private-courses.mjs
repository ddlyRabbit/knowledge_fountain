import assert from "node:assert/strict";
import { encodeInkChanges,decodeInkPage } from "../../ink-wire.mjs";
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
// Revoking the all-user grant while keeping an individual enrollment must
// hide discovery metadata without revoking the enrolled user's access.
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (1,?)").run(row.id);
assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH,a)).json()).courses,[row]);
assert.deepEqual((await (await req(PRIVATE_CATALOG_PATH,b)).json()).courses,[]);
assert.equal((await req("/courses/private-fixture/state",a)).status,200);
assert.equal((await req("/courses/private-fixture/state",b)).status,404);
for (const path of ["/","/sitemap.xml","/llms.txt"]) {
  const response=await req(path,null,"learn.societyofmind.co");
  assert.equal(response.status,200);
  assert.doesNotMatch(await response.text(),/Private fixture title|\/courses\/fixture\//);
}
assert.equal((await req("/courses/fixture/",null,"learn.societyofmind.co")).status,404);
sqlite.prepare("DELETE FROM private_course_enrollment WHERE uid=1 AND course=?").run(row.id);
console.log("PASS: enrolled-only courses are visible only in the authorized catalog");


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

// Ink sync is account, course, book and document specific. Exercise real D1 SQL.
const fingerprint="a".repeat(64);
const legacyInk="/books/emc/ink?doc="+fingerprint;
const pathInk=legacyInk+"&v=2&page=1";
const mark={inkId:crypto.randomUUID(),created:1,page:1,points:[.1,.2],samples:[0,.7,0,0],
  brush:"pen",width:.002,color:[0,0,0],opacity:1,outlines:[[.1,.2,.2,.3,.1,.3]]};
const putInk=(changes,path=pathInk)=>worker.fetch(new Request("https://api.societyofmind.co"+path,
  {method:"PUT",headers:{Authorization:"Bearer "+a,"Content-Type":"application/octet-stream"},body:changes.length?encodeInkChanges(changes):new Uint8Array()}),env);
const getInk=async(path,token=a)=>decodeInkPage(new Uint8Array(await (await req(path,token)).arrayBuffer())).changes;
assert.equal((await req(legacyInk,a)).status,426);
assert.equal((await putInk([],legacyInk)).status,426);
const change={id:mark.inkId,mark};
assert.equal((await req(pathInk,null)).status,401);
assert.equal((await putInk([change],"/courses/private-fixture"+pathInk)).status,404);
assert.equal((await putInk([change,{id:mark.inkId,mark:{...mark,points:[-1,.2]}}])).status,400);
assert.deepEqual(await getInk(pathInk),[]);
assert.equal((await putInk([change])).status,200);
const [firstInk]=await getInk("/courses/cpp"+pathInk);
assert.deepEqual(firstInk.mark,mark);
assert.deepEqual(await getInk(pathInk,b),[]);
assert.deepEqual(await getInk(pathInk.replace("emc","tour")),[]);
assert.deepEqual(await getInk(pathInk.replace(fingerprint,"b".repeat(64))),[]);
assert.equal((await putInk([{id:mark.inkId,mark:null}])).status,200);
const [removedInk]=await getInk(pathInk+"&after="+firstInk.seq);
assert.equal(removedInk.mark,null);
assert.ok(removedInk.seq>firstInk.seq);
console.log("PASS: ink isolation, validation and incremental erasure");

// Anonymous discovery is independent from authentication. Only the title,
// description, top-level topic tags and public route are projected from an active course.
const title = 'Robotics </script><script>alert(1)</script>';
const sample = {...row, id:"private-robotics", title, tagline:"Robots & motion", topics:["Motion & mapping","Planning","<img src=x onerror=alert(1)>"], plan:{secret:"hidden-course-material"}};
sqlite.prepare("INSERT INTO private_courses VALUES (?,?)").run(sample.id,JSON.stringify(sample));
const site = path => req(path,null,"learn.societyofmind.co");
const details = "/courses/robotics/";
assert.equal((await site(details)).status,404);
sqlite.prepare("INSERT INTO private_course_signed_in_access VALUES (?)").run(sample.id);
for (const path of ["/",details]) {
  const response=await site(path);
  assert.equal(response.status,200);
  const html=await response.text();
  assert.ok(html.includes("Robots &amp; motion"));
  assert.doesNotMatch(html,/hidden-course-material|<script>alert\(1\)|private-robotics\/books/);
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  if(path===details)assert.equal(schema.name,title);
  else {
    assert.ok(html.includes('href="'+details+'"'));
    assert.ok(html.includes('<li>Motion &amp; mapping</li><li>Planning</li><li>&lt;img src=x onerror=alert(1)&gt;</li>'));
    assert.doesNotMatch(html,/<img src=x onerror=alert\(1\)>/);
  }
}
for (const path of ["/sitemap.xml","/llms.txt"]) {
  const content=await (await site(path)).text();
  assert.ok(content.includes(details));
  assert.doesNotMatch(content,/hidden-course-material|<script>/);
}
assert.equal((await req("/courses/private-robotics/state",null)).status,401);
assert.equal((await req("/courses/private-robotics/books",null)).status,401);
const {listings}=await import("../src/discovery.js");
const malformed={...sample,topics:["Safe",{secret:"nested-private-metadata"}]};
sqlite.prepare("UPDATE private_courses SET manifest=? WHERE id=?").run(JSON.stringify(malformed),sample.id);
assert.deepEqual((await listings(DB)).find(c=>c.path===details).topics,[]);
assert.doesNotMatch(await (await site("/")).text(),/nested-private-metadata/);
sqlite.prepare("UPDATE private_courses SET manifest=? WHERE id=?").run(JSON.stringify(sample),sample.id);
console.log("PASS: staged courses stay hidden, listings expose only approved public metadata");

// A tag may connect the public term to a description, never to private details.
sample.plan.days=[{theme:"private-title-sentinel",topics:["cm2|private-item-sentinel|mapf:u|graph"]}];
sqlite.prepare("UPDATE private_courses SET manifest=? WHERE id=?").run(JSON.stringify(sample),sample.id);
for(const id of ["mapf","graph","mapf-scalable"]){
  const html=await (await site("/concepts/"+id+"/")).text();
  assert.equal(html.includes('href="'+details+'"'),id!=="mapf-scalable");
  assert.doesNotMatch(html,/private-title-sentinel|private-item-sentinel|hidden-course-material/);
}

// Concept directory links must also disappear when discovery is revoked,
// even if an individual enrollment remains.
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (1,?)").run(sample.id);
sqlite.prepare("DELETE FROM private_course_signed_in_access WHERE course=?").run(sample.id);
for(const id of ["mapf","graph"]){
  const html=await (await site("/concepts/"+id+"/")).text();
  assert.ok(!html.includes('href="'+details+'"'));
  assert.doesNotMatch(html,/private-title-sentinel|private-item-sentinel|hidden-course-material/);
}
assert.equal((await site(details)).status,404);
console.log("PASS: individual enrollment does not expose concept discovery links");
