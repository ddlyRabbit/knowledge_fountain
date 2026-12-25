import {privateCourses,requireCourseBinding} from "./private-course-store.mjs";
import {COURSE_PREFIX,hashValid,jsonBytes,parseJSON,sha256} from "./private-course-format.mjs";
import {gradeQuizAttempt,canonicalQuizJSON} from "./quiz.mjs";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const validKey=/^[a-zA-Z0-9_.:-]{1,200}$/;
const blocked=new Set(["__proto__","constructor","prototype"]);
const safeField=k=>validKey.test(k)&&!blocked.has(k);
const clone=x=>JSON.parse(JSON.stringify(x));
function flat(s){
 const out={start:typeof s?.start==="string"?s.start:"",off:Array.isArray(s?.off)?s.off:[]};
 for(const group of ["checks","notes"])for(const [key,value] of Object.entries(s?.[group]||{}))if(safeField(key)&&key!=="course-schema-v2")out[group+":"+key]=value;
 return out;
}
function validValue(k,v){if(v===null)return true;if(k==="start")return typeof v==="string"&&(!v||/^\d{4}-\d{2}-\d{2}$/.test(v));if(k==="off")return Array.isArray(v)&&v.length<=400&&v.every(x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x));if(k.startsWith("checks:"))return v===1||v===0||typeof v==="boolean";if(k.startsWith("notes:"))return typeof v==="string"&&v.length<=16000;return false;}
function patch(old,s){const f=flat(s),a=flat(old),out={};for(const k of new Set([...Object.keys(a),...Object.keys(f)])){const value=Object.hasOwn(f,k)?f[k]:null;if(canonicalQuizJSON(a[k])!==canonicalQuizJSON(value)){if(!validValue(k,value))throw Error("Invalid private progress value");out[k]=value;}}return out;}
// 10-bit logical counter per real millisecond avoids artificial seconds of
// future clock drift during a rapid typing burst while fitting safe JS ints.
const CLOCK_SCALE=1024;
const logicalClock=(e,clock)=>e.schemaVersion===1?clock*CLOCK_SCALE:clock;
function eventValid(e,id){
 if(!e||![1,2].includes(e.schemaVersion)||e.id!==id||!uuid.test(id)||!Number.isSafeInteger(e.clock)||e.clock<0||e.clock>(Date.now()+86400000*30)*(e.schemaVersion===2?CLOCK_SCALE:1)||!e.patch||Array.isArray(e.patch)||Object.getPrototypeOf(e.patch)!==Object.prototype||Object.keys(e.patch).length>20000||Object.keys(e).some(k=>!["schemaVersion","id","clock","patch","fieldClocks"].includes(k))||jsonBytes(e).length>1024*1024)throw Error("Invalid private progress event");
 if(e.fieldClocks&&(typeof e.fieldClocks!=="object"||Object.getPrototypeOf(e.fieldClocks)!==Object.prototype||Array.isArray(e.fieldClocks)||Object.keys(e.fieldClocks).length!==Object.keys(e.patch).length))throw Error("Invalid progress field clocks");
 for(const [k,v] of Object.entries(e.patch)){
   const i=k.indexOf(":");if(k!=="start"&&k!=="off"&&(!/^(checks|notes):/.test(k)||!safeField(k.slice(i+1)))||!validValue(k,v))throw Error("Invalid private progress change");
   if(e.fieldClocks&&(!Object.hasOwn(e.fieldClocks,k)||!Number.isSafeInteger(e.fieldClocks[k])||e.fieldClocks[k]<0||e.fieldClocks[k]>e.clock))throw Error("Invalid progress field clock");
 }
 return e;
}
function materialize(events){
 const s={checks:{},notes:{},start:"",off:[]},latest=new Map();
 // Coalescing unrelated fields must not raise an older field's timestamp.
 for(const e of events)for(const [k,value] of Object.entries(e.patch)){
   const clock=logicalClock(e,e.fieldClocks?.[k]??e.clock),old=latest.get(k);
   if(!old||clock>old.clock||clock===old.clock&&e.id.localeCompare(old.id)>0)latest.set(k,{clock,id:e.id,value});
 }
 for(const [k,{value:v}] of latest){
   if(k==="start"||k==="off"){s[k]=v??(k==="start"?"":[]);continue;}
   const i=k.indexOf(":"),group=k.slice(0,i),key=k.slice(i+1);if(v===null)delete s[group][key];else s[group][key]=v;
 }return s;
}
const uuidFromHash=h=>[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join("-");
export function createPrivateProgress({manifest,binding,store=privateCourses,storage=localStorage,random=()=>crypto.randomUUID(),readCurrent,apply}){
 if(!hashValid(manifest.courseHash))throw Error("Invalid course.");
 const base=COURSE_PREFIX+manifest.courseHash+"/progress/",key="som-drive-progress:"+binding.owner+":"+binding.accountId+":"+manifest.courseHash;
 const pendingPrefix=key+":event:",draftPrefix=key+":draft:",ackPrefix=key+":ack:",writer=random(),draftKey=draftPrefix+writer,known=new Map();
 function load(){try{return JSON.parse(storage.getItem(key)||"null")||{clock:0,last:{}};}catch{return {clock:0,last:{}};}}
 function save(s){storage.setItem(key,JSON.stringify(s));}
 function records(prefix){const list=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix)){const raw=storage.getItem(k);if(raw){const e=JSON.parse(raw);list.push(eventValid(e,k.slice(prefix.length)));}}}return list;}
 const pending=()=>records(pendingPrefix),drafts=()=>records(draftPrefix);
 let local=load(),draft=null;
 function capture(s){
   store.verify(binding);const changes=patch(local.last,s);if(!Object.keys(changes).length)return;
   const clock=Math.max(Date.now()*CLOCK_SCALE,(local.clock||0)+1,(load().clock||0)+1);
   const next={schemaVersion:2,id:writer,clock,patch:{...(draft?.patch||{}),...changes},fieldClocks:{...(draft?.fieldClocks||{}),...Object.fromEntries(Object.keys(changes).map(k=>[k,clock]))}};eventValid(next,writer);
   // One mutable durable journal entry per tab; last edit per field replaces
   // the previous value. No network write and no new event per keystroke.
   storage.setItem(draftKey,JSON.stringify(next));draft=next;
   local={clock,last:clone(s)};save(local);
 }
 function flush(){
   if(!draft)return;
   if(pending().length>=1000)throw Error("Too many queued private progress changes; reconnect to Drive.");
   const event={...draft,id:random()};eventValid(event,event.id);
   storage.setItem(pendingPrefix+event.id,JSON.stringify(event)); // seal before deleting mutable draft
   storage.removeItem(draftKey);draft=null;
 }
 // Recover mutable journals left by a crashed tab. A different live tab may
 // still replace its own draft, so copy an immutable content-addressed event
 // and acknowledge that snapshot instead of deleting the other tab's data.
 async function recovery(){
   const output=[];
   for(const d of drafts()){
     if(d.id===writer)continue;
     const digest=await sha256(jsonBytes(d));if(storage.getItem(ackPrefix+d.id)===digest)continue;
     output.push({event:{...d,id:uuidFromHash(digest)},ack:ackPrefix+d.id,digest});
   }return output;
 }
 let running;
 async function sync(){
  if(running)return running;
  running=(async()=>{
    store.verify(binding);capture(readCurrent());await store.assertPublished(binding,manifest);flush();
    for(const event of pending()){await store.put(binding,base+event.id+".json",jsonBytes(event));storage.removeItem(pendingPrefix+event.id);}
    for(const {event,ack,digest} of await recovery()){await store.put(binding,base+event.id+".json",jsonBytes(event));storage.setItem(ack,digest);}
    const entries=await store.listing(binding,base);if(entries.length>12000)throw Error("Private progress history is too large; local changes kept.");
    const events=[],present=new Set();for(const e of entries){const id=e.path.slice(base.length,-5);if(e.path!==base+id+".json"||!uuid.test(id)||e.size>1024*1024)throw Error("Invalid progress file");present.add(id);
      const cached=known.get(id);if(cached?.hash===e.hash){events.push(cached.event);continue;}
      const bytes=await store.adapterRead(binding,e);if(!bytes||bytes.length!==e.size||await sha256(bytes)!==e.hash)throw Error("Progress integrity check failed");const event=eventValid(parseJSON(bytes),id);known.set(id,{event,hash:e.hash});events.push(event);}
    for(const id of known.keys())if(!present.has(id))known.delete(id);
    // Capture late edits and read all local journals synchronously, without a
    // network wait between merging and applying the latest private state.
    capture(readCurrent());const nextPending=[...pending(),...drafts()];
    const merged=materialize([...events,...nextPending]);local={clock:Math.max(local.clock||0,...events.map(x=>logicalClock(x,x.clock)),...nextPending.map(x=>logicalClock(x,x.clock))),last:clone(merged)};save(local);store.verify(binding);apply(merged);
  })().finally(()=>running=null);return running;
 }
 return {capture,flush,sync,pending:()=>pending().length+drafts().length};
}
export function privateQuizTransport(manifest,binding,store=privateCourses){
 const pack=manifest.quizPack,base=COURSE_PREFIX+manifest.courseHash+"/quiz/";
 const dayFor=(day,revision)=>pack?.days.find(d=>d.day===day&&d.revision===revision);
 const grade=input=>{const d=dayFor(input.day,input.revision);if(!d)throw Error("Quiz revision unavailable.");return gradeQuizAttempt(d,input);};
 return {
  getPack:async()=>{store.verify(binding);if(!pack){const e=Error("This course has no daily quiz.");e.status=404;throw e;}return pack;},
  getRevision:async(day,revision)=>{store.verify(binding);const d=dayFor(day,revision);if(!d)throw Error("Quiz revision unavailable.");return {schemaVersion:1,courseId:manifest.courseId,days:[d]};},
  sendAttempt:async input=>{store.verify(binding);await store.assertPublished(binding,manifest);const attempt=grade(input);await store.put(binding,base+attempt.id+".json",jsonBytes(input));return {attempt};},
  getAttempts:async after=>{
   store.verify(binding);await store.assertPublished(binding,manifest);const rows=(await store.listing(binding,base)).sort((a,b)=>a.path.localeCompare(b.path));if(rows.length>5000)throw Error("Private quiz history is too large.");
   const remaining=rows.filter(e=>!after||e.path>after),batch=remaining.slice(0,100),attempts=[];
   for(const e of batch){if(!uuid.test(e.path.slice(base.length,-5))||e.size>80*1024)throw Error("Invalid quiz file.");const bytes=await store.adapterRead(binding,e);if(!bytes||bytes.length!==e.size||await sha256(bytes)!==e.hash)throw Error("Quiz integrity check failed");const input=parseJSON(bytes);if(e.path!==base+input.id+".json")throw Error("Quiz ID mismatch.");attempts.push(grade(input));}
   return {attempts,nextCursor:remaining.length>batch.length?batch.at(-1).path:null};
  }
 };
}
