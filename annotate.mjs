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
export async function openReader(lib, blob, start, name, save, resume) {
  const dialog = document.createElement("dialog");
  dialog.className = "ink-reader";
  dialog.setAttribute("aria-label", "Annotate PDF");
  dialog.innerHTML = `
    <header><strong></strong><button id="download">Download</button>
      <button id="save">Save PDF</button><button id="close" aria-label="Close PDF editor">✕</button></header>
    <div class="ink-tools">
      <div><button data-tool="pen" aria-pressed="true">Pen</button>
        <input type="color" aria-label="Pen color" value="#214bcb">
        <button data-tool="highlight" aria-pressed="false">Highlight</button>
        <button data-tool="move" aria-pressed="false">Move</button></div>
      <div><button id="undo">Undo</button><label><input type="checkbox"> Finger drawing</label></div>
      <div><button id="prev" aria-label="Previous page">‹</button>
        <input aria-label="Page number" type="number" min="1"><span id="total"></span>
        <button id="next" aria-label="Next page">›</button></div>
      <div><button id="less" aria-label="Zoom out">−</button><button id="fit">Fit</button>
        <button id="more" aria-label="Zoom in">+</button></div>
    </div>
    <div class="ink-scroll"><div class="ink-paper"><canvas></canvas><canvas></canvas></div></div>
    <div role="status">Opening PDF…</div>`;
  const $ = selector => dialog.querySelector(selector);
  const scroll = $(".ink-scroll"), paper = $(".ink-paper"), status = $('[role="status"]');
  const [sheet, ink] = dialog.querySelectorAll("canvas");
  const ctx = ink.getContext("2d"), input = $("input[type=number]");
  const strokes = [];
  let tool = "pen", scale = 1, page = start, viewport, pdf, active, rendering, observer;
  let saved = 0, busy = false, pointer, renderedWidth;
  let db, draftKey, saveTimer, restore, journalFailed=false;
  const positionKey=resume && "learn-position:"+resume.key;
  function position(){
    if(!positionKey||!viewport||!dialog.open)return;
    try{localStorage.setItem(positionKey,JSON.stringify({page,scale,x:scroll.scrollLeft,y:scroll.scrollTop}))}catch{}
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
        if(!busy&&pending.length&&pending.length===strokes.length-saved)
          status.textContent="Draft saved on this device.";
      };
    }catch{storageError()}
    else storageError();
    if(save&&pending.length)saveTimer=setTimeout(syncDraft,5000);
  }
  function syncDraft(){
    if(dialog.open&&navigator.onLine&&save&&strokes.length>saved&&!active&&!busy)void write(false);
  }
  scroll.addEventListener("scroll",position,{passive:true});
  $("strong").textContent = name;
  const hint = save ? "Save PDF updates this book in your account." : "Download to keep edits. Sign in before editing to save across devices.";
  document.body.append(dialog);
  dialog.showModal();

  function controls() {
    const disabled = busy || !viewport;
    dialog.querySelectorAll("button,input").forEach(b => b.disabled = disabled);
    $("#close").disabled = busy;
    $("#save").disabled = disabled || !save || saved === strokes.length;
    $("#undo").disabled = disabled || !strokes.slice(saved).some(s => s.page === page);
    $("#prev").disabled = disabled || page === 1;
    $("#next").disabled = disabled || page === pdf?.numPages;
    $("#less").disabled = disabled || scale <= 1;
    $("#more").disabled = disabled || scale >= 3;
  }
  function draw(s) {
    ctx.lineWidth = s.thickness;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(" + s.color.join(",") + "," + s.opacity + ")";
    ctx.beginPath();
    const p = s.points;
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i+1]);
    if (p.length === 2) ctx.lineTo(p[0]+0.01, p[1]);
    ctx.stroke();
  }
  function paint() {
    ctx.resetTransform();
    ctx.clearRect(0, 0, ink.width, ink.height);
    ctx.setTransform(...viewport.transform);
    for (const s of strokes) if (s.page === page) draw(s);
    if (active) draw(active);
  }
  async function render() {
    if (!pdf || !dialog.open || active || busy) return;
    rendering?.cancel();
    const target = page, width = scroll.clientWidth;
    renderedWidth = width;
    viewport = null;
    input.value = target;
    controls();
    try {
      const docPage = await pdf.getPage(target);
      if (!dialog.open || target !== page || width !== renderedWidth) return;
      const unit = docPage.getViewport({scale: 1});
      const cssWidth = Math.max(1, width - 24) * scale;
      const density = Math.min(cssWidth * devicePixelRatio / unit.width,
        Math.sqrt(6000000 / (unit.width * unit.height)), 8192 / Math.max(unit.width, unit.height));
      const view = docPage.getViewport({scale: density});
      paper.style.width = cssWidth + "px";
      sheet.width = ink.width = Math.ceil(view.width);
      sheet.height = ink.height = Math.ceil(view.height);
      rendering = docPage.render({canvasContext: sheet.getContext("2d"), viewport: view});
      await rendering.promise;
      viewport = view;
      if(restore){scroll.scrollTo(restore.x||0,restore.y||0);restore=null;}
      position();
      paint();
      controls();
      docPage.cleanup();
    } catch (e) {
      if (e.name !== "RenderingCancelledException") status.textContent = "Unable to display page. " + e.message;
    }
  }
  function navigate(n) {
    if (active || busy) return;
    page = Math.max(1, Math.min(pdf.numPages, Math.round(n) || page));
    scroll.scrollTo(0, 0);
    render();
  }
  $("#prev").onclick = () => navigate(page - 1);
  $("#next").onclick = () => navigate(page + 1);
  input.onchange = () => navigate(input.valueAsNumber);
  input.onkeydown = e => { if (e.key === "Enter") input.blur(); };
  $("#less").onclick = () => { scale -= 0.5; render(); };
  $("#more").onclick = () => { scale += 0.5; render(); };
  $("#fit").onclick = () => { scale = 1; render(); };
  dialog.querySelectorAll("[data-tool]").forEach(button => button.onclick = () => {
    tool = button.dataset.tool;
    dialog.querySelectorAll("[data-tool]").forEach(b => b.setAttribute("aria-pressed", b === button));
    ink.classList.toggle("move", tool === "move");
  });
  function append(e) {
    const rect = ink.getBoundingClientRect();
    const events = e.getCoalescedEvents?.();
    for (const event of events?.length ? events : [e]) {
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      active.points.push(...viewport.convertToPdfPoint(x * ink.width, y * ink.height));
    }
  }
  ink.onpointerdown = e => {
    if (!viewport || busy || active || e.button !== 0 || tool === "move" ||
        (e.pointerType === "touch" && !$("input[type=checkbox]").checked)) return;
    ink.setPointerCapture(pointer = e.pointerId);
    const marker = tool === "highlight";
    active = {page, points: [], thickness: marker ? 14 : 1.8, opacity: marker ? 0.36 : 1,
      color: marker ? [255, 203, 0] : $("input[type=color]").value.slice(1).match(/../g).map(v => parseInt(v, 16))};
    append(e);
    draw(active);
  };
  ink.onpointermove = e => {
    if (!active || e.pointerId !== pointer) return;
    const from = active.points.length - 2;
    append(e);
    if (active.opacity === 1) draw({...active, points: active.points.slice(from)});
    else paint();
  };
  ink.onpointerup = ink.onlostpointercapture = e => {
    if (!active || pointer !== e.pointerId) return;
    if (e.type === "pointerup") append(e);
    const p = active.points;
    if (p.length === 2 || (p.length === 4 && p[0] === p[2] && p[1] === p[3]))
      p.push(p[0]+0.01, p[1]);
    strokes.push(active);
    active = null;
    status.textContent = "Unsaved marks · " + hint;
    checkpoint();
    controls();
    if (scroll.clientWidth !== renderedWidth) render();
  };
  $("#undo").onclick = () => {
    for (let i = strokes.length - 1; i >= saved; i--) {
      if (strokes[i].page === page) { strokes.splice(i, 1); break; }
    }
    paint();
    controls();
    if (strokes.length === saved) status.textContent = hint;
    checkpoint();
  };
  async function write(download) {
    if (busy || active) return;
    busy = true;
    controls();
    status.textContent = download ? "Preparing download…" : "Saving PDF to your account…";
    const keys = [];
    try {
      // Always write against the initial document. Repeated saves include
      // exactly one copy of each stroke from this editing session.
      strokes.forEach((s, i) => {
        const key = "pdfjs_internal_editor_" + i;
        keys.push(key);
        pdf.annotationStorage.setValue(key, inkRecord(lib, s));
      });
      const data = strokes.length ? await pdf.saveDocument() : blob;
      const file = new File([data], name, {type: "application/pdf"});
      if (download) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        status.textContent = "Download started. " + hint;
      } else {
        status.textContent = await save(file, page) || "Saved to your account.";
        saved = strokes.length;
        checkpoint();
        if(resume) draftKey=[resume.key,String(resume.revision()),pdf.fingerprints[0]];
      }
    } catch (e) {
      status.textContent = "Couldn’t " + (download ? "download" : "save") + ". " + e.message;
    } finally {
      keys.forEach(k => pdf.annotationStorage.remove(k));
      busy = false;
      controls();
      if (renderedWidth !== scroll.clientWidth) render();
    }
  }
  $("#save").onclick = () => write(false);
  $("#download").onclick = () => write(true);
  function warn(e) {
    if (strokes.length !== saved || busy) { e.preventDefault(); e.returnValue = ""; }
  }
  function close() {
    if(busy||active)return;
    if(strokes.length!==saved && !confirm(db&&!journalFailed
      ?"Close with a local draft? Reopen this PDF to finish saving."
      :"Close without saving these marks to your account?"))return;
    position();
    clearTimeout(saveTimer);
    window.removeEventListener("online",syncDraft);
    db?.close();
    window.removeEventListener("beforeunload", warn);
    observer?.disconnect();
    rendering?.cancel();
    dialog.close();
    dialog.remove();
    pdf?.destroy();
  }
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
    status.textContent = hint;
    if(resume){
      if(!start)try{
        restore=JSON.parse(localStorage.getItem(positionKey));
        if(restore)scale=Math.max(1,Math.min(3,Number(restore.scale)||1));
      }catch{}
      draftKey=[resume.key,String(resume.revision()),pdf.fingerprints[0]];
      window.addEventListener("online",syncDraft);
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
        strokes.unshift(...draft);
        if(viewport)paint();
        status.textContent="Recovered local marks · Save PDF or download to keep a copy.";
        controls();
      }
    }catch{storageError()}
    observer = new ResizeObserver(() => { if (renderedWidth !== scroll.clientWidth) render(); });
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
