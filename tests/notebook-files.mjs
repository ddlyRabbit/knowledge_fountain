// One file per notebook in Drive: what an older Learn left is joined without losing
// anything, devices never overwrite each other, an interrupted sync is finished by the
// next one, and Learn and Notebooks keep one library between them. All on a stand-in Drive.
//   node --test tests/notebook-files.mjs
// NOTEBOOKS_WEB=/path/to/society_of_mind_notebooks/web adds the current Notebooks app itself.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import "fake-indexeddb/auto";
const {makeDrive,logical,sha}=createRequire(import.meta.url)("./drive-stand-in.cjs");
const load=async base=>Object.fromEntries(await Promise.all(["library","sync","cloud","ink","folder-model","course-pdfs","notebook-files"].map(async f=>[f,await import(new URL(f+".js",base))])));
const learn=await load(new URL("../notebooks/src/",import.meta.url));
const apps={learn};if(process.env.NOTEBOOKS_WEB)apps.notebooks=await load(pathToFileURL(process.env.NOTEBOOKS_WEB+"/src/"));
const {pack,unpack,notebookOf}=learn["notebook-files"],{materialize}=learn.ink,scope={provider:"google",accountId:"person-1"},text=new TextEncoder();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/** Uses this Drive from here on. Whatever is removed must stand in another file at that moment. */
function use(d){
  const connection={provider:"google",mode:"selected",accountId:"person-1",folderId:"root1",accessToken:"stand-in",expiresAt:Date.now()+1e7};
  globalThis.Capacitor={Plugins:{CapacitorHttp:{request:d.request},WorkspaceNative:{getSecret:async({key})=>({value:/google/.test(key)?JSON.stringify(connection):null}),setSecret:async()=>({}),deleteSecret:async()=>({})}}};
  for(const a of Object.values(apps))a.cloud.configureCloudForTests({});
  const inside=async f=>{const path=logical(f);return path.startsWith("n/")?await unpack(new Uint8Array(f.bytes),path.split("/")[1]):new Map([[path,f.bytes]]);};
  d.watch=async(kind,f)=>{
    const need=await inside(f),have=new Map();for(const o of d.live())if(o!==f&&logical(o).startsWith("n/"))for(const [p,b] of await inside(o))have.set(p,sha(b));
    for(const [p,b] of need)assert.equal(have.get(p),sha(b),kind+" of "+logical(f)+" while "+p+" is nowhere else");
    if(kind==="delete")assert(logical(f).startsWith("n/"),"only a replaced notebook file is deleted for good");
  };
  return d;
}
let n=0;
/** A device: its own notes, its own strokes and its own shelf. */
async function device(app="learn",{older=false,name="device-"+(++n)}={}){
  const m=apps[app],library=await new m.library.Library({name}).open(),rows=new Map(),key=(a,b)=>a+"|"+b;
  // InkStore has one database name, so strokes live in memory here under the same rules.
  const ink={ops:(doc,page)=>[...(rows.get(key(doc,page))?.values()||[])].map(r=>r.op),
    draw(doc,page,x=.1,points=null){const id=crypto.randomUUID();this.put(doc,page,{id,doc,page,time:Date.now()+n,kind:"add",stroke:{id,tool:"pen",color:"#112233",width:.01,points:points||[{x,y:.2,pressure:.5},{x:x+.1,y:.3,pressure:.6}]}},1);return id;},
    put(doc,page,op,pending){const k=key(doc,page);if(!rows.has(k))rows.set(k,new Map());if(!rows.get(k).has(op.id))rows.get(k).set(op.id,{op,pending});},
    pendingPages:async()=>[...rows].filter(([,r])=>[...r.values()].some(x=>x.pending)).map(([k])=>({doc:k.split("|")[0],page:k.split("|")[1]})),
    pending:async(doc,page)=>[...(rows.get(key(doc,page))?.values()||[])].filter(r=>r.pending).map(r=>r.op),
    markSynced:async(doc,page,ids)=>{for(const id of ids)rows.get(key(doc,page)).get(id).pending=0;},
    mergeRemote:async(doc,page,ops)=>{for(const op of ops)ink.put(doc,page,op,0);}};
  // An app from before this change: the same code, without the calls it did not have.
  const cloud=older?{listConnections:m.cloud.listConnections,listPrivate:m.cloud.listPrivate,readPrivate:m.cloud.readPrivate,uploadPrivate:m.cloud.uploadPrivate}:m.cloud;
  const engine=new m.sync.SyncEngine(library,ink,{cloudAdapter:cloud}),pdfs=new m["course-pdfs"].CoursePdfs({library,cloudAdapter:cloud,sync:engine});
  const me={library,ink,engine,pdfs,sync:()=>engine.sync("google"),save:id=>engine.syncDocument?engine.syncDocument(id):engine.sync("google"),
    folders:async()=>m["folder-model"].syncFolderCatalog(library,scope,await engine._backend(scope)),
    strokes:(doc,page)=>materialize(ink.ops(doc,page)).length,
    async make(title){const note=await library.createNotebook(title,"ruled");await engine.bindDoc(note.id,"google");return {id:note.id,page:note.pages[0].id};}};
  return me;
}
const upgrade=d=>{d.engine.cloud=learn.cloud;d.pdfs.cloud=learn.cloud;return d;};
/** A library as Learn kept it until now: one small file for every change. */
async function oldLibrary(d,changes=30){
  const a=await device("learn",{older:true}),note=await a.make("Old");
  for(let i=0;i<changes;i++){a.ink.draw(note.id,note.page,i%40/50);await a.library.update(note.id,{title:"Old "+i});await a.sync();}
  await a.library.changeFolder(scope,"create",{name:"Work"});await a.folders();
  assert.equal(d.notebook(note.id).length,0);return {a,note};
}

test("a file holds exactly its records, and a damaged one is refused",async()=>{
  const records=new Map([["m/doc/a.json",text.encode('{"é":1}')],["i/doc/page/"+"a".repeat(32)+".bin",crypto.getRandomValues(new Uint8Array(5000))]]),bytes=await pack(records),back=await unpack(bytes,"doc");
  assert.deepEqual([...back.keys()].sort(),[...records.keys()].sort());for(const [k,v] of records)assert.deepEqual([...back.get(k)],[...v]);
  for(const i of [0,4,bytes.length>>1,bytes.length-3]){const b=bytes.slice();b[i]^=1;await assert.rejects(unpack(b,"doc"));}
  await assert.rejects(unpack(bytes.subarray(0,bytes.length-9),"doc"));await assert.rejects(unpack(bytes,"other"));
  assert.equal(notebookOf("p/doc/x.pdf"),null);assert.equal(notebookOf("r/scope/id/0001.bin"),null);assert.equal(notebookOf("f/v1/a/b.json"),"folders");
});
test("many edits, one file; another device needs one download; nothing new costs nothing",async()=>{
  const d=use(makeDrive()),a=await device(),b=await device(),note=await a.make("Trip");
  for(let i=0;i<12;i++){a.ink.draw(note.id,note.page,i/20);await a.library.update(note.id,{title:"Trip "+i});await (i%2?a.sync():a.save(note.id));assert.equal(d.notebook(note.id).length,1);}
  assert.deepEqual(d.small(),[]);assert.equal(d.trash().length,0);await a.sync();
  d.count.media=0;await b.sync();assert.equal(d.count.media,1);assert.equal((await b.library.get(note.id)).title,"Trip 11");assert.equal(b.strokes(note.id,note.page),12);
  await b.sync();const before={...d.count};await a.sync();await b.sync();assert.deepEqual({...d.count,list:0,meta:0},{...before,list:0,meta:0},"no download, upload or change");
});
test("one notebook alone, on a device that has nothing yet",async()=>{
  const d=use(makeDrive()),a=await device(),note=await a.make("First"),other=await a.make("Second");a.ink.draw(note.id,note.page);await a.sync();
  const b=await device();d.count.list=d.count.media=0;await b.engine.syncDocument(note.id,"google");
  assert.equal(b.strokes(note.id,note.page),1);assert(!await b.library.get(other.id));assert.equal(d.count.media,1);assert(d.count.list<=2,"one question for the notebook, one for the folder");
});
test("the small files of an older version are joined, confirmed, then moved to Trash",async()=>{
  const d=use(makeDrive()),{a,note}=await oldLibrary(d),small=d.small().length;assert(small>60,"it was "+small+" files");
  const now=await device();await now.folders();await now.sync();
  assert.deepEqual(d.paths().map(p=>p.split("/").slice(0,2).join("/")).sort(),["n/"+note.id,"n/folders"].sort(),"one file for the notebook, one for the folders");
  assert.equal(d.trash().length,small);assert(d.deleted.every(f=>logical(f).startsWith("n/")),"nothing of the old version is deleted for good");
  assert.equal((await now.library.get(note.id)).title,"Old 29");assert.equal(now.strokes(note.id,note.page),30);assert.equal((await now.library.folderEvents(scope)).length,1);
  // The device that wrote them, once updated, finds everything there and sends nothing again.
  upgrade(a);const w=d.count.write;await a.sync();await a.folders();assert.equal(d.count.write,w);assert.equal(a.strokes(note.id,note.page),30);
});
test("joining does not read again what this device just read, or can write itself",async()=>{
  const d=use(makeDrive()),{a}=await oldLibrary(d);d.count.media=0;const fresh=await device();await fresh.sync();assert.equal(d.count.media,63,"each small file once");
  const e=use(makeDrive()),old=await oldLibrary(e);upgrade(old.a);e.count.media=0;await old.a.sync();assert(e.count.media<=31,"only the handwriting: "+e.count.media);
});
test("saving in a notebook with many small files goes up by itself, before they are joined",async()=>{
  const d=use(makeDrive()),{a,note}=await oldLibrary(d);upgrade(a);a.ink.draw(note.id,note.page,.9);d.count.media=0;await a.save(note.id);
  assert.equal(d.count.media,0);assert.equal(d.notebook(note.id).length,1);assert.equal(d.trash().length,0);assert((d.live().find(f=>logical(f).startsWith("n/")).bytes.length)<2000);
  await a.sync();assert.equal(d.notebook(note.id).length,1);assert.deepEqual(d.small().filter(p=>!p.startsWith("f/")),[]);const b=await device();await b.sync();assert.equal(b.strokes(note.id,note.page),31);
});
test("a visit cut short while small files arrive goes on where it stopped, and loses nothing",async()=>{
  const d=use(makeDrive()),{note}=await oldLibrary(d,60);const b=await device();let reads=0;d.fail=k=>k==="media"&&++reads>70;await assert.rejects(b.sync());d.fail=null;
  d.count.media=0;await b.sync();assert(d.count.media<100,"read again: "+d.count.media);assert.equal(b.strokes(note.id,note.page),60);assert.equal((await b.library.get(note.id)).title,"Old 59");assert.equal(d.notebook(note.id).length,1);
});
test("two devices saving at the same moment both keep everything",async()=>{
  const d=use(makeDrive()),a=await device(),b=await device(),note=await a.make("Shared");await a.sync();await b.sync();
  for(let round=0;round<8;round++){a.ink.draw(note.id,note.page,round/20);b.ink.draw(note.id,note.page,.5+round/20);await b.library.addPage(note.id,"ruled");await Promise.allSettled([round%2?a.sync():a.save(note.id),b.sync()]);}
  for(let i=0;i<3;i++){await a.sync();await b.sync();}
  assert.equal(a.strokes(note.id,note.page),16);assert.equal(b.strokes(note.id,note.page),16);assert.equal((await a.library.get(note.id)).pages.length,9);assert.deepEqual((await a.library.get(note.id)).pages,(await b.library.get(note.id)).pages);assert.equal(d.notebook(note.id).length,1,"and it is one file again");
});
test("writing goes on while the whole library syncs on the same device",async()=>{
  const d=use(makeDrive({delay:{list:4,meta:1,media:3,write:5,delete:2,trash:2,patch:2}})),{a,note}=await oldLibrary(d,20);upgrade(a);let strokes=20;
  // A second page of the same browser, as the quiet course setup is: same notes, same strokes, its own engine.
  const other=new learn.sync.SyncEngine(a.library,a.ink,{cloudAdapter:learn.cloud});
  for(let round=0;round<6;round++){const all=a.sync();const more=[];for(let i=0;i<3;i++){a.ink.draw(note.id,note.page,strokes++/90);more.push(a.save(note.id));if(i===1)more.push(other.syncDocument(note.id),other.sync("google"));await sleep(9);}
    for(const r of await Promise.allSettled([all,...more]))assert.equal(r.status,"fulfilled",r.reason?.stack);}
  await a.sync();await a.sync();const b=await device();await b.sync();assert.equal(b.strokes(note.id,note.page),strokes);assert.equal(d.notebook(note.id).length,1);
});
test("a connection lost at any step loses nothing",async()=>{
  for(const what of ["write","written","delete","trash","media","list","meta"])for(const at of [1,2,3,5])for(const old of [false,true]){
    const d=use(makeDrive());let a,note;if(old){({a,note}=await oldLibrary(d,6));upgrade(a);}else{a=await device();note=await a.make("Train");for(let i=0;i<6;i++){a.ink.draw(note.id,note.page,.1);await a.sync();}}
    a.ink.draw(note.id,note.page,.3);let k=0;d.fail=w=>w===what&&++k===at;await a.save(note.id).catch(()=>{});await a.sync().catch(()=>{});a.ink.draw(note.id,note.page,.5);d.fail=null;await a.sync();await a.sync();
    const b=await device();await b.sync();assert.equal(b.strokes(note.id,note.page),8,what+" "+at+" "+old);assert.equal(d.notebook(note.id).length,1,what+" "+at+" "+old);assert.deepEqual(d.small().filter(p=>!p.startsWith("f/")),[]);}
});
test("edits made offline on two devices meet when they are back",async()=>{
  const d=use(makeDrive()),a=await device(),b=await device(),note=await a.make("Plane");await a.sync();await b.sync();d.fail=()=>true;
  for(let i=0;i<5;i++){a.ink.draw(note.id,note.page,i/20);b.ink.draw(note.id,note.page,i/10);await assert.rejects(a.save(note.id));await assert.rejects(b.sync());}await a.library.update(note.id,{title:"From A"});await sleep(3);await b.library.addPage(note.id,"grid");
  d.fail=null;await Promise.allSettled([a.save(note.id),b.save(note.id)]);for(let i=0;i<2;i++){await a.sync();await b.sync();}
  for(const x of [a,b]){assert.equal(x.strokes(note.id,note.page),10);const doc=await x.library.get(note.id);assert.equal(doc.title,"From A");assert.equal(doc.pages.length,2);}assert.equal(d.notebook(note.id).length,1);
});
test("a notebook file removed from Drive by hand comes back from a device that has it",async()=>{
  const d=use(makeDrive()),a=await device(),note=await a.make("Kept");a.ink.draw(note.id,note.page,.1);await a.sync();
  for(const [k,f] of d.files)if(logical(f)?.startsWith("n/"))d.files.delete(k);await a.sync();const b=await device();await b.sync();assert.equal(b.strokes(note.id,note.page),1);assert.equal((await b.library.get(note.id)).title,"Kept");
});
test("an older app still writing small files is understood, and tidied up again",async()=>{
  const d=use(makeDrive()),a=await device(),note=await a.make("Mixed");a.ink.draw(note.id,note.page,.1);await a.sync();
  const o=await device("learn",{older:true});await o.library.mergeEvents(await a.library.events(note.id));await o.library.setCacheState("binding:"+note.id,scope);o.ink.draw(note.id,note.page,.7);await o.sync();
  assert(d.small().some(p=>p.startsWith("i/")));await a.sync();assert.equal(a.strokes(note.id,note.page),2);assert.deepEqual(d.small(),[]);assert.equal(d.notebook(note.id).length,1);
});
test("over 1 MB: a stroke sends a small second file, never more than two, and they are folded in later",async()=>{
  const d=use(makeDrive()),a=await device(),b=await device(),note=await a.make("Thesis"),noise=()=>a.ink.draw(note.id,note.page,.1,Array.from({length:4000},()=>({x:Math.random(),y:Math.random(),pressure:.5})));
  for(let i=0;i<24;i++)noise();await a.sync();const [main]=d.notebook(note.id);assert.equal(d.notebook(note.id).length,1);assert(d.live()[0].bytes.length>1024*1024);let most=0,strokes=24;
  for(let i=0;i<20;i++){a.ink.draw(note.id,note.page,i/40);strokes++;const before=new Set(d.files.keys());await (i%2?a.sync():a.save(note.id));most=Math.max(most,d.live().filter(f=>!before.has(f.id)).reduce((x,f)=>x+f.bytes.length,0));assert(d.notebook(note.id).length<=2);assert(d.notebook(note.id).includes(main),"the large file stays as it is");}
  assert(most<20000,"one stroke sends "+most+" bytes");assert(d.tree().some(x=>x.endsWith("Thesis (latest changes).som")));
  for(let i=0;i<9;i++){noise();strokes++;await a.sync();assert(d.notebook(note.id).length<=2);}assert(!d.notebook(note.id).includes(main),"enough changes are folded in");
  await b.sync();assert.equal(b.strokes(note.id,note.page),strokes);
});
/** A private course with one PDF, stored the way Learn's importer stores it. */
async function privateCourse(){
  const pdf=text.encode("%PDF-1.7\n%%EOF"),hash=sha(pdf),c=learn.cloud,r=await learn["course-pdfs"].coursePdfRecord("person-1",{sha256:hash,size:pdf.length});
  const authored={title:"C"},assets=[{id:"a",title:"A",sha256:hash,size:pdf.length,kind:"pdf",pageCount:1}],courseHash=sha(learn["course-pdfs"].canonicalCourseJSON({authored,assets}));
  await c.uploadPrivate("google",r.originalPath,pdf);await c.uploadPrivate("google",r.eventPath,r.eventBytes);
  await c.uploadPrivate("google","courses/v1/"+courseHash+"/manifest.json",text.encode(JSON.stringify({schemaVersion:1,courseHash,courseId:"drive-"+courseHash.slice(0,32),courseTitle:"C",authored,assets})));
  return {id:r.docId,ink:r.docId+":"+hash};
}
test("private courses and their PDFs stay available, with the marks on them in one file",async()=>{
  const d=use(makeDrive()),pdf=await privateCourse(),a=await device();await a.sync();for(let i=0;i<5;i++){a.ink.draw(pdf.ink,"1",i/9);await a.sync();}
  for(let i=0;i<3;i++){await a.sync();assert.equal((await a.pdfs.visibleCatalog())[0]?.assets.length,1,"sync "+i);}
  assert.equal(d.notebook(pdf.id).length,1);assert.deepEqual(d.small(),[]);const b=await device();await b.sync();assert.equal(b.strokes(pdf.ink,"1"),5);assert.equal((await b.pdfs.visibleCatalog()).length,1);
});
test("a course notebook moved to Trash in Notebooks stays there in Learn, until it is restored",async()=>{
  use(makeDrive());const {CourseNotebooks}=await import("../notebooks/src/course-notebooks.js");
  const lesson={courseId:"course-1",courseTitle:"Course",dayId:"day-1",dayTitle:"Day 1",sourceUrl:"https://learn.societyofmind.co/c++/?course=course-1"},sections=[{dayId:"day-1",dayTitle:"Day 1"}];
  const open=d=>new CourseNotebooks({library:d.library,ink:d.ink,cloudAdapter:learn.cloud,sync:d.engine}).open({...lesson,sections});
  const a=await device(),first=await open(a),id=first.document.id;a.ink.draw(id,first.pageId);await a.sync();
  const notes=await device(apps.notebooks?"notebooks":"learn");await notes.sync();await notes.library.trashDocument(id);await notes.sync();
  a.ink.draw(id,first.pageId,.4);await a.sync();const fresh=await device();
  for(const d of [a,fresh])await assert.rejects(open(d),/in Trash/);
  assert.deepEqual((await fresh.library.list()).map(x=>x.id),[]);
  await notes.sync();await notes.library.restoreTrash(id);await notes.sync();await a.sync();await fresh.sync();
  for(const d of [a,fresh]){assert.equal((await open(d)).document.id,id);assert.equal(d.strokes(id,first.pageId),2);}
});
test("Drive shows the learner's own folders and titles; a device that has not heard of a folder moves nothing",async()=>{
  const d=use(makeDrive()),a=await device(),work=await a.library.changeFolder(scope,"create",{name:"Learn"}),note=await a.make("C++ refresher");await a.library.setDocumentsFolder([{id:note.id,binding:scope,lockTokens:[]}],work.id);await a.sync();await a.folders();await a.sync();
  const top="Society of Mind Notebooks/",want=[top+"Annotations/Folder names.som",top+"Notebooks/Learn/C++ refresher.som"];assert.deepEqual(d.tree(),want);
  const b=await device();await b.sync();assert.deepEqual(d.tree(),want);await b.folders();await b.sync();assert.deepEqual(d.tree(),want);
});
if(apps.notebooks){
  test("Learn and Notebooks read and write one library, both ways, at once and in turn",async()=>{
    const d=use(makeDrive()),{a,note}=await oldLibrary(d,12);upgrade(a);const pdf=await privateCourse(),nb=await device("notebooks");
    // Notebooks is first to join what Learn left; Learn then finds everything, also on a new device.
    await nb.sync();await nb.folders();await nb.sync();assert.deepEqual(d.small().filter(p=>p.startsWith("m/"+note.id)||p.startsWith("i/")),[]);
    const theirs=await nb.make("From Notebooks");nb.ink.draw(theirs.id,theirs.page,.2);nb.ink.draw(note.id,note.page,.7);await nb.sync();
    const fresh=await device();await fresh.sync();await fresh.folders();assert.deepEqual((await fresh.library.list()).filter(x=>x.type==="notebook").map(x=>x.title).sort(),["From Notebooks","Old 11"]);assert.equal(fresh.strokes(theirs.id,theirs.page),1);assert.equal(fresh.strokes(note.id,note.page),13);assert.equal((await fresh.pdfs.visibleCatalog()).length,1);
    const mine=await fresh.make("From Learn");fresh.ink.draw(mine.id,mine.page,.2);fresh.ink.draw(theirs.id,theirs.page,.4);fresh.ink.draw(pdf.ink,"1",.4);await fresh.sync();await nb.sync();assert.equal(nb.strokes(mine.id,mine.page),1);assert.equal(nb.strokes(theirs.id,theirs.page),2);
    let strokes=13;for(let i=0;i<8;i++){for(const x of [a,nb,fresh])x.ink.draw(note.id,note.page,i/30);strokes+=3;await Promise.allSettled([a.save(note.id),nb.sync(),i%2?fresh.sync():fresh.save(note.id)]);}
    for(let i=0;i<3;i++)for(const x of [a,nb,fresh])await x.sync();
    for(const x of [a,nb,fresh])assert.equal(x.strokes(note.id,note.page),strokes);for(const id of [note.id,mine.id,theirs.id,pdf.id])assert.equal(d.notebook(id).length,1);assert.deepEqual(d.small().filter(p=>!p.startsWith("f/")),[]);
    // Neither keeps undoing the other's names, places or files.
    const before={...d.count};for(let i=0;i<2;i++)for(const x of [nb,a,fresh])await x.sync();for(const k of ["write","trash","delete","patch","media"])assert.equal(d.count[k],before[k],k+" when nothing changed");
  });
  test("over 1 MB, each app adds to what the other wrote",async()=>{
    const d=use(makeDrive()),a=await device(),nb=await device("notebooks"),note=await a.make("Thesis");for(let i=0;i<24;i++)a.ink.draw(note.id,note.page,.1,Array.from({length:4000},()=>({x:Math.random(),y:Math.random(),pressure:.5})));await a.sync();await nb.sync();
    for(let i=0;i<6;i++){(i%2?a:nb).ink.draw(note.id,note.page,i/9);await (i%2?a:nb).sync();assert(d.notebook(note.id).length<=2);}await a.sync();await nb.sync();assert.equal(a.strokes(note.id,note.page),30);assert.equal(nb.strokes(note.id,note.page),30);
  });
}
