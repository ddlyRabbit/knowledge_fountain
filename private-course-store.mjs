import {COURSE_PREFIX,isDriveCourseId,hashValid,jsonBytes,parseJSON,sha256,validateStoredCourse} from "./private-course-format.mjs";
import * as driveRuntime from "./drive-session.mjs";
const {bindStudyDriveHost,connectDrive,driveSessionStatus,studyDriveAdapter}=driveRuntime;
import {coursePdfRecord} from "./notebooks/src/course-pdfs.js";
const DB="learn-drive-private-courses-v1", accountKey="cpp-refresh-account-v1";
const marker=/^courses\/v1\/([a-f0-9]{64})\/(manifest|removed)\.json$/;
const MAX_MANIFEST=8*1024*1024;
const validOwner=x=>typeof x==="string"&&/^\d{1,20}$/.test(x);
export function account(){try{return JSON.parse(localStorage.getItem(accountKey)||"null");}catch{return null;}}
export function owner(){const a=account();return (a?.cookie===true||a?.token)&&a?.user?.provider==="google"&&/^[A-Za-z0-9_-]{1,128}$/.test(a.user.googleSub||"")&&validOwner(String(a?.user?.id))?String(a.user.id):null;}
export function googleSub(){const a=account();return a?.user?.provider==="google"&&typeof a.user.googleSub==="string"?a.user.googleSub:null;}
export function bindCourseDrive(){bindStudyDriveHost({owner:()=>owner()||"guest",googleSub});return driveSessionStatus();}
const validBinding=b=>validOwner(b?.owner)&&typeof b.accountId==="string"&&!!b.accountId&&typeof b.folderId==="string";
const matches=(a,b)=>validBinding(a)&&validBinding(b)&&a.owner===b.owner&&a.accountId===b.accountId&&a.folderId===b.folderId;
// The Learn Google sign-in covers Drive: reconnect without asking when it can.
export async function quietCourseDrive(){bindCourseDrive();if(!owner()||typeof driveRuntime.autoConnectDrive!=="function")return false;try{if(!driveSessionStatus().workspaceConnected)return await driveRuntime.autoConnectDrive();if(driveSessionStatus().needsAuthorization)await driveRuntime.getDriveAccess({interactive:false});return true;}catch{return false;}}
export function courseBinding(){const s=driveSessionStatus();if(!s.workspaceConnected||s.owner!==owner())return null;return {owner:s.owner,accountId:s.accountId,folderId:s.folderId};}
export function requireCourseBinding(expected){const b=courseBinding();if(!validBinding(b)||expected&&!matches(b,expected))throw Error("Connect the original private Google Drive account first.");return b;}
export async function connectCourseDrive(){bindCourseDrive();if(!owner())throw Error("Sign in to Learn first.");await connectDrive({interactive:true,allowCreate:true});return requireCourseBinding();}
let database;
function db(){return database||=new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore("cache");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function cache(key,value){const store=await db();return new Promise((resolve,reject)=>{const tx=store.transaction("cache",value===undefined?"readonly":"readwrite"),table=tx.objectStore("cache"),req=value===undefined?table.get(key):table.put(value,key);tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error||Error("Course cache unavailable"));tx.onerror=()=>reject(tx.error);});}
const cacheKey=b=>JSON.stringify([b.owner,b.accountId,b.folderId]);
export function makeCourseStore({adapter=studyDriveAdapter,binding=requireCourseBinding,readCache=cache,authorizeImport=async()=>{const {beginLearnWorkspace}=await import("./membership-learn.mjs");return beginLearnWorkspace();},emit=()=>globalThis.window?.dispatchEvent(new Event("learn-drive-courses-change"))}={}){
  const verify=b=>binding(b),opts=b=>({accountId:b.accountId});
  async function read(b){verify(b);const value=await readCache(cacheKey(b));verify(b);const valid=[];for(const m of Array.isArray(value?.courses)?value.courses.slice(0,100):[])try{valid.push(await validateStoredCourse(m,m.courseHash));}catch{}verify(b);return valid;}
  async function save(b,courses){verify(b);await readCache(cacheKey(b),{courses});verify(b);emit();}
  async function listing(b,prefix=COURSE_PREFIX){verify(b);const all=await adapter.listPrivate("google",prefix,opts(b));verify(b);if(!Array.isArray(all)||all.length>12000)throw Error("Private course workspace is too large.");return all;}
  async function fetchManifest(b,entry,hash){if(!entry||entry.size>MAX_MANIFEST||!hashValid(entry.hash))throw Error("Invalid course manifest metadata");const bytes=await adapter.readPrivate("google",entry.path,{...opts(b),entry});verify(b);if(!bytes||bytes.length!==entry.size||await sha256(bytes)!==entry.hash)throw Error("Manifest integrity check failed");return validateStoredCourse(parseJSON(bytes),hash);}
  async function refresh(b=binding()){
    const entries=await listing(b),removed=new Set(entries.map(e=>marker.exec(e.path)).filter(m=>m?.[2]==="removed").map(m=>m[1])),old=await read(b),byHash=new Map(old.map(m=>[m.courseHash,m])),courseEntries=entries.filter(e=>marker.exec(e.path)?.[2]==="manifest");
    if(courseEntries.length>100)throw Error("Private course limit: 100 courses.");
    const courses=[],issues=[];
    for(const entry of courseEntries){const h=marker.exec(entry.path)[1];if(removed.has(h))continue;try{const existing=byHash.get(h),manifest=existing&&await sha256(jsonBytes(existing))===entry.hash?await validateStoredCourse(existing,h):await fetchManifest(b,entry,h);courses.push(manifest);}catch(e){verify(b);if(e.status===401||e.status===403||/network|offline|connection/i.test(e.message||""))throw e;issues.push({courseHash:h,message:e.message});}}
    courses.sort((a,c)=>a.courseTitle.localeCompare(c.courseTitle)||a.courseHash.localeCompare(c.courseHash));await save(b,courses);return {courses,issues};
  }
  async function get(id,b=binding(),{online=globalThis.navigator?.onLine!==false}={}){
    if(!isDriveCourseId(id))throw Error("Invalid private course.");
    const stored=(await read(b)).filter(c=>c.courseId===id);
    if(online){const now=(await refresh(b)).courses.filter(c=>c.courseId===id);if(now.length===1)return now[0];throw Error("Course unavailable or removed.");}
    if(stored.length!==1)throw Error("Course is not saved on this device.");return validateStoredCourse(stored[0],stored[0].courseHash);
  }
  async function assertPublished(b,m){
    const base=COURSE_PREFIX+m.courseHash+"/",entries=await listing(b,base);
    if(entries.some(e=>e.path===base+"removed.json")||!entries.some(e=>e.path===base+"manifest.json")){
      const error=Error("This private course was removed from Learn.");error.status=404;throw error;
    }
    const entry=entries.find(e=>e.path===base+"manifest.json");
    if(entry.hash!==await sha256(jsonBytes(m)))throw Error("Private course manifest changed.");
    verify(b);return true;
  }
  async function put(b,path,bytes){verify(b);const expected=await sha256(bytes);const result=await adapter.uploadPrivate("google",path,bytes,opts(b));verify(b);if(result?.path!==path||result.hash!==expected||result.size!==bytes.length)throw Error("Drive did not verify the uploaded file.");return result;}
  async function importCourse(preview,b=binding(),notify=()=>{}){
    const m=await validateStoredCourse(preview.manifest,preview.manifest.courseHash);verify(b);
    const base=COURSE_PREFIX+m.courseHash+"/",rows=await listing(b,base);
    if(rows.some(x=>x.path===base+"removed.json"))throw Error("This exact course was removed. Revise its manifest before importing again.");
    const existing=rows.find(x=>x.path===base+"manifest.json");
    if(existing){const found=await fetchManifest(b,existing,m.courseHash);await refresh(b);return {manifest:found,duplicate:true};}
    const grant=await authorizeImport();const requireWrite=()=>{if(!grant?.writable||!grant.stillCurrent?.()){const e=Error("Membership is required to import a new course.");e.code="MEMBERSHIP_REQUIRED";throw e;}};requireWrite();verify(b);
    // All remote assets are immutable and content-addressed. A resumable
    // retry simply re-verifies them; never expose a partially imported course.
    let done=0;for(const asset of m.assets){requireWrite();const bytes=preview.files.get(asset.id);if(!bytes||bytes.length!==asset.size||await sha256(bytes)!==asset.sha256)throw Error("Selected PDF changed after preview");const r=await coursePdfRecord(b.accountId,asset);requireWrite();await put(b,r.originalPath,bytes);requireWrite();await put(b,r.eventPath,r.eventBytes);notify(++done,m.assets.length);}
    verify(b);
    const last=await listing(b,base);if(last.some(x=>x.path===base+"removed.json"))throw Error("Course removed during import.");
    requireWrite();await put(b,base+"manifest.json",jsonBytes(m)); // Only publication marker, written last.
    await refresh(b);verify(b);return {manifest:m,duplicate:false};
  }
  async function remove(hash,b=binding()){if(!hashValid(hash))throw Error("Invalid course.");const base=COURSE_PREFIX+hash+"/";await put(b,base+"removed.json",jsonBytes({schemaVersion:1,courseHash:hash,removed:true}));await refresh(b);}
  async function adapterRead(b,e){verify(b);const value=await adapter.readPrivate("google",e.path,{...opts(b),entry:e});verify(b);return value;}
  return {cached:read,refresh,get,importCourse,remove,put,listing,verify,opts,adapterRead,assertPublished};
}
export const privateCourses=makeCourseStore();
