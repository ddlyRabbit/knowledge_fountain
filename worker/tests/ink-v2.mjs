// Actual Worker fetch routes + actual SQLite SQL, no fake synchronization
// logic. Separate annotation database and transactional D1 batch adapter.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { encodeInkChanges,decodeInkChanges,decodeInkPage,encodeInkMark,decodeInkMark } from "../../ink-wire.mjs";
import { createWorker } from "../src/index.js";
import { sha256Hex } from "../src/s3.js";
import { publishedRuntimeCourses } from "../src/course-catalog.js";
import { INK_BATCH_ROWS,INK_GET_BYTES,INK_PUT_BYTES } from "../src/ink.js";

const worker=createWorker([...publishedRuntimeCourses,{id:"ink-fixture",status:"available",syncBooks:["emc"]}]);
const authSql=new DatabaseSync(":memory:");
const inkSql=new DatabaseSync(":memory:");
let forcedFailure=null;
function adapter(sqlite) {
  return {
    prepare(sql) {
      function binding(values) {
        return {
          bind(...args){return binding(args)},
          async first(){return sqlite.prepare(sql).get(...values)??null},
          async all(){return {results:sqlite.prepare(sql).all(...values)}},
          async run(){return this.runSync()},
          runSync(){return sqlite.prepare(sql).run(...values)}
        };
      }
      return binding([]);
    },
    async batch(statements) {
      if(sqlite===inkSql&&forcedFailure)throw new Error(forcedFailure);
      sqlite.exec("BEGIN");
      try {
        const results=statements.map(s=>s.runSync());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
}
const env={DB:adapter(authSql),INK_DB:adapter(inkSql)};
const tokenA="ink_test_account_A_00000000000000";
const tokenB="ink_test_account_B_00000000000000";
const doc="a".repeat(64);
const route="/books/emc/ink";
function url(path=route,fingerprint=doc){return path+"?v=2&doc="+fingerprint}
async function request(path,token=tokenA,method="GET",body,extra={}) {
  const r=await worker.fetch(new Request("https://api.example.test"+path,{
    method,
    headers:{...(token&&{Authorization:"Bearer "+token}),...(body&&{"Content-Type":"application/octet-stream"}),...extra},
    ...(body&&{body})
  }),env);
  const packed=r.headers.get("Content-Type")==="application/octet-stream";
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(packed){
    assert.equal(r.headers.get("Content-Encoding"),null);
    assert.match(r.headers.get("Cache-Control"),/private, no-store, no-transform/);
    assert.ok(bytes.length<=INK_GET_BYTES);
  }
  return {status:r.status,json:packed?decodeInkPage(bytes):JSON.parse(new TextDecoder().decode(bytes)),headers:r.headers,bytes:bytes.length};
}
const index=(path=url(),token=tokenA,after=0)=>request(path+"&index=1&after="+after,token);
const get=(page=1,after=0,path=url(),token=tokenA)=>request(path+"&page="+page+"&after="+after,token);
const put=(page,changes,path=url(),token=tokenA)=>request(path+"&page="+page,token,"PUT",encodeInkChanges(changes));
const raw=(page,body,type="application/octet-stream")=>request(url()+"&page="+page,tokenA,"PUT",body,{"Content-Type":type});
const mark=(page, id=crypto.randomUUID())=>({
  inkId:id,page,created:Date.now(),points:[.1,.2],samples:[0,.7,0,0],outlines:[[.1,.2,.2,.3,.1,.3]],
  brush:"pen",width:.002,color:[0,0,0],opacity:1
});
const add=m=>({id:m.inkId,mark:m});
const del=m=>({id:m.inkId,mark:null});
const count=()=>inkSql.prepare("SELECT COUNT(*) AS n FROM ink_v2").get().n;
async function allPage(page,path=url(),token=tokenA) {
  let after=0;
  const out=[];
  let queries=0;
  for(;;){
    const r=await get(page,after,path,token);
    assert.equal(r.status,200);
    queries++;
    const {changes,more}=r.json;
    assert.ok(changes.length<=INK_BATCH_ROWS);
    for(const c of changes){assert.equal(c.page,page);assert.ok(c.seq>after);after=c.seq;out.push(c);}
    if(!more)break;
    assert.ok(changes.length>0);
  }
  return {changes:out,queries};
}
async function write(page,changes) {
  const r=await put(page,changes);
  assert.equal(r.status,200,JSON.stringify(r.json));
  assert.equal(r.json.saved,changes.length);
}
try {
  assert.equal((await request(url()+"&page=1",null)).status,401);
  for(const [uid,token] of [[1,tokenA],[2,tokenB]]) {
    authSql.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(uid,"test"+uid,0,0);
    authSql.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(await sha256Hex(token),uid,0,Date.now()+3_600_000);
  }
  const legacy=route+"?doc="+doc;
  assert.equal((await request(legacy)).status,426);
  assert.equal((await request(legacy,tokenA,"PUT",new Uint8Array([0]))).status,426);
  assert.equal((await get()).status,200);
  assert.deepEqual((await get()).json,{changes:[],more:false});
  assert.deepEqual((await index()).json,{pages:[],more:false});
  assert.equal(authSql.prepare("SELECT name FROM sqlite_schema WHERE name='ink_v2'").get(),undefined);
  assert.equal(inkSql.prepare("SELECT name FROM sqlite_schema WHERE name='ink_v2'").get().name,"ink_v2");
  assert.equal(inkSql.prepare("SELECT name FROM sqlite_schema WHERE name='ink'").get(),undefined);

  // Two devices edit same page concurrently and another page stays disjoint.
  const a=mark(1),b=mark(1),c=mark(2);
  await Promise.all([write(1,[add(a)]),write(1,[add(b)]),write(2,[add(c)])]);
  const before=(await get()).json.changes;
  assert.deepEqual(new Set(before.map(d=>d.id)),new Set([a.inkId,b.inkId]));
  const prior=(await index()).json.pages;
  assert.equal(prior.length,2);
  assert.deepEqual(prior.map(p=>p.page),[1,2]);
  assert.equal(prior[0].seq,before.at(-1).seq);
  assert.deepEqual((await get(2)).json.changes.map(d=>d.mark),[c]);
  const repeat=await put(1,[add(a)]);
  assert.equal(repeat.status,200);
  assert.equal(repeat.json.saved,1);
  assert.deepEqual((await index()).json.pages,prior,"duplicate upload must not advance page revision");
  assert.equal(count(),3);
  await write(1,[del(a)]);
  let changed=(await get(1,prior[0].seq)).json.changes;
  assert.equal(changed.length,1);
  assert.equal(changed[0].id,a.inkId);
  assert.equal(changed[0].mark,null);
  assert.equal((await index()).json.pages[1].seq,prior[1].seq);
  const deletedSeq=changed[0].seq;
  await Promise.all([write(1,[add(a)]),write(1,[del(a)])]);
  assert.deepEqual((await get(1,deletedSeq)).json.changes,[]);
  let erasedFirst=mark(3);
  await write(3,[del(erasedFirst)]);
  await write(3,[add(erasedFirst)]);
  assert.equal((await get(3)).json.changes[0].mark,null,"tombstone must beat delayed first addition");

  // Reusing an ID on a different page rejects the entire batch.
  const wrong=await put(2,[add(mark(2)),add({...a,page:2})]);
  assert.equal(wrong.status,409,JSON.stringify(wrong.json));
  assert.deepEqual((await get(2)).json.changes.map(d=>d.mark),[c]);
  assert.equal(count(),4);
  const changedId=await put(2,[add(mark(2)),add({...c,width:.003})]);
  assert.equal(changedId.status,409);
  assert.deepEqual((await get(2)).json.changes.map(d=>d.mark),[c]);
  assert.equal(count(),4);
  const signedOut=await request(url()+"&index=1",null);
  assert.equal(signedOut.status,401);
  assert.deepEqual((await get(1,0,url(),tokenB)).json.changes,[]);
  assert.deepEqual((await get(1,0,url("/books/tour/ink"))).json.changes,[]);
  assert.deepEqual((await get(1,0,url(route,"b".repeat(64)))).json.changes,[]);
  assert.deepEqual((await get(1,0,url("/courses/ink-fixture"+route))).json.changes,[]);
  assert.equal((await get(1,0,url("/courses/not-found"+route))).status,404);
  assert.deepEqual((await get(1,0,url("/courses/cpp"+route))).json,(await get()).json);
  assert.equal((await request(url()+"&page=1",tokenA,"GET",undefined,{Origin:"https://learn.societyofmind.co"})).headers.get("Access-Control-Allow-Origin"),"https://learn.societyofmind.co");
  assert.equal((await get()).headers.get("Access-Control-Allow-Origin"),null);

  // Any bad operation poisons the entire request, malformed compressed bodies
  // and oversized decompression are rejected before SQL writes.
  const beforeBad=count();
  for(const bad of [
    ["&page=0",400],["&page=1.2",400],["&page=-1",400],["&page=1&page=2",400],
    ["&page=1&after=0&after=1",400],["&page=1&after=-1",400],["&page=1&index=1",400],
    ["&v=2&page=1",426],["&index=0",400]
  ]) assert.equal((await request(url()+bad[0])).status,bad[1],bad[0]);
  const invalid=mark(1);
  for(const changes of [
    [add(invalid),add(invalid)],[add({...invalid,page:2})],
    [add({...invalid,points:[.1,2]})],[{id:invalid.inkId,mark:{...invalid,inkId:crypto.randomUUID()}}],
    [add({...invalid,samples:[0,NaN,0,0]})]
  ]) assert.equal((await put(1,changes)).status,400);
  assert.throws(()=>encodeInkChanges([]));
  assert.throws(()=>encodeInkChanges(Array.from({length:INK_BATCH_ROWS+1},()=>add(mark(1)))));
  assert.throws(()=>encodeInkMark({...invalid,foo:1}));
  assert.equal((await raw(1,new TextEncoder().encode("not packed"))).status,400);
  assert.equal((await raw(1,encodeInkChanges([add(invalid)]),"application/json")).status,400);
  assert.equal((await raw(1,new Uint8Array(INK_PUT_BYTES+1))).status,413,"reject payload beyond cap");
  const validBytes=encodeInkChanges([add(invalid)]);
  assert.equal((await raw(1,validBytes.subarray(0,validBytes.length-1))).status,400);
  const countBomb=validBytes.slice();new DataView(countBomb.buffer).setUint32(4,0xFFFFFFFF,true);
  assert.equal((await raw(1,countBomb)).status,400);
  assert.equal(count(),beforeBad);
  for(const [message,status] of [
    ["D1_ERROR: Exceeded maximum DB size.",507],
    ["D1_ERROR: Your account has exceeded D1's free tier daily row write limit.",429]
  ]){
    forcedFailure=message;
    assert.equal((await put(1,[add(mark(1))])).status,status);
    forcedFailure=null;
    assert.equal(count(),beforeBad);
  }

  // Ground truth geometry, native ARGB/input samples and web pressure arrays
  // round-trip unchanged. Float precision is retained, including high-precision
  // coordinates, native frame metadata, and exact outline vertices.
  const native={
    ...mark(4),points:[.1041293492345234,.23485924523452345,.871242305735,.2357632537],
    samples:[0,.123456789,-.54321,0,8.123456789,.55,.2,.72],
    outlines:[[.1,.2,.2,.3,.1,.3],[.1,.3,.2,.4,.1,.4]],
    tool:"STYLUS",native:{xy:[123.456789,234.567890123,789.29912,234.1234],frame:[0,0,900,900],argb:-16777216,size:2,epsilon:.1,unit:1}
  };
  await write(4,[add(native)]);
  assert.deepEqual((await get(4)).json.changes[0].mark,native);
  const stored=inkSql.prepare("SELECT typeof(data) AS storage,data,data_bytes FROM ink_v2 WHERE id=?").get(native.inkId);
  assert.equal(stored.storage,"blob");
  assert.equal(stored.data_bytes,stored.data.byteLength);
  assert.deepEqual(stored.data,encodeInkMark(native));
  assert.deepEqual(decodeInkMark(stored.data),native);

  // Three very large but valid strokes: response must stop at a byte budget
  // even if it is far below the row count cap, and cursor must retrieve rest.
  const long=Array.from({length:70_000},(_,i)=>i%2===0?.123456789:.987654321);
  for(let i=0;i<3;i++)await write(5,[add({...mark(5),outlines:[long]})]);
  const huge=await allPage(5);
  assert.equal(huge.changes.length,3);
  assert.ok(huge.queries>=2);
  for(const item of huge.changes)assert.deepEqual(item.mark.outlines,[long]);
  // >900 KB uses raw BLOB binding instead of an oversized hex SQL string.
  const veryLong=Array.from({length:120_000},(_,i)=>i%2===0?.123456789:.987654321);
  const exceptionStroke={...mark(6),outlines:[veryLong]};
  await write(6,[add(exceptionStroke)]);
  assert.deepEqual((await get(6)).json.changes[0].mark,exceptionStroke);
  console.log("PASS: packed v2 API, authorization/CORS, private account/course/book/doc/page, atomic batches, concurrent edits, retry/erase-wins, strict size/shape controls, exact web/native fields, adaptive byte paging");

  // Dense 300-page PDF: 50 pressure-sensitive strokes per page (15,000 total)
  // with varied geometry and sizable outlines. Measure storage and cold page
  // jumps; no full-document query is used except tiny revision index metadata.
  let seed=20261222;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  function realistic(page) {
    const points=[],samples=[],outlines=[];
    for(let i=0;i<20;i++){
      points.push(rand(),rand());
      samples.push(i*8,rand(),rand()*Math.PI/2,rand()*Math.PI*2);
    }
    for(let i=0;i<points.length-1;i++){
      outlines.push(Array.from({length:12},()=>rand()));
    }
    return {...mark(page),points,samples,outlines};
  }
  const heavyPath=url(route,"c".repeat(64));
  let writeTimes=[];
  let writeTotal=performance.now(),original=0;
  const diskBytes=()=>inkSql.prepare("PRAGMA page_count").get().page_count*inkSql.prepare("PRAGMA page_size").get().page_size;
  const initialDisk=diskBytes();
  for(let page=1;page<=300;page++){
    const batch=Array.from({length:50},()=>add(realistic(page)));
    original+=batch.reduce((n,c)=>n+Buffer.byteLength(JSON.stringify(c.mark)),0);
    const t=performance.now();
    // Real clients send bounded batches, not 50 synchronous stone writes.
    for(let i=0;i<batch.length;i+=16){
      const r=await put(page,batch.slice(i,i+16),heavyPath);
      assert.equal(r.status,200);
    }
    writeTimes.push(performance.now()-t);
  }
  writeTotal=performance.now()-writeTotal;
  const size=inkSql.prepare("SELECT COUNT(*) AS strokes,SUM(length(data)) AS packed FROM ink_v2 WHERE doc=?").get("c".repeat(64));
  assert.equal(size.strokes,15000);
  const allocated=diskBytes()-initialDisk;
  assert.equal(inkSql.prepare("SELECT COUNT(*) AS n FROM ink_v2_heads WHERE doc=?").get("c".repeat(64)).n,300);
  assert.ok(size.packed<original);
  const started=performance.now();
  const listing=await index(heavyPath);
  assert.equal(listing.json.pages.length,300);
  assert.equal(listing.json.pages[299].page,300);
  const listingTime=performance.now()-started;
  const jumpStart=performance.now();
  const jump=await allPage(250,heavyPath);
  const jumpTime=performance.now()-jumpStart;
  assert.equal(jump.changes.length,50);
  assert.equal(jump.queries,1);
  const extra=Array.from({length:INK_BATCH_ROWS+20},()=>add(mark(300)));
  for(let i=0;i<extra.length;i+=INK_BATCH_ROWS)assert.equal((await put(300,extra.slice(i,i+INK_BATCH_ROWS),heavyPath)).status,200);
  const dense=await allPage(300,heavyPath);
  assert.equal(dense.changes.length,extra.length+50);
  assert.ok(dense.queries>=2 && dense.queries<=3);
  assert.equal((await index(heavyPath,tokenB)).json.pages.length,0);
  writeTimes.sort((x,y)=>x-y);
  console.log(JSON.stringify({test:"300 pages; 15000 variable pressure strokes; local Worker + real SQLite",...size,original,ratio:size.packed/original,sqliteAllocatedBytes:allocated,approxStrokeAndHeadRowWrites:15000*3+300*Math.ceil(50/16),indexRows:300,writeTotalMs:Math.round(writeTotal),writePageP50Ms:writeTimes[150],writePageP95Ms:writeTimes[285],indexMs:listingTime,page250Ms:jumpTime,requestsForPage250:jump.queries,densePageRequests:dense.queries},null,2));
  console.log("PASS: 300-page workload, page index & cold random access, dense-page cursor pagination");
} finally {
  authSql.close();inkSql.close();
}
