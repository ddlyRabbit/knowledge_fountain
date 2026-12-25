import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as lib from '../progress-sync.mjs';
import vm from 'node:vm';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const block=source.slice(source.indexOf('  var tabletProgressTail='),source.indexOf('  function redraw()')).replace('await import("./progress-sync.mjs?v=1")','testLib');
const data=(checks={},notes={},off=[])=>({progress:{checks,notes,start:"",off},books:{}});
function fixture(local,head,known,guestImport=false,localCourse=false,blocked=false){
 let revision=10,retries=0,puts=[],queue=[],persisted=new Map(),calls=[];
 let ctx=vm.createContext({testLib:lib,tabletMode:false,tabletScope:'1',localCourse,courseId:localCourse?'python-robotics':'cpp',acct:{token:'test',dirty:true,synced:10,guestImport},state:local.progress,bookMeta:{},syncing:false,syncAccount:null,pushInFlight:null,pushAccount:null,pushTimer:null,acctMsg:'',lastPull:0,
 updateRequired:()=>blocked,driveCourse:null,signedIn:()=>true,clearTimeout:()=>{},setTimeout:f=>{queue.push(f)},syncNote:()=>{},redraw:()=>{},saveAcct:()=>{},writeLocal:()=>{},fix:p=>p&&p.checks?p:data().progress,
 bundle:()=>({progress:ctx.state,books:ctx.bookMeta}),parseLocal:(k,d)=>persisted.get(k)??d,
 localStorage:{setItem:(k,v)=>persisted.set(k,JSON.parse(v))},bookPlaceAll:()=>{},cloudBooks:{},
 api:async(path,opts)=>{
 calls.push(path);
 if(path==='/books')return {json:async()=>({books:[]})};
 if(opts?.method!=='PUT')return {json:async()=>({updated:revision,conditional:true,data:head})};
 const payload=JSON.parse(opts.body).data;puts.push({path,payload});
 if(retries++===0){revision++;head=data({...head.progress.checks,remote:1},head.progress.notes,head.progress.off);let e=new Error('conflict');e.status=409;throw e;}
 // Simulate a fresh learner edit during the successful PUT.
 ctx.state={...ctx.state,checks:{...ctx.state.checks,late:1}};
 head=payload;return {json:async()=>({updated:++revision})};}});
 persisted.set(localCourse?'som-course-v1:python-robotics:baseline:1':'cpp-progress-base-v2:1',{revision:10,data:known});
 vm.runInContext(block,ctx);
 return {ctx,puts,queue,calls};
}
const base=data({a:1,b:1},{n:"old"},["2026-01-01"]);
const local=data({a:0,b:1},{},[]);
const remote=data({a:1,b:1,c:1},{n:"old"},["2026-01-01","2026-01-02"]);
const {ctx,puts,queue}=fixture(local,remote,base);
await ctx.pull();
assert.equal(puts.length,2);
assert.equal(puts[0].path,'/state?base=10');assert.equal(puts[1].path,'/state?base=11');
assert.equal(puts[1].payload.progress.checks.a,0);assert.equal(puts[1].payload.progress.checks.c,1);
assert.equal(puts[1].payload.progress.checks.remote,1);assert.equal(puts[1].payload.progress.notes.n,undefined);
assert.deepEqual(puts[1].payload.progress.off,['2026-01-02']);
assert.equal(ctx.state.checks.late,1);assert.equal(ctx.acct.dirty,true);assert.ok(queue.length);
assert.equal(ctx.acct.synced,12);
console.log('PASS: conditional rebase, explicit uncheck, deleted note/day off, remote additions and in-flight local edits.');

const guest=fixture(data({a:0,z:1},{n:"guest"}),remote,base,true);
await guest.ctx.pull();
assert.equal(guest.puts[0].payload.progress.checks.a,1);
assert.equal(guest.puts[0].payload.progress.checks.z,1);
assert.equal(guest.puts[0].payload.progress.notes.n,"old");
console.log('PASS: guest import only fills gaps; existing remote choices retain precedence.');

const python=fixture(local,remote,base,false,true);
await python.ctx.pull();
assert.equal(python.puts.length,2);
assert.equal(python.puts[1].payload.progress.checks.a,0);
assert.equal(python.puts[1].payload.progress.checks.remote,1);
assert.equal(python.ctx.acct.synced,12);
console.log('PASS: new courses reconcile using their own stored baseline.');

// A signed required-update state must not start even a pull or new remote PUT.
// Existing dirty local progress remains available for recovery/export.
const blocked=fixture(local,remote,base,false,false,true);
await blocked.ctx.pull();await blocked.ctx.push();
assert.deepEqual(blocked.calls,[]);assert.deepEqual(blocked.puts,[]);assert.deepEqual(blocked.ctx.state,local.progress);assert.equal(blocked.ctx.acct.dirty,true);assert.equal(blocked.ctx.acct.synced,10);
console.log('PASS: required update blocks new progress sync without losing admitted local dirty state.');
