// Immutable page-relative stroke geometry. The durable store is reset to v2;
// the original PDF never changes. An account/doc/page/UUID identifies a mark.
// A null (deleted) record is a permanent tombstone, never a reusable ID.
import {executeCodec} from "./ink-codec.mjs";
const DB_NAME="learn-ink-pages-v2";
let database,codecWorker,workerFailed=false,workerStartupTimer=null,serial=0;
const codecRequests=new Map();
function workerUnavailable(error){
  workerFailed=true;clearTimeout(workerStartupTimer);workerStartupTimer=null;
  codecWorker?.terminate();
  codecWorker=null;
  for(const request of codecRequests.values())request.reject(error);
  codecRequests.clear();
}
async function codec(op,payload){
  if(!workerFailed&&typeof Worker==="function"){
    if(!codecWorker){
      try {
        codecWorker=new Worker(new URL("./ink-codec-worker.mjs",import.meta.url),{type:"module"});
        workerStartupTimer=setTimeout(()=>workerUnavailable(Error("Ink codec worker unavailable.")),5000);
        codecWorker.onmessage=({data})=>{
          if(data.ready){clearTimeout(workerStartupTimer);workerStartupTimer=null;return;}
          const pending=codecRequests.get(data.id);
          if(!pending)return;
          codecRequests.delete(data.id);
          if(data.error)pending.reject(Error(data.error));else pending.resolve(data.value);
        };
        codecWorker.onerror=()=>workerUnavailable(Error("Ink codec worker unavailable."));
        codecWorker.onmessageerror=()=>workerUnavailable(Error("Ink codec worker unavailable."));
      } catch(error) {workerUnavailable(error);}
    }
    if(codecWorker){
      try{
        return await new Promise((resolve,reject)=>{
          const id=++serial;
          codecRequests.set(id,{resolve,reject});
          try{codecWorker.postMessage({id,op,payload});}
          catch(error){codecRequests.delete(id);reject(error);}
        });
      }catch(error){
        if(!workerFailed)throw error;
      }
    }
  }
  // Last-resort legacy/restricted-WebView fallback. Yield between a few
  // records so a large page does not monopolise the event loop. Production
  // web/Android paths use the dedicated codec worker.
  if(op==="pack"||op==="unpack"){
    const out=[];for(let i=0;i<payload.length;i+=8){
      await new Promise(resolve=>setTimeout(resolve,0));
      out.push(...await executeCodec(op,payload.slice(i,i+8)));
    }return out;
  }
  await new Promise(resolve=>setTimeout(resolve,0));
  return executeCodec(op,payload);
}

function store(){
  if(!database){
    database=new Promise((resolve,reject)=>{
      const request=indexedDB.open(DB_NAME,1);
      request.onupgradeneeded=()=>{
        const rows=request.result.createObjectStore("strokes",{keyPath:["key","page","id"]});
        rows.createIndex("page",["key","page"]);
        rows.createIndex("document","key");
        rows.createIndex("identity",["key","id"],{unique:true});
        rows.createIndex("outbox",["key","pending"]);
        rows.createIndex("ownerOutbox",["owner","pending"]);
        request.result.createObjectStore("cursors");
      };
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>{db.close();database=null;};
        resolve(db);
      };
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error("Ink database upgrade is blocked."));
    }).catch(error=>{database=null;throw error;});
  }
  return database;
}
async function transaction(write,action,strict=false){
  const db=await store();
  return new Promise((resolve,reject)=>{
    let tx;
    if(write&&strict){
      try{tx=db.transaction(["strokes","cursors"],"readwrite",{durability:"strict"});}
      catch(_){tx=db.transaction(["strokes","cursors"],"readwrite");}
    }else tx=db.transaction(["strokes","cursors"],write?"readwrite":"readonly");
    let result;
    tx.onabort=()=>reject(tx.error||Error("Ink storage transaction failed."));
    tx.oncomplete=()=>resolve(result instanceof IDBRequest?result.result:result);
    try{
      result=action(tx.objectStore("strokes"),tx.objectStore("cursors"));
    }catch(error){try{tx.abort();}catch(_){}reject(error);}
  });
}
const order=(a,b)=>a.created-b.created||a.inkId.localeCompare(b.inkId);
const validPage=page=>Number.isSafeInteger(page)&&page>=1&&page<=1_000_000;
const validId=id=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const online=()=>typeof navigator==="undefined"||navigator.onLine!==false;
const visible=()=>typeof document==="undefined"||!document.hidden;
const jobs=new Map(),activeDocuments=new Map(),resumeJobs=new Map(),resumeRetry=new Map();
function serialJob(key,fn){
  const job=(jobs.get(key)||Promise.resolve()).catch(()=>{}).then(fn);
  jobs.set(key,job);
  job.finally(()=>{if(jobs.get(key)===job)jobs.delete(key);}).catch(()=>{});
  return job;
}
export async function digest(blob){
  const hash=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}

export async function openLayer(scope,doc,request,{page=1,prefetch=true,resumeOnly=false}={}){
  if(!validPage(page))throw Error("Invalid ink page.");
  const key=JSON.stringify([...scope,doc]),owner=String(scope[0]);
  const endpoint="/books/"+scope[2]+"/ink?doc="+doc+"&v=2&text=1";
  const tracked=new Map(),dirty=new Set(),compaction=new Set(),trackedPulls=new Map();
  let epoch=0,watcher=null,watchTimer=null,syncTimer=null,compactTimer=null,retryTimer=null,retryListening=false,retryDelay=5000,
      foreground=null,background=null,prefetchTimer=null,prefetchQueue=[],prefetchIndexNeeded=true,prefetchDelay=350,syncAgain=false,writeCap=8;
  // Another tab shares IndexedDB but not its rendered scene. Mark page indexes
  // dirty rather than broadcasting large or private stroke objects.
  let channel=null;
  function notifyPage(pageNumber,broadcast=true){
    if(tracked.has(pageNumber))dirty.add(pageNumber);
    if(broadcast&&channel)channel.postMessage(pageNumber);
    queueWatch();
  }
  function startChannel(){
    if(channel||typeof BroadcastChannel!=="function")return;
    try{
      channel=new BroadcastChannel("learn-ink-v2:"+key);
      channel.onmessage=({data})=>{if(validPage(data))notifyPage(data,false);};
    }catch(_){channel=null;}
  }
  async function send(url,options={}){
    const timeout=AbortSignal.timeout?.(15000),supplied=options.signal;
    const signal=supplied&&timeout&&AbortSignal.any?AbortSignal.any([supplied,timeout]):supplied||timeout;
    const response=await request(url,{cache:"no-store",...options,signal});
    if(!response.ok){const error=Error("Ink sync failed ("+response.status+")");error.status=response.status;throw error;}
    return response;
  }
  async function receive(url,signal){
    const res=await send(url,{headers:{Accept:"application/octet-stream"},signal});
    const mime=(res.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    if(mime!=="application/octet-stream")throw Error("Invalid ink response encoding.");
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(bytes.byteLength>2_100_000)throw Error("Ink response is too large.");
    return codec("decodeWire",bytes);
  }
  const cursorFor=async p=>(await transaction(false,(_,c)=>c.get([key,p])))||0;
  const pageRows=p=>transaction(false,s=>s.index("page").getAll([key,p]));
  async function rowsToMarks(rows){
    const active=rows.filter(r=>!r.deleted);
    if(!active.length)return [];
    const marks=await codec("unpack",active);
    return marks.filter(Boolean).sort(order);
  }
  async function compactPage(p){
    const rows=(await pageRows(p)).filter(r=>r.mark!==undefined&&!r.deleted);
    for(let i=0;i<rows.length;i+=16){
      const batch=rows.slice(i,i+16);
      const packed=await codec("pack",batch.map(r=>r.mark));
      await transaction(true,s=>{
        for(let j=0;j<batch.length;j++){
          const old=batch[j],read=s.get([key,p,old.id]);
          read.onsuccess=()=>{
            const now=read.result;
            if(!now||now.version!==old.version||now.mark===undefined||now.deleted)return;
            const {mark:_,...record}=now;
            s.put({...record,...packed[j]});
          };
        }
      });
    }
  }
  function queueCompaction(p){
    compaction.add(p);
    if(compactTimer!==null)return;
    compactTimer=setTimeout(async()=>{
      compactTimer=null;
      const batch=[...compaction];compaction.clear();
      for(const pageNumber of batch)try{await compactPage(pageNumber);}catch(_){
        // The durable raw journal is still intact. Retry on reopen or edit.
      }
    },0);
  }
  function queueSync(delay=0){
    if(!request)return;
    if(!online()){void updateRetry();return;}
    clearTimeout(syncTimer);
    syncTimer=setTimeout(()=>{syncTimer=null;void sync();},delay);
  }
  async function loadPage(pageNumber){
    if(!validPage(pageNumber))throw Error("Invalid ink page.");
    const state={generation:++epoch,localVersion:0,loading:true,known:new Set()};
    tracked.set(pageNumber,state);
    const rows=await pageRows(pageNumber);
    const marks=await rowsToMarks(rows);
    if(tracked.get(pageNumber)===state){
      state.known=new Set(marks.map(m=>m.inkId));
      state.loading=false;
      // Any sync/peer edit racing local load will be compared to this known
      // set after the consumer installs its cache result.
      dirty.add(pageNumber);queueWatch();
    }
    if(rows.some(r=>r.mark!==undefined))queueCompaction(pageNumber);
    queueSync();
    return marks;
  }
  function releasePage(pageNumber){
    tracked.delete(pageNumber);dirty.delete(pageNumber);
    trackedPulls.get(pageNumber)?.abort();
  }
  // Native cleanup mirrors a locked surface. Reject a plan whose original
  // immutable IDs have already disappeared from the local durable page,
  // without disturbing viewer tracking or loading extra decoded geometry.
  async function hasMarks(removals){
    if(!Array.isArray(removals)||!removals.every(m=>validId(m?.id)&&validPage(m.page)))return false;
    const live={ok:true};
    await transaction(false,s=>{
      for(const m of removals){const lookup=s.index("identity").get([key,m.id]);lookup.onsuccess=()=>{const row=lookup.result;if(!row||row.deleted||row.page!==m.page)live.ok=false;};}
      return live;
    });
    return live.ok;
  }
  async function edit(add,remove=[],{requirePresent=false}={}){
    if(!Array.isArray(add)||!Array.isArray(remove))throw Error("Invalid ink edits.");
    const deletes=new Map(),adds=new Map();
    for(const mark of add){
      if(!validId(mark?.inkId)||!validPage(mark.page))throw Error("Invalid ink stroke.");
      adds.set(mark.inkId,mark);
    }
    for(const item of remove){
      if(typeof item==="string"){
        if(!validId(item))throw Error("Invalid erased stroke.");
        const existing=await transaction(false,s=>s.index("identity").get([key,item]));
        const p=existing?.page??adds.get(item)?.page??[...tracked].find(([,state])=>state.known.has(item))?.[0];
        if(!validPage(p))throw Error("Erased stroke needs its page.");
        deletes.set(item,p);
      }else{
        if(!validId(item?.id)||!validPage(item.page))throw Error("Invalid erased stroke.");
        deletes.set(item.id,item.page);
      }
    }
    const pages=new Set();
    // Journal the completed stroke(s) first. Staging raw structured clones
    // is deliberate: no compression wait lies between the stroke and disk.
    // A later worker transaction replaces only the same version with binary.
    await transaction(true,s=>{
      const put=(id,p,mark,deleted)=>{
        pages.add(p);
        const read=s.index("identity").get([key,id]);
        read.onsuccess=()=>{
          const old=read.result;
          if((old&&old.page!==p)||(requirePresent&&deleted&&(!old||old.deleted))){s.transaction.abort();return;}
          if(old&&(old.deleted||!deleted))return; // delete wins; IDs immutable
          s.put({key,owner,page:p,id,...(deleted?{deleted:true}:{mark}),
            pending:1,version:crypto.randomUUID(),seq:old?.seq||0});
        };
      };
      for(const [id,mark] of adds)if(!deletes.has(id))put(id,mark.page,mark,false);
      for(const [id,p] of deletes)put(id,p,null,true);
    },true);
    // The user has already updated the live canvas optimistically. Record
    // what it now displays; a tombstoned replay will be removed by reconcile.
    for(const [id,mark] of adds){const state=tracked.get(mark.page);if(state){state.known.add(id);state.localVersion++;}}
    for(const [id,p] of deletes){const state=tracked.get(p);if(state){state.known.delete(id);state.localVersion++;}}
    for(const p of pages){notifyPage(p);queueCompaction(p);}
    // Install the reconnect handler before returning the durable save. It
    // must catch a connection transition immediately after the commit, not
    // wait for the asynchronous outbox-count query below.
    startRetryListening();
    void updateRetry();
    queueSync(500);
  }
  function retryOnline(){if(online())queueSync();}
  function startRetryListening(){
    if(!request||resumeOnly||retryListening||typeof window==="undefined")return;
    window.addEventListener("online",retryOnline);window.addEventListener("focus",retryOnline);
    retryListening=true;
  }
  function stopRetry(){
    clearTimeout(retryTimer);retryTimer=null;retryDelay=5000;
    if(retryListening&&typeof window!=="undefined"){
      window.removeEventListener("online",retryOnline);
      window.removeEventListener("focus",retryOnline);
    }
    retryListening=false;
  }
  // A closed editor can still sync pending edits when the tab reconnects.
  // A killed browser resumes the durable IndexedDB outbox on next open.
  async function updateRetry(error){
    if(!request||resumeOnly)return;
    if(permanentResumeFailure(error)){stopRetry();return;}
    let pending;
    try{pending=await transaction(false,s=>s.index("outbox").count([key,1]));}
    catch(_){return;}
    if(!pending){stopRetry();return;}
    startRetryListening();
    if(online()&&retryTimer===null){
      retryTimer=setTimeout(()=>{retryTimer=null;if(online())queueSync();},retryDelay);
      retryDelay=Math.min(60000,retryDelay*2);
    }
  }
  async function flushOutbox(priority,maxBatches=Infinity){
    const touched=new Set();
    for(let n=0;n<maxBatches;n++){
      if(resumeOnly&&activeDocuments.has(key))return touched;
      if(priority)await priority();
      const rows=await transaction(false,s=>s.index("outbox").getAll([key,1],8));
      if(!rows.length)return touched;
      const p=rows[0].page;
      const batch=rows.filter(r=>r.page===p);
      let count,limit=writeCap;
      for(;;){
        const packed=await codec("upload",{rows:batch,limit});count=packed.count;
        try{
          const ack=await (await send(endpoint+"&page="+p,{
            method:"PUT",headers:{"Content-Type":"application/octet-stream"},body:packed.body
          })).json();
          if(ack.saved!==count)throw Error("Missing ink sync receipt.");
          break;
        }catch(error){
          // A resource-limited free Worker may prefer a smaller batch. Any
          // attempted writes are safe to replay, but never loop on one stroke.
          if(count<=1||!([413,503].includes(error?.status)||/1102|resource limit|CPU limit/i.test(error?.message||"")))throw error;
          limit=Math.max(1,Math.floor(count/2));writeCap=Math.min(writeCap,limit);
        }
      }
      // Acks never clear a newer local edit; two simultaneous tabs and
      // interrupted POST/ack cycles safely replay immutable IDs/tombstones.
      await transaction(true,s=>{
        for(const row of batch.slice(0,count)){
          const read=s.get([key,p,row.id]);
          read.onsuccess=()=>{
            const now=read.result;
            if(now?.version===row.version)s.put({...now,pending:0});
          };
        }
      });
      touched.add(p);notifyPage(p);
    }
    return touched;
  }
  async function pullPage(p,single=false,signal){
    let after=await cursorFor(p);
    for(;;){
      const data=await receive(endpoint+"&page="+p+"&after="+after,signal);
      const {changes,more}=data||{};
      if(!Array.isArray(changes)||typeof more!=="boolean"||changes.length>256)
        throw Error("Invalid ink sync response.");
      if(!changes.length){if(more)throw Error("Empty ink page with more data.");return false;}
      let seq=after;
      for(const row of changes){
        if(!Number.isSafeInteger(row?.seq)||row.seq<=seq||row.page!==p||!validId(row.id)||
          (!row.deleted&&(!(row.data instanceof Uint8Array)||row.codec!=="packed")))
          throw Error("Invalid ink change.");
        seq=row.seq;
      }
      // Apply remote rows and advance the per-page cursor in ONE transaction.
      // A local deletion beats an incoming add even if not acknowledged yet.
      // A remote tombstone beats any pending local add/replay.
      await transaction(true,(s,c)=>{
        for(let i=0;i<changes.length;i++){
          const row=changes[i],read=s.index("identity").get([key,row.id]);
          const encoding=row.deleted?{deleted:true}:{codec:row.codec,data:row.data};
          read.onsuccess=()=>{
            const old=read.result;
            if(old&&old.page!==p){s.transaction.abort();return;}
            if((old?.seq||0)>=row.seq)return;
            if(old?.deleted&&!row.deleted)return;
            // A remote tombstone confirms a pending tombstone as well.
            s.put({key,owner,page:p,id:row.id,seq:row.seq,pending:0,...encoding});
          };
        }
        const existing=c.get([key,p]);
        existing.onsuccess=()=>c.put(Math.max(seq,existing.result||0),[key,p]);
      });
      after=seq;notifyPage(p);
      if(single||!more)return more;
    }
  }
  async function pullTracked(p){
    if(!tracked.has(p))return;
    const controller=new AbortController();trackedPulls.set(p,controller);
    try{await pullPage(p,false,controller.signal);}
    catch(error){if(!controller.signal.aborted)throw error;}
    finally{if(trackedPulls.get(p)===controller)trackedPulls.delete(p);}
  }
  async function readIndex(){
    const pages=[];
    let after=0;
    for(;;){
      const index=await (await send(endpoint+"&index=1&after="+after)).json();
      if(!Array.isArray(index?.pages)||index.pages.length>4096||
        (index.more!==undefined&&typeof index.more!=="boolean"))
        throw Error("Invalid ink page index.");
      for(const row of index.pages){
        if(!validPage(row?.page)||row.page<=after||
          !Number.isSafeInteger(row.seq)||row.seq<=0)throw Error("Invalid ink index entry.");
        pages.push(row);after=row.page;
      }
      if(!index.more)return pages;
      if(!index.pages.length)throw Error("Empty ink index with more data.");
    }
  }
  async function sync({refresh=true,throwOnError=false,maxBatches=Infinity}={}){
    if(!request)return "Saved on this device.";
    if(!online()){
      if(throwOnError)throw Error("Offline");
      void updateRetry();return "Saved on this device · Sync pending (offline).";
    }
    if(foreground){syncAgain=true;return foreground;}
    let failure=null;
    foreground=serialJob(key,async()=>{
      do {
        syncAgain=false;
        const pulled=new Map();
        let readFailure=null;
        // Visible pages precede a potentially huge offline outbox. If a
        // learner jumps midway through upload, the newly mounted pages are
        // fetched at the next batch boundary rather than waiting for all edits.
        const priority=async()=>{
          if(refresh)for(const [p,state] of [...tracked]){
            if(tracked.get(p)!==state||pulled.get(p)===state)continue;
            try{await pullTracked(p);}catch(error){readFailure??=error;}
            pulled.set(p,state);
          }
        };
        await priority();
        const changed=await flushOutbox(priority,maxBatches);
        if(refresh)for(const p of changed)if(tracked.has(p)){
          try{await pullTracked(p);}catch(error){readFailure??=error;}
        }
        if(readFailure)throw readFailure;
      } while(syncAgain);
      prefetchIndexNeeded=true;
    }).then(()=>"Synced to your account.",error=>{
        failure=error;if(throwOnError)throw error;return "Saved on this device · Sync pending. "+error.message;
      }).finally(()=>{
        foreground=null;
        void updateRetry(failure);
        queueWatch();
        queuePrefetch();
      });
    return foreground;
  }
  function queuePrefetch(){
    if(!prefetch||!request||!watcher||!online()||!visible()||prefetchTimer!==null||background)return;
    if(!prefetchIndexNeeded&&!prefetchQueue.length)return;
    // Pace off-screen traffic and prioritise newly opened pages / local edits.
    prefetchTimer=setTimeout(async()=>{
      prefetchTimer=null;
      if(!watcher||!online()||!visible())return;
      if(foreground||!watcher.idle()){queuePrefetch();return;}
      background=(async()=>{
        if(prefetchIndexNeeded){
          const index=await readIndex();
          prefetchQueue=index;prefetchIndexNeeded=false;
        }else{
          let examined=0;
          while(prefetchQueue.length&&examined++<24){
            const row=prefetchQueue.shift();
            if(tracked.has(row.page)||await cursorFor(row.page)>=row.seq)continue;
            const more=await pullPage(row.page,true);
            if(more)prefetchQueue.unshift(row);
            break; // at most one background page batch per turn
          }
        }
        prefetchDelay=350;
      })().catch(()=>{prefetchIndexNeeded=true;prefetchQueue=[];prefetchDelay=Math.min(30000,prefetchDelay*2);})
        .finally(()=>{background=null;queuePrefetch();});
      await background;
    },prefetchDelay);
  }
  async function allMarks({localOnly=false,pages=null}={}){
    if(pages!=null&&(!Array.isArray(pages)||!pages.length||!pages.every(validPage)))throw Error("Invalid export pages.");
    const selected=pages==null?null:new Set(pages);
    const subset=index=>selected?index.filter(row=>selected.has(row.page)):index;
    const collect=async()=>{
      if(!selected)return transaction(false,s=>s.index("document").getAll(key));
      const rows=[];for(const page of selected)rows.push(...await pageRows(page));return rows;
    };
    if(!localOnly&&request){
      if(!online())throw Error("Reconnect to export all annotations, or choose cached marks only.");
      return serialJob(key,async()=>{
        // Read a consistent revision index before and after collecting every
        // page. If another device edits while we fetch, retry rather than
        // silently exporting a mixed or incomplete remote view.
        for(let attempt=0;attempt<3;attempt++){
          await flushOutbox();
          const before=subset(await readIndex());
          for(const {page:p,seq} of before)
            if(await cursorFor(p)<seq)await pullPage(p);
          const rows=await collect();
          const after=subset(await readIndex());
          if(JSON.stringify(before)===JSON.stringify(after))return rowsToMarks(rows);
        }
        throw Error("Annotations changed during export. Try again when edits finish syncing.");
      });
    }
    // Only explicit export materializes every annotation in memory.
    const rows=await collect();
    return rowsToMarks(rows);
  }

  function queueWatch(){
    if(!watcher||watchTimer!==null)return;
    watchTimer=setTimeout(()=>{watchTimer=null;void reconcile();},0);
  }
  let applying=false;
  async function reconcile(){
    const current=watcher;
    if(!current||applying||!current.idle()||!visible())return;
    applying=true;
    const changes=[];
    try{
      for(const p of [...dirty]){
        const state=tracked.get(p);
        if(!state){dirty.delete(p);continue;}
        if(state.loading)continue;
        dirty.delete(p);
        const rows=await pageRows(p);
        const active=rows.filter(r=>!r.deleted);
        const ids=new Set(active.map(r=>r.id));
        const before=new Set(state.known),localVersion=state.localVersion;
        const added=await rowsToMarks(active.filter(r=>!before.has(r.id)));
        const removed=[...before].filter(id=>!ids.has(id));
        if(tracked.get(p)!==state)continue;
        if(state.localVersion!==localVersion){dirty.add(p);continue;}
        changes.push({p,state,localVersion,before,ids,added,removed});
      }
      if(watcher!==current||!current.idle()||!visible()){
        for(const {p} of changes)if(tracked.has(p))dirty.add(p);
        return;
      }
      const usable=changes.filter(c=>{
        if(tracked.get(c.p)!==c.state)return false;
        if(c.state.localVersion!==c.localVersion){dirty.add(c.p);return false;}
        return true;
      });
      const added=usable.flatMap(c=>c.added);
      const removed=usable.flatMap(c=>c.removed);
      if(added.length||removed.length){
        const pages=new Map();
        for(const c of usable)for(const id of c.removed)pages.set(id,c.p);
        await current.apply(added,removed,pages);
      }
      for(const c of usable)if(tracked.get(c.p)===c.state){
        // Preserve optimistic local changes that landed while awaiting the
        // rendering bridge, and recheck the durable state for those IDs.
        for(const id of c.before)if(c.state.known.has(id)&&!c.ids.has(id))c.state.known.delete(id);
        for(const mark of c.added)if(!c.before.has(mark.inkId))c.state.known.add(mark.inkId);
        if(c.state.localVersion!==c.localVersion)dirty.add(c.p);
      }
    }catch(error){
      for(const {p} of changes)if(tracked.has(p))dirty.add(p);
      // A read/decode failure before a diff was constructed must remain
      // visible to the next refresh; never mark incomplete ink as loaded.
      for(const p of tracked.keys())dirty.add(p);
    }finally{
      applying=false;
      // Don't spin while the pen is held down. Poll/idle notification resumes
      // delivery; no busy reader receives remote drawing mutations.
      if(dirty.size&&watcher&&watcher.idle()&&visible()&&watchTimer===null)
        watchTimer=setTimeout(()=>{watchTimer=null;void reconcile();},150);
    }
  }
  function watch(idle,apply){
    if(typeof idle!=="function"||typeof apply!=="function")throw Error("Invalid ink watcher.");
    const current={idle,apply};
    watcher=current;
    activeDocuments.set(key,(activeDocuments.get(key)||0)+1);
    startChannel();
    for(const p of tracked.keys())dirty.add(p);
    const refresh=()=>{
      if(watcher!==current||!visible())return;
      if(request&&online()){queueSync();queuePrefetch();}
      // Same-device writes are visible even when offline or in guest mode.
      for(const p of tracked.keys())dirty.add(p);
      queueWatch();
    };
    // Short idle-delivery poll while busy, but remote fetch is rate limited.
    const idleTimer=setInterval(()=>{if(dirty.size)queueWatch();},250);
    const timer=setInterval(refresh,30_000);
    if(typeof window!=="undefined"){
      window.addEventListener("focus",refresh);
      window.addEventListener("online",refresh);
    }
    if(typeof document!=="undefined")document.addEventListener("visibilitychange",refresh);
    refresh();
    let stopped=false;return ()=>{
      if(stopped)return;stopped=true;
      const active=(activeDocuments.get(key)||1)-1;
      if(active>0)activeDocuments.set(key,active);else activeDocuments.delete(key);
      clearInterval(timer);clearInterval(idleTimer);
      if(typeof window!=="undefined"){
        window.removeEventListener("focus",refresh);
        window.removeEventListener("online",refresh);
      }
      if(typeof document!=="undefined")document.removeEventListener("visibilitychange",refresh);
      if(watcher===current){
        watcher=null;
        clearTimeout(watchTimer);watchTimer=null;
        clearTimeout(prefetchTimer);prefetchTimer=null;
        channel?.close();channel=null;
      }
    };
  }
  const marks=resumeOnly?[]:await loadPage(page);
  return {marks,loadPage,releasePage,edit,hasMarks,sync,watch,allMarks,
    message:request?"Saved on this device · Checking account…":"Saved on this device.",account:!!request};
}
// Account-wide recovery of closed documents after browser/WebView restart.
// Scope/account guard lives in the request factory, so pending writes can
// never be sent with another account's authorization.
async function pendingDocuments(owner){
  return transaction(false,s=>{
    const docs=new Set(),rq=s.index("ownerOutbox").openKeyCursor([owner,1]);
    rq.onsuccess=()=>{
      const cursor=rq.result;if(!cursor)return;
      docs.add(cursor.primaryKey[0]);
      cursor.continue();
    };
    return docs;
  });
}
function permanentResumeFailure(error){
  return [400,401,403,404,405,409,413,422,426].includes(error?.status)||
    /Account changed|signed out|Invalid ink|Invalid packed|Invalid local|Stroke exceeds|Unknown course|Ink sync failed \(40[013459]\)|Ink sync failed \(413\)|Ink sync failed \(422\)|Ink sync failed \(426\)/i.test(error?.message||"");
}
export async function resumeAccountPending(owner,requestForScope,{skip=new Set(),retryDelay=2500}={}){
  owner=String(owner);
  if(!/^[0-9]{1,20}$/.test(owner)||typeof requestForScope!=="function")
    throw Error("Signed-in ink account required.");
  if(resumeJobs.has(owner))return resumeJobs.get(owner);
  const prior=resumeRetry.get(owner);
  clearTimeout(prior?.timer);resumeRetry.delete(owner);
  if(!online())return {remaining:(await pendingDocuments(owner)).size,offline:true};
  const job=(async()=>{
    const failed=new Set(skip),errors=[],permanent=new Set(skip);
    let retry=false,round=0;
    for(;round<32;round++){
      const docs=[...await pendingDocuments(owner)]
        .filter(key=>!failed.has(key)&&!activeDocuments.has(key));
      if(!docs.length)break;
      for(const key of docs){
        if(activeDocuments.has(key))continue;
        let scope;
        try{
          scope=JSON.parse(key);
          if(!Array.isArray(scope)||scope.length!==4||scope[0]!==owner||typeof scope[1]!=="string"||
             typeof scope[2]!=="string"||!/^[a-f0-9]{64}$/.test(scope[3]))throw Error("Invalid ink account scope.");
          const request=requestForScope(Object.freeze(scope.slice()));
          if(typeof request!=="function")throw Error("Account changed.");
          const layer=await openLayer(scope.slice(0,3),scope[3],request,{resumeOnly:true,prefetch:false});
          // Release the document lock after only eight bounded batches so a
          // visible reader can take over promptly, and rotate among documents.
          await layer.sync({refresh:false,throwOnError:true,maxBatches:8});
        }catch(error){
          failed.add(key);errors.push(String(error?.message||error));
          if(/Account changed|signed out/i.test(error?.message||"")||error?.status===401)throw error;
          if(permanentResumeFailure(error))permanent.add(key);else retry=true;
        }
      }
      // Give newly opened readers a scheduling opportunity between rounds.
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const remaining=(await pendingDocuments(owner)).size;
    if((retry||round===32)&&remaining){
      const delay=retry?Math.min(60000,retryDelay*2):250;
      const timer=setTimeout(()=>{void resumeAccountPending(owner,requestForScope,{skip:permanent,retryDelay:delay}).catch(()=>{});},delay);
      resumeRetry.set(owner,{timer,delay});
    }
    return {remaining,errors,permanent:permanent.size};
  })().finally(()=>resumeJobs.delete(owner));
  resumeJobs.set(owner,job);
  return job;
}

// Generate the final web nib as a union of pressure-sized round caps and
// tangent strips. Both clients fill this exact nonzero-winding compound path.
export function extendOutline(stroke,aspect){
  const rings=stroke.outlines,p=stroke.points;
  const start=rings.length?rings.length+1:0;
  function nib(i){
    const pressure=stroke.samples[2*i+1];
    const r=stroke.width/2*(stroke.brush==="pen"&&stroke.tool==="pen"?0.4+1.2*pressure:1);
    return {x:p[i],y:p[i+1]*aspect,r};
  }
  let last=start?nib(start-2):null;
  for(let i=start;i<p.length;i+=2){
    const {x,y,r}=nib(i);
    const cap=[];
    for(let j=0;j<12;j++){
      const angle=j*Math.PI/6;
      cap.push(x+r*Math.cos(angle),(y+r*Math.sin(angle))/aspect);
    }
    rings.push(cap);
    if(last){
      const angle=Math.atan2(y-last.y,x-last.x);
      const dx=Math.sin(angle),dy=-Math.cos(angle);
      rings.push([last.x+last.r*dx,(last.y+last.r*dy)/aspect,x+r*dx,(y+r*dy)/aspect,
        x-r*dx,(y-r*dy)/aspect,last.x-last.r*dx,(last.y-last.r*dy)/aspect]);
    }
    last={x,y,r};
  }
}

// Use the CPU canvas for the transparent overlay. A GPU multisample
// canvas quantizes coverage on thin edges differently from Skia paths.
export function inkContext(canvas){
  return canvas.getContext("2d",{willReadFrequently:true});
}

const paths=new WeakMap();
export function drawMark(ctx,stroke){
  const aspect=Math.fround(ctx.canvas.height/ctx.canvas.width);
  const y=value=>Math.fround(value)*aspect;
  let cached=paths.get(stroke);
  if(!cached||cached.aspect!==aspect){
    cached={path:new Path2D(),count:0,aspect};
    paths.set(stroke,cached);
  }
  const {path}=cached;
  while(cached.count<stroke.outlines.length){
    const ring=stroke.outlines[cached.count++];
    path.moveTo(ring[0],y(ring[1]));
    for(let i=2;i<ring.length;i+=2)path.lineTo(ring[i],y(ring[i+1]));
    path.closePath();
  }
  ctx.save();
  ctx.setTransform(ctx.canvas.width,0,0,ctx.canvas.width,0,0);
  ctx.fillStyle="rgba("+stroke.color.join(",")+","+stroke.opacity+")";
  ctx.fill(path);
  ctx.restore();
}
