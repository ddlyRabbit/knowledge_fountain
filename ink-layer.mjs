// Immutable, page-relative stroke geometry. Each sample stores elapsed ms,
// pressure, tilt and orientation (radians); points use the displayed page axes.
let database;
function store(){
  return database ||= new Promise((resolve,reject)=>{
    const request=indexedDB.open("learn-ink-layers",1);
    request.onupgradeneeded=()=>{
      const rows=request.result.createObjectStore("strokes",{keyPath:["key","id"]});
      rows.createIndex("document","key");
      rows.createIndex("outbox",["key","pending"]);
      request.result.createObjectStore("cursors");
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function transaction(write,action){
  const db=await store();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["strokes","cursors"],write?"readwrite":"readonly");
    tx.onabort=()=>reject(tx.error);
    const result=action(tx.objectStore("strokes"),tx.objectStore("cursors"));
    tx.oncomplete=()=>resolve(result?.result);
  });
}
export async function digest(blob){
  const hash=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}
const jobs=new Map();
export async function openLayer(scope,doc,request){
  const key=JSON.stringify([...scope,doc]);
  const endpoint="/books/"+scope[2]+"/ink?doc="+doc;
  async function send(url,options={}){
    const response=await request(url,{cache:"no-store",signal:AbortSignal.timeout?.(10000),...options});
    if(!response.ok)throw Error("Ink sync failed ("+response.status+")");
    return response.json();
  }
  // Keep a reader's view separate from the durable cursor. A remote
  // update can arrive while a pen gesture or a local save is in progress.
  const incoming=new Map();
  let watching=false;
  async function exchange(){
    // Acknowledge exactly the versions sent, even if another tab kept editing.
    for(;;){
      const rows=await transaction(false,s=>s.index("outbox").getAll([key,1],64));
      if(!rows.length)break;
      const batch=[];
      let bytes=2;
      for(const {id,mark} of rows){
        const size=new TextEncoder().encode(JSON.stringify({id,mark})).length+1;
        if(bytes+size>1500000)break;
        batch.push({id,mark});bytes+=size;
      }
      if(!batch.length)throw Error("Stroke exceeds sync limit");
      const ack=await send(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(batch)});
      if(ack.saved!==batch.length)throw Error("Missing sync receipt");
      await transaction(true,s=>{
        for(const row of rows.slice(0,batch.length)){
          const read=s.get([key,row.id]);
          read.onsuccess=()=>{
            if(read.result?.version===row.version)s.put({...row,pending:0});
          };
        }
      });
    }
    let after=await transaction(false,(_,c)=>c.get(key))||0;
    for(;;){
      const {changes,more}=await send(endpoint+"&after="+after);
      if(!Array.isArray(changes))throw Error("Invalid sync response");
      if(!changes.length)break;
      const cursor=changes.at(-1).seq;
      if(!(cursor>after))throw Error("Invalid ink cursor");
      await transaction(true,(s,c)=>{
        for(const {id,mark,seq} of changes){
          const read=s.get([key,id]);
          read.onsuccess=()=>{
            if(!read.result?.pending && (read.result?.seq||0)<seq)s.put({key,id,mark,seq});
          };
        }
        c.put(cursor,key);
      });
      if(watching)for(const {id,mark} of changes)incoming.set(id,mark);
      after=cursor;
      if(!more)break;
    }
  }
  function sync(){
    if(!request)return Promise.resolve("Saved on this device.");
    const job=(jobs.get(key)||Promise.resolve()).then(exchange)
      .then(()=>"Synced to your account.",error=>"Saved on this device · Sync pending. "+error.message)
      .finally(()=>{if(jobs.get(key)===job)jobs.delete(key);});
    jobs.set(key,job);
    return job;
  }
  const message=await sync();
  const marks=(await transaction(false,s=>s.index("document").getAll(key)))
    .map(row=>row.mark).filter(Boolean).sort((a,b)=>a.created-b.created||a.inkId.localeCompare(b.inkId));
  const known=new Set(marks.map(m=>m.inkId));
  async function edit(add,remove=[]){
    await transaction(true,s=>{
      for(const id of remove)s.put({key,id,mark:null,pending:1,version:crypto.randomUUID()});
      for(const mark of add)s.put({key,id:mark.inkId,mark,pending:1,version:crypto.randomUUID()});
    });
    for(const id of remove){known.delete(id);incoming.delete(id);}
    for(const mark of add){known.add(mark.inkId);incoming.delete(mark.inkId);}
  }
  function watch(idle,apply){
    if(!request)return ()=>{};
    watching=true;
    let running=false;
    async function refresh(){
      if(running||document.hidden||!idle()||!navigator.onLine)return;
      running=true;
      try{
        await sync();
        if(!watching||!idle())return;
        const added=[],removed=[];
        for(const [id,mark] of incoming){
          if(mark&&!known.has(id))added.push(mark);
          if(!mark&&known.has(id))removed.push(id);
        }
        incoming.clear();
        if(!added.length&&!removed.length)return;
        try{
          await apply(added,removed);
          for(const m of added)known.add(m.inkId);
          for(const id of removed)known.delete(id);
        }catch{
          // The native surface can become busy between the idle check and dispatch.
          for(const m of added)if(!incoming.has(m.inkId))incoming.set(m.inkId,m);
          for(const id of removed)if(!incoming.has(id))incoming.set(id,null);
        }
      }finally{running=false;}
    }
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      watching=false;
      clearInterval(timer);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  }
  return {marks,edit,sync,message,watch,account:!!request};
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
