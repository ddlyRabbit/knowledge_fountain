document.addEventListener("click", event => {
  const link = event.target.closest("a[href]");
  if (!link || !link.href.startsWith("https://api.societyofmind.co/login?")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  window.Capacitor.Plugins.Tablet.login({course:activeCourse()}).catch(error => alert(error.message));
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
async function transfer(blob) {
  if(binaryAvailable()){
    for(let offset=0;offset<blob.size;offset+=BINARY_CHUNK){
      const data=await blob.slice(offset,offset+BINARY_CHUNK).arrayBuffer();
      const packet=new Uint8Array(data.byteLength+4);
      new DataView(packet.buffer).setInt32(0,offset);
      packet.set(new Uint8Array(data),4);
      if(await binaryRequest(packet.buffer)!=="ok")throw new Error("Incomplete local file transfer");
    }
    return;
  }
  const chunkSize = 384 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const data = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob.slice(offset,offset+chunkSize));
    });
    await tablet().chunk({offset,data});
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
  const close = document.querySelector(".ink-reader #close, .day.open [aria-label='Close viewer']");
  if (!close) return false;
  close.click();
  return true;
};

window.tabletReader = async ({id,blob,page,name,save,pdfjs,editor,stored,loadBlob}) => {
  if (document.querySelector(".ink-reader")) return;
  const plugin = tablet();
  const dialog = document.createElement("dialog");
  dialog.className = "ink-reader tablet-reader";
  dialog.setAttribute("aria-label","PDF reader");
  dialog.innerHTML = `
    <header>
      <button id="list" aria-pressed="false">Checklist</button>
      <strong></strong>
      <button id="download">Download</button>
      <button id="close" aria-label="Close reader">✕</button>
    </header>
    <div class="ink-tools">
      <div>
        <button data-mode="pen" aria-pressed="true">Pen</button>
        <input aria-label="Ink color" type="color" value="#214bcb">
        <input aria-label="Line thickness" type="range" min="0.6" max="4.2" step="0.2" value="1.8">
        <button data-mode="highlight" aria-pressed="false">Highlight</button>
        <button data-mode="erase" aria-pressed="false">Eraser</button>
      </div>
      <div><button id="undo">Undo</button><button id="redo">Redo</button></div>
      <div>
        <button id="prev" aria-label="Previous page">‹</button>
        <input aria-label="Page number" type="number" min="1">
        <span id="count"></span>
        <button id="next" aria-label="Next page">›</button>
        <button id="fit" aria-label="Fit to width">Fit</button>
      </div>
    </div>
    <div class="reading-area">
      <section hidden class="day-list"></section>
      <div class="native-surface"></div>
    </div>
    <div role="status">Opening PDF…</div>`;
  const $ = selector => dialog.querySelector(selector);
  const paper = $(".native-surface"), list = $(".day-list"), status = $("[role=status]");
  const input = $("input[type=number]");
  const control = (action,options={}) => plugin.control({action,...options});
  const showError = error => status.textContent = error.message;
  let dirty = false, busy = true, opened = false, current = page || 1, mode = "pen";
  let saveTimer, saving=null, closing=false, sourceBlob, baseReady=false, journalError=null;
  const listeners = [];
  const bounds = () => {
    const {x,y,width,height} = paper.getBoundingClientRect();
    return {x,y,width,height,viewport:innerWidth};
  };
  const resize = () => { if (opened) control("resize",bounds()).catch(showError); };
  const observer = new ResizeObserver(resize);
  function controls() {
    dialog.querySelectorAll("button,input").forEach(b => b.disabled = busy);
    $("#prev").disabled = busy || current <= 1;
    $("#next").disabled = busy || current >= Number(input.max);
  }
  function cleanup() {
    opened = false;
    clearTimeout(saveTimer);
    document.removeEventListener('visibilitychange',pause);
    observer.disconnect();
    listeners.forEach(l => { l.remove().catch(()=>{}); });
    dialog.close();
    dialog.remove();
  }
  async function close() {
    if (busy || closing) return false;
    closing=true;
    try {
      await flush();
      await control("close");
      cleanup();
      return true;
    }catch(error){showError(error);return false;}
    finally{closing=false;}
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
  $("strong").textContent = name;
  $("#close").onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };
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
  const jump = number => control("jump",{page:Math.max(1, Math.min(+input.max,number || current))}).catch(showError);
  $("#prev").onclick = () => jump(current-1);
  $("#next").onclick = () => jump(current+1);
  input.onchange = () => jump(Math.round(input.valueAsNumber));
  input.onkeydown = e => { if (e.key === "Enter") input.blur(); };

  function schedule(){
    clearTimeout(saveTimer);
    if(!baseReady || closing || !save)return;
    saveTimer=setTimeout(()=>flush().catch(error=>{status.textContent="Auto-save pending. "+error.message;scheduleRetry();}),650);
  }
  function scheduleRetry(){
    clearTimeout(saveTimer);
    if(opened&&!closing&&dirty)saveTimer=setTimeout(()=>flush().catch(error=>{showError(error);scheduleRetry();}),3000);
  }
  async function flush(){
    clearTimeout(saveTimer);
    if(!baseReady)return;
    if(saving){await saving;if(dirty)return flush();return;}
    if(!dirty)return;
    if(!save)throw new Error("No local storage available. Download your annotated PDF.");
    saving=(async()=>{
      const {delta}=await control("snapshot");
      status.textContent="Saving marks automatically…";
      const file=await editor.writeTabletInk(await pdfjs(),sourceBlob,delta.marks,name,delta.deleted);
      const result=await save(file,current);
      await control("saved",{version:delta.version});
      dirty=(await control("snapshot")).delta.version!==delta.version;
      status.textContent=result || "Saved on this tablet.";
      journalError=null;
    })();
    try{await saving;}finally{saving=null;}
    if(dirty && !closing)schedule();
    if(dirty && closing)return flush();
  }
  function pause(){ if(document.visibilityState==="hidden")flush().catch(showError); }
  document.addEventListener('visibilitychange',pause);
  $("#download").onclick=async()=>{
    if(!baseReady)return;
    try{
      const {delta}=await control("snapshot");
      const file=await editor.writeTabletInk(await pdfjs(),sourceBlob,delta.marks,name,delta.deleted);
      await window.tabletDownload(file);
      status.textContent="PDF saved to Downloads.";
    }catch(error){showError(error);}
  };
  controls();
  document.body.append(dialog);
  dialog.showModal();
  try {
    listeners.push(await plugin.addListener("position", ({page,percent}) => {
      current = page;
      if (document.activeElement !== input) input.value = page;
      $("#fit").textContent = percent === 100 ? "Fit" : percent+"%";
      controls();
    }));
    listeners.push(await plugin.addListener("edits", event => {
      dirty = event.dirty;
      if(event.journalError){journalError=event.journalError;status.textContent="Ink not yet durable · "+journalError;}
      else if(dirty){status.textContent="Edits retained locally · Auto-save pending";schedule();}
      else if(!busy&&!saving)status.textContent="All marks saved.";
      controls();
    }));
    listeners.push(await plugin.addListener("inkPause",()=>flush().catch(showError)));
    const {count,journal} = stored ? await plugin.openStored({...bounds(),owner:stored.owner,book:stored.book,course:stored.course||activeCourse(),generation:stored.generation,key:(activeCourse()==="cpp"?"":activeCourse()+"-")+stored.owner+"-"+id+"-"+name,page}) :
      await transferThen(blob, () => plugin.open({...bounds(),key:(activeCourse()==="cpp"?"":activeCourse()+"-")+id+"-"+name,page}));
    opened=true;
    if(journal?.delta){
      const parts=[];
      for(let offset=0;offset<journal.size;offset+=384*1024){
        const {data}=await plugin.journalPart({owner:stored.owner,book:stored.book,course:stored.course||activeCourse(),offset});
        const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        if(bytes.length!==Math.min(384*1024,journal.size-offset))throw new Error("Incomplete ink recovery");
        parts.push(bytes);
      }
      sourceBlob=new Blob(parts,{type:"application/pdf"});
    }else sourceBlob=blob || await loadBlob();
    const {readStoredMarks}=await import("/annotations.mjs");
    const imported=await readStoredMarks(await pdfjs(),sourceBlob);
    baseReady=true;
    await control("loadMarks",{marks:imported,recovered:journal?.delta||undefined});
    opened = true;
    input.max = count;
    $("#count").textContent = "/ " + count;
    observer.observe(paper);
    busy = false;
    controls();
    status.textContent = "Write with S Pen · Marks save automatically";
    if(dirty)schedule();
  } catch (e) {
    if (opened) await control("close").catch(()=>{});
    cleanup();
    throw new Error("Cannot open editable PDF. Existing ink is retained. "+e.message);
  }
};

// Preview updates are user-initiated downloads in the system browser.
// The native reader does not receive GitHub credentials or install packages.
const updateVersion=()=>tablet().versionInfo();
const updateCheck=async(stableOnly)=>{
  const info=await updateVersion();
  if(info.packageName!=="co.societyofmind.learn.preview")return null;
  const {checkPreview}=await import("/updates.mjs");
  return checkPreview(info.versionCode,{stableOnly});
};
const updateLink=(update,label)=>{
  const link=document.createElement("a");
  link.className="btn"; link.href=update.url; link.textContent=label;
  link.addEventListener("click",event=>{
    event.preventDefault();
    tablet().openPreviewArtifact({runId:String(update.runId),artifactId:String(update.artifactId)})
      .catch(error=>alert(error.message));
  });
  return link;
};
window.tabletUpdates={
  card(){
    const card=document.createElement("section");
    card.className="card tablet-update-card";
    card.innerHTML='<div class="sec-h"><h3>App updates</h3><small>Check for a newer signed Android preview. Updates are downloaded and installed manually.</small></div><p class="muted" data-installed>Checking installed version…</p><div class="row"><button class="btn" type="button">Check for updates</button></div><p role="status"></p><div data-update-link></div>';
    const button=card.querySelector("button"), status=card.querySelector("[role=status]"), links=card.querySelector("[data-update-link]");
    updateVersion().then(info=>{card.querySelector("[data-installed]").textContent="Installed: "+info.versionName;})
      .catch(()=>{card.querySelector("[data-installed]").textContent="Installed version unavailable.";});
    button.addEventListener("click",async()=>{
      button.disabled=true; status.textContent="Checking GitHub…"; links.replaceChildren();
      try{
        const update=await updateCheck(true);
        if(update){
          status.textContent="Tested preview "+update.versionName+" is available. Sign in to GitHub if prompted; unzip the APK before installing.";
          links.append(updateLink(update,"Download signed preview"));
        }else{
          const candidate=await updateCheck(false);
          if(candidate){
            status.textContent="Preview "+candidate.versionName+" is available, but its test run did not pass. Keep your current version unless you need to test this build.";
            links.append(updateLink(candidate,"Download experimental preview"));
          }else status.textContent="No newer signed preview found.";
        }
      }catch(e){status.textContent=e.message||"Update check unavailable. Try again later.";}
      finally{button.disabled=false;}
    });
    return card;
  }
};
async function autoPreviewCheck(){
  if(document.visibilityState!=="visible"||!navigator.onLine)return;
  try{
    const key="tablet-preview-update-checked";
    if(Date.now()-Number(localStorage.getItem(key)||0)<86400000)return;
    localStorage.setItem(key,String(Date.now()));
    const update=await updateCheck(true);
    if(!update||document.querySelector(".tablet-update-banner")||localStorage.getItem("tablet-preview-update-dismissed")===String(update.versionCode))return;
    const banner=document.createElement("aside"); banner.className="tablet-update-banner"; banner.setAttribute("role","status");
    const label=document.createElement("span"); label.textContent="Android preview "+update.versionName+" is available.";
    const close=document.createElement("button");close.type="button";close.className="btn";close.textContent="Dismiss";
    close.onclick=()=>{localStorage.setItem("tablet-preview-update-dismissed",String(update.versionCode));banner.remove();};
    banner.append(label,updateLink(update,"Download"),close);
    document.body.append(banner);
  }catch(_){/* offline and rate-limited checks never disrupt study */}
}
document.addEventListener("DOMContentLoaded",()=>setTimeout(autoPreviewCheck,3500));
document.addEventListener("visibilitychange",autoPreviewCheck);

// The activity owns safe areas. Send only opaque surface colors, never dimensions.
document.addEventListener("DOMContentLoaded", () => {
  const compact = matchMedia("(max-width:900px)");
  const dark = matchMedia("(prefers-color-scheme:dark)");
  let previous, frame, pending;
  function refresh() {
    pending = false;
    const pdf = document.querySelector(".tablet-reader[open]");
    const pane = document.querySelector(".day.open .pane");
    const full = pane && (compact.matches || document.body.classList.contains("reading-fullscreen"));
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
