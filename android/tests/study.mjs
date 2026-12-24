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

// Exercise the actual Tablet reader resize closure, not a duplicate queue.
// A slow native bridge must never accumulate stale hidden layouts after close.
const {readFileSync}=await import("node:fs");
const tabletSource=readFileSync(new URL("../tablet.js",import.meta.url),"utf8");
const start=tabletSource.indexOf("  let studyResize=false, resizeInFlight=false");
const end=tabletSource.indexOf("  const observer = new ResizeObserver(resize);",start);
assert.ok(start>0&&end>start);
const makeResize=new Function("bounds","control","showError","opened",tabletSource.slice(start,end)+
  "return {resize,study(){studyResize=true},close(){opened=false;queuedResize=null}};");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let rectangle={width:100,height:100,studyHidden:false},calls=[],pending=[],errors=[];
function nativeControl(action,next){
  assert.equal(action,"resize");calls.push({...next});
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
}
const queue=makeResize(()=>rectangle,nativeControl,error=>errors.push(error),true);
queue.study();queue.resize();
rectangle={width:0,height:0,studyHidden:true};queue.resize();
rectangle={width:100,height:100,studyHidden:false};queue.resize();
assert.equal(calls.length,1,"only one native resize in flight");
pending.shift().resolve();await tick();
assert.equal(calls.length,1,"obsolete hidden layout was coalesced, unchanged visible layout retained");
rectangle={width:10,height:10,studyHidden:true};queue.resize();
rectangle={width:120,height:100,studyHidden:false};queue.resize();queue.resize();
assert.equal(calls.length,2,"focus hide in flight, latest restore pending");
pending.shift().resolve();await tick();
assert.equal(calls.length,3);assert.deepEqual(calls.at(-1),rectangle);
pending.shift().resolve();await tick();
queue.resize();assert.equal(calls.length,3,"identical observer reflow is suppressed");
rectangle={width:10,height:10,studyHidden:true};queue.resize();
rectangle={width:120,height:100,studyHidden:false};queue.resize();
queue.close();pending.shift().resolve();await tick();
assert.equal(calls.length,4,"closed native reader cannot drain a stale pending restore");
assert.deepEqual(errors,[]);
// A normal PDF without Study Mode continues using the existing direct call.
const old=makeResize(()=>rectangle,nativeControl,error=>errors.push(error),true);
old.resize();old.resize();assert.equal(calls.length,6);
pending.splice(0).forEach(p=>p.resolve());await tick();
console.log("PASS: native Study resize latest-only serialized/hide/restore/close, duplicate geometry suppression, ordinary reader path unchanged");
