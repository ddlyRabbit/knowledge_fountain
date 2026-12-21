import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { PRIVATE_MASTER_IMPORT_SCHEMA, runPrivateMasterImport } from "../src/private-master-import.mjs";
import { sha256Hex } from "../src/s3.js";
import multiRobotSources from "../../multi-robot-planning/sources.json" with { type: "json" };

const sqlite=new DatabaseSync(":memory:");
for (const sql of PRIVATE_MASTER_IMPORT_SCHEMA) sqlite.exec(sql);
const DB={prepare(sql){
  function statement(args){return {
    bind:(...a)=>statement(a),
    first:async()=>sqlite.prepare(sql).get(...args)??null,
    all:async()=>({results:sqlite.prepare(sql).all(...args)}),
    run:async()=>sqlite.prepare(sql).run(...args),
  };}
  return statement([]);
}};
const env={DB,B2_ENDPOINT:"https://s3.test-region.backblazeb2.com",B2_BUCKET:"mock-bucket",
  B2_REGION:"test-region",B2_KEY_ID:"only-test",B2_APP_KEY:"synthetic-key-not-a-secret"};
const course="private-fixture";
const source="https://rail.eecs.berkeley.edu/deeprlcourse-sp26/static/misc/fixture-test.pdf";
// One exact Multi-robot planning source, and an arXiv PDF that isn't listed.
const listed=multiRobotSources["stern-2019"].source, unlisted="https://arxiv.org/pdf/9999.99999v1";
const PDF="%PDF-1.4\n%%EOF\n";
const digest=await sha256Hex(PDF);
const acl='<AccessControlPolicy><Owner><ID>abc123</ID><DisplayName></DisplayName></Owner>'+
  '<AccessControlList><Grant><Grantee xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CanonicalUser">'+
  '<ID>abc123</ID><DisplayName></DisplayName></Grantee><Permission>FULL_CONTROL</Permission></Grant></AccessControlList></AccessControlPolicy>';
const objects=new Map(), calls=[];
let sourceMode="ok", storageMode="ok";
const response=(body,headers={})=>new Response(body,{headers});
const pdf=body=>response(body,{"Content-Type":"application/pdf"});
const fetchResource=async(url,init)=>{
  const u=new URL(url);
  calls.push([init.method,u.hostname,u.pathname]);
  assert.equal(init.redirect,"manual");
  assert.equal(init.credentials,"omit");
  if(url===multiRobotSources["marl-ch1"].source)
    return response(PDF,{"Content-Type":"application/octet-stream"});
  if(url===listed){
    assert.equal(init.headers["User-Agent"].includes("Learn"),true);
    return pdf(PDF);
  }
  assert.notEqual(u.hostname,"arxiv.org","an unlisted source is never fetched");
  if(u.hostname==="rail.eecs.berkeley.edu"){
    assert.equal(url,source);
    assert.deepEqual(init.headers,{Accept:"application/pdf","User-Agent":"Mozilla/5.0 (compatible; Learn private course importer)"});
    if(sourceMode==="redirect")return new Response(null,{status:302,headers:{Location:"https://other.example.test/file.pdf"}});
    if(sourceMode==="changed")return pdf(PDF.replace("1.4","1.5"));
    if(sourceMode==="large")return pdf(PDF+"!");
    if(sourceMode==="mime")return response(PDF,{"Content-Type":"text/html"});
    return pdf(PDF);
  }
  assert.equal(u.origin,env.B2_ENDPOINT);
  assert.match(init.headers.authorization,/^AWS4-HMAC-SHA256 /);
  if(u.search){
    assert.equal(u.search,"?acl=");
    assert.equal(u.pathname,"/mock-bucket/");
    if(storageMode==="public")return response(acl.replace("</AccessControlList>",
      '<Grant><Grantee xsi:type="Group"><URI>http://acs.amazonaws.com/groups/global/AllUsers</URI></Grantee><Permission>READ</Permission></Grant></AccessControlList>'));
    if(storageMode==="blocked")return new Response(null,{status:403});
    return response(acl);
  }
  if(init.method==="GET"){
    const value=objects.get(u.pathname);
    return value===undefined?new Response(null,{status:404}):pdf(value);
  }
  assert.equal(init.method,"PUT");
  assert.equal(init.headers["cache-control"],"private, no-store");
  assert.equal(init.headers["content-type"],"application/pdf");
  assert.equal(objects.has(u.pathname),false,"immutable key was rewritten");
  objects.set(u.pathname,storageMode==="readback-bad"?PDF+"!":new TextDecoder().decode(init.body));
  return new Response(null,{status:200});
};
const run=()=>runPrivateMasterImport(env,{fetchResource});
const stage=(book,src=source,sha=digest)=>sqlite.prepare("INSERT INTO private_master_import(course,book,revision,source,size,sha256) VALUES(?,?,1,?,?,?)")
  .run(course,book,src,PDF.length,sha);
const ready=book=>sqlite.prepare("UPDATE private_master_import SET state='queued',error=NULL WHERE book=?").run(book);
const row=book=>sqlite.prepare("SELECT state,error FROM private_master_import WHERE book=?").get(book);
const obj=book=>"/mock-bucket/private-course-masters/"+course+"/"+book+"/1.pdf";
const writes=()=>calls.filter(([method])=>method==="PUT").length;

stage("first");
await run();
assert.equal(calls.length,0,"held work never touches source or storage");
ready("first");
await runPrivateMasterImport({...env,LEARN_PREVIEW:"1"},{fetchResource});
assert.equal(calls.length,0,"preview never imports");
await Promise.all([run(), run()]);
assert.equal(writes(),1);
assert.equal(row("first").state,"verified");
assert.equal(objects.get(obj("first")),PDF);
const done=calls.length;
await run();
assert.equal(calls.length,done,"verified work is never retried");
ready("first");
await run();
assert.equal(writes(),1,"existing identical key is read and not rewritten");
assert.equal(row("first").state,"verified");

stage("pending");
ready("pending");
for(const mode of ["public","blocked"]){
  storageMode=mode;
  await run();
  assert.equal(writes(),1);
  assert.equal(row("pending").state,"queued");
  assert.equal(row("pending").error,"storage_privacy_unverified");
}
storageMode="ok";
await run();
assert.equal(row("pending").state,"verified");

for (sourceMode of ["redirect","changed","large","mime"]) {
  const n=writes();
  stage(sourceMode);
  ready(sourceMode);
  await run();
  assert.equal(row(sourceMode).state,"failed");
  assert.equal(row(sourceMode).error,"source_verification_failed");
  assert.equal(writes(),n);
}
sourceMode="ok";
stage("stray","https://other.example.test/fixture.pdf");
ready("stray");
await run();
assert.equal(row("stray").error,"invalid_stage");
assert.throws(()=>sqlite.exec("UPDATE private_master_import SET sha256='bad'"),/new revision/i);

stage("existing");
objects.set(obj("existing"),PDF+"!");
ready("existing");
const before=writes();
await run();
assert.equal(row("existing").error,"storage_existing_unverified");
assert.equal(writes(),before);
stage("readback");
ready("readback");
storageMode="readback-bad";
await run();
assert.equal(row("readback").state,"failed");
assert.equal(row("readback").error,"storage_readback_failed");
assert.equal(writes(),before+1);
// Exact allowlisted sources import; any other URL on the same host is refused unfetched.
storageMode="ok";
stage("slides",multiRobotSources["marl-ch1"].source);ready("slides");
stage("badslides",multiRobotSources["marl-ch1"].source,"0".repeat(64));ready("badslides");
stage("listed",listed);ready("listed");
stage("unlisted",unlisted);ready("unlisted");
await run();
assert.equal(row("slides").state,"verified");
assert.equal(row("badslides").error,"source_verification_failed");
assert.equal(row("listed").state,"verified");
assert.deepEqual({...row("unlisted")},{state:"failed",error:"invalid_stage"});
console.log("PASS: cron staging only, exact allowlisted sources, private bucket verified, no credential forwarding, bounded verification, immutable and idempotent lease, read-back before completion");

// Start with the 32-document installation. No partial slide list should be
// visible, and re-running the activation must not duplicate resource links.
const {manifest,slideUpdate,revisionOf} = await import("../../multi-robot-planning/tools/build-course.mjs");
const {PRIVATE_COURSE_SCHEMA} = await import("../src/private-courses.mjs");
for (const sql of PRIVATE_COURSE_SCHEMA) sqlite.exec(sql);
const target = await manifest(), prior = structuredClone(target);
const decks = target.plan.booklist.filter(b => b.id.startsWith("marl-"));
prior.plan.booklist = prior.plan.booklist.filter(b => !b.id.startsWith("marl-"));
prior.plan.books.rows.pop();
prior.stats[2][0] = "32";
for (const d of prior.plan.days) for (const c of d.concepts)
  c.readOptions = c.readOptions.filter(o => !o.url.includes("/books/marl-"));
sqlite.prepare("INSERT INTO private_courses VALUES(?,?)").run(prior.id,JSON.stringify(prior));
for (const [book,r] of Object.entries(multiRobotSources)) {
  if (book.startsWith("marl-"))
    sqlite.prepare("INSERT INTO private_master_import(course,book,revision,source,size,sha256) VALUES(?,?,?,?,?,?)")
      .run(prior.id,book,revisionOf(r.sha256),r.source,r.size,r.sha256);
  else sqlite.prepare("INSERT INTO private_course_documents VALUES(?,?,?,?,?)")
    .run(prior.id,book,r.size,book+".pdf",revisionOf(r.sha256));
}
const activate = slideUpdate(target,multiRobotSources,decks);
const current = () => JSON.parse(sqlite.prepare("SELECT manifest FROM private_courses WHERE id=?").get(prior.id).manifest);
sqlite.exec(activate);
assert.deepEqual(current(),prior);
sqlite.prepare("UPDATE private_master_import SET state='verified' WHERE course=?").run(prior.id);
sqlite.exec(activate);
sqlite.exec(activate);
assert.deepEqual(current(),target);
console.log("PASS: verified MARL slide upgrade is gated and idempotent");
