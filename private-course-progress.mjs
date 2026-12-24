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
function patch(old,s){const f=flat(s),a=flat(old),out={};for(const k of new Set([...Object.keys(a),...Object.keys(f)])){const value=Object.hasOwn(f,k)?f[k]:null;if(canonicalQuizJSON(a[k])!==canonicalQuizJSON(value)&&validValue(k,value))out[k]=value;}return out;}
function eventValid(e,id){if(!e||e.schemaVersion!==1||e.id!==id||!uuid.test(id)||!Number.isSafeInteger(e.clock)||e.clock<0||e.clock>Date.now()+86400000*30||!e.patch||Array.isArray(e.patch)||Object.keys(e.patch).length>20000||jsonBytes(e).length>1024*1024)throw Error("Invalid private progress event");for(const [k,v] of Object.entries(e.patch)){const i=k.indexOf(":");if(k!=="start"&&k!=="off"&&(!/^(checks|notes):/.test(k)||!safeField(k.slice(i+1)))||!validValue(k,v))throw Error("Invalid private progress change");}return e;}
function materialize(events){const s={checks:{},notes:{},start:"",off:[]};for(const e of [...events].sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id))){for(const [k,v] of Object.entries(e.patch)){if(k==="start"||k==="off"){s[k]=v??(k==="start"?"":[]);continue;}const i=k.indexOf(":"),group=k.slice(0,i),key=k.slice(i+1);if(v===null)delete s[group][key];else s[group][key]=v;}}return s;}
export function createPrivateProgress({manifest,binding,store=privateCourses,storage=localStorage,random=()=>crypto.randomUUID(),readCurrent,apply}){
 if(!hashValid(manifest.courseHash))throw Error("Invalid course.");
 const base=COURSE_PREFIX+manifest.courseHash+"/progress/",key="som-drive-progress:"+binding.owner+":"+binding.accountId+":"+manifest.courseHash;
 const pendingPrefix=key+":event:",known=new Map();
 function load(){try{return JSON.parse(storage.getItem(key)||"null")||{clock:0,last:{}};}catch{return {clock:0,last:{}};}}
 function save(s){storage.setItem(key,JSON.stringify(s));}
 // Per-event journal keys avoid overwriting a second tab's pending change.
 function pending(){const list=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(pendingPrefix)){const e=JSON.parse(storage.getItem(k));list.push(eventValid(e,k.slice(pendingPrefix.length)));}}return list;}
 let local=load();
 function capture(s){
   store.verify(binding);const changes=patch(local.last,s);if(!Object.keys(changes).length)return;
   const event={schemaVersion:1,id:random(),clock:Math.max(Date.now(),(local.clock||0)+1,(load().clock||0)+1),patch:changes};eventValid(event,event.id);
   if(pending().length>=1000)throw Error("Too many queued private progress changes; reconnect to Drive.");
   storage.setItem(pendingPrefix+event.id,JSON.stringify(event)); // durable before changing checkpoint
   local={clock:event.clock,last:clone(s)};save(local);
 }
 let running;
 async function sync(){
  if(running)return running;
  running=(async()=>{
    store.verify(binding);await store.assertPublished(binding,manifest);capture(readCurrent());
    for(const event of pending()){await store.put(binding,base+event.id+".json",jsonBytes(event));storage.removeItem(pendingPrefix+event.id);}
    const entries=await store.listing(binding,base);if(entries.length>5000)throw Error("Private progress history is too large; local changes kept.");
    const events=[],present=new Set();for(const e of entries){const id=e.path.slice(base.length,-5);if(e.path!==base+id+".json"||!uuid.test(id)||e.size>1024*1024)throw Error("Invalid progress file");present.add(id);
      const cached=known.get(id);if(cached?.hash===e.hash){events.push(cached.event);continue;}
      const bytes=await store.adapterRead(binding,e);if(!bytes||bytes.length!==e.size||await sha256(bytes)!==e.hash)throw Error("Progress integrity check failed");const event=eventValid(parseJSON(bytes),id);known.set(id,{event,hash:e.hash});events.push(event);}
    for(const id of known.keys())if(!present.has(id))known.delete(id);
    // An edit made during HTTP work is already durable locally and must not
    // be lost; merge it after downloaded events, then upload next pass.
    capture(readCurrent());const nextPending=pending();
    const merged=materialize([...events,...nextPending]);local={clock:Math.max(local.clock||0,...events.map(x=>x.clock),...nextPending.map(x=>x.clock)),last:clone(merged)};save(local);store.verify(binding);apply(merged);
  })().finally(()=>running=null);return running;
 }
 return {capture,sync,pending:()=>pending().length};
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
