// Main-frame-only native workspace channel. No legacy bridge fallback for
// device verification, private scans or a launcher proof.
(()=>{
  const channel=window.learnWorkspaceBridge;if(!channel?.postMessage)return;
  const pending=new Map();
  channel.onmessage=event=>{
    try{const response=JSON.parse(event.data),request=pending.get(response.id);if(!request)return;
      pending.delete(response.id);clearTimeout(request.timer);
      response.result?.error?request.reject(Error(response.result.error)):request.resolve(response.result||{});
    }catch{}
  };
  function request(method,data={}){
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID(),timer=setTimeout(()=>{pending.delete(id);reject(Error("Device action expired"));},method==="authenticate"?300000:30000);
      pending.set(id,{resolve,reject,timer});channel.postMessage(JSON.stringify({id,method,...data}));
    });
  }
  window.tabletAuthenticateNotebook=({challenge,docId,owner})=>request("authenticate",{challenge,docId,owner});
  window.tabletTakeQuickNote=()=>request("quickNote");
  const check=()=>import("/c++/study-mode.mjs").then(m=>m.showNativeQuickNoteEntry()).catch(()=>{});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",check,{once:true});else check();
  window.addEventListener("som-quick-note-requested",check);
})();
window.learnNativeSession=Object.freeze({consumeGoogle:()=>new Promise((resolve,reject)=>{
  const channel=window.studyDriveAuthBridge;if(!channel?.postMessage){reject(Error("Secure Android sign-in unavailable."));return;}
  const id=crypto.randomUUID(),timer=setTimeout(()=>{channel.onmessage=null;reject(Error("Sign-in expired."));},5000);
  channel.onmessage=e=>{try{const response=JSON.parse(e.data);if(response.id!==id)return;clearTimeout(timer);channel.onmessage=null;response.result?resolve(response.result):reject(Error(response.error||"Sign-in failed."));}catch{clearTimeout(timer);channel.onmessage=null;reject(Error("Sign-in failed."));}};
  channel.postMessage(JSON.stringify({method:"consumeGoogle",id}));
})});
document.addEventListener("click", event => {
  const link = event.target.closest("a[href]");
  if (!link || !link.href.startsWith("https://api.societyofmind.co/login?")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  fetch("https://api.societyofmind.co/auth-config",{cache:"no-store",credentials:"omit"}).then(r=>{if(!r.ok)throw Error("Sign-in unavailable");return r.json();}).then(config=>{
    if(!config.enabled)throw Error("Sign-in is not available yet.");
    return window.Capacitor.Plugins.Tablet.login({course:activeCourse(),google:config.authProvider==="google",requestDrive:new URL(link.href).searchParams.get("drive")!=="0"});
  }).catch(error => alert(error.message));
}, true);

// The course owns navigation and PDF serialization. The tablet stores PDFs privately
// and uses an Android Keystore-wrapped account session for background book uploads.
const tablet = () => window.Capacitor.Plugins.Tablet;
const BINARY_CHUNK=768*1024;
let binaryTail=Promise.resolve();
let binaryDisabled=false;
function binaryAvailable(){return !binaryDisabled && typeof window.tabletBinary?.postMessage==="function";}
function binaryRequest(payload) {
  const task=binaryTail.catch(()=>{}).then(()=>new Promise((resolve,reject)=>{
    if(!binaryAvailable()){reject(new Error("Binary transfer unavailable"));return;}
    const channel=window.tabletBinary;
    const complete=(error,value)=>{
      clearTimeout(timeout);
      channel.onmessage=null;
      if(error) reject(error); else resolve(value);
    };
    const timeout=setTimeout(()=>{
      binaryDisabled=true;
      complete(new Error("File transfer timed out. Retry saving."));
    },30000);
    channel.onmessage=event=>{
      const data=event.data;
      if(typeof data==="string" && data.startsWith("error:"))complete(new Error(data.slice(6)));
      else complete(null,data);
    };
    try{channel.postMessage(payload);}catch(e){complete(e);}
  }));
  binaryTail=task.catch(()=>{});
  return task;
}
async function transfer(blob,authorize=null) {
  if(authorize)await authorize();
  if(binaryAvailable()){
    for(let offset=0;offset<blob.size;offset+=BINARY_CHUNK){
      if(authorize)await authorize();const data=await blob.slice(offset,offset+BINARY_CHUNK).arrayBuffer();if(authorize)await authorize();
      const packet=new Uint8Array(data.byteLength+4);
      new DataView(packet.buffer).setInt32(0,offset);
      packet.set(new Uint8Array(data),4);
      if(await binaryRequest(packet.buffer)!=="ok")throw new Error("Incomplete local file transfer");
      if(authorize)await authorize();
    }
    return;
  }
  const chunkSize = 384 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    if(authorize)await authorize();const data = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob.slice(offset,offset+chunkSize));
    });
    if(authorize)await authorize();await tablet().chunk({offset,data});if(authorize)await authorize();
  }
}

// All file transfers use a single incoming staging file. Never interleave them.
let transferTail = Promise.resolve();
function transferThen(blob, action) {
  const task = transferTail.catch(()=>{}).then(async () => {
    await transfer(blob);
    return action();
  });
  transferTail = task.catch(()=>{});
  return task;
}
window.tabletDownload = (blob,json=false) =>
  transferThen(blob, () => tablet().download({json,name:blob.name || "",course:activeCourse()}));
// Only the two bounded, app-generated private-course template exports.
window.tabletCourseTemplateDownload=(blob,templateKind)=>{if(!["zip","schema"].includes(templateKind)||blob.size<1||blob.size>1024*1024)throw Error("Invalid course template");return transferThen(blob,()=>tablet().download({templateKind,course:activeCourse()}));};
// User-selected native Share/Save. Revalidate the exact child lock/owner
// scope at every async boundary. Native preparation is separate from
// presentation, so a long private copy cannot open a stale chooser.
let exportOwnerEpoch=0;
window.addEventListener("learn-study-owner-change",()=>exportOwnerEpoch++);
window.addEventListener("storage",event=>{if(event.key==="cpp-refresh-account-v1")exportOwnerEpoch++;});
function exportOwner(){
  try{const a=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}")||{};return (a.token||a.cookie===true)&&a.user?.id!=null?String(a.user.id)+":"+String(a.user.googleSub||""):"guest";}catch{return "guest";}
}
window.tabletExportFile = (file,{share=true,signal=null,authorize=null}={}) => {
  if(!file||typeof file.slice!=="function"||!Number.isSafeInteger(file.size)||file.size<1||!["application/pdf","application/zip"].includes(file.type)||authorize!=null&&typeof authorize!=="function")return Promise.reject(Error("Unsupported export file"));
  const owner=exportOwner(),epoch=exportOwnerEpoch;
  const current=()=>{if(signal?.aborted||owner!==exportOwner()||epoch!==exportOwnerEpoch)throw new DOMException("Export cancelled; notebook access changed.","AbortError");};
  const check=async()=>{current();if(authorize&&await authorize()===false)throw new DOMException("Export cancelled; notebook access changed.","AbortError");current();};
  const task=transferTail.catch(()=>{}).then(async()=>{
    let token=null,staged=false;
    try{
      await check();staged=true;await transfer(file,check);await check();
      const prepared=await tablet().prepareExport({name:file.name||"document",mimeType:file.type});
      token=prepared?.token;
      if(typeof token!=="string"||!token)throw Error("Export preparation failed");
      await check();current();
      // Native call has NO file copy or blocking work before opening chooser.
      return await tablet().presentPreparedExport({token,mode:share?"share":"save"});
    }finally{
      // Always release a stale/unpresented native copy; once picker was
      // presented, native owns its separate grant-scoped lifetime.
      if(token)await tablet().discardPreparedExport({token}).catch(()=>{});
      else if(staged)await tablet().discardIncomingExport().catch(()=>{});
    }
  });
  transferTail=task.catch(()=>{});return task;
};


let lastOfflineSession = null;
let sessionTail=Promise.resolve();
const activeCourse = ()=>window.hostedCourse?.id||"cpp";
window.tabletOffline = {
  async session(account) {
    const owner = account?.token && account?.user?.id != null ? String(account.user.id) : "guest";
    const token = owner === "guest" ? null : account.token;
    const task=sessionTail.catch(()=>{}).then(async()=>{
      if (!lastOfflineSession || lastOfflineSession.owner !== owner || lastOfflineSession.token !== token) {
        await tablet().offlineSession({owner,token});
        lastOfflineSession = {owner,token};
      }
      return owner;
    });
    sessionTail=task.catch(()=>{});
    return task;
  },
  async info(owner,book) { return (await tablet().offlineInfo({owner,book,course:activeCourse()})).entry || null; },
  async put(owner,book,blob,name,base,mode,expected) {
    return (await transferThen(blob, () => tablet().offlinePut({owner,book,course:activeCourse(),name,base,mode,expected}))).entry;
  },
  async blob(entry) {
    const parts=[];
    const binary=binaryAvailable(),chunk=binary?BINARY_CHUNK:384*1024;
    for(let offset=0;offset<entry.size;offset+=chunk) {
      const request={owner:entry.owner,book:entry.book,course:entry.course||activeCourse(),generation:entry.generation,offset};
      let bytes;
      if(binary){
        const data=await binaryRequest(JSON.stringify(request));
        if(!(data instanceof ArrayBuffer))throw new Error("Invalid local PDF transfer");
        bytes=new Uint8Array(data);
      }else{
        const {data}=await tablet().offlinePart(request);
        if(typeof Uint8Array.fromBase64==="function")bytes=Uint8Array.fromBase64(data);
        else{
          const decoded=atob(data);
          bytes=new Uint8Array(decoded.length);
          for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
        }
      }
      if(bytes.length !== Math.min(chunk,entry.size-offset)) throw new Error("Incomplete local PDF transfer");
      parts.push(bytes);
    }
    return new File(parts,entry.name,{type:"application/pdf"});
  },
  async queue(entry,base) {
    return (await tablet().offlineQueue({owner:entry.owner,book:entry.book,course:entry.course||activeCourse(),generation:entry.generation,base})).entry;
  },
  discard(entry) { return tablet().offlineDiscard({owner:entry.owner,book:entry.book,course:entry.course||activeCourse(),generation:entry.generation}); },
  retry() { return tablet().offlineRetry(); },
  progress(owner,base,payload,basePayload) { return tablet().offlineProgress({owner,base,payload,basePayload,course:activeCourse()}); },
  progressAck(owner,base,payload,submitted) { return tablet().offlineProgressAck({owner,base,payload,submitted,course:activeCourse()}); },
  progressInfo(owner) { return tablet().offlineProgressInfo({owner,course:activeCourse()}); },
  async merge(base,local,remote) {
    const {mergeOfflineProgress}=await import("/offline-progress.mjs");
    return mergeOfflineProgress(base,local,remote);
  }
};

window.tabletBack = () => {
  const cleanup=document.querySelector(".ink-reader #cancel-cleanup:not([hidden]):enabled");
  if(cleanup){cleanup.click();return true;}
  const review=document.querySelector(".handwriting-review[open] #cancel");
  if(review){review.click();return true;}
  const notes = document.querySelector(".study-mode-open [aria-label='Close notebook']");
  if(notes){
    // Back dismisses the trusted embedded editor's active dialog before
    // closing its workspace. Never inspect an untrusted resource iframe.
    try{
      const frame=notes.closest(".study-notes-panel")?.querySelector("iframe");
      const active=frame?.contentDocument?.querySelector("dialog[open]");
      if(active){const cancel=new Event("cancel",{cancelable:true});if(active.dispatchEvent(cancel)&&active.open)active.close();return true;}
    }catch{}
    notes.click();return true;
  }
  const mind = document.querySelector("#concept-mind[open]");
  if (mind) { mind.mapBack(); return true; }
  if (new URLSearchParams(location.search).get("mind")==="1" &&
      !document.querySelector(".ink-reader") && document.querySelector(".day.open")) return false;
  const close = document.querySelector(".ink-reader.study-mode-open [aria-label='Close notebook'], .day.open .pane.study-mode-open [aria-label='Close notebook']") || document.querySelector(".ink-reader #close, .day.open [aria-label='Close viewer']");
  if (!close) return false;
  close.click();
  return true;
};

window.tabletReader = async ({id,blob,page,name,openInk,pdfjs,editor,stored,loadBlob,study,readOnly=false,authorize=null}) => {
  if (document.querySelector(".ink-reader")) return;
  const plugin = tablet();
  const dialog = document.createElement("dialog");
  dialog.className = "ink-reader tablet-reader";
  dialog.setAttribute("aria-label",readOnly?"Read-only PDF reader":"PDF reader");
  if(readOnly)dialog.dataset.membershipReadOnly="true";
  dialog.innerHTML = `
    <header>
      <button id="list" aria-pressed="false">Checklist</button>
      <strong></strong>
      <div class="ink-tools">
        <button data-mode="pen" aria-pressed="true">Pen</button>
        <input aria-label="Ink color" type="color" value="#214bcb">
        <input aria-label="Line thickness" type="range" min="0.6" max="4.2" step="0.2" value="1.8">
        <button data-mode="highlight" aria-pressed="false">Highlight</button>
        <button data-mode="erase" aria-pressed="false">Eraser</button>
        <label class="ink-finger"><input type="checkbox"><span class="ink-name">Finger drawing</span></label>
        <button id="continuous" aria-pressed="true" title="Toggle continuous scrolling">Continuous</button>
        <button id="lock-x" aria-pressed="false">Lock horizontal scrolling</button>
        <button id="undo">Undo</button><button id="redo">Redo</button><button id="clean-ink">Clean handwriting</button><button id="cancel-cleanup" hidden>Cancel cleanup</button>
        <button id="fit" aria-label="Fit to width">Fit</button>
      </div>
      <div class="ink-nav">
        <button id="prev" aria-label="Previous page">‹</button>
        <input aria-label="Page number" type="number" min="1">
        <span id="count"></span>
        <button id="next" aria-label="Next page">›</button>
      </div>
      <button id="download">Export PDF</button>
      <button id="close" aria-label="Close reader">✕</button>
    </header>
    <div class="reading-area">
      <section hidden class="day-list"></section>
      <div class="native-surface"></div>
    </div>
    <div role="status">Opening PDF…</div>`;
  editor.compactReader(dialog);
  const $ = selector => dialog.querySelector(selector);
  const paper = $(".native-surface"), list = $(".day-list"), status = $("[role=status]");
  const input = $("input[type=number]");
  const control = (action,options={}) => plugin.control({action,...options});
  const showError = error => status.textContent = error.message;
  let dirty = false, busy = true, opened = false, current = page || 1, mode = "pen";
  let saveTimer, saving=null, closing=false, exporting=false, cleaning=false, sourceBlob, baseReady=false, journalError=null;
  let layer,unwatch,pageTimer,pageJob=null,pageCount=0,visiblePages=[current],drawing=false;
  const loadedPages=new Set();
  // The PDF and its native tiles can appear immediately. Keep only the
  // current viewport and adjacent pages of decoded, rendered annotation data.
  function desiredPages(){
    const visible=[...new Set([current,...visiblePages])].filter(n=>n>=1&&n<=pageCount).slice(0,8);
    const near=[...visible];
    for(const n of visible)for(const adjacent of [n-1,n+1])
      if(near.length<10&&adjacent>=1&&adjacent<=pageCount&&!near.includes(adjacent))near.push(adjacent);
    return near;
  }
  function schedulePages(delay=0){
    clearTimeout(pageTimer);
    if(!opened||!baseReady||closing||exporting||cleaning||drawing)return;
    pageTimer=setTimeout(()=>loadPages().catch(error=>{
      status.textContent=error.message+" · Retrying annotations…";
      schedulePages(350);
    }),delay);
  }
  async function trimPages(){
    const pages=desiredPages();
    const {evicted}=await control("retainPages",{pages});
    for(const n of evicted||[]){loadedPages.delete(n);layer.releasePage(n);}
  }
  function loadPages(){
    if(pageJob)return pageJob;
    pageJob=(async()=>{
      try{
        await trimPages();
        // Re-evaluate priority after each bridge handoff. Fast jumps don't
        // queue all intervening pages or await an earlier network transfer.
        for(;;){
          if(closing||exporting||cleaning||!opened||drawing)return;
          const target=desiredPages().find(n=>!loadedPages.has(n));
          if(target===undefined)break;
          const marks=await layer.loadPage(target);
          if(closing||exporting||cleaning||!opened||drawing||!desiredPages().includes(target)){
            layer.releasePage(target);continue;
          }
          try{
            await control("loadPage",{page:target,marks});
            loadedPages.add(target);
          }catch(error){layer.releasePage(target);throw error;}
          if(loadedPages.has(current)&&busy&&!cleaning){busy=false;}
          controls();
          // Let input/paint run before processing another page.
          await new Promise(resolve=>setTimeout(resolve,0));
          await trimPages();
        }
      }finally{
        pageJob=null;
        if(opened&&!closing&&!exporting&&!cleaning&&desiredPages().some(n=>!loadedPages.has(n)))schedulePages(150);
      }
    })();
    return pageJob;
  }
  const reconnect=()=>layer?.sync().then(text=>{if(opened&&!dirty)status.textContent=text;});
  window.addEventListener("online",reconnect);
  async function source(){
    if(!sourceBlob)sourceBlob=await loadBlob();
    return sourceBlob;
  }
  const listeners = [];
  const bounds = () => {
    const {x,y,width,height} = paper.getBoundingClientRect();
    return {x,y,width,height,viewport:innerWidth,...(studyResize?{studyHidden:dialog.classList.contains("study-focus")||dialog.classList.contains("study-expanded")}:{})};
  };
  // Course Study Mode changes the native view's visibility and geometry at
  // once. Send the measured current bounds immediately, not one animation
  // frame later, and keep only the latest pending layout while the prior
  // Capacitor call settles. A ResizeObserver still corrects later reflows.
  // Ordinary readers without Study Mode retain their existing resize path.
  let studyResize=false, resizeJob=null, queuedResize=null, appliedResizeKey=null;
  const directResizeTasks=new Set();
  function drainStudyResize(){
    if(resizeJob||directResizeTasks.size||!opened||closing)return;
    const task=(async()=>{
      while(opened&&!closing&&queuedResize){
        const {next,key}=queuedResize;queuedResize=null;
        if(key===appliedResizeKey)continue;
        try{await control("resize",next);appliedResizeKey=key;}
        catch(error){appliedResizeKey=null;if(opened&&!closing)showError(error);}
      }
    })();
    resizeJob=task;
    void task.finally(()=>{if(resizeJob===task)resizeJob=null;if(opened&&!closing&&queuedResize)drainStudyResize();});
  }
  const resize = () => {
    if(!opened||closing)return;
    const next=bounds();
    if(!studyResize){
      // Exactly the historical ordinary-reader payload and immediate call.
      // Track completion only to ensure dismissal cannot race native layout.
      const task=control("resize",next).catch(error=>{if(opened&&!closing)showError(error);});
      directResizeTasks.add(task);
      void task.finally(()=>{directResizeTasks.delete(task);if(studyResize&&queuedResize&&opened&&!closing)drainStudyResize();});
      return;
    }
    queuedResize={next,key:JSON.stringify(next)};
    drainStudyResize();
  };
  async function quiesceResize(timeoutMs=2000){
    // Called after closing=true. New observer work is blocked; any pending
    // latest geometry is discarded and in-flight native work must settle
    // before we detach the singleton Reader (or attach another one).
    queuedResize=null;
    const pending=[...directResizeTasks,...(resizeJob?[resizeJob]:[])];
    if(!pending.length)return;
    let timer;
    try{await Promise.race([Promise.allSettled(pending),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Reader layout is still updating. Wait a moment and try Close again.")),timeoutMs);})]);}
    finally{clearTimeout(timer);}
  }
  const observer = new ResizeObserver(resize);
  let cleanupController=null;
  function controls() {
    dialog.querySelectorAll("button,input").forEach(b => {if(!b.closest(".study-notes-panel"))b.disabled=busy;});
    $("#prev").disabled = busy || current <= 1;
    $("#next").disabled = busy || current >= Number(input.max);
    $("#clean-ink").disabled=readOnly||busy||drawing||closing||exporting||cleaning||!baseReady||!loadedPages.has(current);
    if(readOnly)dialog.querySelectorAll("[data-mode],#undo,#redo,input[type=color],input[type=range],.ink-finger input").forEach(b=>b.disabled=true);
    $("#cancel-cleanup").hidden=!cleanupController;$("#cancel-cleanup").disabled=!cleanupController;
  }
  function cleanup() {
    opened = false;queuedResize=null;
    unwatch?.();
    window.removeEventListener("online",reconnect);
    clearTimeout(saveTimer);
    clearTimeout(pageTimer);
    for(const n of loadedPages)layer?.releasePage(n);
    loadedPages.clear();
    document.removeEventListener('visibilitychange',pause);
    observer.disconnect();
    listeners.forEach(l => { l.remove().catch(()=>{}); });
    studyHost?.dispose();
    dialog.close();
    dialog.remove();
  }
  async function close() {
    if (busy || closing || exporting || cleaning) return false;
    closing=true;
    clearTimeout(pageTimer);
    try {
      await quiesceResize();
      if(pageJob)await pageJob.catch(()=>{});
      await flush();
      await control("close");
      cleanup();
      return true;
    }catch(error){showError(error);return false;}
    finally{closing=false;if(opened){if(!resizeJob&&!directResizeTasks.size)resize();schedulePages();}}
  }
  const checklist = document.querySelector(".day .checklist");
  $("#list").hidden = !checklist;
  if (checklist) {
    // Mirror the day controls without moving the original checklist out of its layout.
    for (const section of checklist.querySelectorAll(".sec")) {
      const heading = document.createElement("h3");
      heading.textContent = section.querySelector("h2").textContent;
      list.append(heading);
      for (const item of section.querySelectorAll("li[data-k]")) {
        const row = document.createElement("div");
        const original = item.querySelector("input");
        const check = original.cloneNode();
        check.checked = original.checked;
        check.onchange = () => { if (check.checked !== original.checked) original.click(); };
        const text = document.createElement("button");
        text.textContent = item.querySelector(".txt").innerText;
        text.onclick = async () => { if (await close()) item.querySelector(".open").click(); };
        row.append(check,text);
        list.append(row);
      }
    }
    $("#list").onclick = () => {
      list.hidden = !list.hidden;
      $("#list").setAttribute("aria-pressed",!list.hidden);
      resize();
    };
    if (innerWidth >= 1100) $("#list").click();
  }
  let studyHost;
  if(study?.context){
    try {
      const {createStudyHost}=await import("/c++/study-mode.mjs");
      let wasListHidden=list.hidden;
      studyHost=createStudyHost(dialog,{
        loginHref:study.loginHref,onOpen:()=>{if(!studyResize){studyResize=true;appliedResizeKey=null;}study.bind?.();wasListHidden=list.hidden;list.hidden=true;$("#list").setAttribute("aria-pressed","false");},
        onClose:()=>{list.hidden=wasListHidden;$("#list").setAttribute("aria-pressed",String(!list.hidden));},
        onResize:resize,sourceProvider:context=>study.sourceProvider?.(context,current)||context
      });
      studyHost.setContext(study.context);
      studyHost.attachButton(dialog.querySelector("header"),$("#close"));

    }catch(error){console.warn("Study notebook not available",error);}
  }
  $("strong").textContent = readOnly?"Read-only · "+name:name;
  $("#close").onclick = close;
  dialog.oncancel = event => { event.preventDefault(); if(studyHost?.active)studyHost.close();else close(); };
  function configure() {
    control("pen",{tool:mode,color:$("input[type=color]").value,size:+$("input[type=range]").value}).catch(showError);
  }
  dialog.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
    mode = b.dataset.mode;
    dialog.querySelectorAll("[data-mode]").forEach(other => other.setAttribute("aria-pressed",other === b));
    configure();
  });
  $("input[type=color]").onchange = $("input[type=range]").onchange = configure;
  for (const action of ["undo","redo","fit"]) $("#"+action).onclick = () => control(action).catch(showError);
  for (const [selector,action] of [["#continuous","continuous"],["#lock-x","lockX"],[".ink-finger input","finger"]]) {
    const button = $(selector);
    button.onclick = async () => {
      const finger = action === "finger";
      const enabled = finger ? button.checked : button.getAttribute("aria-pressed") !== "true";
      button.disabled = true;
      try {
        await control(action,{enabled});
        if (!finger) button.setAttribute("aria-pressed",String(enabled));
      } catch (error) {
        if (finger) button.checked = !enabled;
        showError(error);
      } finally { button.disabled = busy; }
    };
  }
  const jump = number => control("jump",{page:Math.max(1, Math.min(+input.max,number || current))}).catch(showError);
  $("#prev").onclick = () => jump(current-1);
  $("#next").onclick = () => jump(current+1);
  input.onchange = () => jump(Math.round(input.valueAsNumber));
  input.onkeydown = e => { if (e.key === "Enter") input.blur(); };

  function schedule(){
    clearTimeout(saveTimer);
    if(!baseReady || closing || drawing)return;
    saveTimer=setTimeout(()=>flush().catch(error=>{
      status.textContent="Auto-save pending. "+error.message;scheduleRetry();
    }),journalError ? 650 : 500);
  }
  function scheduleRetry(){
    clearTimeout(saveTimer);
    if(opened&&!closing)saveTimer=setTimeout(()=>flush().catch(error=>{showError(error);scheduleRetry();}),3000);
  }
  async function flush(){
    clearTimeout(saveTimer);
    if(!baseReady)return;
    if(saving){await saving;if(dirty||closing)return flush();return;}
    saving=(async()=>{
      // Native batches come from a compressed durable per-edit log; each
      // token is retired only after the exact delta is durable in IndexedDB.
      // Replay after a native or WebView restart is idempotent.
      for(;;){
        const {entries}=await control("pendingInk");
        if(!entries.length)break;
        const added=new Map(),removed=new Map();
        for(const {delta} of entries){
          for(const mark of delta.removed){
            added.delete(mark.id);
            removed.set(mark.id,mark);
          }
          for(const mark of delta.added)if(!removed.has(mark.inkId))added.set(mark.inkId,mark);
        }
        await layer.edit([...added.values()],[...removed.values()]);
        const ack=await control("ackInk",{tokens:entries.map(e=>e.token)});
        dirty=ack.dirty;
      }
      journalError=null;
      status.textContent=dirty ? "Edits retained locally · Auto-save pending" : "Saved on this tablet.";
      reconnect();
    })();
    try{await saving;}finally{saving=null;}
    if(dirty && !closing)schedule();
    if(dirty && closing)return flush();
    if(!closing&&!exporting&&!cleaning)schedulePages();
  }
  function pause(){ if(document.visibilityState==="hidden")flush().catch(showError); }
  document.addEventListener('visibilitychange',pause);
  $("#cancel-cleanup").onclick=()=>cleanupController?.abort();
  $("#clean-ink").onclick=async()=>{
    if(!baseReady||cleaning||exporting||closing||drawing||!loadedPages.has(current))return;
    cleaning=true;busy=true;cleanupController=new AbortController();clearTimeout(pageTimer);controls();
    const signal=cleanupController.signal,target=current;let locked=false;
    try{
      if(pageJob)await pageJob.catch(()=>{});
      await flush();
      const marks=await layer.loadPage(target);
      const {automaticPageCleanup}=await import("/c++/handwriting-cleanup.mjs");
      const {aspect}=await control("beginCleanup",{page:target});locked=true;
      const check=()=>opened&&!closing&&!signal.aborted&&current===target;
      const plan=await automaticPageCleanup({page:target,aspect,marks,signal,check,status:text=>status.textContent=text});
      if(!check()||plan.cancelled){status.textContent="Cleanup cancelled. Original ink is unchanged.";return;}
      if(!plan.add.length){status.textContent="No readable text found. Original ink is unchanged.";return;}
      // A peer edit could have reached the durable cache during a long OCR
      // pass. Refuse known stale plans; the native locked view also checks IDs.
      if(!await layer.hasMarks(plan.remove)||!check())throw Error("Original ink changed. Cleanup left it unchanged; retry after sync.");
      cleanupController=null;controls();
      await control("insertCleanup",{page:target,marks:plan.add,remove:plan.remove.map(x=>x.id)});
      await flush();
      status.textContent="Cleaned "+plan.accepted+" text group"+(plan.accepted===1?"":"s")+" into text boxes. Other ink retained. Tap a text box with your finger to edit it; Undo restores the handwriting.";
    }catch(error){showError(error);}
    finally{
      if(locked)await control("endCleanup").catch(showError);
      cleanupController=null;cleaning=false;busy=false;controls();schedulePages();
    }
  };
  $("#download").onclick=async()=>{
    if(!baseReady||exporting||closing||cleaning||drawing)return;
    const selection=await editor.choosePdfExport(dialog,pageCount,current);
    if(!selection||!baseReady||exporting||closing||cleaning||drawing)return;
    exporting=true;
    busy=true;
    clearTimeout(pageTimer);
    controls();
    try{
      if(pageJob)await pageJob.catch(()=>{});
      await flush();
      await control("freeze");
      status.textContent="Collecting annotations for all pages…";
      const marks=await layer.allMarks({pages:selection.pages});
      const file=await editor.preparePdfExport(await pdfjs(),await source(),marks,name,selection.pages);
      const delivered=await editor.deliverPdfExport(file,selection.mode,{authorize:async()=>{if(closing||!dialog.open||authorize&&await authorize()===false)throw new DOMException('Reader access changed. Export cancelled.','AbortError');return true;}});
      status.textContent=delivered?.cancelled?"Export cancelled. Original unchanged.":delivered?.saved?"PDF saved. Original unchanged.":"Export picker opened. Choose where to share or save.";
    }catch(error){showError(error);}
    finally{
      await control("resume").catch(()=>{});
      exporting=false;busy=false;controls();schedulePages();
    }
  };
  controls();
  document.body.append(dialog);
  dialog.showModal();

  try {
    listeners.push(await plugin.addListener("position", ({page,percent,pages}) => {
      const changed=current!==page || JSON.stringify(visiblePages)!==JSON.stringify(pages||[page]);
      current = page;
      visiblePages=pages||[page];
      if(changed)schedulePages();
      if (document.activeElement !== input) input.value = page;
      $("#fit").textContent = percent === 100 ? "Fit" : percent+"%";
      controls();
    }));
    listeners.push(await plugin.addListener("edits", event => {
      dirty = event.dirty;
      if(event.journalError){journalError=event.journalError;schedule();status.textContent="Ink not yet durable · "+journalError;}
      else if(dirty){status.textContent="Edits retained locally · Auto-save pending";schedule();}
      else if(!busy&&!saving)status.textContent="All marks saved.";
      controls();
    }));
    listeners.push(await plugin.addListener("inkGesture",event=>{
      drawing=event.drawing;
      controls();
      if(drawing){clearTimeout(pageTimer);clearTimeout(saveTimer);}
      else{schedulePages();if(dirty)schedule();}
    }));
    // A finger tap on a text box opens a native editor; its wording arrives here.
    listeners.push(await plugin.addListener("textEdit",async({page:target,mark,aspect,text})=>{
      try{
        if(readOnly||!baseReady||closing||exporting||cleaning)throw Error("Try again in a moment.");
        const {editedTextBox}=await import("/c++/handwriting-cleanup.mjs");
        await control("replaceText",{page:target,mark:editedTextBox(mark,text,{aspect}),remove:mark.inkId});
        status.textContent="Text box updated · Undo restores the previous text.";
      }catch(error){
        await control("editText",{page:target,id:mark.inkId,text,error:error.message}).catch(()=>showError(error));
      }
    }));
    listeners.push(await plugin.addListener("inkPause",()=>flush().catch(showError)));
    const digest=stored ? (await plugin.inkDigest({owner:stored.owner,book:id,course:stored.course||activeCourse(),generation:stored.generation})).digest :
      await (await import(new URL("/c++/ink-layer.mjs?v=2",location.href).href)).digest(blob);
    const {count,continuous=true} = stored ? await plugin.openStored({...bounds(),owner:stored.owner,book:stored.book,course:stored.course||activeCourse(),generation:stored.generation,doc:digest,readOnly,key:(activeCourse()==="cpp"?"":activeCourse()+"-")+stored.owner+"-"+id+"-"+name,page}) :
      await transferThen(blob, () => plugin.open({...bounds(),book:id,course:activeCourse(),doc:digest,readOnly,key:(activeCourse()==="cpp"?"":activeCourse()+"-")+id+"-"+name,page}));
    opened=true;
    $("#continuous").setAttribute("aria-pressed",String(continuous));
    pageCount=count;
    input.max=count;
    $("#count").textContent="/ "+count;
    observer.observe(paper);
    status.textContent="You can scroll while annotations load…";
    sourceBlob=blob;
    const initialPage=current;
    layer=await openInk(digest,{page:initialPage});
    baseReady=true;
    // Consume previous-process handoffs before loading cached marks into the
    // native surface. Recovery is local and never waits on network.
    await flush();
    unwatch=layer.watch(()=>opened&&!closing&&!exporting&&!cleaning&&!saving&&!dirty&&!pageJob&&!drawing,
      async(added,removed)=>{
        await control("remoteInk",{marks:added,removed});
      });
    if(!desiredPages().includes(initialPage))layer.releasePage(initialPage);
    busy=false;
    controls();
    if(study?.open)studyHost?.open();
    // A resumed page or early scroll may have changed the initial target.
    schedulePages();
    status.textContent=readOnly?"Read-only · Export and your existing annotations remain available.":layer.message;
  } catch (e) {
    if(opened){
      closing=true;
      try{await quiesceResize();await control("close");}
      catch(closeError){
        // Do not detach the web shell or allow a replacement native reader
        // while the current native surface still owns an in-flight layout.
        closing=false;busy=false;controls();
        showError(Error("Cannot open editable PDF. Existing ink is retained. "+closeError.message));
        return;
      }
    }
    cleanup();
    throw new Error("Cannot open editable PDF. Existing ink is retained. "+e.message);
  }
};

// Only the Android installer can apply a verified release, after a user tap.
const release=(action,values={})=>tablet().releaseUpdate({action,...values});
function releaseAction(state,status){
  const button=document.createElement("button");
  button.className="btn";
  button.textContent=state.ready?"Install update":"Download update";
  button.onclick=async()=>{
    try{
      status.textContent=state.ready?"If prompted, allow installs from Learn and tap Install update again.":"Download requested…";
      await release(state.ready?"install":"download");
    }catch(e){status.textContent=e.message;}
  };
  return button;
}
window.tabletUpdates={
  card(){
    const card=document.createElement("section");
    card.className="card tablet-update-card";
    card.innerHTML=`<div class="sec-h"><h3>App updates</h3><small>Stable releases · Android asks before installing</small></div>
      <p data-installed></p>
      <label><input type="checkbox" name="check"> Check daily</label>
      <label><input type="checkbox" name="download"> Download updates automatically on Wi-Fi</label>
      <label><input type="checkbox" name="mobile"> Allow downloads over mobile data</label>
      <div class="row"><button class="btn" type="button">Check for updates</button></div>
      <p role="status"></p><div data-update-link></div><details hidden><summary>What’s new</summary><pre></pre></details>`;
    const status=card.querySelector("[role=status]"), links=card.querySelector("[data-update-link]");
    const showError=e=>{status.textContent=e.message};
    tablet().versionInfo().then(info=>{card.querySelector("[data-installed]").textContent="Installed · "+info.versionName}).catch(showError);
    const boxes=card.querySelectorAll("input");
    let last;
    async function refresh(){
      const state=await release("state");
      if(last===JSON.stringify(state))return;
      last=JSON.stringify(state);
      if(state.channel==="play"){
        card.querySelector(".sec-h small").textContent="Google Play manages updates";
        for(const label of card.querySelectorAll("label"))label.hidden=true;
        const b=card.querySelector("button");b.textContent="Open Google Play";
        b.onclick=()=>release("install").catch(showError);
        status.textContent=state.status;links.replaceChildren();return;
      }
      boxes.forEach(b=>{b.checked=state[b.name]});
      status.textContent=(state.version?"Learn 0.1."+state.version+" · ":"")+state.status;
      links.replaceChildren();
      if(state.version)links.append(releaseAction(state,status));
      card.querySelector("details").hidden=!state.notes;
      card.querySelector("pre").textContent=state.notes;
    }
    boxes.forEach(b=>b.onchange=()=>release("configure",{[b.name]:b.checked}).then(refresh).catch(showError));
    card.querySelector("button").onclick=()=>{
      last=null;status.textContent="Checking releases…";
      release("check").catch(showError);
    };
    refresh().catch(showError);
    const timer=setInterval(()=>{
      if(!card.isConnected)clearInterval(timer);
      else if(!document.hidden)refresh().catch(showError);
    },2500);
    return card;
  }
};
async function updateBanner(){
  if(document.hidden||document.querySelector(".ink-reader,.tablet-update-banner,.tablet-update-card"))return;
  try{
    const state=await release("state");
    if(!state.check||!state.version||(!state.ready&&state.download))return;
    const key=state.version+"-"+state.ready;
    if(localStorage.getItem("dismiss-update")===key)return;
    const banner=document.createElement("aside");
    banner.className="tablet-update-banner";
    const text=document.createElement("span");
    text.textContent="Learn 0.1."+state.version+(state.ready?" is ready.":" is available.");
    const dismiss=document.createElement("button");dismiss.textContent="Later";
    dismiss.onclick=()=>{localStorage.setItem("dismiss-update",key);banner.remove()};
    banner.append(text,releaseAction(state,text),dismiss);
    document.body.append(banner);
  }catch{}
}
document.addEventListener("DOMContentLoaded",()=>setTimeout(updateBanner,3000));
document.addEventListener("visibilitychange",updateBanner);
setInterval(updateBanner,60000);

// The activity owns safe areas. Send only opaque surface colors, never dimensions.
document.addEventListener("DOMContentLoaded", () => {
  const compact = matchMedia("(max-width:900px)");
  const dark = matchMedia("(prefers-color-scheme:dark)");
  let previous, frame, pending;
  function refresh() {
    pending = false;
    const pdf = document.querySelector(".tablet-reader[open]");
    const pane = document.querySelector(".day.open .pane");
    const full = !!pane;
    const article = compact.matches && !pdf && pane?.querySelector(".p-body.page iframe");
    if (article !== frame) {
      pane?.classList.remove("article-scrolled");
      frame = article;
    }
    const theme = getComputedStyle(document.body);
    const card = theme.getPropertyValue("--card").trim();
    const bg = theme.getPropertyValue("--bg").trim();
    const top = full && !pdf ? bg : card;
    const bottom = pdf ? card : bg;
    const key = top + "/" + bottom;
    if (key === previous || !window.Capacitor?.Plugins?.Tablet) return;
    function rgb(value) {
      const hex = value.slice(1);
      return parseInt(hex.length === 3 ? hex.replace(/./g, "$&$&") : hex, 16);
    }
    if (![top,bottom].every(c => /^#([a-f\d]{3}|[a-f\d]{6})$/i.test(c))) return;
    previous = key;
    tablet().setBarSurfaces({top:rgb(top), bottom:rgb(bottom)}).catch(() => { previous = null; });
  }
  function schedule() {
    if (!pending) { pending = true; requestAnimationFrame(refresh); }
  }
  new MutationObserver(schedule).observe(document.body, {
    attributes:true, attributeFilter:["class","open"], childList:true, subtree:true
  });
  compact.addEventListener("change", schedule);
  dark.addEventListener("change", schedule);
  window.addEventListener("pageshow", () => { previous = null; schedule(); });
  refresh();

  window.tabletArticleSwipe = (x, y, hide) => {
    if (!frame || !frame.isConnected || !compact.matches) return;
    if (document.elementFromPoint(x * innerWidth, y * innerHeight) !== frame) return;
    frame.closest(".pane").classList.toggle("article-scrolled", hide);
  };
});
