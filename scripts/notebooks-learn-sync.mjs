// Faster storage sync for the embedded editor, as exact replacements of the
// shared source. The files and their contents in Drive are unchanged, so every
// other copy of Notebooks keeps working with them.
export const SYNC_EDITS={
  "src/cloud.js":[
    // Google asks for a pause when many small files move at once. A refused
    // write was never stored, so it is safe to repeat; other failed writes are not.
    ["const response=await getFetch()(trustedUrl(url,c.provider),{...init,credentials:'omit',redirect:'error',headers:{...init.headers,Authorization:`Bearer ${c.accessToken}`}});assertExternalContext(c);",
     "let response;for(let attempt=0;;attempt++){response=await getFetch()(trustedUrl(url,c.provider),{...init,credentials:'omit',redirect:'error',headers:{...init.headers,Authorization:`Bearer ${c.accessToken}`}});assertExternalContext(c);if(response.ok||attempt>=5||!await retryable(c,init,response))break;const after=Number(response.headers?.get?.('retry-after'));await new Promise(r=>setTimeout(r,after>0&&after<=30?after*1000:Math.min(16000,500*2**attempt)*(.75+Math.random()/2)));abortIfNeeded(init.signal);assertExternalContext(c);}"],
    ["async function rawApi(",
     "async function retryable(c,init,response){\n if(c.provider!=='google')return false;if(response.status===429)return true;\n if(response.status===403)try{return (await response.clone().json())?.error?.errors?.some(e=>e?.reason==='rateLimitExceeded'||e?.reason==='userRateLimitExceeded')===true;}catch{return false;}\n return [500,502,503,504].includes(response.status)&&(init.method||'GET')==='GET';\n}\nasync function rawApi("],
    // Listings started together share one check of the private folder. Every upload
    // still checks it afresh, so nothing goes into a folder that has been shared.
    ["async function privateEntries(c,prefix=''){const root=await verifyPrivateRoot(c);",
     "let rootCheck=null;\nasync function privateRoot(c){\n if(c.provider!=='google'||!c.folderId)return verifyPrivateRoot(c);\n const id=JSON.stringify([c.accountId,c.folderId,c.accessToken]);if(rootCheck?.id===id)return rootCheck.root;\n const check={id,root:verifyPrivateRoot(c)};rootCheck=check;\n try{return await check.root;}finally{if(rootCheck===check)rootCheck=null;}\n}\nasync function privateEntries(c,prefix=''){const root=await privateRoot(c);"],
    ["let root=options.knownAbsent?await verifyPrivateRoot(c):c.folderId;","let root=await verifyPrivateRoot(c);"],
    // A listed file has just been checked for owner, sharing and folder, and its
    // contents are checked against its hash.
    ["async function downloadFrom(c,id,privateRoot=null,options={}){abortIfNeeded(options.signal);if(c.provider==='google'){",
     "async function downloadFrom(c,id,privateRoot=null,options={}){abortIfNeeded(options.signal);if(c.provider==='google'){if(options.entry&&privateRoot)return checkedBytes(await rawApi(c,mkurl(`${GOOGLE}/files/${idPart(id)}`,{alt:'media'}),{responseType:'arraybuffer',signal:options.signal}),config.maxCloudFileBytes,options);"]
  ],
  "src/sync.js":[
    ["function chunkOperations(ops){",
     "// Shares a fixed number of transfers; after a failure nothing new starts.\nfunction transfers(limit){let active=0,failed=null;const waiting=[];const next=()=>{while(active<limit&&waiting.length){const {fn,resolve,reject}=waiting.shift();if(failed){reject(failed);continue;}active++;Promise.resolve().then(fn).then(resolve,e=>{failed||=e;reject(e);}).finally(()=>{active--;next();});}};return fn=>new Promise((resolve,reject)=>{waiting.push({fn,resolve,reject});next();});}\nfunction chunkOperations(ops){"],
    [" async _sync(binding){\n  const backend=await this._backend(binding),",
     " // One notebook, without waiting for the rest of the library: to open it on a\n // new device, and to save what was just written. Null if it has no cloud copy.\n async syncDocument(id,provider=null){\n  if(!this.admitSync())throw Error('Update required before starting storage sync');\n  const binding=id&&(await this.library.cacheState(docKey(id))||(provider?await this._connection(provider):null));\n  if(!binding||binding.provider==='native'||isCoursePdfId(id)||!cleanSegment(id))return null;\n  const active=await this._connection(binding.provider);if(!sameBinding(binding,active))throw Error('Storage account changed. Reconnect the original account to sync.');\n  const key=JSON.stringify([binding.provider,binding.accountId,id]),waiting=key+':next';\n  if(this.running.has(waiting))return this.running.get(waiting);\n  const task=()=>{const work=()=>this._sync(active,id),locks=globalThis.navigator?.locks;return locks?.request?locks.request('som-notebook-sync:'+key,work):work();};\n  // Changes made during a sync need one more after it.\n  const before=this.running.get(key),slot=before?waiting:key;\n  const run=(before?before.catch(()=>{}).then(()=>{this.running.delete(waiting);this.running.set(key,run);return task();}):task()).finally(()=>{for(const k of [key,waiting])if(this.running.get(k)===run)this.running.delete(k);});\n  this.running.set(slot,run);return run;\n }\n async _sync(binding,only=null){\n  const backend=await this._backend(binding),started=Date.now(),"],
    ["let allEntries;try{allEntries=await inventory('');}",
     "let allEntries;try{allEntries=only?new Map((await Promise.all(['m','i','a','p'].map(kind=>inventory(kind+'/'+only+'/')))).flatMap(part=>[...part])):await inventory('');}"],
    ["const courseRegistry=binding.provider==='google'&&this.coursePdfs?","const courseRegistry=!only&&binding.provider==='google'&&this.coursePdfs?"],
    ["const canSyncDoc=id=>!isCoursePdfId(id)||","const canSyncDoc=id=>only?id===only:!isCoursePdfId(id)||"],
    // Each notebook is stored as soon as it is complete, so leaving the page
    // part-way loses nothing, and it is listed while the rest still arrive.
    ["const meta=group('m/'),remoteGroups=new Map();\n  await parallelEach([...meta.values()],4,async e=>{\n   const [,docId,eventFile]",
     "const meta=group('m/'),wanted=new Map(),transfer=transfers(12);let discovered=0,announced=0;\n  const announce=async force=>{if(!discovered||!this.onDiscovery||(!force&&Date.now()-announced<1500))return;discovered=0;announced=Date.now();try{await this.onDiscovery();}catch{/* UI refresh failure must not interrupt durable sync */}};\n  for(const e of meta.values()){\n   const [,docId,eventFile]"],
    ["||!cleanSegment(eventFile.slice(0,-5)))return;\n","||!cleanSegment(eventFile.slice(0,-5)))continue;\n"],
    ["(current&&!sameBinding(current,binding)))return; // isolate","(current&&!sameBinding(current,binding)))continue; // isolate"],
    ["if(states.get(key+e.path)===e.hash&&local)return;\n   if(e.size>2*1024*1024)throw new Error('Cloud metadata record is too large');const",
     "if(states.get(key+e.path)===e.hash&&local)continue;\n   if(!wanted.has(docId))wanted.set(docId,[]);wanted.get(docId).push(e);\n  }\n  const readEvent=async(docId,e)=>{\n   if(e.size>2*1024*1024)throw new Error('Cloud metadata record is too large');const"],
    ["   if(!remoteGroups.has(docId))remoteGroups.set(docId,[]);remoteGroups.get(docId).push({ev,e});\n  });\n  for(const [id,group] of remoteGroups){\n",
     "   return {ev,e};\n  };\n  const receive=async(id,group)=>{\n"],
    ["(live&&!sameBinding(live,binding)))continue;\n   await this.library.setCacheState","(live&&!sameBinding(live,binding)))return;\n   await this.library.setCacheState"],
    ["if(!doc)continue; // eventually visible","if(!doc)return; // eventually visible"],
    ["   await this.library.setCacheStates(learned);\n  }\n  const docs=(await this.library.list({includeDeleted:true}));const ours=[];",
     "   await this.library.setCacheStates(learned);discovered++;await announce(false);\n  };\n  const mine=async()=>{const docs=(await this.library.list({includeDeleted:true}));const ours=[];"],
    ["ours.push(doc);}\n  stats.documents=ours.filter(d=>!d.deleted).length;if(remoteGroups.size&&this.onDiscovery)try{await this.onDiscovery();}catch{/* UI refresh failure must not interrupt durable sync */}\n  const originals=group('p/'),assets=group('a/');\n  for(const doc of ours){",
     "ours.push(doc);}return ours;};\n  const originals=group('p/'),assets=group('a/'),inkEntries=group('i/');\n  // Skip what this page already sent after the listing above was made.\n  const send=async(path,bytes,hash)=>{const sent=this.sent.get(key+path);if(sent&&sent.hash===hash&&(sent.busy||sent.at>=started))return sent.busy;const record={hash,at:Infinity,busy:null};record.busy=backend.upload(path,bytes).then(()=>{record.at=Date.now();record.busy=null;stats.uploaded++;},e=>{if(this.sent.get(key+path)===record)this.sent.delete(key+path);throw e;});this.sent.set(key+path,record);return record.busy;};\n  const publish=async ours=>{\n  for(const doc of ours){"],
    ["await backend.upload(pdfPath(doc),bytes);stats.uploaded++;","await send(pdfPath(doc),bytes,doc.contentHash);"],
    ["if(!entry){await backend.upload(path,cached);stats.uploaded++;}","if(!entry)await send(path,cached,object.assetHash);"],
    ["   const learned=[];\n   for(const ev of (await this.library.events(doc.id)).sort(","   const learned=[],store=async ev=>{"],
    ["(a,b)=>Number(b.kind==='create')-Number(a.kind==='create')||a.clock-b.clock||a.id.localeCompare(b.id))){\n    const path=","\n    const path="],
    ["if(existing&&states.get(key+path)===existing.hash)continue;","if(existing&&states.get(key+path)===existing.hash)return;"],
    ["if(!existing){await backend.upload(path,bytes);stats.uploaded++;}\n    learned.push([key+path,hash]);states.set(key+path,hash);\n   }\n",
     "if(!existing)await send(path,bytes,hash);\n    learned.push([key+path,hash]);states.set(key+path,hash);\n   };\n   const events=(await this.library.events(doc.id)).sort((a,b)=>Number(b.kind==='create')-Number(a.kind==='create')||a.clock-b.clock||a.id.localeCompare(b.id));\n   // The notebook's first record goes before anything that depends on it.\n   if(events.length)await store(events[0]);await parallelEach(events.slice(1),4,store);\n"],
    ["  const docsById=new Map(ours.filter(x=>!x.deleted).map(d=>[d.id,d])),docByInk=new Map(ours.filter(x=>!x.deleted).map(d=>[inkDocumentId(d),d]));\n  const inkEntries=group('i/'),learnedInk=[];\n  await parallelEach([...inkEntries.values()],4,async e=>{",
     "  const docByInk=new Map(ours.filter(x=>!x.deleted).map(d=>[inkDocumentId(d),d]));\n  for(const {doc:inkId,page} of await this.ink.pendingPages()){\n    const doc=docByInk.get(inkId);if(!doc||!cleanSegment(String(page)))continue;\n    const ops=await this.ink.pending(inkId,page);\n    for(const chunk of chunkOperations(ops)){const bytes=await encodeOps(chunk),hash=await sha256(bytes),path=opPath(doc,page,hash);const existing=inkEntries.get(path);if(existing&&existing.hash!==hash)throw new Error('Ink file hash collision');if(!existing)await send(path,bytes,hash);await this.library.setCacheState(key+path,hash);await this.ink.markSynced(inkId,page,chunk.map(o=>o.id));}\n  }\n  };\n  // What was written here goes up before the rest of the library comes down.\n  await publish(await mine());\n  await Promise.all([...wanted].map(async([id,entries])=>receive(id,await Promise.all(entries.map(e=>transfer(()=>readEvent(id,e)))))));\n  await announce(true);\n  const ours=await mine();stats.documents=ours.filter(d=>!d.deleted).length;await publish(ours);\n  const docsById=new Map(ours.filter(x=>!x.deleted).map(d=>[d.id,d]));let learnedInk=[];\n  const keepInk=async()=>{const rows=learnedInk;learnedInk=[];await this.library.setCacheStates(rows);};\n  await parallelEach([...inkEntries.values()],12,async e=>{"],
    ["learnedInk.push([key+e.path,e.hash]);stats.downloaded++;\n  });\n  await this.library.setCacheStates(learnedInk);\n","learnedInk.push([key+e.path,e.hash]);stats.downloaded++;if(learnedInk.length>=24)await keepInk();\n  });\n  await keepInk();\n"],
    ["  await keepInk();\n  for(const {doc:inkId,page} of await this.ink.pendingPages()){\n    const doc=docByInk.get(inkId);if(!doc||!cleanSegment(String(page)))continue;\n    const ops=await this.ink.pending(inkId,page);\n    for(const chunk of chunkOperations(ops)){const bytes=await encodeOps(chunk),hash=await sha256(bytes),path=opPath(doc,page,hash);const existing=inkEntries.get(path);if(existing&&existing.hash!==hash)throw new Error('Ink file hash collision');if(!existing){await backend.upload(path,bytes);stats.uploaded++;}await this.library.setCacheState(key+path,hash);await this.ink.markSynced(inkId,page,chunk.map(o=>o.id));}\n  }\n","  await keepInk();\n"],
    ["this.running=new Map();this.onDiscovery","this.running=new Map();this.sent=new Map();this.onDiscovery"]
  ],
  // The first time a device opens a course notebook, look for that notebook only.
  "src/course-notebooks.js":[["if(online&&!doc){try{await this.sync.sync('google');}","if(online&&!doc){try{await (this.sync.syncDocument?this.sync.syncDocument(id,'google'):this.sync.sync('google'));}"]],
  "src/folder-model.js":[
    [" for(const e of inventory.values()){\n"," const missing=[];for(const e of inventory.values()){\n"],
    ["throw Error('Folder history integrity mismatch');continue;}\n  if(e.size>4096)","throw Error('Folder history integrity mismatch');continue;}\n  missing.push(e);\n }\n let at=0;await Promise.all(Array.from({length:Math.min(8,missing.length)},async()=>{while(at<missing.length){const e=missing[at++];\n  if(e.size>4096)"],
    ["throw Error('Folder identity mismatch');incoming.push(row);\n }","throw Error('Folder identity mismatch');incoming.push(row);\n }}));"]
  ],
  "src/app.js":[
    // The open notebook first, and folders beside the library rather than after it.
    ["(await adoptLocalWork(),{results:await sync.syncAll(),folders:await folderUI.syncCatalog()})",
     "{await adoptLocalWork();const catalog=folderUI.syncCatalog();catalog.catch(()=>{});let first=[];try{const result=await sync.syncDocument?.(current?.id);if(result){first=[{status:'fulfilled',result}];const impact=syncViewImpact(result);if(current&&impact.refresh){await refreshCurrentFromSync(impact);first=[];}}}catch{/* reported by the full sync below */}return {results:[...first,...await sync.syncAll()],folders:await catalog};}"]
  ]
};
