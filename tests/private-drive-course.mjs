import assert from "node:assert/strict";
import {deflateRawSync} from "node:zlib";
import {PDFDocument} from "../vendor/pdf-lib.mjs";
import {crc32,readCourseZip,LIMITS} from "../private-course-zip.mjs";
import {inspectCourseZip,compileCourse,validateStoredCourse,sha256,jsonBytes,parseJSON} from "../private-course-format.mjs";
import {makeCourseStore} from "../private-course-store.mjs";
import {createPrivateProgress,privateQuizTransport} from "../private-course-progress.mjs";
import {exampleZip,SAMPLE_MANIFEST} from "../private-course-template.mjs";
import {coursePdfRecord,validateCoursePdfManifest} from "../notebooks/src/course-pdfs.js";
export function zip(entries,compress=true){
 const local=[],central=[];let offset=0;
 for(const [name,body] of entries){
   const n=Buffer.from(name),raw=Buffer.from(body),payload=compress?deflateRawSync(raw):raw,crc=crc32(raw),l=Buffer.alloc(30+n.length),c=Buffer.alloc(46+n.length);
   l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(compress?8:0,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(payload.length,18);l.writeUInt32LE(raw.length,22);l.writeUInt16LE(n.length,26);n.copy(l,30);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(compress?8:0,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);n.copy(c,46);
   local.push(l,payload);central.push(c);offset+=l.length+payload.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.reduce((n,b)=>n+b.length,0),12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,...central,end]);
}
export async function fixtureArchive(){const pdf=await PDFDocument.create();pdf.addPage();pdf.addPage();const bytes=await pdf.save(),a=structuredClone(SAMPLE_MANIFEST);a.title="AI fixture course";a.assets=[{id:"guide",title:"A short PDF",path:"pdfs/guide.pdf"}];a.days[0].depth=[{asset:"guide",title:"Page two",page:2}];a.days[0].concepts.push({title:"PDF reading",read:{asset:"guide",title:"Guide",page:2}});return {a,bytes,zip:zip([["manifest.json",JSON.stringify(a)],["pdfs/guide.pdf",bytes]])};}
if(process.argv[1]?.endsWith("private-drive-course.mjs")){
 const example=await inspectCourseZip(await exampleZip());assert.equal(example.manifest.quizPack.days.length,1);
 const f=await fixtureArchive(),preview=await inspectCourseZip(f.zip),m=preview.manifest;
 assert.equal(m.assets[0].pageCount,2);assert.equal((await validateCoursePdfManifest(m,m.courseHash)).courseId,m.courseId);assert.equal((await validateStoredCourse(m,m.courseHash)).courseId,m.courseId);
 assert.equal((await inspectCourseZip(zip([["manifest.json",JSON.stringify(f.a)],["pdfs/guide.pdf",f.bytes]],false))).manifest.courseHash,m.courseHash);
 // Traversal, duplicate normalized names, executable entries, corruption, encrypted flag.
 for(const names of [["../manifest.json"],["/manifest.json"],["manifest.json","MANIFEST.JSON"],["manifest.json","run.js"],["manifest.json","pdfs/../evil.pdf"],["manifest.json","archive.zip"]])assert.throws(()=>readCourseZip(zip(names.map(n=>[n,"{}"]))),/Invalid course ZIP/);
 const damaged=Buffer.from(f.zip);damaged[40]^=0x80;assert.throws(()=>readCourseZip(damaged));
 const encrypted=Buffer.from(f.zip);encrypted.writeUInt16LE(0x801,6);assert.throws(()=>readCourseZip(encrypted));
 const tooLarge=Buffer.from(f.zip);tooLarge.writeUInt32LE(LIMITS.manifest+1,22);assert.throws(()=>readCourseZip(tooLarge));
 const malformed=structuredClone(f.a);malformed.days[0].concepts[0].read.url="javascript:alert(1)";await assert.rejects(()=>compileCourse(malformed,m.assets),/HTTPS/);
 const bad=structuredClone(f.a);bad.days[0].depth[0].page=3;await assert.rejects(()=>compileCourse(bad,m.assets),/invalid number/);
 const unknown=structuredClone(f.a);unknown.schemaVersion=2;await assert.rejects(()=>compileCourse(unknown,m.assets),/schema version/);
 const tampered=structuredClone(m);tampered.course.title="Changed";await assert.rejects(()=>validateStoredCourse(tampered,m.courseHash),/incorrect manifest/);
 let b={owner:"42",accountId:"account-a",folderId:"root-a"},cache=new Map(),map=new Map(),operations=[],fail=false;
 const adapter={listPrivate:async(_,prefix)=>[...map].filter(([p])=>p.startsWith(prefix)).map(([path,v])=>({path,hash:v.hash,size:v.bytes.length})),readPrivate:async(_,p)=>map.get(p)?.bytes,
 uploadPrivate:async(_,path,bytes)=>{operations.push(path);if(fail&&path.startsWith("m/"))throw Error("network stalled");const hash=await sha256(bytes),old=map.get(path);assert.ok(!old||old.hash===hash);map.set(path,{hash,bytes});return {path,hash,size:bytes.length};}};
 const store=makeCourseStore({adapter,binding:expected=>{if(expected&&JSON.stringify(expected)!==JSON.stringify(b))throw Error("Account changed");return b;},readCache:async(k,v)=>v===undefined?cache.get(k):cache.set(k,v)});
 fail=true;await assert.rejects(()=>store.importCourse(preview,b),/network stalled/);assert.equal((await store.refresh(b)).courses.length,0);
 fail=false;await store.importCourse(preview,b);assert.ok(operations.at(-1).endsWith("/manifest.json"));assert.equal((await store.refresh(b)).courses.length,1);assert.equal((await store.importCourse(preview,b)).duplicate,true);
 const r=await coursePdfRecord(b.accountId,m.assets[0]);assert.ok(map.has(r.originalPath)&&map.has(r.eventPath));
 // Progress and quiz are graded and stored on the mock private Drive only.
 const memory=new Map();const memStorage=mem=>({getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k),get length(){return mem.size},key:i=>[...mem.keys()][i]});const storage=memStorage(memory);
 let s={checks:{"d1-concept-1":1},notes:{},start:"",off:[]};const p=createPrivateProgress({manifest:m,binding:b,store,storage,readCurrent:()=>s,apply:next=>s=next});await p.sync();assert.equal(s.checks["d1-concept-1"],1);
 s.checks["d1-concept-1"]=0;p.capture(s);await p.sync();assert.equal(s.checks["d1-concept-1"],0);
 let other={checks:{"d1-concept-2":1},notes:{},start:"",off:[]};
 const a2=createPrivateProgress({manifest:m,binding:b,store,storage:memStorage(new Map()),readCurrent:()=>other,apply:x=>other=x});await a2.sync();assert.equal(other.checks["d1-concept-1"],0);assert.equal(other.checks["d1-concept-2"],1);await p.sync();assert.equal(s.checks["d1-concept-2"],1);
 const quiz=privateQuizTransport(m,b,store),day=m.quizPack.days[0],attempt={id:crypto.randomUUID(),day:day.day,revision:day.revision,startedAt:Date.now(),submittedAt:Date.now(),answers:{"d1-q1":"a"}};
 assert.equal((await quiz.sendAttempt(attempt)).attempt.correct,1);assert.equal((await quiz.getAttempts(null)).attempts.length,1);
 const prior=b;b={owner:"43",accountId:"account-b",folderId:"root-b"};await assert.rejects(()=>store.cached(prior),/Account changed/);assert.equal((await store.cached(b)).length,0);
 b=prior;await store.remove(m.courseHash,b);assert.equal((await store.refresh(b)).courses.length,0);await assert.rejects(()=>store.importCourse(preview,b),/removed/);assert.ok(map.has(r.originalPath));
 console.log("PASS real ZIP Store/Deflate and parsed PDF, manifest/hash validation, hostile paths/corruption/encryption/schema, resumable commit-last and duplicate import, private Drive progress merge/quiz grading, account isolation and tombstone.");
}
