// Local only: actual Worker fetch routes and statements, with an in-memory SQLite D1 adapter.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { sha256Hex } from "../src/s3.js";
import { COURSES } from "../../courses.mjs";
const originalCourseCount=COURSES.length;
COURSES.push({id:"alpha-sync-test",status:"available",syncBooks:[]},{id:"beta-sync-test",status:"available",syncBooks:[]});

const sqlite = new DatabaseSync(":memory:");
const DB = {
  prepare(sql) {
    const stmt = () => sqlite.prepare(sql);
    function binding(args) {
      return {
        bind(...values) { return binding(values); },
        async first() { return stmt().get(...args) ?? null; },
        async run() { return stmt().run(...args); }
      };
    }
    return binding([]);
  },
  async batch(statements) {
    for (const statement of statements) await statement.run();
  }
};

const env = { DB };
const now = Date.now;
Date.now = () => 1700000000000;
const tokenA = "test_account_A_000000000000000000";
const tokenB = "test_account_B_000000000000000000";
async function request(method, token, query="", data, raw=false, path="/state") {
  const r = await worker.fetch(new Request("https://api.example.test" + path + query, {
    method,
    headers: token ? {Authorization:"Bearer "+token,"Content-Type":"application/json"} : {},
    ...(data === undefined ? {} : {body:raw ? data : JSON.stringify(data)})
  }),env);
  return {status:r.status,json:await r.json()};
}
const get = token => request("GET",token);
const put = (token, query, data) => request("PUT",token,query,{data});

const courseReq = (method,token,course,query="",data) => request(method,token,query,data===undefined?undefined:{data},false,"/courses/"+course+"/state");
try {
  assert.equal((await get(null)).status,401);
  assert.equal((await courseReq("GET",null,"alpha-sync-test")).status,401);
  assert.equal((await put(null,"?base=0",{})).status,401);
  for (const [id,token] of [[1,tokenA],[2,tokenB]]) {
    sqlite.prepare("INSERT INTO users VALUES (?, ?, NULL, ?, ?)").run(id,"test"+id,Date.now(),Date.now());
    sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await sha256Hex(token),id,Date.now(),Date.now()+60000);
  }
  assert.equal((await get("nonexistent_token_1234567890")).status,401);
  assert.deepEqual(await get(tokenA),{status:200,json:{data:null,updated:0,conditional:true}});
  assert.equal((await put(tokenA,"?base=1",{wrong:true})).status,409);
  assert.deepEqual((await get(tokenA)).json,{data:null,updated:0,conditional:true});

  // Both devices read the empty revision, then race the initial write: exactly one may succeed.
  const competing = await Promise.all([
    put(tokenA,"?base=0",{progress:{checks:{first:1}}}),
    put(tokenA,"?base=0",{progress:{checks:{second:1}}})
  ]);
  assert.deepEqual(competing.map(x=>x.status).sort(),[200,409]);
  const first = (await get(tokenA)).json;
  assert.equal(first.updated,competing.find(x=>x.status===200).json.updated);
  assert.deepEqual(first.data,{progress:{checks:competing[0].status===200 ? {first:1} : {second:1}}});

  // Second account can independently start at 0; no caller can read or modify another UID.
  const other = (await put(tokenB,"?base=0",{progress:{notes:{local:"test"}}})).json;
  assert.ok(other.updated);
  assert.deepEqual((await get(tokenB)).json.data,{progress:{notes:{local:"test"}}});
  assert.deepEqual((await get(tokenA)).json,first);

  const updates = await Promise.all([
    put(tokenA,"?base="+first.updated,{progress:{checks:{one:1}}}),
    put(tokenA,"?base="+first.updated,{progress:{checks:{two:1}}})
  ]);
  assert.deepEqual(updates.map(x=>x.status).sort(),[200,409]);
  const second = (await get(tokenA)).json;
  assert.equal(second.updated,first.updated+1);
  assert.deepEqual(second.data,{progress:{checks:updates[0].status===200 ? {one:1} : {two:1}}});

  for (const query of ["?base=", "?base=-1","?base=1.5","?base=01","?base=9007199254740991","?base=9007199254740992","?base=0&base=0","?base=NaN","?base=1e3"]) {
    assert.equal((await put(tokenA,query,{bad:true})).status,400,query);
  }
  assert.equal((await request("PUT",tokenA,"?base="+second.updated,"not-json",true)).status,400);
  for (const data of [null,[],true,1]) assert.equal((await put(tokenA,"?base="+second.updated,data)).status,400);
  assert.equal((await put(tokenA,"?base="+second.updated,{large:"x".repeat(300000)})).status,413);
  assert.deepEqual((await get(tokenA)).json,second);
  assert.equal((await put(tokenA,"?base="+first.updated,{stale:true})).status,409);
  assert.deepEqual((await get(tokenA)).json,second);

  // Legacy writes still work and cannot reuse a revision, even with a frozen clock.
  const legacy = await put(tokenA,"",{progress:{checks:{legacy:1}}});
  assert.equal(legacy.status,200);
  assert.equal(legacy.json.updated,second.updated+1);
  assert.equal((await put(tokenA,"?base="+second.updated,{stale:true})).status,409);
  const fresh = await put(tokenA,"?base="+legacy.json.updated,{progress:{checks:{}}});
  assert.equal(fresh.status,200);
  assert.equal(fresh.json.updated,legacy.json.updated+1);
  assert.deepEqual((await get(tokenA)).json,{data:{progress:{checks:{}}},updated:fresh.json.updated,conditional:true});
  assert.deepEqual((await get(tokenB)).json.data,{progress:{notes:{local:"test"}}});
  const fetchCourse=(id,token=tokenA)=>courseReq("GET",token,id);
  const writeCourse=(id,base,data,token=tokenA)=>courseReq("PUT",token,id,"?base="+base,data);
  assert.deepEqual(await fetchCourse("cpp"),await get(tokenA));
  const cppWrite=await writeCourse("cpp",fresh.json.updated,{legacyAlias:1});
  assert.equal(cppWrite.status,200);
  assert.deepEqual((await get(tokenA)).json.data,{legacyAlias:1});
  assert.equal((await fetchCourse("not-a-course")).status,404);
  assert.deepEqual((await fetchCourse("alpha-sync-test")).json,{data:null,updated:0,conditional:true});
  assert.equal((await courseReq("PUT",tokenA,"alpha-sync-test","",{unconditional:true})).status,400);
  assert.equal((await courseReq("PUT",tokenA,"alpha-sync-test","?base=0&base=0",{duplicate:true})).status,400);
  assert.equal((await writeCourse("alpha-sync-test",1,{wrong:true})).status,409);
  const courseWrites=await Promise.all([
    writeCourse("alpha-sync-test",0,{first:true}),writeCourse("alpha-sync-test",0,{second:true})
  ]);
  assert.deepEqual(courseWrites.map(r=>r.status).sort(),[200,409]);
  const alpha=(await fetchCourse("alpha-sync-test")).json;
  assert.deepEqual(alpha.data,courseWrites[0].status===200?{first:true}:{second:true});
  assert.equal((await fetchCourse("alpha-sync-test",tokenB)).json.data,null);
  assert.equal((await fetchCourse("beta-sync-test")).json.data,null);
  assert.equal((await writeCourse("beta-sync-test",0,{beta:true})).status,200);
  assert.equal((await writeCourse("alpha-sync-test",0,{otherAccount:true},tokenB)).status,200);
  assert.equal((await writeCourse("alpha-sync-test",alpha.updated,{large:"é".repeat(140000)})).status,413);
  assert.deepEqual((await fetchCourse("alpha-sync-test")).json,alpha);
  assert.equal((await writeCourse("alpha-sync-test",alpha.updated,{valid:true})).json.updated,alpha.updated+1);
  assert.equal((await writeCourse("alpha-sync-test",alpha.updated,{stale:true})).status,409);
  assert.deepEqual((await fetchCourse("alpha-sync-test",tokenB)).json.data,{otherAccount:true});
  assert.deepEqual((await fetchCourse("beta-sync-test")).json.data,{beta:true});
  assert.deepEqual((await get(tokenA)).json.data,{legacyAlias:1});
  console.log("PASS: scoped progress CAS and strict payload caps, isolated users/courses, live legacy C++ alias");
  console.log("PASS: actual Worker /state routes, two synthetic users, first-write and update races, stale and invalid inputs, legacy monotonic revisions, authorization and isolation");
} finally {
  COURSES.length=originalCourseCount;
  Date.now = now;
  sqlite.close();
}
