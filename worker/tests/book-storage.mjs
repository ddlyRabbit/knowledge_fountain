// No calls to any live service: exercise actual Worker routes and SQLite statements with synthetic accounts.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import published from "../published/course-catalog-v1.json" with {type:"json"};
import { validateHostedCourse } from "../../course-catalog.mjs";
import { createWorker } from "../src/index.js";
import { ACCOUNT_BOOK_BYTES, MAX_BOOK_BYTES, TOTAL_BOOK_BYTES } from "../src/book-storage.js";
import { sha256Hex } from "../src/s3.js";
import { publishedRuntimeCourses } from "../src/course-catalog.js";
const worker = createWorker([...publishedRuntimeCourses, {id:"alpha-sync-test",status:"available",syncBooks:["tour"]},{id:"beta-sync-test",status:"available",syncBooks:["tour"]}]);

const sqlite = new DatabaseSync(":memory:");
let failBatch = null;
function serialize(sql,args) {
  // Column presence makes this work with and without RETURNING.
  const stmt = sqlite.prepare(sql);
  return {results:stmt.columns().length ? stmt.all(...args) : (stmt.run(...args),[])};
}
const DB = {
  prepare(sql) {
    const bound = args => ({
      bind: (...values) => bound(values),
      first: async () => serialize(sql,args).results[0] ?? null,
      all: async () => serialize(sql,args),
      execute: () => serialize(sql,args),
      sql
    });
    return bound([]);
  },
  async batch(stmts) {
    sqlite.exec("BEGIN");
    try {
      const rows = stmts.map(s => s.execute());
      if (failBatch && stmts.some(s => failBatch.test(s.sql))) {
        failBatch = null;
        throw new Error("simulated SQLite transaction rollback");
      }
      sqlite.exec("COMMIT");
      return rows;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  }
};

const objects = new Map();
const calls = [];
const gate = () => {
  let go;
  const wait = new Promise(r => { go = r; });
  return { wait, go };
};
let blockUpload = null;
let failure = null;
let refuseDelete = false;
const oldFetch = globalThis.fetch;
const oldFixedLength = globalThis.FixedLengthStream;
const oldNow = Date.now;
let time = 1700000000000;
Date.now = () => time;
globalThis.FixedLengthStream = class {
  constructor(length) {
    let seen = 0;
    const t = new TransformStream({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > length) throw Error("oversized stream");
        controller.enqueue(chunk);
      },
      flush() { if (seen !== length) throw Error("truncated stream"); }
    });
    this.readable = t.readable;
    this.writable = t.writable;
  }
};
globalThis.fetch = async (url, init) => {
  assert.equal(new URL(url).hostname,"b2.example.test");
  const key = new URL(url).pathname.replace(/^\/test-bucket\//,"");
  calls.push([init.method, key]);
  if (init.method === "GET") return objects.has(key)
    ? new Response(objects.get(key), {headers:{"Content-Length":String(objects.get(key).length)}})
    : new Response(null,{status:404});
  if (init.method === "DELETE") {
    if (refuseDelete) return new Response(null,{status:503});
    return new Response(null,{status:objects.delete(key) ? 204 : 404});
  }
  assert.equal(init.method,"PUT");
  if (blockUpload) {
    const { arrived, release } = blockUpload;
    blockUpload = null;
    arrived.go();
    await release.wait;
  }
  const bytes = await new Response(init.body).text();
  assert.equal(bytes.length, Number(init.headers["content-length"]));
  if(failure) {
    const mode = failure;
    failure = null;
    if (mode === "lost-response") {
      objects.set(key,bytes);
      throw new Error("network lost response");
    }
    return new Response(null,{status:503});
  }
  objects.set(key,bytes);
  return new Response(null,{status:201});
};

const env = { DB, BOOK_SYNC_WRITES:"enabled", B2_ENDPOINT:"https://b2.example.test",B2_BUCKET:"test-bucket",B2_REGION:"test",
  B2_KEY_ID:"local-fixture", B2_APP_KEY:"local-fixture-not-a-secret" };
const account = id => "local_fixture_account_"+id+"_123456789012345678";
const setBook = (id, book, size, payload="old") => {
  sqlite.prepare("INSERT OR REPLACE INTO books VALUES (?,?,?,?,?)").run(id,book,size,"legacy",time);
  objects.set("users/"+id+"/"+book+".pdf",payload);
};
async function request(method, id, suffix="", body, length=body?.length, basePath="/books") {
  const headers = id ? { Authorization:"Bearer "+account(id),Origin:"https://learn.societyofmind.co" } : {};
  if (length !== undefined) headers["Content-Length"] = String(length);
  return worker.fetch(new Request((basePath.startsWith("/courses/private-")?"https://api.societyofmind.co":"https://api.example.test")+basePath+suffix,{method,headers,
    ...(body===undefined ? {} : {body})}),env);
}
const get = (id,book) => request("GET",id,"/"+book);
const del = (id,book) => request("DELETE",id,"/"+book);
const put = (id,book,body,query="",length=body.length) => request("PUT",id,"/"+book+query,body,length);
const summary = id => request("GET",id).then(r => r.json()).then(r => r.books);
function scoped(method,id,course,suffix="",body) {
  return request(method,id,suffix,body,body?.length,"/courses/"+course+"/books");
}
async function sweep() {
  let pending;
  worker.scheduled({},env,{waitUntil(task){ pending=task; }});
  await pending;
}
const activeKey = (id,book) => sqlite.prepare("SELECT object_key FROM book_objects WHERE uid=? AND book=?").get(id,book)?.object_key;

try {
  assert.equal((await request("GET",null)).status,401);
  for (const id of [1,2,3,4,5,6,7,8]) {
    sqlite.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(id,"local"+id,time,time);
    sqlite.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(await sha256Hex(account(id)),id,time,time+86400000);
  }
  assert.equal(ACCOUNT_BOOK_BYTES,150_000_000);
  setBook(1,"emc",100_000_000,"legacy A"); setBook(1,"pr",ACCOUNT_BOOK_BYTES-100_000_004);
  assert.equal(await (await get(1,"emc")).text(),"legacy A");
  delete env.BOOK_SYNC_WRITES;
  assert.equal((await put(1,"tour","not yet")).status,503);
  assert.equal(calls.filter(([method])=>method==="PUT").length,0);
  assert.equal(await (await get(1,"emc")).text(),"legacy A");
  env.BOOK_SYNC_WRITES="enabled";
  assert.equal((await get(2,"emc")).status,404);
  assert.equal((await put(1,"tour","x","",MAX_BOOK_BYTES+1)).status,413);
  assert.equal((await put(1,"tour","12345")).status,413);
  const first = await put(1,"tour","1234","?base=0");
  assert.equal(first.status,200);
  const revision = (await first.json()).updated;
  assert.equal((await put(1,"ccia","x")).status,413);
  assert.equal((await put(2,"tour","separate")).status,200);
  assert.equal((await put(1,"tour","tiny","?base=0")).status,409);
  assert.equal((await put(1,"tour","tiny","?base=0&base=0")).status,400);
  assert.equal((await put(1,"tour","tiny","?base=001")).status,400);
  assert.equal((await put(1,"tour","tiny","",5)).status,413); // exceeds account capacity before transfer

  // A failed replacement must not touch the old published object or advance its revision.
  const old = activeKey(1,"tour");
  for (const mode of ["refused","lost-response"]) {
    failure=mode;
    assert.equal((await put(1,"tour","new!", "?base="+revision)).status,502);
    assert.equal(activeKey(1,"tour"),old);
    assert.equal(await (await get(1,"tour")).text(),"1234");
  }
  assert.equal((await put(1,"tour","abc","",4)).status,502); // real body-length mismatch
  assert.equal(await (await get(1,"tour")).text(),"1234");
  const second = await put(1,"tour","next","?base="+revision);
  assert.equal(second.status,200);
  assert.equal((await second.json()).updated,revision+1);
  assert.notEqual(activeKey(1,"tour"),old);
  assert.equal(await (await get(1,"tour")).text(),"next");
  assert.ok(objects.has(old)); // deferred cleanup protects reads that already fetched the old key.

  // Qualified books reuse the same storage quota, but do not leak into legacy shelves.
  assert.equal(await (await scoped("GET",1,"cpp","/tour")).text(),"next");
  assert.deepEqual(await (await scoped("GET",1,"cpp")).json(),{books:await summary(1)});
  assert.equal((await scoped("GET",null,"alpha-sync-test")).status,401);
  assert.equal((await scoped("GET",1,"missing-course")).status,404);
  assert.equal((await scoped("PUT",1,"alpha-sync-test","/not-a-book","no")).status,404);
  assert.equal((await scoped("PUT",1,"alpha-sync-test","/tour?base=0","over account cap")).status,413);
  const scopedA=await scoped("PUT",2,"alpha-sync-test","/tour?base=0","alpha");
  assert.equal(scopedA.status,200);
  const alpha=await scopedA.json();
  assert.equal(alpha.book,"tour");
  assert.equal((await scoped("PUT",2,"beta-sync-test","/tour?base=0","beta")).status,200);
  assert.equal(await (await scoped("GET",2,"alpha-sync-test","/tour")).text(),"alpha");
  assert.equal(await (await scoped("GET",2,"beta-sync-test","/tour")).text(),"beta");
  assert.equal(await (await get(2,"tour")).text(),"separate");
  assert.deepEqual((await summary(2)).map(b=>b.book),["tour"]);
  assert.deepEqual(await (await scoped("GET",2,"alpha-sync-test")).json(),{books:[alpha]});
  assert.deepEqual(await (await scoped("GET",3,"alpha-sync-test")).json(),{books:[]});
  assert.equal((await scoped("GET",3,"alpha-sync-test","/tour")).status,404);
  assert.equal((await scoped("PUT",2,"alpha-sync-test","/tour?base=0","stale")).status,409);
  assert.equal((await scoped("DELETE",2,"alpha-sync-test","/tour")).status,200);
  assert.equal((await scoped("GET",2,"alpha-sync-test","/tour")).status,404);
  assert.equal(await (await scoped("GET",2,"beta-sync-test","/tour")).text(),"beta");
  assert.equal(await (await get(2,"tour")).text(),"separate");
  const privateDoc = "private-fixture";
  const privateBook = "tour";
  const privateManifest = structuredClone(published.courses.find(c => c.id === "python-robotics"));
  Object.assign(privateManifest, {
    id:privateDoc, path:"/"+privateDoc+"/", progressKey:"som-"+privateDoc+"-progress-v1",
  });
  privateManifest.plan.booklist.push({id:privateBook,title:"Original",unit:"Page"});
  for (const day of privateManifest.plan.days) for (const concept of day.concepts) {
    if (concept.slug) concept.read = concept.read.replace("/python-robotics/", "/"+privateDoc+"/");
  }
  validateHostedCourse(privateManifest);
  for (const uid of [90,91,92]) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, NULL, ?, ?)").run(uid, "user"+uid, time, time);
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await sha256Hex(account(uid)), uid, time, time+60000);
  }
  sqlite.prepare("INSERT INTO private_courses VALUES (?,?)").run(privateDoc,JSON.stringify(privateManifest));
  sqlite.prepare("INSERT INTO private_course_enrollment VALUES (?,?)").run(90,privateDoc);
  sqlite.prepare("INSERT INTO private_course_enrollment VALUES (?,?)").run(91,privateDoc);
  sqlite.prepare("INSERT INTO private_course_documents VALUES (?,?,?,?,?)").run(privateDoc,privateBook,8,"test.pdf",73);
  const masterPath = "private-course-masters/" + privateDoc + "/" + privateBook + "/73.pdf";
  objects.set(masterPath,"original");
  assert.equal((await scoped("GET",92,privateDoc,"/"+privateBook)).status,404);
  assert.deepEqual((await (await scoped("GET",90,privateDoc)).json()).books,[{book:privateBook,size:8,name:"test.pdf",updated:73}]);
  assert.equal(await (await scoped("GET",90,privateDoc,"/"+privateBook)).text(),"original");
  assert.equal((await scoped("PUT",90,privateDoc,"/"+privateBook+"?base=72","edit bad")).status,409);
  const firstMark = await scoped("PUT",90,privateDoc,"/"+privateBook+"?base=73","edit yes");
  assert.equal(firstMark.status,200,await firstMark.clone().text());
  assert.equal(await (await scoped("GET",90,privateDoc,"/"+privateBook)).text(),"edit yes");
  // The browser session and native token are two independent credentials for
  // the same enrolled account. Verify each reads the other's exact PDF revision.
  env.LEARN_WEB_COOKIE = "1";
  const cookieToken = "C".repeat(43);
  sqlite.prepare("INSERT INTO web_sessions VALUES (?,?,?)").run(await sha256Hex(cookieToken),90,time+60_000);
  function browserCopy(method, suffix, payload, uid=90) {
    const headers = { Origin:"https://learn.societyofmind.co", Cookie:"__Host-learn-session="+cookieToken,
      "X-Learn-Account":String(uid) };
    if(payload !== undefined) headers["Content-Length"] = String(payload.length);
    return worker.fetch(new Request("https://api.societyofmind.co/courses/"+privateDoc+"/books/"+privateBook+suffix,
      { method, headers, body:payload }), env);
  }
  const webCopy = await browserCopy("GET", "");
  assert.equal(webCopy.status,200);
  assert.equal(webCopy.headers.get("Access-Control-Allow-Credentials"),"true");
  assert.equal(await webCopy.text(),"edit yes");
  assert.equal((await browserCopy("GET","",undefined,91)).status,401);
  const markRevision = (await firstMark.json()).updated;
  // Distinguish an erase save (a revised PDF) from deleting a personal copy.
  const erase = await browserCopy("PUT","?base="+markRevision,"ink erased");
  assert.equal(erase.status,200,await erase.clone().text());
  assert.equal(await (await scoped("GET",90,privateDoc,"/"+privateBook)).text(),"ink erased");
  assert.equal((await browserCopy("PUT","?base="+markRevision,"old edit")).status,409);
  assert.equal(await (await scoped("GET",91,privateDoc,"/"+privateBook)).text(),"original");
  assert.equal((await scoped("PUT",90,privateDoc,"/"+privateBook+"?base=73","bad race")).status,409);
  assert.equal((await scoped("DELETE",90,privateDoc,"/"+privateBook)).status,200);
  assert.equal(await (await scoped("GET",90,privateDoc,"/"+privateBook)).text(),"original");
  assert.equal(objects.get(masterPath),"original");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM book_cleanup WHERE object_key=?").get(masterPath).n,0);
  console.log("PASS: shared read-only PDFs fork only on a valid save; another account and the original stay unchanged");
  console.log("PASS: scoped PDF isolation, route allowlist, old aliases and cross-course account quota");

  // Existing over-cap accounts can read, replace without growing, shrink, and delete.
  setBook(3,"emc",100_000_000); setBook(3,"tour",60_000_000);
  assert.equal((await summary(3)).length,2);
  assert.equal((await get(3,"tour")).status,200);
  assert.equal((await put(3,"ccia","1")).status,413);
  assert.equal((await put(3,"tour","smaller")).status,200);
  assert.equal((await del(3,"emc")).status,200);
  assert.equal((await get(3,"emc")).status,404);
  const recreated = await put(3,"emc","new","?base=0");
  assert.equal(recreated.status,200);
  assert.ok((await recreated.json()).updated>time);

  // Reservation on a different book still counts against the same account while bytes upload.
  setBook(4,"emc",100_000_000); setBook(4,"pr",ACCOUNT_BOOK_BYTES-100_000_003);
  const a = { arrived:gate(), release:gate() };
  blockUpload = a;
  const held = put(4,"tour","12","?base=0");
  await a.arrived.wait;
  assert.equal((await put(4,"ccia","34")).status,413);
  assert.equal((await put(4,"tour","12","?base=0")).status,409);
  assert.equal((await del(4,"tour")).status,409);
  assert.equal((await summary(4)).length,2);
  a.release.go();
  assert.equal((await held).status,200);
  assert.equal((await put(4,"ccia","3")).status,200);

  // Simulate unrelated pre-existing global consumption without allocating large buffers.
  const total = sqlite.prepare("SELECT SUM(size) AS n FROM books").get().n;
  setBook(99,"emc",TOTAL_BOOK_BYTES-total-2);
  const g = { arrived:gate(), release:gate() };
  blockUpload = g;
  const global = put(5,"emc","ab");
  await g.arrived.wait;
  assert.equal((await put(6,"tour","x")).status,507);
  g.release.go();
  assert.equal((await global).status,200);
  assert.equal((await put(6,"tour","x")).status,507);
  sqlite.prepare("DELETE FROM books WHERE uid=99").run();

  // A rolled-back finalize leaves the old object and the durable staged lease for the janitor.
  setBook(7,"emc",3,"abc");
  failBatch = /INSERT INTO books\(uid,book,size,name,updated\)/;
  assert.equal((await put(7,"emc","yes")).status,500);
  assert.equal(activeKey(7,"emc"),undefined);
  assert.equal(await (await get(7,"emc")).text(),"abc");
  assert.equal((await put(7,"emc","yes")).status,409);
  const orphan = sqlite.prepare("SELECT object_key FROM book_uploads WHERE uid=7").get().object_key;
  assert.ok(objects.has(orphan));

  // A request finishing after expiry loses its lease and cannot publish; its key can be reaped.
  const exp = { arrived:gate(), release:gate() };
  blockUpload = exp;
  const late = put(8,"emc","late");
  await exp.arrived.wait;
  const lateKey = sqlite.prepare("SELECT object_key FROM book_uploads WHERE uid=8").get().object_key;
  time += 11*60_000;
  await sweep();
  exp.release.go();
  assert.equal((await late).status,409);
  assert.equal((await get(8,"emc")).status,404);
  assert.ok(objects.has(lateKey));

  time += 16*60_000;
  refuseDelete=true;
  await sweep();
  assert.ok(objects.has(old));
  assert.ok(objects.has(orphan));
  refuseDelete=false;
  time += 61*60_000;
  for(let i=0;i<3;i++) await sweep();
  assert.equal(objects.has(old),false);
  assert.equal(objects.has(orphan),false);
  assert.equal(objects.has(lateKey),false);
  assert.equal(objects.has(activeKey(1,"tour")),true);
  assert.equal(await (await get(7,"emc")).text(),"abc");
  assert.ok(calls.some(([method,key])=>method==="GET"&&key==="users/1/emc.pdf"));
  console.log("PASS: authenticated book routes, 150 MB account cap, shared reservations, atomic replacements, unchanged failed uploads, legacy access and deferred cleanup");
} finally {
  globalThis.fetch=oldFetch;
  globalThis.FixedLengthStream=oldFixedLength;
  Date.now=oldNow;
  sqlite.close();
}
