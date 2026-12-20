import { outline } from "./ink-layer.mjs";
// PDF.js 4.10 ink editor serialization. Both the InkList and the appearance
// stream use PDF points, independent of zoom, page rotation and pixel density.
function inkRecord(lib, { page, points, color, thickness, opacity }) {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  const line = [];
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i], y = points[i + 1];
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
    // NaN control points select straight segments in the PDF.js writer.
    line.push(NaN, NaN, NaN, NaN, x, y);
  }
  return {
    annotationType: lib.AnnotationEditorType.INK, pageIndex: page - 1,
    color, thickness, opacity, rotation: 0,
    rect: [left - thickness, bottom - thickness, right + thickness, top + thickness],
    paths: { points: [points], lines: [line] }
  };
}

// One journal per profile, course, book and PDF revision. Never apply a
// draft to a replacement document or pass stroke data to the service worker.
function inkStore(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("learn-reader-v1",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("drafts");
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}
// Background account syncs that outlive their editor, by book key. Reopening a
// book waits for its sync so the next edit starts from the uploaded revision.
const background = new Map();
export function settled(key) { return background.get(key) || Promise.resolve(); }
function forget(store,key){
  if(!store||!key)return;
  try{store.transaction("drafts","readwrite").objectStore("drafts").delete(key);}catch{}
}

const ZOOMS = [0.5, 0.67, 0.8, 1, 1.5, 2, 2.5, 3];
export async function openReader(lib, blob, start, name, save, resume) {
  const dialog = document.createElement("dialog");
  dialog.className = "ink-reader";
  dialog.setAttribute("aria-label", "Annotate PDF");
  dialog.innerHTML = `
    <header><strong></strong><button id="download">Export PDF</button>
      <button id="save">Save marks</button><button id="close" aria-label="Close PDF editor">✕</button></header>
    <div class="ink-tools">
      <div><button data-tool="pen" aria-pressed="true">Pen</button>
        <input type="color" aria-label="Pen color" value="#214bcb">
        <button data-tool="highlight" aria-pressed="false">Highlight</button>
        <button data-tool="move" aria-pressed="false">Move</button></div>
      <div><button id="undo">Undo</button><label><input type="checkbox"> Finger drawing</label></div>
      <div><button id="prev" aria-label="Previous page">‹</button>
        <input aria-label="Page number" type="number" min="1"><span id="total"></span>
        <button id="next" aria-label="Next page">›</button></div>
      <div><button id="continuous" aria-pressed="false" title="Toggle continuous scrolling">Continuous</button><button id="spread" aria-pressed="false" title="Show two pages side by side">Two pages</button><button id="less" aria-label="Zoom out">−</button><button id="fit">Fit</button>
        <button id="more" aria-label="Zoom in">+</button></div>
    </div>
    <div class="ink-scroll" tabindex="0" role="region" aria-label="PDF pages. Up and down scroll. Left and right change pages."></div>
    <div role="status">Opening PDF…</div>`;
  const $ = selector => dialog.querySelector(selector);
  const scroll = $(".ink-scroll"), status = $('[role="status"]');
  const input = $("input[type=number]");
  const strokes = [...(resume?.layer?.marks || [])];
  let tool = "pen", scale = 1, page = start, pdf, active, observer;
  let saved = strokes.length, busy = false, pointer, renderedWidth;
  let db, draftKey, saveTimer, restore, journalFailed=false;
  // Account sync never blocks the pen: it uploads a snapshot of the strokes
  // while drawing continues, and finishes in the background after closing.
  let syncing=null, syncCount=0, closed=false, retries=0;
  const say=text=>{ if(dialog.open) status.textContent=text; };
  const positionKey=resume && "learn-position:"+resume.key;
  function position(){
    if(!positionKey||!currentSlot()?.view||restore||!dialog.open)return;
    try{localStorage.setItem(positionKey,JSON.stringify({page,scale,x:scroll.scrollLeft,y:scroll.scrollTop-topOf(currentSlot())}))}catch{}
  }
  function storageError(){
    journalFailed=true;
    status.textContent="Local draft unavailable. Save or download before closing.";
  }
  function checkpoint(){
    clearTimeout(saveTimer);
    if(!resume)return;
    const pending=strokes.slice(saved);
    if(db)try{
      const tx=db.transaction("drafts","readwrite"),store=tx.objectStore("drafts");
      if(pending.length)store.put(pending,draftKey);
      else store.delete(draftKey);
      tx.onabort=storageError;
      tx.oncomplete=()=>{
        journalFailed=false;
        if(!busy&&!syncing&&pending.length&&pending.length===strokes.length-saved)
          say(save?"Saved on this device · Syncs to your account automatically.":"Draft saved on this device.");
      };
    }catch{storageError()}
    else storageError();
    if(save&&pending.length)scheduleSync(3000);
  }
  function scheduleSync(delay){
    clearTimeout(saveTimer);
    if(save&&!closed)saveTimer=setTimeout(syncDraft,delay);
  }
  function reconnect(){
    if(resume?.layer)resume.layer.sync().then(say);
    syncDraft();
  }
  function syncDraft(){
    if(navigator.onLine&&save&&strokes.length>saved&&!(active&&!closed))void sync();
  }
  async function sync(){
    if(syncing)return syncing;
    if(!save||!pdf||strokes.length===saved)return;
    clearTimeout(saveTimer);
    const count=strokes.length, oldKey=draftKey;
    syncCount=count;
    syncing=(async()=>{
      let ok=false;
      try{
        say("Syncing to your account…");
        const message=await save(strokes.slice(saved,count));
        saved=Math.max(saved,count);ok=true;retries=0;
        if(resume){
          // The draft now belongs to the uploaded revision.
          forget(db,oldKey);
          draftKey=["ink-v2",resume.key,String(resume.revision()),pdf.fingerprints[0]];
          if(strokes.length>saved)checkpoint();
        }
        say(strokes.length===saved?(message||"Synced to your account."):"Saved on this device · Syncing newer marks soon.");
      }catch(e){
        say("Saved on this device · Account sync will retry. "+e.message);
      }finally{
        syncing=null;syncCount=0;
        controls();
      }
      if(!closed&&strokes.length>saved){
        if(ok)scheduleSync(3000);
        else if(++retries<=5)scheduleSync(60000*retries);
      }
    })();
    controls();
    return syncing;
  }

  $("strong").textContent = name;
  const hint = save ? "Marks save on this device and sync to your account automatically." : "Download to keep edits. Sign in before editing to save across devices.";
  document.body.append(dialog);
  dialog.showModal();

  function controls() {
    const disabled=busy||!pdf||!slots.length;
    dialog.querySelectorAll("button,input").forEach(b=>b.disabled=disabled);
    $("#close").disabled=busy;
    $("#save").disabled=disabled||!save||saved===strokes.length;
    $("#undo").disabled=disabled||!strokes.slice(Math.max(saved,syncCount)).some(s=>s.page===page);
    $("#prev").disabled=disabled||page===1;
    $("#next").disabled=disabled||page===pdf?.numPages;
    $("#less").disabled=disabled||scale<=ZOOMS[0];
    $("#more").disabled=disabled||scale>=ZOOMS[ZOOMS.length-1];
    $("#continuous").setAttribute("aria-pressed",String(continuous));
    $("#spread").setAttribute("aria-pressed",String(spread));
    if(document.activeElement!==input)input.value=page;
  }
  function draw(ctx,s){
    if(s.outlines){
      ctx.save();
      ctx.setTransform(ctx.canvas.width,0,0,ctx.canvas.height,0,0);
      ctx.fillStyle="rgba("+s.color.join(",")+","+s.opacity+")";
      ctx.beginPath();
      for(const ring of s.outlines){
        ctx.moveTo(ring[0],ring[1]);
        for(let i=2;i<ring.length;i+=2)ctx.lineTo(ring[i],ring[i+1]);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.lineWidth=s.thickness;
    ctx.lineCap=ctx.lineJoin="round";
    ctx.strokeStyle="rgba("+s.color.join(",")+","+s.opacity+")";
    ctx.beginPath();
    const p=s.points;
    ctx.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
    if(p.length===2)ctx.lineTo(p[0]+0.01,p[1]);
    ctx.stroke();
  }
  function paint(slot){
    if(!slot?.view)return;
    const {ctx,ink,view,n}=slot;
    ctx.resetTransform();
    ctx.clearRect(0,0,ink.width,ink.height);
    ctx.setTransform(...view.transform);
    for(const s of strokes)if(s.page===n)draw(ctx,s);
    if(active?.page===n)draw(ctx,active);
  }
  const ratios=new Map(), live=new Set();
  let slots=[],continuous=false,spread=false,frame,epoch=0;
  try{continuous=localStorage.getItem("learn-pdf-view")==="continuous";}catch{}
  // Two pages side by side always scroll continuously.
  try{spread=continuous&&localStorage.getItem("learn-pdf-spread")==="two";}catch{}
  const currentSlot=()=>slots[continuous?page-1:0];
  const stepSize=()=>spread?2:1;
  const topOf=slot=>slot.paper.offsetTop-12;
  function fitLastPage(){
    if(!continuous||!slots.length)return;
    const last=slots[slots.length-1].paper;
    last.style.marginBottom=Math.max(12,scroll.clientHeight-12-parseFloat(last.style.height))+"px";
  }
  function release(slot){
    slot.task?.cancel();
    slot.token=null;
    slot.view=null;
    delete slot.paper.dataset.ready;
    slot.paper.replaceChildren();
    slot.ink=slot.ctx=slot.task=null;
    live.delete(slot);
  }
  function dispose(){
    cancelAnimationFrame(frame);
    for(const slot of live)release(slot);
    slots=[];
    epoch++;
  }
  // Estimate unopened pages. Correct geometry when each page is first seen,
  // compensating above the reading anchor for mixed sizes and rotations.
  async function mount(slot){
    if(live.has(slot))return;
    live.add(slot);
    const token=slot.token={}, generation=epoch;
    const valid=()=>generation===epoch&&slot.token===token&&dialog.open;
    let doc;
    try{
      doc=await pdf.getPage(slot.n);
      if(!valid())return;
      const unit=doc.getViewport({scale:1});
      const ratio=unit.height/unit.width;
      ratios.set(slot.n,ratio);
      const delta=slot.width*ratio-parseFloat(slot.paper.style.height);
      slot.paper.style.height=slot.width*ratio+"px";
      if(slot.n===pdf.numPages)fitLastPage();
      if(slot.n<page&&(!spread||slot.n%2===1))scroll.scrollTop+=delta;
      const density=Math.min(slot.width*devicePixelRatio/unit.width,
        Math.sqrt((continuous?2500000:6000000)/(unit.width*unit.height)),8192/Math.max(unit.width,unit.height));
      const view=doc.getViewport({scale:density});
      const sheet=document.createElement("canvas"),ink=document.createElement("canvas");
      sheet.width=ink.width=Math.ceil(view.width);
      sheet.height=ink.height=Math.ceil(view.height);
      slot.paper.replaceChildren(sheet,ink);
      slot.task=doc.render({canvasContext:sheet.getContext("2d"),viewport:view});
      await slot.task.promise;
      if(!valid())return;
      slot.view=view;
      slot.ink=ink;
      slot.ctx=ink.getContext("2d");
      ink.classList.toggle("move",tool==="move");
      bindInk(slot);
      paint(slot);
      slot.paper.dataset.ready="true";
      if(slot.n===page){
        if(restore){scroll.scrollTo(restore.x||0,topOf(slot)+(restore.y||0));restore=null;}
        position();
      }
      queueFrame();
    }catch(e){
      if(valid()&&e.name!=="RenderingCancelledException")status.textContent="Unable to display page "+slot.n+". "+e.message;
    }finally{doc?.cleanup()}
  }
  function pageAt(y){
    let lo=0,hi=slots.length-1;
    while(lo<hi){
      const mid=(lo+hi+1)>>1;
      if(topOf(slots[mid])<=y)lo=mid;else hi=mid-1;
    }
    // Pages side by side share a row; report its left page.
    while(lo>0&&topOf(slots[lo-1])===topOf(slots[lo]))lo--;
    return lo;
  }
  function updateWindow(){
    if(!slots.length||!dialog.open||active)return;
    const y=scroll.scrollTop,h=scroll.clientHeight;
    if(continuous&&!restore){
      const index=pageAt(y+Math.min(96,h/4));
      if(page!==index+1){page=index+1;controls();}
    }
    const first=pageAt(y-h*0.5),last=pageAt(y+1.5*h);
    const needed=new Set([currentSlot(),...slots.slice(first,last+1)]);
    for(const slot of live)if(!needed.has(slot))release(slot);
    for(const slot of needed)void mount(slot);
    position();
  }
  function queueFrame(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(updateWindow);
  }
  function render(){
    if(!pdf||!dialog.open||active||busy)return;
    dispose();
    renderedWidth=scroll.clientWidth;
    const width=(spread?Math.max(1,(renderedWidth-48)/2):Math.max(1,renderedWidth-24))*scale;
    scroll.classList.toggle("continuous",continuous);
    scroll.classList.toggle("spread",spread);
    const fragment=document.createDocumentFragment();
    for(let i=0;i<(continuous?pdf.numPages:1);i++){
      const n=continuous?i+1:page;
      const paper=document.createElement("div");
      paper.className="ink-paper";
      paper.dataset.page=n;
      paper.setAttribute("aria-label","Page "+n);
      paper.style.width=width+"px";
      // Below 100%, a single page is centred.
      if(!spread&&scale<1)paper.style.marginInline=Math.max(12,(renderedWidth-width)/2)+"px";
      paper.style.height=width*(ratios.get(n)||ratios.get(page)||1.414)+"px";
      slots.push({n,width,paper});
      fragment.append(paper);
    }
    scroll.replaceChildren(fragment);
    fitLastPage();
    scroll.scrollTo(0,topOf(currentSlot()));
    controls();
    updateWindow();
  }
  function navigate(n){
    if(active||busy||!pdf)return;
    page=Math.max(1,Math.min(pdf.numPages,Math.round(n)||page||1));
    input.value=page;
    if(continuous&&slots.length){
      restore=null;
      scroll.scrollTo(0,topOf(currentSlot()));
      controls();
      updateWindow();
    }else render();
  }
  function relayout(nextScale,nextMode){
    if(active||busy||!slots.length)return;
    const slot=currentSlot();
    const factor=(spread?Math.max(1,(scroll.clientWidth-48)/2):Math.max(1,scroll.clientWidth-24))*nextScale/slot.width;
    restore={x:scroll.scrollLeft*factor,y:(scroll.scrollTop-topOf(slot))*factor};
    scale=nextScale;continuous=nextMode;
    render();
  }
  $("#continuous").onclick=()=>{
    if(continuous)spread=false;
    relayout(scale,!continuous);
    try{localStorage.setItem("learn-pdf-view",continuous?"continuous":"single");localStorage.setItem("learn-pdf-spread",spread?"two":"one");}catch{}
  };
  $("#spread").onclick=()=>{
    spread=!spread;
    relayout(scale,spread||continuous);
    try{localStorage.setItem("learn-pdf-view",continuous?"continuous":"single");localStorage.setItem("learn-pdf-spread",spread?"two":"one");}catch{}
  };
  $("#prev").title="Previous page (← or Page Up)";
  $("#next").title="Next page (→ or Page Down)";
  $("#prev").onclick=()=>navigate(page-stepSize());
  $("#next").onclick=()=>navigate(page+stepSize());
  input.onchange=()=>navigate(input.valueAsNumber);
  input.onkeydown=e=>{if(e.key==="Enter"){input.blur();scroll.focus({preventScroll:true})}};
  // Zoom steps go below the fitted width as well as above it.
  $("#less").onclick=()=>relayout(ZOOMS.filter(z=>z<scale-0.001).pop()??scale,continuous);
  $("#more").onclick=()=>relayout(ZOOMS.find(z=>z>scale+0.001)??scale,continuous);
  $("#fit").onclick=()=>relayout(1,continuous);
  function keys(e){
    if(!dialog.open||!slots.length||active||busy||e.defaultPrevented||
      e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||
      e.target.closest?.("input,select,textarea,[contenteditable]"))return;
    const direction={ArrowDown:1,ArrowUp:-1,ArrowRight:1,ArrowLeft:-1,PageDown:1,PageUp:-1}[e.key];
    if(!direction)return;
    e.preventDefault();
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      const edge=direction>0?scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-1:scroll.scrollTop<=1;
      if(!continuous&&edge&&page+direction>=1&&page+direction<=pdf.numPages){
        navigate(page+direction);
        if(direction<0)scroll.scrollTop=scroll.scrollHeight;
      }else scroll.scrollBy(0,direction*72);
    }else if(page+direction>=1&&page+direction<=pdf.numPages)navigate(page+direction*stepSize());
  }
  window.addEventListener("keydown",keys);
  scroll.addEventListener("scroll",queueFrame,{passive:true});
  dialog.querySelectorAll("[data-tool]").forEach(button=>button.onclick=()=>{
    tool=button.dataset.tool;
    dialog.querySelectorAll("[data-tool]").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
    for(const slot of live)slot.ink?.classList.toggle("move",tool==="move");
  });
  function bindInk(slot){
    const {ink,view,ctx}=slot;
    function append(e){
      const rect=ink.getBoundingClientRect();
      const events=e.getCoalescedEvents?.();
      for(const event of events?.length?events:[e]){
        const x=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
        const y=Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height));
        active.points.push(x,y);
        active.samples.push(Math.max(0,event.timeStamp-active.start),event.pressure,
          event.altitudeAngle==null?-1:Math.PI/2-event.altitudeAngle,event.azimuthAngle??-1);
      }
    }
    ink.onpointerdown=e=>{
      if(busy||active||e.button!==0||tool==="move"||
        (e.pointerType==="touch"&&!$("input[type=checkbox]").checked))return;
      ink.setPointerCapture(pointer=e.pointerId);
      page=slot.n;
      const marker=tool==="highlight";
      active={page,points:[],inkId:crypto.randomUUID(),created:Date.now(),samples:[],
        start:e.timeStamp,tool:e.pointerType,brush:marker?"highlight":"pen",
        width:(marker?14:1.8)*view.scale/view.width,opacity:marker?0.36:1,
        color:marker?[255,203,0]:$("input[type=color]").value.slice(1).match(/../g).map(v=>parseInt(v,16))};
      append(e);preview();
    };
    function preview(){
      active.outlines=outline(active,ink.height/ink.width);
      paint(slot);
    }
    ink.onpointermove=e=>{
      if(!active||e.pointerId!==pointer)return;
      append(e);
      preview();
    };
    ink.onpointerup=ink.onlostpointercapture=e=>{
      if(!active||pointer!==e.pointerId)return;
      if(e.type==="pointerup")append(e);
      delete active.start;
      preview();
      strokes.push(active);active=null;
      status.textContent="Unsaved marks · "+hint;
      checkpoint();controls();
      if(scroll.clientWidth!==renderedWidth)relayout(scale,continuous);
    };
  }
  $("#undo").onclick=()=>{
    for(let i=strokes.length-1;i>=Math.max(saved,syncCount);i--){
      if(strokes[i].page===page){strokes.splice(i,1);break;}
    }
    paint(currentSlot());controls();
    if(strokes.length===saved)status.textContent=hint;
    checkpoint();
  };
  async function write(download) {
    if (!download) return sync();
    if (busy || active) return;
    if (syncing) await syncing;
    busy = true;
    controls();
    status.textContent = download ? "Preparing download…" : "Saving PDF to your account…";
    try {
      const file=await writeTabletInk(lib,blob,strokes,name);
      if (download) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        status.textContent = "Download started. " + hint;
      }
    } catch (e) {
      status.textContent = "Couldn’t download. " + e.message;
    } finally {
      busy = false;
      controls();
      if (renderedWidth !== scroll.clientWidth) relayout(scale,continuous);
    }
  }
  $("#save").onclick = () => write(false);
  $("#download").onclick = () => write(true);
  function warn(e) {
    // Marks in the local draft survive the tab closing and sync on reopen.
    if (strokes.length !== saved && (journalFailed || !db || !resume)) { e.preventDefault(); e.returnValue = ""; }
  }
  function close() {
    if(busy||active)return;
    const durable=db&&!journalFailed;
    // With an account and a durable draft, closing never waits for the upload.
    if(strokes.length!==saved && !(save&&durable) && !confirm(durable
      ?"Close with a local draft? Reopen this PDF to finish saving."
      :"Close without saving these marks to your account?"))return;
    position();
    clearTimeout(saveTimer);
    closed=true;
    window.removeEventListener("beforeunload", warn);
    document.removeEventListener("visibilitychange", hidden);
    observer?.disconnect();
    window.removeEventListener("keydown",keys);
    dispose();
    dialog.close();
    dialog.remove();
    const finish=()=>{ window.removeEventListener("online",reconnect); db?.close(); pdf?.destroy(); };
    if(save&&pdf&&(syncing||strokes.length>saved)){
      const key=resume?.key;
      const done=(syncing||Promise.resolve()).then(()=>strokes.length>saved&&navigator.onLine?sync():null)
        .catch(()=>{}).finally(()=>{ finish(); if(key&&background.get(key)===done)background.delete(key); });
      if(key)background.set(key,done);
    } else finish();
  }
  // Leaving the tab syncs right away instead of waiting for the idle delay.
  function hidden(){ if(document.visibilityState==="hidden")syncDraft(); }
  document.addEventListener("visibilitychange", hidden);
  $("#close").onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  window.addEventListener("beforeunload", warn);
  controls();
  try {
    pdf = await lib.getDocument({data: new Uint8Array(await blob.arrayBuffer())}).promise;
    if (!dialog.open) return pdf.destroy();
    const permissions = await pdf.getPermissions();
    if (permissions && !permissions.includes(lib.PermissionFlag.MODIFY_ANNOTATIONS))
      throw new Error("This document restricts annotations.");
    input.max = pdf.numPages;
    $("#total").textContent = " / " + pdf.numPages;
    status.textContent = resume?.layer?.message || hint;
    if(resume){
      if(!start)try{
        restore=JSON.parse(localStorage.getItem(positionKey));
        if(restore)scale=Math.max(ZOOMS[0],Math.min(ZOOMS[ZOOMS.length-1],Number(restore.scale)||1));
      }catch{}
      draftKey=["ink-v2",resume.key,String(resume.revision()),pdf.fingerprints[0]];
      window.addEventListener("online",reconnect);
    }
    navigate(restore?.page||start||1);
    if(resume)try{
      db=await inkStore();
      if(!dialog.open){db.close();return;}
      const draft=await new Promise((resolve,reject)=>{
        const request=db.transaction("drafts").objectStore("drafts").get(draftKey);
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      if(dialog.open && draft?.length){
        const existing=new Set(strokes.map(m=>m.inkId));
        strokes.push(...draft.filter(m=>m.inkId&&!existing.has(m.inkId)));
        for(const slot of live)paint(slot);
        status.textContent=save?"Recovered local marks · Syncing to your account.":"Recovered local marks · Save PDF or download to keep a copy.";
        controls();
        scheduleSync(1500);
      }
    }catch{storageError()}
    observer = new ResizeObserver(() => {
      if(renderedWidth!==scroll.clientWidth)relayout(scale,continuous);
      else {fitLastPage();queueFrame();}
    });
    observer.observe(scroll);
  } catch (e) { close(); throw e; }
}

// Convert native page-relative ink into the same vector format as the web reader.
export async function writeTabletInk(lib, blob, marks, name, deleted=[]) {
  if (!marks.length && !deleted.length) return new File([blob], name, {type:"application/pdf"});
  const pdf = await lib.getDocument({data: new Uint8Array(await blob.arrayBuffer())}).promise;
  try {
    const permissions = await pdf.getPermissions();
    if (permissions && !permissions.includes(lib.PermissionFlag.MODIFY_ANNOTATIONS))
      throw new Error("This document restricts annotations.");
    if(!deleted.length && marks.every(m=>m.outlines?.length))return await exportLayer(pdf,blob,marks,name);
    const views = new Map();
    for (const [i, mark] of deleted.entries()) {
      if(!/^\d+R\d*$/.test(mark.id))throw new Error("Cannot erase a non-linked annotation");
      pdf.annotationStorage.setValue("pdfjs_internal_editor_deleted_"+i,{id:mark.id,deleted:true,pageIndex:mark.page-1,popupRef:mark.popupRef||""});
    }
    for (const [i, mark] of marks.entries()) {
      if (!views.has(mark.page)) {
        const page = await pdf.getPage(mark.page);
        views.set(mark.page, page.getViewport({scale:1}));
      }
      const view = views.get(mark.page);
      const points = [];
      for (let j = 0; j < mark.points.length; j += 2)
        points.push(...view.convertToPdfPoint(mark.points[j]*view.width, mark.points[j+1]*view.height));
      if (points.length === 2) points.push(points[0]+0.01, points[1]);
      const record = inkRecord(lib, {...mark, points, thickness:mark.width*view.width});
      pdf.annotationStorage.setValue("pdfjs_internal_editor_"+i, record);
    }
    return new File([await pdf.saveDocument()], name, {type:"application/pdf"});
  } finally { await pdf.destroy(); }
}

// Export a standard Ink annotation with a custom appearance. InkList keeps
// the centerline editable, while AP/N paints the exact pressure silhouette.
async function exportLayer(pdf,blob,marks,name){
  const {PDFDocument}=await import("./vendor/pdf-lib.mjs");
  const output=await PDFDocument.load(await blob.arrayBuffer(),{updateMetadata:false});
  const context=output.context;
  const views=new Map();
  for(const mark of marks){
    if(!views.has(mark.page))views.set(mark.page,(await pdf.getPage(mark.page)).getViewport({scale:1}));
    const view=views.get(mark.page);
    const convert=(p,i)=>view.convertToPdfPoint(p[i]*view.width,p[i+1]*view.height);
    const line=[];
    for(let i=0;i<mark.points.length;i+=2)line.push(...convert(mark.points,i));
    if(line.length===2)line.push(line[0]+0.01,line[1]);
    const color=mark.color.map(channel=>channel/255);
    let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity;
    const commands=["/Alpha gs",color.map(n=>n.toFixed(6)).join(" ")+" rg"];
    for(const ring of mark.outlines){
      for(let i=0;i<ring.length;i+=2){
        const [x,y]=convert(ring,i);
        left=Math.min(left,x);bottom=Math.min(bottom,y);
        right=Math.max(right,x);top=Math.max(top,y);
        commands.push(x.toFixed(5)+" "+y.toFixed(5)+(i===0?" m":" l"));
      }
      commands.push("h");
    }
    commands.push("f");
    const rect=[left,bottom,right,top];
    const appearance=context.flateStream(commands.join("\n"),{
      Type:"XObject",Subtype:"Form",BBox:rect,
      Resources:{ExtGState:{Alpha:{Type:"ExtGState",ca:mark.opacity}}}
    });
    const annotation=context.obj({
      Type:"Annot",Subtype:"Ink",Rect:rect,InkList:[line],C:color,CA:mark.opacity,F:4,
      BS:{W:mark.width*view.width/view.scale},AP:{N:context.register(appearance)}
    });
    output.getPage(mark.page-1).node.addAnnot(context.register(annotation));
  }
  return new File([await output.save()],name,{type:"application/pdf"});
}
