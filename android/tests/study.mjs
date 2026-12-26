import assert from "node:assert/strict";
import {records,study} from "../study.mjs";
import {importForReading} from "../annotations.mjs";
const url="https://learn.societyofmind.co/c++/read/lessons/example.html";
const day={n:"d",num:1,label:"Day 1",concepts:[{title:"Intro",id:"lesson",read:url,slug:"example"}],refs:[{b:"b",l:"Chapter",k:1,x:2}]};
const course={id:"cpp",status:"available",path:"/c++/",title:"C++",plan:{days:[day],bank:{rows:[[123,"quiz"]]}}};
const rows=records([course,{status:"unavailable"}]);
assert.equal(rows.length,5);
assert.match(rows[2].href,/#\/day\/1\/quiz$/);
assert.match(rows[2].label,/Daily Quiz/);
assert.match(rows[3].href,/item=lesson#\/day\/1/);
assert.match(rows[4].href,/item=dd-depth-b%3A1%3A2/);
assert.ok(rows.every(row=>!row.href.includes("question=")),"Legacy bank entries must not replace daily quiz search results");
const store=new Map();
globalThis.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)};
study.remember("1","cpp",day,{id:"lesson",concept:day.concepts[0]},url);
assert.equal(JSON.parse(store.get("learn-resume-v1:1")).id,"lesson");
assert.equal(store.has("learn-resume-v1:2"),false);
globalThis.caches={open:async()=>({match:async k=>store.get(k)?.clone(),put:async(k,v)=>store.set(k,v)})};
globalThis.window={Capacitor:{Plugins:{Tablet:{fetchReadLesson:async()=>({html:"lesson"})}}}};
await study.article(course,day.concepts[0],true);
window.Capacitor.Plugins.Tablet.fetchReadLesson=async()=>{throw Error("offline")};
assert.equal(await study.article(course,day.concepts[0]),"lesson");
await assert.rejects(study.article({...course,privateOwner:"1"},day.concepts[0]),/offline/);
const pages=[];
let done;
const finished=new Promise(resolve=>done=resolve);
const pdf={numPages:4,destroy:done,getPage:async n=>{
  pages.push(n);
  return {getViewport:()=>({width:1,height:1}),getAnnotations:async()=>[]};
}};
const options={source:async()=>new Blob(["hello"]),stored:{owner:"1",book:"b",generation:"a"},
  pdfjs:async()=>({getDocument:()=>({promise:Promise.resolve(pdf)})}),active:()=>true,current:()=>3,
  initial:()=>assert.deepEqual(pages,[3]),append:()=>{},warn:()=>assert.fail()};
await importForReading(options);
await finished;
assert.deepEqual(pages,[3,4,2,1]);
await importForReading({...options,source:()=>assert.fail(),initial:marks=>assert.deepEqual(marks,[]),pdfjs:()=>assert.fail()});
console.log("PASS: study navigation, hosted offline cache, incremental PDF import and generation cache");

// Exercise the actual Tablet reader bounds, resize and close-drain closures,
// not a duplicate queue. The ordinary path retains historical immediate calls
// and payload. Native detach must wait for already-issued layout work.
const {readFileSync}=await import("node:fs");
const tabletSource=readFileSync(new URL("../tablet.js",import.meta.url),"utf8");
const start=tabletSource.indexOf("  const bounds = () => {");
const end=tabletSource.indexOf("  const observer = new ResizeObserver(resize);",start);
assert.ok(start>0&&end>start);
const closeStart=tabletSource.indexOf("  async function close()",end),closeEnd=tabletSource.indexOf("  const checklist",closeStart);
assert.match(tabletSource.slice(closeStart,closeEnd),/closing=true;[\s\S]*await quiesceResize\(\);[\s\S]*await control\("close"\);[\s\S]*cleanup\(\)/,"actual reader close must await native resize before detach");
const makeResize=new Function("paper","dialog","innerWidth","control","showError","opened","let closing=false;"+tabletSource.slice(start,end)+
  "return {resize,bounds,study(){studyResize=true;appliedResizeKey=null},beginClose(timeout){closing=true;return quiesceResize(timeout)},cleanup(){opened=false;queuedResize=null},retry(){closing=false}};");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let rectangle={x:1,y:2,width:100,height:100},focused=false,calls=[],pending=[],errors=[];
const paper={getBoundingClientRect:()=>rectangle},dialog={classList:{contains:name=>name==="study-focus"&&focused}};
function nativeControl(action,next){
  calls.push({action,...next});
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
}
const make=()=>makeResize(paper,dialog,1200,nativeControl,error=>errors.push(error),true);
const queue=make();
assert.deepEqual(queue.bounds(),{...rectangle,viewport:1200},"ordinary PDF omits Study visibility flag");
queue.study();queue.resize();
assert.equal(calls[0].studyHidden,false);
focused=true;rectangle={x:1,y:2,width:0,height:0};queue.resize();
focused=false;rectangle={x:1,y:2,width:100,height:100};queue.resize();
assert.equal(calls.length,1,"only one native Study resize in flight");
pending.shift().resolve();await tick();
assert.equal(calls.length,1,"obsolete hidden layout was coalesced, unchanged visible layout retained");
focused=true;rectangle={x:1,y:2,width:10,height:10};queue.resize();
focused=false;rectangle={x:1,y:2,width:120,height:100};queue.resize();queue.resize();
assert.equal(calls.length,2,"focus hide in flight, latest restore pending");
pending.shift().resolve();await tick();
assert.equal(calls.length,3);assert.deepEqual(calls.at(-1),{action:"resize",...rectangle,viewport:1200,studyHidden:false});
pending.shift().resolve();await tick();queue.resize();assert.equal(calls.length,3,"identical observer reflow is suppressed");await tick();
// Reproduce the old close race exactly: closing=true while the singleton is
// still attached and an older resize is unresolved. The queued restore must
// be discarded; the detach operation is not issued before the first completes.
focused=true;rectangle={x:1,y:2,width:10,height:10};queue.resize();
focused=false;rectangle={x:1,y:2,width:120,height:100};queue.resize();
let safeToDetach=false;
const drain=queue.beginClose(200).then(()=>{safeToDetach=true;});
queue.resize();await tick();assert.equal(safeToDetach,false);assert.equal(calls.length,4);
pending.shift().resolve();await drain;await tick();assert.equal(safeToDetach,true);assert.equal(calls.length,4,"queued resize never drains after close starts");
queue.cleanup();queue.resize();assert.equal(calls.length,4);
// Ordinary path is not serialized and never sets native visibility. Both
// layout operations must complete before the native singleton can detach.
const old=make();old.resize();old.resize();assert.equal(calls.length,6);
assert(calls.slice(-2).every(call=>!("studyHidden" in call)));
let ordinarySafe=false;const ordinary=old.beginClose(200).then(()=>{ordinarySafe=true;});
old.resize();pending.shift().resolve();await tick();assert.equal(ordinarySafe,false);
pending.shift().resolve();await ordinary;assert.equal(ordinarySafe,true);old.cleanup();assert.equal(calls.length,6);
// First Study toggle waits for old direct ordinary resize; it cannot write a
// stale visible ordinary geometry after the newer focused layout.
const transition=make();transition.resize();transition.study();focused=true;transition.resize();assert.equal(calls.length,7);
pending.shift().resolve();await tick();assert.equal(calls.length,8);assert.equal(calls.at(-1).studyHidden,true);
pending.shift().resolve();await tick();transition.cleanup();
// Slow native bridge: bounded error keeps reader attached; retry is safe once
// the real native resize completed. No new attach/detach may outrun it.
const slow=make();slow.study();slow.resize();await assert.rejects(slow.beginClose(15),/try Close again/);
assert.equal(calls.length,9);slow.retry();pending.shift().resolve();await tick();await slow.beginClose(200);slow.cleanup();
assert.deepEqual(errors,[]);
console.log("PASS: ordinary PDF exact payload/immediate geometry, Study transition/dedupe, native close waits on in-flight resize, pending layout dropped, bounded retry and no stale detach.");

// The actual hosted export closure must await the embedded editor's async
// authorization at every staging boundary, including native private copy.
const exportStart=tabletSource.indexOf("const tablet = () =>");
const exportEnd=tabletSource.indexOf("let lastOfflineSession",exportStart);
const exportSource=tabletSource.slice(exportStart,exportEnd);
class TestFileReader {
  readAsDataURL(blob){blob.arrayBuffer().then(bytes=>{this.result="data:application/octet-stream;base64,"+Buffer.from(bytes).toString("base64");this.onload();},error=>{this.error=error;this.onerror();});}
}
async function testExportGuard(binary){
  const w=new EventTarget();let owner="1", Choosers=0, incoming=false, prepared=false, invalidateChunk=null,invalidatePrepare=null;
  const calls=[];
  const chunk=async()=>{calls.push("chunk");incoming=true;await invalidateChunk?.();};
  w.Capacitor={Plugins:{Tablet:{
    chunk,
    prepareExport:async()=>{calls.push("prepare");assert.ok(incoming);incoming=false;prepared=true;await invalidatePrepare?.();return {token:"prepared"};},
    presentPreparedExport:async({token,mode})=>{calls.push("present:"+mode);assert.equal(token,"prepared");assert.ok(prepared);prepared=false;Choosers++;return {presented:true};},
    discardPreparedExport:async()=>{calls.push("discardPrepared");prepared=false;},
    discardIncomingExport:async()=>{calls.push("discardIncoming");incoming=false;}
  }}};
  if(binary)w.tabletBinary={postMessage(){chunk().then(()=>this.onmessage({data:"ok"}));}};
  new Function("window","localStorage","FileReader",exportSource)(w,{getItem:()=>JSON.stringify({cookie:true,user:{id:owner}})},TestFileReader);
  const file=new Blob([new Uint8Array(2*1024*1024)],{type:"application/pdf"});
  Object.defineProperty(file,"name",{value:"notes.pdf"});
  const ack=async()=>{}; // exact shared share-output.js contract
  const controller=new AbortController();
  invalidateChunk=()=>controller.abort();
  await assert.rejects(w.tabletExportFile(file,{signal:controller.signal,authorize:ack}),{name:"AbortError"});
  assert.equal(Choosers,0);assert.equal(incoming,false);assert.equal(calls.filter(x=>x==="chunk").length,1);
  invalidateChunk=()=>{owner="2";};calls.length=0;
  await assert.rejects(w.tabletExportFile(file,{authorize:ack}),{name:"AbortError"});
  assert.deepEqual(calls,["chunk","discardIncoming"]);assert.equal(Choosers,0);assert.equal(incoming,false);
  invalidateChunk=null;let locked=false;
  invalidatePrepare=()=>{locked=true;};calls.length=0;
  const authorize=async()=>{await Promise.resolve();if(locked)throw new DOMException("Notebook locked","AbortError");};
  await assert.rejects(w.tabletExportFile(file,{authorize}),{name:"AbortError"});
  assert.equal(calls.at(-1),"discardPrepared");assert.equal(prepared,false);assert.equal(Choosers,0);
  locked=false;invalidatePrepare=null;calls.length=0;
  // Even same owner change/rebind invalidates the captured authority epoch.
  invalidatePrepare=()=>w.dispatchEvent(new Event("learn-study-owner-change"));
  await assert.rejects(w.tabletExportFile(file,{authorize}),{name:"AbortError"});
  assert.equal(calls.at(-1),"discardPrepared");assert.equal(Choosers,0);assert.equal(prepared,false);
  invalidatePrepare=null;calls.length=0;
  await assert.rejects(w.tabletExportFile(file,{authorize:async()=>false}),{name:"AbortError"});assert.deepEqual(calls,[]);
  await w.tabletExportFile(file,{authorize,share:false});
  assert.deepEqual(calls.slice(-3),["prepare","present:save","discardPrepared"]);assert.equal(Choosers,1);
  calls.length=0;await w.tabletExportFile(file,{authorize});
  assert.deepEqual(calls.slice(-3),["prepare","present:share","discardPrepared"]);assert.equal(Choosers,2);assert.equal(incoming,false);assert.equal(prepared,false);
}
await testExportGuard(false);
await testExportGuard(true);
console.log("PASS: native export async lock, account epoch, abort, staging cleanup and subsequent Share/Save (binary and base64)");
