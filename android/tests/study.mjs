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
