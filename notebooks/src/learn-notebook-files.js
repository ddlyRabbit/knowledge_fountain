// One Drive file per notebook, the same files the Notebooks apps read and write
// (notebook-files.js owns the format; docs/sync.md there has the rules). This is
// Learn's own handling of them, because Learn also syncs one notebook by itself
// while the whole library is still loading, and from more than one page at once:
//  * list(…, {only}) looks at a single notebook, with one request;
//  * what was written here goes up first, in a file of its own if the notebook
//    still has many small files to join, so saving never waits for the joining;
//  * a file another page has replaced meanwhile is looked up again, not an error;
//  * small files are read once, kept on this device until they are joined, and go
//    to Drive's Trash last, after Drive has confirmed the file that holds them.
import {pack,unpack,notebookOf} from './notebook-files.js';
import {isCoursePdfId} from './course-pdfs.js';
import {sha256} from './library.js';
const HEAVY=1024*1024,PREFIX='n/',FOLDERS='folders',PACKED=/^n\/([-\w]{1,80})\/([a-f0-9]{32})\.bin$/;
const wait=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const gone=e=>e?.status===404;
const fileKey=e=>e.path+'|'+e.hash;
const each=async(items,limit,fn)=>{let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length)await fn(items[next++]);}));};

/** What this device has read from Drive or still has to send, kept apart from the notes themselves. */
class Shelf{
 constructor(name){this.name=name;}
 async run(stores,mode,fn){
  this.db??=new Promise((ok,no)=>{const r=indexedDB.open(this.name,1);
   r.onupgradeneeded=()=>{for(const s of ['index','files','waiting','settled'])r.result.createObjectStore(s);};
   r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();this.db=null;};ok(r.result);};
   r.onerror=()=>{this.db=null;no(r.error);};r.onblocked=()=>no(Error('Close other Learn windows, then try again.'));});
  const t=(await this.db).transaction(stores,mode);
  const done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error||Error('Could not save on this device'));});done.catch(()=>{});
  const value=await fn(...stores.map(s=>t.objectStore(s)));await done;return value;
 }
 range(scope){return IDBKeyRange.bound(scope+'|',scope+'|\uffff');}
 keys(store,scope){return this.run([store],'readonly',async s=>(await wait(s.getAllKeys(this.range(scope)))).map(k=>k.slice(scope.length+1)));}
 all(store,scope){return this.run([store],'readonly',async s=>{const [k,v]=await Promise.all([wait(s.getAllKeys(this.range(scope))),wait(s.getAll(this.range(scope)))]);return k.map((x,i)=>[x.slice(scope.length+1),v[i]]);});}
 index(scope,key){return this.run(['index'],'readonly',s=>wait(s.get(scope+'|'+key)));}
 bytes(scope,key){return this.run(['files'],'readonly',s=>wait(s.get(scope+'|'+key)));}
 keep(scope,key,index,bytes){return this.run(['index','files'],'readwrite',(i,f)=>{i.put(index,scope+'|'+key);f.put(bytes,scope+'|'+key);});}
 forget(scope,keys){return this.run(['index','files'],'readwrite',(i,f)=>{for(const k of keys){i.delete(scope+'|'+k);f.delete(scope+'|'+k);}});}
 hold(scope,rows){return this.run(['waiting'],'readwrite',s=>{for(const [path,bytes] of rows)s.put(bytes,scope+'|'+path);});}
 sent(scope,paths){return this.run(['waiting'],'readwrite',s=>{for(const p of paths)s.delete(scope+'|'+p);});}
 settle(scope,rows){return this.run(['settled'],'readwrite',s=>{for(const [id,mark] of rows)s.put(mark,scope+'|'+id);});}
}
const shelves=new Map(),shelfFor=name=>{if(!shelves.has(name))shelves.set(name,new Shelf(name));return shelves.get(name);};

/** The list, read and upload the sync engine uses, plus flush(), which writes the files. */
export function notebookFiles(backend,{scope,name='som-notebook-files-v1'}){
 if(typeof backend.remove!=='function')return backend;
 const shelf=shelfFor(name);
 // packed: whole files. loose: small files of an older version. waiting: records this device holds,
 // its own new ones and copies of loose ones it has read. seen: every record, and where it is.
 const packed=new Map(),loose=new Map(),waiting=new Map(),opened=new Map(),standing=new Map(),quiet=new Set(),known=new Map(),done=new Map(),missed=new Set(),seen=new Map(),relisting=new Map();
 let copies=[];
 const group=(map,id)=>{if(!map.has(id))map.set(id,new Map());return map.get(id);};
 const filesKey=map=>[...(map?.values()||[])].map(fileKey).sort().join(' ');
 const alone=(id,fn)=>{const locks=globalThis.navigator?.locks;return locks?.request?locks.request('som-notebook-file:'+scope+':'+id,fn):fn();};
 const prefixesOf=id=>id===FOLDERS?['f/v1/',PREFIX+FOLDERS+'/']:['m','i','a','p','n'].map(kind=>kind+'/'+id+'/');

 function open(entry){
  const key=fileKey(entry);if(!opened.has(key)){const task=(async()=>{
   let bytes=await shelf.bytes(scope,key);if(bytes&&await sha256(bytes)!==entry.hash)bytes=null;
   if(!bytes){bytes=await backend.read(entry.path,entry);if(!bytes||await sha256(bytes)!==entry.hash)throw Error('Private cloud file failed integrity check');}
   return {records:await unpack(bytes,PACKED.exec(entry.path)[1]),bytes};
  })();opened.set(key,task);task.catch(()=>{if(opened.get(key)===task)opened.delete(key);});}
  return opened.get(key);
 }
 async function look(entry){
  const key=fileKey(entry),kept=await shelf.index(scope,key);if(kept)return kept;
  const {records,bytes}=await open(entry),index=[];for(const [path,b] of records)index.push([path,await sha256(b),b.length]);
  await shelf.keep(scope,key,index,bytes);return index;
 }
 function forget(only){
  if(!only){for(const m of [packed,loose,waiting,opened,standing,quiet,known,done,missed,seen])m.clear();copies=[];return;}
  for(const m of [packed,loose,waiting])m.delete(only);quiet.delete(only);const parts=prefixesOf(only);
  for(const path of [...seen.keys()])if(notebookOf(path)===only)seen.delete(path);
  for(const [id,e] of [...standing])if(parts.some(p=>e.path.startsWith(p)))standing.delete(id);
 }
 // events: how many changes this device holds for each notebook. One whose number and files are both
 // as they were after its last complete sync has nothing to compare, and is left out of the list.
 async function listOnce(only,events){
  // Read before the listing, so a file another page adds meanwhile does not look like one that is gone.
  const shelved=await shelf.keys('index',scope),parts=only?prefixesOf(only):null,entries=(await backend.list('',parts||undefined)).filter(e=>!parts||parts.some(p=>e.path.startsWith(p)));
  const marks=events?await shelf.all('settled',scope):[],held=await shelf.all('waiting',scope),out=[],files=[];
  forget(only);
  const add=(path,hash,size,where)=>{const old=seen.get(path);if(old){if(old.hash!==hash)throw Error('Conflicting cloud data for '+path);Object.assign(old,where);return;}const e={path,hash,size,...where};seen.set(path,e);out.push(e);};
  for(const e of entries)standing.set(e.id??e.path,e);
  for(const e of entries){const m=PACKED.exec(e.path),id=notebookOf(e.path);
   if(m){if(m[2]!==e.hash.slice(0,32))throw Error('Private cloud file failed integrity check');group(packed,m[1]).set(e.path,e);files.push(e);}
   else if(id!==null){group(loose,id).set(e.path,e);add(e.path,e.hash,e.size,{loose:e});}else out.push(e);}
  const busy=new Set(held.map(([path])=>notebookOf(path)));
  for(const [id,mark] of marks){if(only&&id!==only)continue;
   // A course PDF is only offered while its record is in the list, so it is never left out.
   if(packed.has(id)&&!loose.has(id)&&!busy.has(id)&&!isCoursePdfId(id)&&mark.events===events.get(id)&&mark.files===filesKey(packed.get(id)))quiet.add(id);
   else if(packed.has(id)||loose.has(id))for(const key of mark.files.split(' '))for(const [path,hash] of key&&await shelf.index(scope,key)||[])known.set(path,hash);}
  await each(files.filter(e=>!quiet.has(PACKED.exec(e.path)[1])),8,async e=>{for(const [path,hash,size] of await look(e))add(path,hash,size,{file:e});});
  for(const [path,bytes] of held){const id=notebookOf(path);if(only&&id!==only)continue;group(waiting,id).set(path,bytes);add(path,await sha256(bytes),bytes.length,{});}
  // A file this device once read is gone. If anything in it is in no other file, send it again.
  const live=new Set(files.map(fileKey)),old=[];
  for(const key of shelved){if(live.has(key))continue;const id=PACKED.exec(key.split('|')[0])?.[1];if(only&&id!==only)continue;
   const index=await shelf.index(scope,key)||[],lost=index.filter(([p])=>!seen.has(p));
   if(lost.length){const bytes=await shelf.bytes(scope,key),records=bytes?await unpack(bytes,id):new Map(),rows=lost.filter(([p])=>records.has(p));
    if(rows.length)await shelf.hold(scope,rows.map(([p])=>[p,records.get(p)]));for(const [p,hash,size] of rows){group(waiting,id).set(p,records.get(p));add(p,hash,size,{});}}
   old.push(key);}
  if(old.length)await shelf.forget(scope,old);
  return out;
 }
 // Another device may replace a file between the listing and the reading: then look once more.
 async function inventory(only,events){for(let turn=0;;turn++)try{return await listOnce(only,events);}catch(e){if(!gone(e)||turn>2)throw e;}}
 async function list(prefix='',{only=null,events=null}={}){
  const folders=prefix&&('f/v1/'.startsWith(prefix)||prefix.startsWith('f/v1/'));if(prefix&&!folders)return backend.list(prefix);
  const out=await inventory(folders?FOLDERS:only,events);return prefix?out.filter(e=>e.path.startsWith(prefix)):out;
 }
 /** Look at one notebook again. Its new records are taken in by the next sync, so it is not settled by this one. */
 function relist(id){
  if(!relisting.has(id))relisting.set(id,(async()=>{missed.add(id);done.delete(id);await inventory(id,null);})().finally(()=>relisting.delete(id)));
  return relisting.get(id);
 }
 async function keepCopy(id,path,bytes){group(waiting,id).set(path,bytes);copies.push([path,bytes]);if(copies.length>=24){const rows=copies;copies=[];await shelf.hold(scope,rows);}}
 async function read(path,entry,...more){
  const id=notebookOf(path);if(id===null)return backend.read(path,entry,...more);
  for(let turn=0;;turn++){const e=seen.get(path),held=waiting.get(id)?.get(path);if(held)return held;if(!e)return null;
   try{if(e.file)return (await open(e.file)).records.get(path)??null;
    const bytes=await backend.read(path,e.loose,...more);if(bytes&&await sha256(bytes)===e.hash)await keepCopy(id,path,bytes);return bytes;}
   catch(error){if(!gone(error)||turn>2)throw error;await relist(id);}}
 }
 /** Many small records at once: one write on this device instead of one for each. */
 async function uploadAll(rows){
  // On this device's shelf first: the engine counts it as sent from here on, whatever happens next.
  const out=await Promise.all(rows.map(async([path,bytes])=>({path,hash:await sha256(bytes),size:bytes.length}))),fresh=[];
  for(const [i,e] of out.entries()){const old=seen.get(e.path);if(old&&old.hash!==e.hash)throw Error('Conflicting cloud data for '+e.path);if(!old)fresh.push([rows[i],e]);}
  if(fresh.length)await shelf.hold(scope,fresh.map(([row])=>row));
  for(const [[path,bytes],e] of fresh){group(waiting,notebookOf(path)).set(path,bytes);seen.set(path,e);}return out;
 }
 async function upload(path,bytes){return notebookOf(path)===null?backend.upload(path,bytes):(await uploadAll([[path,bytes]]))[0];}

 async function writeOnce(id,quick){
  // Another page may have replaced these files since they were listed.
  for(const e of packed.get(id)?.values()||[])if(!await shelf.index(scope,fileKey(e))){await relist(id);break;}
  const all=[...(packed.get(id)?.values()||[])].sort((a,b)=>b.size-a.size||(a.path<b.path?-1:1)),held=new Map(waiting.get(id)||[]);
  const left=[...(loose.get(id)?.values()||[])].filter(e=>!seen.get(e.path)?.file),own=[...held].filter(([p])=>{const e=seen.get(p);return !e?.file&&!e?.loose;});
  const joining=quick?[]:left,weight=list=>list.reduce((n,x)=>n+(x.size??x.length),0);
  const main=all[0]?.size>HEAVY&&weight(all.slice(1))+weight(joining)+weight(own.map(([,b])=>b))<all[0].size/4?all[0]:null,files=main?all.slice(1):all;
  const twice=quick?[]:all.flatMap(e=>(e.alternateIds||[]).map(id=>({...e,id})));
  if(!own.length&&(quick||!left.length&&files.length<2&&!twice.length)){const known=[...held.keys()].filter(p=>seen.get(p)?.file);if(known.length){await shelf.sent(scope,known);for(const p of known)waiting.get(id)?.delete(p);}return 0;}
  const records=new Map(),put=(path,bytes)=>{const old=records.get(path);if(!old)records.set(path,bytes);else if(old.length!==bytes.length||old.some((x,i)=>x!==bytes[i]))throw Error('Conflicting cloud data for '+path);};
  for(const e of files)for(const [path,bytes] of (await open(e)).records)put(path,bytes);
  const before=records.size;
  await each(joining,6,async e=>{let bytes=held.get(e.path);if(!bytes){bytes=await backend.read(e.path,e);if(!bytes||await sha256(bytes)!==e.hash)throw Error('Private cloud file failed integrity check');}put(e.path,bytes);});
  for(const [path,bytes] of own)put(path,bytes);
  let kept=files.length===1&&records.size===before?files[0]:null,fresh=0;
  if(!kept){const bytes=await pack(records),hash=await sha256(bytes),path=PREFIX+id+'/'+hash.slice(0,32)+'.bin';kept=files.find(e=>e.path===path&&e.hash===hash);
   if(!kept){kept={...await backend.upload(path,bytes,{latest:!!main}),path,hash,size:bytes.length};standing.set(kept.id??path,kept);fresh=1;}
   const index=[];for(const [p,b] of records)index.push([p,await sha256(b),b.length]);
   await shelf.keep(scope,fileKey(kept),index,bytes);opened.set(fileKey(kept),Promise.resolve({records,bytes}));}
  packed.set(id,new Map([...(main?[main]:[]),...files.filter(e=>e!==kept),kept].map(e=>[e.path,e])));
  for(const p of records.keys()){const e=seen.get(p);if(e)e.file=kept;}
  const sent=[...held.keys()].filter(p=>seen.get(p)?.file);await shelf.sent(scope,sent);for(const p of sent)waiting.get(id)?.delete(p);if(!waiting.get(id)?.size)waiting.delete(id);
  // Only now, with the new file checked by Drive itself, do the ones it holds go.
  const replaced=files.filter(e=>e!==kept),copies=[...replaced.flatMap(e=>(e.alternateIds||[]).map(id=>({...e,id}))),...(quick?[]:(kept.alternateIds||[]).map(id=>({...kept,id})))];
  if(replaced.length||copies.length){await backend.remove({keep:kept,replaced:[...replaced,...copies],small:[]});for(const e of replaced){standing.delete(e.id??e.path);packed.get(id).delete(e.path);}if(!quick)delete kept.alternateIds;await shelf.forget(scope,replaced.map(fileKey));}
  return fresh;
 }
 const write=(id,quick)=>alone(id,async()=>{for(let turn=0;;turn++)try{return await writeOnce(id,quick);}catch(e){if(!gone(e)||turn>2)throw e;await relist(id);}});
 async function settle(){
  const rows=[];for(const [id,events] of done){const files=packed.get(id);if(missed.has(id)||!files?.size)continue;
   let current=true;for(const e of files.values())if(!await shelf.index(scope,fileKey(e)))current=false;if(current)rows.push([id,{files:filesKey(files),events}]);}
  if(rows.length)await shelf.settle(scope,rows);done.clear();
 }
 // The small files go last, to Drive's Trash, and only those whose record is in a file Drive confirms.
 async function tidy(id){
  const byFile=new Map();for(const e of loose.get(id)?.values()||[]){const file=seen.get(e.path)?.file;if(file)group(byFile,file).set(e.path,e);}
  for(const [file,rows] of byFile){const small=[...rows.values()];
   try{await backend.remove({keep:file,replaced:[],small});}catch(e){if(gone(e)||/could not be confirmed/.test(e?.message))continue;throw e;}
   for(const e of small){standing.delete(e.id??e.path);loose.get(id).delete(e.path);delete seen.get(e.path)?.loose;}}
  if(!loose.get(id)?.size)loose.delete(id);
 }
 /** quick: only what was written here. Otherwise small files and second copies are joined as well. */
 async function flush({quick=false}={}){
  let written=0;const ids=new Set([...waiting.keys(),...(quick?[]:[...loose.keys(),...[...packed].filter(([,m])=>m.size>1||[...m.values()].some(e=>e.alternateIds)).map(([id])=>id)])]);
  await each([...ids],4,async id=>{written+=await write(id,quick);});await settle();
  if(!quick){await each([...loose.keys()],2,tidy);opened.clear();}
  return {written};
 }
 return {packs:true,list,read,upload,uploadAll,flush,isQuiet:id=>quiet.has(id),
  has:path=>seen.has(path),
  /** The engine can rebuild this small file from the notes here: no need to read it from Drive. */
  offer(path,bytes){const e=seen.get(path),id=notebookOf(path);if(e?.loose&&!e.file&&!waiting.get(id)?.has(path))group(waiting,id).set(path,bytes);},
  joined:()=>!loose.size,
  /** Every file as it stands in Drive after flush(). */
  standing:()=>[...standing.values()],
  /** A notebook whose latest changes wait in a second file. */
  latest:path=>{const m=PACKED.exec(path),all=m&&[...(packed.get(m[1])?.values()||[])];return !!all&&all.length>1&&all.reduce((a,b)=>b.size>a.size?b:a).path!==path;},
  /** This device already took this record in, from a file since replaced. */
  knows:(path,hash)=>known.get(path)===hash,settled:(id,events)=>{if(!missed.has(id))done.set(id,events);}};
}
