// Real Chromium: worker packing, IndexedDB journal and API paging.
// CHROMIUM_PATH=/path/to/chromium node tests/ink-page-store.cjs
const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
let wire;
// Playwright waitForFunction checks Promise truthiness, not an async predicate
//'s eventual boolean. Explicitly await each IndexedDB observation.
async function eventually(check,description,timeout=15000){
  const deadline=Date.now()+timeout;
  do{
    if(await check())return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }while(Date.now()<deadline);
  assert.fail("Timed out waiting for "+description);
}
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,"..");
const DOC="a".repeat(64), BIG="b".repeat(64), UUID=n=>
  "12345678-1234-4234-8234-"+String(n).padStart(12,"0");
function mark(id,page,seed=1){
  // Handwriting-like high precision data, approximately 12 KB per stroke.
  const random=i=>(((Math.sin((seed+1)*(i+1)*0.12345678)+1)/2)*0.9999999999);
  const points=Array.from({length:42},(_,i)=>random(i));
  const samples=Array.from({length:84},(_,i)=>i%4===0?i*4:random(i+70));
  const outlines=Array.from({length:41},(_,i)=>
    Array.from({length:12},(_,j)=>random(i*12+j+150)));
  return {inkId:id,page,created:seed,tool:"pen",brush:"pen",width:0.002,
    opacity:1,color:[33,75,203],points,samples,outlines};
}
let seq=0,dropped=false,dropNext=false,slowPage=0,slowResponded=false,resourceLimit=false,resourceRejections=0;
const docs=new Map(),events=[];
const accountDoc=(who,doc)=>{
  const key=who+":"+doc;
  if(!docs.has(key))docs.set(key,new Map());
  return docs.get(key);
};
function putFixture(who,doc,m){
  const d=accountDoc(who,doc);
  d.set(m.inkId,{id:m.inkId,page:m.page,seq:++seq,mark:m});
}
function json(res,value){res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(value));}
function packed(res,rows,more){
  const body=wire.encodeInkPage(rows,more);
  res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Length":body.byteLength});
  res.end(body);
}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1");
  if(url.pathname==="/"){
    res.writeHead(200,{"Content-Type":"text/html"});return res.end("<!DOCTYPE html><title>Ink v2 test</title>");
  }
  if(/^\/ink-(layer|codec|codec-worker|wire)\.mjs$/.test(url.pathname)){
    res.writeHead(200,{"Content-Type":"text/javascript"});
    return res.end(fs.readFileSync(path.join(ROOT,url.pathname.substring(1))));
  }
  if(!url.pathname.endsWith("/ink")||url.searchParams.get("v")!=="2"){
    res.writeHead(404);return res.end();
  }
  const who=req.headers["x-fixture-user"],doc=url.searchParams.get("doc"),page=Number(url.searchParams.get("page"));
  const d=accountDoc(who,doc);
  events.push({who,doc,page,index:url.searchParams.has("index"),method:req.method});
  if(req.method==="PUT"){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    assert.equal(req.headers["content-type"],"application/octet-stream");
    const changes=wire.decodeInkChanges(new Uint8Array(Buffer.concat(chunks)));
    assert.ok(changes.length>0&&changes.length<=8);
    if(resourceLimit&&changes.length>4){resourceRejections++;res.writeHead(503);return res.end("resource limit");}
    for(const {id,mark:m} of changes){
      assert.ok(m===null||m.page===page&&m.inkId===id);
      const old=d.get(id);
      assert.ok(!old||old.page===page);
      if(old&&(old.mark===null||m!==null))continue;
      d.set(id,{id,page,seq:++seq,mark:m});
    }
    if(dropNext){dropNext=false;dropped=true;res.writeHead(503);return res.end("lost receipt");}
    res.writeHead(200,{"Content-Type":"application/json"});return res.end(JSON.stringify({saved:changes.length}));
  }
  const after=Number(url.searchParams.get("after"))||0;
  if(page===slowPage&&doc===BIG&&!url.searchParams.has("index")){
    await new Promise(resolve=>setTimeout(resolve,2500));slowResponded=true;
  }
  if(url.searchParams.has("index")){
    const map=new Map();
    for(const row of d.values())map.set(row.page,Math.max(row.seq,map.get(row.page)||0));
    if(doc===BIG&&who==="owner"){
      // Virtual fully annotated book: all 300 pages are in the index.
      return json(res,{pages:Array.from({length:300},(_,i)=>({page:i+1,seq:10_000_000+(i+1)*50+49})).filter(x=>x.page>after),more:false});
    }
    return json(res,{pages:[...map].sort((a,b)=>a[0]-b[0]).filter(([p])=>p>after).map(([page,seq])=>({page,seq})),more:false});
  }
  // A 300-page book has 50 marks on each page. Generate only the requested
  // page when first fetched, so the test proves no unrelated page is needed.
  let all;
  if(doc===BIG&&who==="owner"&&page>=1&&page<=300){
    all=Array.from({length:50},(_,i)=>({id:UUID(page*1000+i),page,seq:10_000_000+page*50+i,mark:mark(UUID(page*1000+i),page,page*1000+i)})).filter(r=>r.seq>after);
  }else all=[...d.values()].filter(row=>row.page===page&&row.seq>after).sort((a,b)=>a.seq-b.seq);
  return packed(res,all.slice(0,32),all.length>32);
});
(async()=>{
  wire=await import("../ink-wire.mjs");
  await new Promise((resolve,reject)=>server.listen(0,"127.0.0.1",resolve).once("error",reject));
  const origin="http://127.0.0.1:"+server.address().port;
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox","--disable-dev-shm-usage"]});
  try{
    async function setup(context){
      const page=await context.newPage();await page.goto(origin);
      await page.evaluate(async()=>{
        window.ink=await import("/ink-layer.mjs");
        window.net=true;
        window.hold=null;
        window.received=[];
        window.requests=[];
        window.openInk=async({doc,who="owner",first=1,prefetch=false,request=true})=>{
          window.stopWatch?.();window.canvas=new Map();window.received=[];
          const req=request?async(url,opts)=>{
            if(!window.net)throw new Error("fixture offline");
            if(window.hold)await window.hold;
            window.requests.push({url,method:opts.method||"GET"});
            return fetch(url,{...opts,headers:{...opts.headers,"X-Fixture-User":who}});
          }:null;
          window.layer=await window.ink.openLayer([who,"cpp","fixture"],doc,req,{page:first,prefetch});
          window.layer.marks.forEach(m=>window.canvas.set(m.inkId,m));
          window.stopWatch=window.layer.watch(()=>!window.busy,(added,removed,pages)=>{
            for(const m of added)window.canvas.set(m.inkId,m);
            for(const id of removed){if(!pages.has(id))throw Error("No deletion page");window.canvas.delete(id);}
            window.received.push({added:added.map(m=>m.inkId),removed});
          });
          return window.layer.marks.map(m=>m.inkId);
        };
        window.load=async page=>{
          const marks=await window.layer.loadPage(page);
          for(const m of marks)window.canvas.set(m.inkId,m);
          return marks;
        };
        window.edit=async(add,remove=[])=>{
          for(const m of add)window.canvas.set(m.inkId,m);
          for(const {id} of remove)window.canvas.delete(id);
          await window.layer.edit(add,remove);
        };
        window.dbRows=async()=>{
          const db=await new Promise((resolve,reject)=>{
            const r=indexedDB.open("learn-ink-pages-v2",1);
            r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
          });
          const data=await new Promise((resolve,reject)=>{
            const r=db.transaction("strokes").objectStore("strokes").getAll();
            r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
          });
          db.close();return data.map(r=>({key:r.key,id:r.id,page:r.page,pending:r.pending,
            raw:r.mark!==undefined,size:r.data?.byteLength,plain:r.plainSize,deleted:r.deleted}));
        };
      });
      return page;
    }
    const ctx=await browser.newContext();
    let a=await setup(ctx);let workers=0;a.on("worker",()=>workers++);
    const remote=mark(UUID(1),1,1);putFixture("owner",DOC,remote);
    // Force network blocked; first open must be local-first, then watcher
    // delivers a remote stroke immediately after the network unblocks.
    const initial=await a.evaluate(async doc=>{
      window.hold=new Promise(resolve=>window.releaseNetwork=resolve);
      return window.openInk({doc});
    },DOC);
    assert.deepEqual(initial,[]);
    await a.evaluate(()=>{window.hold=null;window.releaseNetwork();});
    await a.waitForFunction(id=>window.canvas.has(id),remote.inkId);
    assert.deepEqual(await a.evaluate(()=>[...canvas.values()][0]),remote);
    assert.ok(workers>0,"real module Worker not started");
    // Lossless local compression and strict persistence, even before cloud sync.
    const mine=mark(UUID(2),1,2);
    await a.evaluate(()=>window.net=false);
    await a.evaluate(m=>window.edit([m]),mine);
    await eventually(()=>a.evaluate(async id=>(await window.dbRows()).some(r=>r.id===id&&!r.raw&&r.pending===1),mine.inkId),"durable packed offline stroke");
    const info=(await a.evaluate(()=>window.dbRows())).find(r=>r.id===mine.inkId);
    const plain=Buffer.byteLength(JSON.stringify(mine));
    assert.ok(info.size<plain);assert.ok(info.pending===1);
    await a.close();a=await setup(ctx);
    await a.evaluate(()=>window.net=false);
    const reopened=await a.evaluate(doc=>window.openInk({doc}),DOC);
    assert.deepEqual(new Set(reopened),new Set([mine.inkId,remote.inkId]));
    assert.deepEqual(await a.evaluate(id=>canvas.get(id),mine.inkId),mine);
    // Failed response after durable server commit: local queue remains and
    // retry does not duplicate the mark. The first two PUTs may race autosync,
    // so explicitly pause the network until the controlled retry.
    dropNext=true;
    await a.evaluate(()=>window.net=true);
    const result=await a.evaluate(()=>window.layer.sync());
    assert.ok(dropped);
    assert.ok(/pending|synced/i.test(result));
    await a.evaluate(()=>window.layer.sync());
    assert.equal(accountDoc("owner",DOC).size,2);
    assert.equal((await a.evaluate(()=>window.dbRows())).find(r=>r.id===mine.inkId).pending,0);
    // Separate real browser context models a second device. Both edit while
    // offline, then sync concurrently; never overwrite another stroke.
    const ctx2=await browser.newContext();const b=await setup(ctx2);
    await b.evaluate(doc=>window.openInk({doc}),DOC);
    await b.evaluate(()=>window.layer.sync());
    const bothA=mark(UUID(3),1,3),bothB=mark(UUID(4),1,4);
    await Promise.all([a.evaluate(()=>window.net=false),b.evaluate(()=>window.net=false)]);
    await Promise.all([a.evaluate(m=>window.edit([m]),bothA),b.evaluate(m=>window.edit([m]),bothB)]);
    await Promise.all([a.evaluate(()=>window.net=true),b.evaluate(()=>window.net=true)]);
    await Promise.all([a.evaluate(()=>window.layer.sync()),b.evaluate(()=>window.layer.sync())]);
    await Promise.all([a.evaluate(()=>window.layer.sync()),b.evaluate(()=>window.layer.sync())]);
    await Promise.all([a.waitForFunction(id=>window.canvas.has(id),bothB.inkId),
      b.waitForFunction(id=>window.canvas.has(id),bothA.inkId)]);
    assert.equal(accountDoc("owner",DOC).size,4);
    // Erase while another device is offline; replaying the old mark cannot
    // revive a tombstone, either locally or on the server.
    await a.evaluate(()=>window.net=false);
    await b.evaluate(id=>window.edit([],[{id,page:1}]),mine.inkId);
    await b.evaluate(()=>window.layer.sync());
    await a.evaluate(m=>window.edit([m]),mine);
    await a.evaluate(()=>window.net=true);await a.evaluate(()=>window.layer.sync());
    await a.waitForFunction(id=>!window.canvas.has(id),mine.inkId);
    assert.equal(accountDoc("owner",DOC).get(mine.inkId).mark,null);
    // Same-device stale native snapshot replay also cannot resurrect it.
    await a.evaluate(m=>window.edit([m]),mine);
    await a.waitForFunction(id=>!window.canvas.has(id),mine.inkId);
    assert.ok((await a.evaluate(()=>window.dbRows())).find(r=>r.id===mine.inkId).deleted);
    // Guest/account isolation: another account cannot load the owner's rows.
    assert.deepEqual(await a.evaluate(doc=>window.openInk({who:"other",doc,request:false}),DOC),[]);
    // Different page, same account; remote watch works independently.
    await a.evaluate(doc=>window.openInk({doc,first:1}),DOC);
    const p2=mark(UUID(5),2,5);putFixture("owner",DOC,p2);
    await a.evaluate(()=>window.load(2));
    await a.waitForFunction(id=>window.canvas.has(id),p2.inkId);
    // Explicit export sees unmounted remote pages; no implicit whole-document fetch.
    const p3=mark(UUID(6),3,6);putFixture("owner",DOC,p3);
    const all=await a.evaluate(()=>window.layer.allMarks());
    assert.ok(all.some(m=>m.inkId===p3.inkId));assert.ok(!all.some(m=>m.inkId===mine.inkId));
    await a.evaluate(()=>window.net=false);
    await assert.rejects(a.evaluate(()=>window.layer.allMarks()),/fixture offline/);
    assert.ok((await a.evaluate(()=>window.layer.allMarks({localOnly:true}))).some(m=>m.inkId===p3.inkId));
    await a.evaluate(()=>window.net=true);
    // Same-device cross-tab edits deliver from IndexedDB even with no server.
    const localDoc="c".repeat(64);const peer=await setup(ctx);
    await a.evaluate(doc=>window.openInk({doc,request:false}),localDoc);
    await peer.evaluate(doc=>window.openInk({doc,request:false}),localDoc);
    const local=mark(UUID(7),1,7);await a.evaluate(m=>window.edit([m]),local);
    await peer.waitForFunction(id=>window.canvas.has(id),local.inkId);
    await a.evaluate(id=>window.edit([],[{id,page:1}]),local.inkId);
    await peer.waitForFunction(id=>!window.canvas.has(id),local.inkId);
    await peer.close();
    // A closed editor keeps retrying its durable pending outbox on reconnect
    // within the still-running tab, independent of the watcher lifecycle.
    const closedDoc="d".repeat(64),closedMark=mark(UUID(8),1,8);
    await a.evaluate(doc=>window.openInk({doc}),closedDoc);
    await a.evaluate(()=>{window.net=false;window.stopWatch();window.layer.releasePage(1);});
    await ctx.setOffline(true);await a.waitForFunction(()=>navigator.onLine===false);
    await a.evaluate(m=>window.edit([m]),closedMark);
    assert.ok((await a.evaluate(()=>window.dbRows())).some(r=>r.id===closedMark.inkId&&r.pending===1),"stroke not durably queued offline");
    assert.ok(!accountDoc("owner",closedDoc).has(closedMark.inkId),"offline mark reached server");
    await a.evaluate(()=>{window.net=true;});
    await ctx.setOffline(false);await a.waitForFunction(()=>navigator.onLine===true);
    await eventually(()=>a.evaluate(async id=>(await window.dbRows()).some(r=>r.id===id&&r.pending===0),closedMark.inkId),"closed-reader reconnect and durable ack");
    assert.ok(accountDoc("owner",closedDoc).has(closedMark.inkId));
    // Adaptive smaller batches on a resource limit, with no duplicate edits.
    const resourceDoc="9".repeat(64);
    await a.evaluate(doc=>window.openInk({doc}),resourceDoc);
    await a.evaluate(()=>{window.net=false;});
    const batch=Array.from({length:8},(_,i)=>mark(UUID(30+i),1,30+i));
    await a.evaluate(m=>window.edit(m),batch);resourceLimit=true;
    await a.evaluate(()=>window.net=true);await a.evaluate(()=>window.layer.sync());
    assert.ok(resourceRejections>0);assert.equal(accountDoc("owner",resourceDoc).size,8);resourceLimit=false;
    // Entire tab/process restart: resume closed PDFs for only the signed-in
    // account, without opening any PDF or pulling page/index content.
    const docs=["e".repeat(64),"f".repeat(64),"8".repeat(64)];
    const recoveryMarks=docs.map((_,i)=>mark(UUID(40+i),1,40+i));
    await a.evaluate(()=>window.net=false);
    for(let i=0;i<docs.length;i++){
      await a.evaluate(({doc,who})=>window.openInk({doc,who}),{doc:docs[i],who:i===2?"43":"42"});
      await a.evaluate(m=>window.edit([m]),recoveryMarks[i]);
    }
    await a.close();a=await setup(ctx);
    const recoveryStart=events.length;
    const recovery=await a.evaluate(()=>window.ink.resumeAccountPending("42",scope=>{
      if(scope[0]!=="42")throw Error("Account changed.");
      return (url,opts)=>fetch(url,{...opts,headers:{...opts.headers,"X-Fixture-User":"42"}});
    }));
    assert.equal(recovery.remaining,0);
    const replay=events.slice(recoveryStart);
    assert.equal(replay.length,2);assert.ok(replay.every(e=>e.who==="42"&&e.method==="PUT"));
    assert.ok(accountDoc("42",docs[0]).has(recoveryMarks[0].inkId));
    assert.ok(accountDoc("42",docs[1]).has(recoveryMarks[1].inkId));
    assert.ok(!accountDoc("43",docs[2]).has(recoveryMarks[2].inkId));
    assert.equal((await a.evaluate(()=>window.dbRows())).find(r=>r.id===recoveryMarks[2].inkId).pending,1);
    await assert.rejects(a.evaluate(()=>window.ink.resumeAccountPending("43",()=>{throw Error("Account changed.");})),/Account changed/);
    // 300 densely marked pages. A fresh page fetch touches only the requested
    // page and returns all 50 (batched) marks; jump to page 275 likewise.
    const before=events.length;
    const timing=await a.evaluate(async doc=>{
      const t=performance.now();const marks=await window.openInk({doc,first:150});
      return {localMs:performance.now()-t,n:marks.length};
    },BIG);
    assert.equal(timing.n,0);
    await a.waitForFunction(()=>window.canvas.size===50);
    await a.evaluate(()=>{window.layer.releasePage(150);window.canvas.clear();return window.load(275);});
    await a.waitForFunction(()=>window.canvas.size===50);
    const touched=events.slice(before).filter(e=>e.doc===BIG&&e.page>0).map(e=>e.page);
    assert.deepEqual(new Set(touched),new Set([150,275]));
    // A previously visible page stalls on the network. Releasing it aborts
    // its request, so the newly requested page needn't wait for its timeout.
    slowPage=140;slowResponded=false;
    await a.evaluate(()=>{window.layer.releasePage(275);window.canvas.clear();return window.load(140);});
    await new Promise((resolve,reject)=>{
      let n=0;const timer=setInterval(()=>{
        if(events.some(e=>e.doc===BIG&&e.page===140)){clearInterval(timer);resolve();}
        else if(++n>100){clearInterval(timer);reject(Error("Slow page not requested"));}
      },20);
    });
    await a.evaluate(()=>{window.layer.releasePage(140);return window.load(299);});
    await a.waitForFunction(()=>[...window.canvas.values()].some(m=>m.page===299));
    assert.equal(slowResponded,false,"newly visible remote ink waited for obsolete request");
    const warm=await a.evaluate(async()=>{
      window.net=false;
      const t=performance.now();const marks=await window.load(150);
      return {ms:performance.now()-t,n:marks.length};
    });
    assert.equal(warm.n,50);
    console.log("PASS: real Chromium worker, exact geometry, durable reopen, retry, concurrent edits, delete wins, account isolation, export, same-device tabs, reconnect after close/restart, resource downshift and page-wise jump.");
    console.log("Representative stroke compression:",plain,"->",info.size,"bytes;",
      "300-page fixture 50 marks/page, initial local",timing.localMs.toFixed(1),"ms, warm cached page",warm.ms.toFixed(1),"ms");
    if(process.env.INK_FULL_CACHE_BENCH==="1"){
      // Expensive optional acceptance benchmark: really populate every
      // annotation of the 300-page book on disk, not merely a remote index.
      // A cold local viewer still reads exactly the requested page.
      await a.evaluate(async doc=>{
        window.stopWatch();window.net=false;
        const {encodeInkMark}=await import("/ink-wire.mjs");
        const db=await new Promise((resolve,reject)=>{
          const r=indexedDB.open("learn-ink-pages-v2",1);
          r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
        });
        const key=JSON.stringify(["owner","cpp","fixture",doc]);
        const uuid=n=>"12345678-1234-4234-8234-"+String(n).padStart(12,"0");
        function localMark(page,i){
          const seed=page*1000+i;
          const random=n=>(((Math.sin((seed+1)*(n+1)*0.12345678)+1)/2)*0.9999999999);
          return {inkId:uuid(seed),page,created:seed,tool:"pen",brush:"pen",width:0.002,opacity:1,
            color:[33,75,203],points:Array.from({length:42},(_,n)=>random(n)),
            samples:Array.from({length:84},(_,n)=>n%4===0?n*4:random(n+70)),
            outlines:Array.from({length:41},(_,n)=>Array.from({length:12},(_,j)=>random(n*12+j+150)))};
        }
        for(let start=1;start<=300;start+=5){
          const records=[];
          for(let p=start;p<start+5;p++)for(let i=0;i<50;i++){
            const mark=localMark(p,i);
            records.push({key,page:p,id:mark.inkId,seq:10_000_000+p*50+i,pending:0,
              codec:"packed",data:encodeInkMark(mark)});
          }
          await new Promise((resolve,reject)=>{
            const tx=db.transaction(["strokes","cursors"],"readwrite");
            tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
            const rows=tx.objectStore("strokes"),cursors=tx.objectStore("cursors");
            for(const row of records)rows.put(row);
            for(let p=start;p<start+5;p++)cursors.put(10_000_000+p*50+49,[key,p]);
          });
        }
        const count=await new Promise((resolve,reject)=>{
          const rq=db.transaction("strokes").objectStore("strokes").index("document").count(key);
          rq.onsuccess=()=>resolve(rq.result);rq.onerror=()=>reject(rq.error);
        });
        db.close();if(count!==15000)throw Error("Expected 15,000 cached marks, got "+count);
      },BIG);
      await a.close();a=await setup(ctx);
      const heavy=await a.evaluate(async doc=>{
        const t=performance.now();const one=await window.openInk({doc,first:150,request:false});
        const cold=performance.now()-t;window.layer.releasePage(150);
        const q=performance.now();const two=await window.layer.loadPage(275);
        return {cold,jump:performance.now()-q,counts:[one.length,two.length]};
      },BIG);
      assert.deepEqual(heavy.counts,[50,50]);
      console.log("Actual cached 15,000-stroke/300-page book: cold local page",heavy.cold.toFixed(1),
        "ms; jump",heavy.jump.toFixed(1),"ms");
    }
    await ctx2.close();await ctx.close();
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
