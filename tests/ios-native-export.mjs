import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../ios/Resources/native-workspace.js",import.meta.url),"utf8");
const win=new EventTarget();win.top=win;
let owner=1,active=false,prepared=false,chooser=0,hook=null,calls=[];
const request=async({method,token,offset,base64,share})=>{
 calls.push(method);
 if(method==="exportStart"){assert.equal(active,false);active=true;return {token:"stage"};}
 if(method==="exportChunk"){assert.ok(active);assert.equal(token,"stage");assert.ok(Buffer.from(base64,"base64").length<=192*1024);await hook?.(method);return {ok:true};}
 if(method==="exportPrepare"){assert.ok(active);prepared=true;await hook?.(method);return {prepared:true};}
 if(method==="exportPresent"){assert.ok(prepared);chooser++;return {presented:true,share};}
 if(method==="exportDiscard"){active=false;prepared=false;return {ok:true};}
 throw Error("Unexpected call "+method);
};
win.webkit={messageHandlers:{learnWorkspace:{postMessage:request}}};
const doc=new EventTarget();doc.readyState="loading";
new Function("window","location","document","localStorage",source)(win,{origin:"https://learn.societyofmind.co"},doc,{getItem:()=>JSON.stringify({cookie:true,user:{id:owner}})});
const file=new Blob([new Uint8Array(700*1024)],{type:"application/pdf"});Object.defineProperty(file,"name",{value:"notes.pdf"});
const controller=new AbortController();
hook=()=>controller.abort();
await assert.rejects(win.tabletExportFile(file,{signal:controller.signal,authorize:async()=>{}}),{name:"AbortError"});assert.equal(chooser,0);assert.equal(active,false);assert.equal(calls.filter(x=>x==="exportChunk").length,1);
hook=method=>{if(method==="exportChunk")owner=2;};calls=[];
await assert.rejects(win.tabletExportFile(file),{name:"AbortError"});assert.equal(chooser,0);assert.equal(active,false);
let locked=false;hook=method=>{if(method==="exportPrepare")locked=true;};
const authorize=async()=>{await Promise.resolve();if(locked)throw new DOMException("Locked","AbortError");};
await assert.rejects(win.tabletExportFile(file,{authorize}),{name:"AbortError"});assert.equal(chooser,0);assert.equal(active,false);
locked=false;hook=method=>{if(method==="exportPrepare")win.dispatchEvent(new Event("learn-study-owner-change"));};
await assert.rejects(win.tabletExportFile(file,{authorize}),{name:"AbortError"});assert.equal(chooser,0);assert.equal(active,false);
hook=null;calls=[];const saved=await win.tabletExportFile(file,{share:false,authorize});assert.equal(saved.share,false);assert.equal(chooser,1);assert.equal(active,false);assert.deepEqual(calls.slice(-3),["exportPrepare","exportPresent","exportDiscard"]);
const shared=await win.tabletExportFile(file,{share:true,authorize});assert.equal(shared.share,true);assert.equal(chooser,2);assert.equal(active,false);
console.log("PASS: actual iOS parent async authorization, abort, owner switch, relock, release, and valid share/save");
