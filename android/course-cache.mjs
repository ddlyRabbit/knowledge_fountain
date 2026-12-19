import {validateHostedCourseCatalog,MAX_CATALOG_BYTES} from "/course-catalog.mjs";

let pending;
function database(){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open("som-hosted-courses-v1",1);
    r.onupgradeneeded=()=>r.result.createObjectStore("catalog");
    let done=false;
    const timer=setTimeout(()=>finish(new Error("Course cache unavailable")),2500);
    function finish(error){
      if(done)return;done=true;clearTimeout(timer);
      if(error)reject(error);else resolve(r.result);
    }
    r.onerror=()=>finish(r.error);
    r.onblocked=()=>finish(new Error("Course cache blocked"));
    r.onsuccess=()=>{
      if(done){r.result.close();return;}
      r.result.onversionchange=()=>r.result.close();
      finish();
    };
  });
}
async function transaction(mode, work){
  const db=await database();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("catalog",mode);
      let value;
      const timer=setTimeout(()=>{try{tx.abort();}catch(_){}reject(new Error("Course cache timed out"));},3000);
      tx.oncomplete=()=>{clearTimeout(timer);resolve(value);};
      tx.onabort=()=>{clearTimeout(timer);reject(tx.error||new Error("Course cache unavailable"));};
      tx.onerror=()=>{clearTimeout(timer);reject(tx.error||new Error("Course cache unavailable"));};
      work(tx.objectStore("catalog"),v=>{value=v;});
    });
  }finally{db.close();}
}
function current(){
  return transaction("readonly",(store,result)=>{
    const r=store.get("last-good");r.onsuccess=()=>result(r.result?.snapshot||r.result);
  });
}
function requestOrder(){
  return transaction("readwrite",(store,result)=>{
    const r=store.get("request");
    r.onsuccess=()=>{
      const order=(Number.isSafeInteger(r.result)?r.result:0)+1;
      store.put(order,"request");
      result(order);
    };
  });
}
function commitCandidate(snapshot,order){
  return transaction("readwrite",(store,result)=>{
    const r=store.get("last-good");
    r.onsuccess=()=>{
      if(Number.isSafeInteger(r.result?.order)&&r.result.order>order){
        result(r.result.snapshot);
        return;
      }
      store.put({snapshot,order},"last-good");result(snapshot);
    };
  });
}
export async function cachedCatalog(){
  // A busy WebView may miss a local storage callback even though the validated
  // snapshot is committed. Retry a transient read; never retry invalid data.
  for(let attempt=0;attempt<2;attempt++){
    let raw;
    try{raw=await current();}catch(_){continue;}
    if(raw===undefined)return null;
    try{return validateHostedCourseCatalog(raw);}catch(_){return null;}
  }
  return null;
}
export async function readNativeCatalog(){
  const bridge=window.Capacitor.Plugins.Tablet;
  let id,closed=false,done=false,timer;
  function cancel(){
    if(typeof id==="string")void bridge.cancelCourseCatalog({id}).catch(()=>{});
  }
  const read=(async()=>{
    const handle=await bridge.fetchCourseCatalog();
    id=handle.id;
    if(closed){cancel();throw new Error("Course transfer expired");}
    const size=handle.size;
    if(typeof id!=="string"||!Number.isSafeInteger(size)||size<1||size>MAX_CATALOG_BYTES)
      throw new Error("Invalid course transfer");
    const bytes=new Uint8Array(size),chunk=32*1024;
    for(let offset=0;offset<size;offset+=chunk){
      const part=await bridge.courseCatalogPart({id,offset});
      if(closed||part.offset!==offset||typeof part.data!=="string"||part.data.length>Math.ceil(chunk/3)*4)
        throw new Error("Invalid course transfer order");
      const raw=atob(part.data);
      if(raw.length!==Math.min(chunk,size-offset))throw new Error("Incomplete course transfer");
      for(let i=0;i<raw.length;i++)bytes[offset+i]=raw.charCodeAt(i);
    }
    const snapshot=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    done=true;
    return snapshot;
  })();
  try{
    return await Promise.race([read,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error("Course download timed out")),14000);
    })]);
  }finally{
    clearTimeout(timer);
    closed=true;
    if(!done)cancel();
  }
}
export function refreshCatalog(){
  if(pending)return pending;
  pending=(async()=>{
    if(navigator.onLine===false)throw new Error("Offline");
    const order=await requestOrder();
    const raw=await readNativeCatalog();
    validateHostedCourseCatalog(raw);
    // Cache the entire original snapshot atomically, and validate again on restore.
    // Publish only after durable commit so newly shown courses are available offline.
    return validateHostedCourseCatalog(await commitCandidate(raw,order));
  })().finally(()=>{pending=null;});
  return pending;
}
