import { extendOutline, drawMark, inkContext } from "./ink-layer.mjs?v=2";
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

// Page caches are intentionally bounded. The shared layer owns the durable
// (compressed) cache and outbox; nothing here may require a network read in
// order to show the PDF or write a stroke.
const PAGE_CACHE_LIMIT=8, UNDO_LIMIT=256;
const orderMarks=(a,b)=>a.created-b.created||a.inkId.localeCompare(b.inkId);
// Eraser hit testing is scoped to the current page and exact stored outline.
// Bounds are calculated at most once per mark; only nearby candidates need
// polygon checks. The swept pen segment catches fast gestures between samples.
const markBounds=new WeakMap();
function bounds(mark){
  let b=markBounds.get(mark);
  if(b)return b;
  b=[Infinity,Infinity,-Infinity,-Infinity];
  for(const ring of mark.outlines)for(let i=0;i<ring.length;i+=2){
    b[0]=Math.min(b[0],ring[i]);b[1]=Math.min(b[1],ring[i+1]);
    b[2]=Math.max(b[2],ring[i]);b[3]=Math.max(b[3],ring[i+1]);
  }
  markBounds.set(mark,b);return b;
}
function distanceSq(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay;
  const t=dx||dy?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy))):0;
  return (px-ax-t*dx)**2+(py-ay-t*dy)**2;
}
function crosses(ax,ay,bx,by,cx,cy,dx,dy){
  if(Math.max(ax,bx)<Math.min(cx,dx)||Math.max(cx,dx)<Math.min(ax,bx)||
     Math.max(ay,by)<Math.min(cy,dy)||Math.max(cy,dy)<Math.min(ay,by))return false;
  const cross=(a,b,c,d,e,f)=>(c-a)*(f-b)-(d-b)*(e-a);
  return cross(ax,ay,bx,by,cx,cy)*cross(ax,ay,bx,by,dx,dy)<=0&&
    cross(cx,cy,dx,dy,ax,ay)*cross(cx,cy,dx,dy,bx,by)<=0;
}
function erasedBy(mark,a,b,w,h,r=8){
  const box=bounds(mark),ax=a[0],ay=a[1],bx=b[0],by=b[1];
  if(box[0]*w>Math.max(ax,bx)+r||box[2]*w<Math.min(ax,bx)-r||
     box[1]*h>Math.max(ay,by)+r||box[3]*h<Math.min(ay,by)-r)return false;
  const rr=r*r;
  for(const ring of mark.outlines){
    let inside=false;
    for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
      const cx=ring[j]*w,cy=ring[j+1]*h,dx=ring[i]*w,dy=ring[i+1]*h;
      if((cy>by)!==(dy>by)&&bx<(dx-cx)*(by-cy)/(dy-cy)+cx)inside=!inside;
      if(crosses(ax,ay,bx,by,cx,cy,dx,dy)||
        Math.min(distanceSq(ax,ay,cx,cy,dx,dy),distanceSq(bx,by,cx,cy,dx,dy),
          distanceSq(cx,cy,ax,ay,bx,by),distanceSq(dx,dy,ax,ay,bx,by))<=rr)return true;
    }
    if(inside)return true;
  }
  return false;
}

// Export choices are explicit, page numbers are one-based, and there is no
// silent truncation. A selected output is a new PDF, not the complete original.
export function parsePdfPages(total,value){
  if(!Number.isSafeInteger(total)||total<1)throw Error("PDF page count unavailable");
  if(value==null||value==="all")return null;
  const parts=Array.isArray(value)?value:String(value).trim().split(",");
  if(!parts.length)throw Error("Enter a page or page range.");
  const result=new Set();
  for(const part of parts){
    const match=String(part).trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if(!match)throw Error("Use pages such as 1, 3-5.");
    const first=Number(match[1]),last=Number(match[2]||match[1]);
    if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<1||last<first||last>total)throw Error("Page range must be within 1–"+total+".");
    for(let page=first;page<=last;page++)result.add(page);
  }
  return [...result].sort((a,b)=>a-b);
}
export function choosePdfExport(host,total,current){
  if(host.querySelector(".ink-export-options"))return Promise.resolve(null);
  return new Promise(resolve=>{
    const panel=document.createElement("section");panel.className="ink-export-options";panel.setAttribute("aria-label","PDF export options");
    panel.style.cssText="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px;background:var(--surface,Canvas);color:var(--text,CanvasText);border-bottom:1px solid currentColor";
    const label=document.createElement("label"),select=document.createElement("select");label.textContent="Pages ";
    for(const [value,title] of [["all","Whole PDF"],["current","Current page ("+current+")"],["range","Selected pages"]]){const option=document.createElement("option");option.value=value;option.textContent=title;select.append(option);}
    label.append(select);panel.append(label);
    const range=document.createElement("input");range.type="text";range.setAttribute("aria-label","Page range");range.placeholder="e.g. 1, 3-5";range.hidden=true;range.size=14;panel.append(range);
    const error=document.createElement("span");error.setAttribute("role","status");panel.append(error);
    let done=false;
    const finish=value=>{if(done)return;done=true;host.removeEventListener("close",cancel);panel.remove();resolve(value);};
    const cancel=()=>finish(null);
    host.addEventListener("close",cancel,{once:true});
    panel.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();cancel();}});
    select.onchange=()=>{range.hidden=select.value!=="range";error.textContent="";if(!range.hidden)range.focus();};
    for(const [mode,title] of [["save","Save PDF"],["share","Share PDF"],["cancel","Cancel"]]){
      const button=document.createElement("button");button.type="button";button.textContent=title;
      button.onclick=()=>{if(mode==="cancel"){cancel();return;}try{
        const pages=parsePdfPages(total,select.value==="all"?null:select.value==="current"?[current]:range.value);
        finish({mode,pages});
      }catch(e){error.textContent=e.message;}};
      panel.append(button);
    }
    host.querySelector("header")?.after(panel);select.focus();
  });
}
export async function selectPdfPages(file,selection){
  if(!selection)return file;
  const {PDFDocument,PDFName,PDFArray,PDFDict}=await import("./vendor/pdf-lib.mjs");
  const source=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});
  const pages=parsePdfPages(source.getPageCount(),selection);
  // Remove actions and link destinations before copyPages: otherwise a link
  // can keep an unselected page object reachable in the selected export.
  for(const n of pages){
    const node=source.getPage(n-1).node;
    node.delete(PDFName.of("AA"));
    const annots=node.lookupMaybe(PDFName.of("Annots"),PDFArray);
    if(!annots)continue;
    for(let i=annots.size()-1;i>=0;i--){
      const item=annots.lookupMaybe(i,PDFDict);
      if(!item)continue;
      if(item.get(PDFName.of("Subtype"))?.toString()==="/FileAttachment"){annots.remove(i);continue;}
      item.delete(PDFName.of("Dest"));item.delete(PDFName.of("A"));item.delete(PDFName.of("AA"));item.delete(PDFName.of("P"));
    }
  }
  const output=await PDFDocument.create();
  for(const page of await output.copyPages(source,pages.map(n=>n-1)))output.addPage(page);
  const name=(file.name||"Annotated PDF.pdf").replace(/\.pdf$/i,"")+"-selected-pages.pdf";
  return new File([await output.save()],name,{type:"application/pdf"});
}
export async function preparePdfExport(lib,blob,marks,name,selection){
  if(!selection)return writeTabletInk(lib,blob,marks,name);
  // Check the ORIGINAL permissions before copying to a new container;
  // the new PDF must never be a route around extraction/annotation restrictions.
  const original=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;
  let ordered;
  try{
    ordered=parsePdfPages(original.numPages,selection);
    const permissions=await original.getPermissions();
    if(permissions&&(!permissions.includes(lib.PermissionFlag.COPY)||!permissions.includes(lib.PermissionFlag.ASSEMBLE)||marks.length&&!permissions.includes(lib.PermissionFlag.MODIFY_ANNOTATIONS)))throw Error("This PDF restricts selected-page extraction or annotations.");
  }finally{await original.destroy();}
  const selected=await selectPdfPages(new File([blob],name,{type:"application/pdf"}),ordered);
  const remap=new Map(ordered.map((page,i)=>[page,i+1]));
  const subset=marks.filter(mark=>remap.has(mark.page)).map(mark=>({...mark,page:remap.get(mark.page)}));
  return writeTabletInk(lib,selected,subset,selected.name);
}
export async function deliverPdfExport(file,mode,{signal=new AbortController().signal,authorize=async()=>true}={}){
  const check=async()=>{if(signal.aborted||await authorize()===false||signal.aborted)throw new DOMException('Export access changed.','AbortError');return true;};await check();
  if(window.tabletExportFile)return window.tabletExportFile(file,{share:mode==="share",signal,authorize:check});
  if(mode==="share"&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title:file.name});return {presented:true};}
    catch(error){if(error.name==="AbortError")return {cancelled:true};}
  }
  await check();const link=document.createElement("a");const url=URL.createObjectURL(file);link.href=url;link.download=file.name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  // On Learn iOS the trusted WKDownload delegate presents the native activity
  // sheet, including Save to Files. Browsers without Web Share save a file.
  return /SoMLearnIOS/.test(navigator.userAgent)?{presented:true}:{downloaded:true,shareFallback:mode==="share"};
}
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.5, 2, 2.5, 3];
// Compact reader chrome, shared by the web and Android readers: icon buttons
// that keep their names, and a status that never takes page space. It floats
// over the page only while something slow is running or needs attention.
const ICONS={pen:"m4 20 1.2-4.6L16.6 4a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8.6 18.8zM14.5 6.1l3.4 3.4",highlight:"m9 14 8.4-9.6 3.2 3.2L11 16zM9 14l-2.4 3.4H10L11 16M4 21h16",erase:"m8.4 19-4.6-4.6a1.6 1.6 0 0 1 0-2.3l8.3-8.3a1.6 1.6 0 0 1 2.3 0l5 5a1.6 1.6 0 0 1 0 2.3L11.6 19zM8.5 7.8l7.2 7.2M8 19h12",move:"M12 3v18M3 12h18M12 3 9.6 5.4M12 3l2.4 2.4M12 21l-2.4-2.4M12 21l2.4-2.4M3 12l2.4-2.4M3 12l2.4 2.4M21 12l-2.4-2.4M21 12l-2.4 2.4",undo:"M9 6 4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3",redo:"m15 6 4.5 4.5L15 15M19 10.5h-9a5 5 0 0 0 0 10h3",finger:"M9 11.5V5a1.6 1.6 0 0 1 3.2 0v5.5M12.2 10.6a1.6 1.6 0 0 1 3.2.3M15.4 11.5a1.6 1.6 0 0 1 3.1.6v3.2c0 3.2-2.2 5.7-5.4 5.7-2.5 0-3.8-1-5-3l-2.4-3.9a1.5 1.5 0 0 1 2.4-1.8L9 14",lock:"M8 10V7a4 4 0 0 1 8 0v3M6 10h12v10H6zM12 14v2M3 13l-2 2 2 2m18-4 2 2-2 2",continuous:"M6 3v5h12V3M6 21v-5h12v5M3 12h18",spread:"M12 5v15M3.5 5H12v15H3.5zM12 5h8.5v15H12",fit:"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",less:"M5 12h14",more:"M12 5v14M5 12h14",prev:"m14.5 5-7 7 7 7",next:"m9.5 5 7 7-7 7",download:"M12 15V4M8 7.5 12 3.6l4 3.9M5 13v6.5h14V13",save:"M7 18.5a4 4 0 0 1-.6-7.9 5.8 5.8 0 0 1 11.2-.6 4.3 4.3 0 0 1-.4 8.5M12 21v-8M9 15.6l3-3 3 3",close:"m6 6 12 12M18 6 6 18",list:"M9 6h11M9 12h11M9 18h11M4.5 6h.1M4.5 12h.1M4.5 18h.1"};
export const readerIcon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+ICONS[name]+'"/></svg>';
export function compactReader(dialog){
  const names={"#download":"download","#save":"save","#close":"close","#undo":"undo","#redo":"redo","#continuous":"continuous","#lock-x":"lock","#spread":"spread","#less":"less","#more":"more","#fit":"fit","#prev":"prev","#next":"next","#list":"list"};
  for(const tool of ["pen","highlight","erase","move"])for(const kind of ["tool","mode"])names[`[data-${kind}=${tool}]`]=tool;
  for(const [selector,name] of Object.entries(names)){
    const b=dialog.querySelector(selector);if(!b)continue;
    const label=b.getAttribute("aria-label")||b.textContent.trim();
    b.setAttribute("aria-label",label);b.title||=label;b.innerHTML=readerIcon(name);
  }
  const finger=dialog.querySelector(".ink-finger");if(finger){finger.title="Finger drawing";finger.insertAdjacentHTML("beforeend",readerIcon("finger"));}
  // Handwriting cleanup is switched off; its controls stay out of the way.
  if(globalThis.learnHandwritingCleanup!==true){
    for(const b of dialog.querySelectorAll("#clean-ink,#cancel-cleanup"))b.classList.add("ink-off");
    // Give back the space of a recognition model downloaded earlier.
    globalThis.caches?.keys().then(keys=>keys.filter(k=>k.startsWith("som-trocr-")).forEach(k=>caches.delete(k))).catch(()=>{});
  }
  const status=dialog.querySelector(":scope > [role=status]");let timer;
  const update=()=>{
    clearTimeout(timer);status.classList.remove("show");
    const text=status.textContent.trim();
    if(/^(Opening|Preparing|Collecting|Reading|Downloading|Checking)\b.*…|· Retrying/.test(text))timer=setTimeout(()=>status.classList.add("show"),500);
    else if(!/Sync pending|Retained locally/i.test(text)&&/couldn|cannot|can’t|can't|unable|not saved|not yet durable|failed|expired|error|unavailable|changed|Auto-save pending\.|Update required|PDF saved|picker opened|backup prepared/i.test(text)){status.classList.add("show");timer=setTimeout(()=>status.classList.remove("show"),6000);}
  };
  new MutationObserver(update).observe(status,{childList:true,characterData:true,subtree:true});update();
}
export async function openReader(lib, blob, start, name, resume) {
  const nativeReaderKey=crypto.randomUUID(),readOnly=resume?.readOnly===true;
  const cannotStart=()=>readOnly||window.learnReleasePolicy?.required===true;
  const dialog = document.createElement("dialog");
  dialog.className = "ink-reader";
  dialog.setAttribute("aria-label",readOnly?"Read-only PDF":"Annotate PDF");
  if(readOnly)dialog.dataset.membershipReadOnly="true";
  dialog.innerHTML = `
    <header><strong></strong>
      <div class="ink-tools">
        <button data-tool="pen" aria-pressed="true">Pen</button>
        <input type="color" aria-label="Pen color" value="#214bcb">
        <button data-tool="highlight" aria-pressed="false">Highlight</button>
        <button data-tool="erase" aria-pressed="false">Eraser</button>
        <button data-tool="move" aria-pressed="false">Move</button>
        <button id="undo">Undo</button><button id="clean-ink">Clean handwriting</button><button id="cancel-cleanup" hidden>Cancel cleanup</button>
        <label class="ink-finger"><input type="checkbox"><span class="ink-name">Finger drawing</span></label>
        <span class="ink-gap"></span>
        <button id="continuous" aria-pressed="false" title="Toggle continuous scrolling">Continuous</button>
        <button id="lock-x" aria-pressed="false">Lock horizontal scrolling</button>
        <button id="spread" aria-pressed="false" title="Show two pages side by side">Two pages</button>
        <button id="less" aria-label="Zoom out">−</button><button id="fit">Fit</button><button id="more" aria-label="Zoom in">+</button>
      </div>
      <div class="ink-nav"><button id="prev" aria-label="Previous page">‹</button>
        <input aria-label="Page number" type="number" min="1"><span id="total"></span>
        <button id="next" aria-label="Next page">›</button></div>
      <button id="download">Export PDF</button><button id="save">Save marks</button><button id="close" aria-label="Close PDF editor">✕</button></header>
    <div class="ink-scroll" tabindex="0" role="region" aria-label="PDF pages. Up and down scroll. Left and right change pages."></div>
    <div role="status">Opening PDF…</div>`;
  compactReader(dialog);
  const $ = selector => dialog.querySelector(selector);
  const scroll = $(".ink-scroll"), status = $('[role="status"]');
  const input = $("input[type=number]");
  const finger=$(".ink-finger input");
  const layer=resume?.layer;
  const pages=new Map(), ownUndo=[];
  let tool=readOnly?"move":"pen",previousTool="pen",previousInkTool="pen",lastPenAt=-Infinity,scale=1,page=start,pdf,active,observer,eraseFrame;
  let busy=false,pointer,renderedWidth,closed=false,closing=false,cleanupController=null;
  // Changes reach IndexedDB immediately, not after a network debounce. The
  // small pending queue holds only edits whose transaction has not committed.
  // A failed local write is retained for retry and prevents a silent close.
  const pending=[], localOnly=[];
  let localJob,syncing,saveTimer,unwatch,restore,journalFailed=false,dirtySinceSync=false,backupIncludesPending=false;
  // The application has already loaded the chosen opening page once.
  // Reuse it, then allow normal page-cache eviction/reload.
  let initial=layer?{page:resume.initialPage??start??1,marks:layer.marks}:null;
  const say=text=>{if(dialog.open)status.textContent=text;};
  const positionKey=resume&&"learn-position:"+resume.key;
  const hint=layer?.account?"Marks save on this device and sync to your account automatically.":
    layer?"Marks save on this device.":"Use Export PDF to keep an annotated copy.";
  function position(){
    if(!positionKey||!currentSlot()?.view||restore||!dialog.open)return;
    try{localStorage.setItem(positionKey,JSON.stringify({page,scale,x:scroll.scrollLeft,y:scroll.scrollTop-topOf(currentSlot())}));}catch{}
  }
  function touchPage(entry){pages.delete(entry.n);pages.set(entry.n,entry);}
  function pendingOn(n){
    return pending.some(op=>op.add.some(m=>m.page===n)||op.remove.some(m=>m.page===n));
  }
  function getPage(n){
    let entry=pages.get(n);
    if(entry){touchPage(entry);return entry;}
    entry={n,marks:new Map(),loaded:!layer,updates:new Map(),generation:0};
    if(!layer)for(const op of localOnly){
      for(const mark of op.add)if(mark.page===n)entry.marks.set(mark.inkId,mark);
      for(const mark of op.remove)if(mark.page===n)entry.marks.delete(mark.id);
    }
    pages.set(n,entry);
    if(initial?.page===n&&Array.isArray(initial.marks)){
      entry.marks=new Map(initial.marks.filter(m=>m.page===n).map(m=>[m.inkId,m]));
      entry.loaded=true;initial=null;
    }else if(layer){
      entry.promise=Promise.resolve().then(()=>layer.loadPage(n)).then(marks=>{
        if(closed||pages.get(n)!==entry){layer.releasePage(n);return;}
        const next=new Map(marks.filter(m=>m.page===n).map(m=>[m.inkId,m]));
        for(const [id,mark] of entry.updates)mark?next.set(id,mark):next.delete(id);
        entry.updates.clear();
        entry.marks=next;entry.loaded=true;entry.generation++;
        repaint(n);controls();queueFrame();
      }).catch(error=>{
        if(closed||pages.get(n)!==entry)return;
        entry.error=error;queueFrame();
        say("Couldn’t open saved marks for page "+n+". Reopen the PDF to retry. "+error.message);
      });
    }
    return entry;
  }
  function evictPages(needed){
    for(const [n,entry] of pages){
      if(pages.size<=PAGE_CACHE_LIMIT)break;
      if(needed.has(n)||pendingOn(n)||active?.page===n)continue;
      // Don't release a load while it is still establishing its tracked
      // revision; the next paint will evict it after settlement.
      if(!entry.loaded&&!entry.error)continue;
      pages.delete(n);layer?.releasePage(n);
      // Undo history may retain complete erased geometry, so keep it only
      // for cached pages, never an unbounded history across a textbook.
      for(let i=ownUndo.length-1;i>=0;i--)if(ownUndo[i].page===n)ownUndo.splice(i,1);
    }
  }
  function applyPage(n,id,mark){
    const entry=pages.get(n);
    if(!entry)return false;
    if(!entry.loaded)entry.updates.set(id,mark);
    const before=entry.marks.get(id);
    if(mark)entry.marks.set(id,mark);else entry.marks.delete(id);
    if(before===mark||(!before&&!mark))return false;
    entry.generation++;return true;
  }
  function record(add,remove=[]){
    if(!layer){localOnly.push({add,remove});return;}
    pending.push({add,remove});backupIncludesPending=false;
    say("Saving marks on this device…");
    void drainLocal();
  }
  function drainLocal(){
    if(localJob)return localJob;
    if(!layer||!pending.length)return Promise.resolve(true);
    localJob=(async()=>{
      try{
        while(pending.length){
          const op=pending[0];
          await layer.edit(op.add,op.remove);
          pending.shift();dirtySinceSync=true;
        }
        journalFailed=false;
        if(!syncing)say(layer.account?"Saved on this device · Syncs to your account automatically.":"Saved on this device.");
        scheduleSync(3000);
        return true;
      }catch(e){
        journalFailed=true;
        say("Marks not saved on this device. Retry Save marks. "+e.message);
        return false;
      }finally{localJob=null;controls();}
    })();
    return localJob;
  }
  function scheduleSync(delay){
    clearTimeout(saveTimer);
    if(layer?.account&&!closed)saveTimer=setTimeout(syncDraft,delay);
  }
  function reconnect(){void sync();}
  function syncDraft(){if(!closed&&!busy&&!active)void sync();else if(!closed)scheduleSync(1500);}
  async function sync(){
    if(syncing)return syncing;
    if(!layer||!(await drainLocal()))return;
    if(syncing)return syncing;
    clearTimeout(saveTimer);
    if(!layer.account)return;
    dirtySinceSync=false;
    syncing=(async()=>{
      try{
        const message=await layer.sync();
        if(!journalFailed) say(message||"Synced to your account.");
        if(!closed&&/pending/i.test(message||""))scheduleSync(30000);
      }catch(e){if(!journalFailed)say("Saved on this device · Sync pending. "+e.message);if(!closed)scheduleSync(30000);}
      finally{syncing=null;if(dirtySinceSync&&!closed)scheduleSync(1500);controls();}
    })();
    say("Syncing to your account…");
    return syncing;
  }
  function undoIndex(){
    const entry=pages.get(page);
    if(!entry?.loaded)return -1;
    return ownUndo.findLastIndex(m=>m.page===page&&(m.kind==="erase"||(m.kind==="cleanup"?m.ids.some(id=>entry.marks.has(id)):entry.marks.has(m.id))));
  }
  $("strong").textContent=readOnly?"Read-only · "+name:name;
  document.body.append(dialog);
  dialog.showModal();
  let studyHost;
  if(resume?.study?.context){
    try {
      const {createStudyHost}=await import("/c++/study-mode.mjs");
      studyHost=createStudyHost(dialog,{loginHref:resume.study.loginHref,onOpen:()=>resume.study.bind?.(),sourceProvider:context=>resume.study.sourceProvider?.(context,page)||context});
      studyHost.setContext(resume.study.context);
      studyHost.attachButton(dialog.querySelector("header"),$("#close"));

    }catch(e){console.warn("Study notebook not available",e);}
  }

  function controls() {
    const disabled=busy||closing||!pdf||!slots.length;
    dialog.querySelectorAll("button,input").forEach(b=>{if(!b.closest(".study-notes-panel"))b.disabled=disabled;});
    $("#close").disabled=busy||closing;
    $("#save").disabled=disabled||!layer||(!layer.account&&!journalFailed);
    $("#undo").disabled=cannotStart()||disabled||undoIndex()<0;
    $("#clean-ink").disabled=cannotStart()||disabled||active||journalFailed||!currentSlot()?.view||!pages.get(page)?.loaded;
    $("#cancel-cleanup").hidden=!cleanupController;$("#cancel-cleanup").disabled=!cleanupController;
    $("#prev").disabled=disabled||page===1;
    $("#next").disabled=disabled||page===pdf?.numPages;
    $("#less").disabled=disabled||scale<=ZOOMS[0];
    $("#more").disabled=disabled||scale>=ZOOMS[ZOOMS.length-1];
    if(cannotStart())dialog.querySelectorAll(".ink-tools [data-tool]:not([data-tool=move]),.ink-tools input[type=color],.ink-tools input[type=checkbox]").forEach(b=>b.disabled=true);
    $("#continuous").setAttribute("aria-pressed",String(continuous));
    $("#spread").setAttribute("aria-pressed",String(spread));
    if(document.activeElement!==input)input.value=page;
    window.learnPencilHost?.refresh();
  }
  const compatibilityChanged=()=>{if(!active&&!busy&&!closing){chooseTool("move");controls();say("Update required · Read and export existing PDF marks.");}};
  window.addEventListener("learn-release-required",compatibilityChanged);
  function clear(ctx){ctx.resetTransform();ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);}
  function paintFinished(slot){
    if(!slot?.view)return;
    const entry=pages.get(slot.n);
    if(!entry?.loaded)return;
    if(slot.painted===entry.generation)return;
    clear(slot.finishedCtx);
    const marks=[...entry.marks.values()].sort(orderMarks);
    for(const mark of marks){bounds(mark);drawMark(slot.finishedCtx,mark);}
    slot.latest=marks.at(-1);
    slot.painted=entry.generation;
    slot.paper.dataset.inkReady="true";
  }
  function paintActive(slot){
    if(!slot?.view)return;
    clear(slot.ctx);
    if(active?.page===slot.n&&!active.erasing)drawMark(slot.ctx,active);
  }
  function repaint(n){
    for(const slot of live)if(slot.n===n)paintFinished(slot);
  }
  const ratios=new Map(), live=new Set();
  let slots=[],continuous=true,spread=false,frame,epoch=0;
  let lockX=false;
  $("#lock-x").onclick=()=>{
    stopFling();
    lockX=!lockX;
    scroll.classList.toggle("lock-x",lockX);
    $("#lock-x").setAttribute("aria-pressed",String(lockX));
  };
  try{continuous=localStorage.getItem("learn-pdf-layout")!=="single";}catch{}
  // Two pages side by side always scroll continuously.
  try{spread=continuous&&localStorage.getItem("learn-pdf-spread")==="two";}catch{}
  const currentSlot=()=>slots[continuous?page-1:0];
  const stepSize=()=>spread?2:1;
  const topOf=slot=>slot.paper.offsetTop-12;
  function fitLastPage(){
    if(!continuous||!slots.length)return;
    const last=slots[slots.length-1].paper;
    last.style.marginBottom=Math.max(6,scroll.clientHeight-6-parseFloat(last.style.height))+"px";
  }
  function release(slot){
    slot.nativePencilDispose?.();slot.nativePencilDispose=null;
    slot.task?.cancel();
    slot.token=null;
    slot.view=null;
    delete slot.paper.dataset.ready;
    delete slot.paper.dataset.inkReady;
    slot.paper.replaceChildren();
    slot.ink=slot.ctx=slot.finished=slot.finishedCtx=slot.task=null;
    slot.painted=slot.latest=undefined;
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
    getPage(slot.n);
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
      const sheet=document.createElement("canvas"),finished=document.createElement("canvas"),ink=document.createElement("canvas");
      sheet.width=finished.width=ink.width=Math.ceil(view.width);
      sheet.height=finished.height=ink.height=Math.ceil(view.height);
      finished.dataset.ink="finished";finished.style.pointerEvents="none";finished.setAttribute("aria-hidden","true");
      ink.dataset.ink="active";
      slot.paper.replaceChildren(sheet,finished,ink);
      slot.task=doc.render({canvasContext:sheet.getContext("2d"),viewport:view});
      await slot.task.promise;
      if(!valid())return;
      slot.view=view;
      slot.ink=ink;
      slot.ctx=inkContext(ink);
      slot.finished=finished;slot.finishedCtx=inkContext(finished);
      ink.classList.toggle("move",tool==="move");ink.style.cursor=tool==="erase"?"cell":"";
      bindInk(slot);
      paintFinished(slot);paintActive(slot);
      slot.paper.dataset.ready="true";
      controls();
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
    const retained=new Set([...needed].map(slot=>slot.n));
    // Single-page navigation can prefetch one page on either side without
    // rendering it. Skip speculative work during active pen gestures.
    for(const n of [page,page-1,page+1])if(n>=1&&n<=pdf.numPages){retained.add(n);getPage(n);}
    evictPages(retained);
    position();
  }
  function queueFrame(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(updateWindow);
  }
  function render(){
    if(!pdf||!dialog.open||active||busy)return;
    stopFling();
    const x=restore?.x??(lockX?scroll.scrollLeft:0);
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
    scroll.scrollTo(x,topOf(currentSlot()));
    controls();
    updateWindow();
  }
  function navigate(n){
    if(active||busy||!pdf)return;
    stopFling();
    page=Math.max(1,Math.min(pdf.numPages,Math.round(n)||page||1));
    input.value=page;
    if(continuous&&slots.length){
      restore=null;
      scroll.scrollTo(lockX?scroll.scrollLeft:0,topOf(currentSlot()));
      controls();
      updateWindow();
    }else render();
  }
  function relayout(nextScale,nextMode,focusX=0,focusY=0){
    if(active||busy||!slots.length)return;
    const slot=currentSlot();
    const factor=(spread?Math.max(1,(scroll.clientWidth-48)/2):Math.max(1,scroll.clientWidth-24))*nextScale/slot.width;
    if(lockX)focusX=scroll.clientWidth/2;
    restore={x:(scroll.scrollLeft+focusX)*factor-focusX,y:(scroll.scrollTop-topOf(slot)+focusY)*factor-focusY};
    scale=nextScale;continuous=nextMode;
    render();
  }
  $("#continuous").onclick=()=>{
    if(active||busy||!slots.length)return;
    if(continuous)spread=false;
    relayout(scale,!continuous);
    try{localStorage.setItem("learn-pdf-layout",continuous?"continuous":"single");localStorage.setItem("learn-pdf-spread",spread?"two":"one");}catch{}
  };
  $("#spread").onclick=()=>{
    if(active||busy||!slots.length)return;
    spread=!spread;
    relayout(scale,spread||continuous);
    try{localStorage.setItem("learn-pdf-layout",continuous?"continuous":"single");localStorage.setItem("learn-pdf-spread",spread?"two":"one");}catch{}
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

  // The canvas needs touch-action:none to keep long stylus strokes intact.
  // Route touch navigation separately so the selected ink tool never changes.
  let fling,drag,pinch;
  const touches=new Map();
  function stopFling(){cancelAnimationFrame(fling);}
  function pan(dx,dy){scroll.scrollBy(lockX?0:dx,dy);}
  function coast(vx,vy){
    let last=performance.now();
    function tick(now){
      if(closed||active||busy)return;
      const dt=Math.max(1,Math.min(now-last,48)),decay=Math.exp(-dt/260);
      last=now;
      const {scrollLeft,scrollTop}=scroll;
      pan(vx*dt,vy*dt);
      vx*=decay;vy*=decay;
      if((scrollLeft!==scroll.scrollLeft||scrollTop!==scroll.scrollTop)&&Math.hypot(vx,vy)>.025)fling=requestAnimationFrame(tick);
    }
    fling=requestAnimationFrame(tick);
  }
  const separation=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  scroll.addEventListener("pointerdown",e=>{
    stopFling();
    if(e.pointerType!=="touch"||busy||closing||!slots.length||performance.now()-lastPenAt<180)return;
    if(active&&active.tool!=="touch")return;
    touches.set(e.pointerId,e);
    if(touches.size===1){
      if(finger.checked&&tool!=="move"&&!cannotStart())return;
      drag={start:e,last:e,vx:0,vy:0};
      return;
    }
    drag=null;
    if(touches.size!==2)return;
    if(active){
      const slot=currentSlot();
      active=null;
      paintActive(slot);
    }
    const [a,b]=touches.values(),rect=scroll.getBoundingClientRect();
    pinch={distance:Math.max(1,separation(a,b)),scale,x:(a.clientX+b.clientX)/2-rect.left,y:(a.clientY+b.clientY)/2-rect.top};
    for(const id of touches.keys())scroll.setPointerCapture(id);
  },true);
  scroll.addEventListener("pointermove",e=>{
    if(!touches.has(e.pointerId))return;
    touches.set(e.pointerId,e);
    if(pinch&&touches.size===2){
      pinch.scale=Math.min(ZOOMS.at(-1),Math.max(ZOOMS[0],scale*separation(...touches.values())/pinch.distance));
      // Preview only the visible sheets. Rasterize at the new size once, on release.
      for(const {paper} of live){
        paper.style.transformOrigin=(scroll.scrollLeft+(lockX?scroll.clientWidth/2:pinch.x)-paper.offsetLeft)+"px "+(scroll.scrollTop+pinch.y-paper.offsetTop)+"px";
        paper.style.transform="scale("+pinch.scale/scale+")";
      }
      return;
    }
    if(!drag||active)return;
    const {last,start}=drag;
    if(last===start){
      if(separation(e,start)<5)return;
      scroll.setPointerCapture(e.pointerId);
    }
    const dx=last.clientX-e.clientX,dy=last.clientY-e.clientY,dt=Math.max(8,e.timeStamp-last.timeStamp);
    drag.vx=.6*drag.vx+.4*dx/dt;
    drag.vy=.6*drag.vy+.4*dy/dt;
    drag.last=e;
    pan(dx,dy);
  });
  function endTouch(e){
    if(!touches.delete(e.pointerId))return;
    const completed=e.type==="pointerup"&&!active;
    if(pinch&&touches.size<2){
      const zoom=pinch;
      pinch=null;
      for(const {paper} of live){paper.style.transform="";paper.style.transformOrigin="";}
      if(completed&&Math.abs(zoom.scale-scale)>.01)relayout(zoom.scale,continuous,zoom.x,zoom.y);
    }
    if(!drag)return;
    const {start,last,vx,vy}=drag;
    drag=null;
    if(!completed)return;
    const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
    if(!continuous&&e.timeStamp-start.timeStamp<=600&&Math.abs(dx)>=Math.min(96,Math.max(44,scroll.clientWidth*.13))&&Math.abs(dx)>=1.6*Math.abs(dy)){
      const next=page+(dx<0?1:-1);
      if(next>=1&&next<=pdf.numPages)navigate(next);
    }else if(last!==start&&e.timeStamp-last.timeStamp<75)coast(vx,vy);
  }
  // A virtual page may detach between down and up. Release its contact
  // even if the browser redirects the final event to the document.
  window.addEventListener("pointerup",endTouch,true);
  window.addEventListener("pointercancel",endTouch,true);
  finger.onchange=()=>{if(finger.checked&&tool==="move")chooseTool(previousInkTool);};
  if(readOnly){dialog.querySelectorAll("[data-tool]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.tool==="move")));}
  function chooseTool(next){
    stopFling();
    if(cannotStart()&&next!=="move"||active||busy||closing||!["pen","highlight","erase","move"].includes(next))return false;
    if(next==="move")finger.checked=false;
    if(next!==tool){previousTool=tool;if(tool!=="erase"&&tool!=="move")previousInkTool=tool;tool=next;}
    dialog.querySelectorAll("[data-tool]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.tool===tool)));
    for(const slot of live)if(slot.ink){
      slot.ink.classList.toggle("move",tool==="move");slot.ink.style.cursor=tool==="erase"?"cell":"";
    }
    window.learnPencilHost?.refresh();return true;
  }
  dialog.querySelectorAll("[data-tool]").forEach(button=>button.onclick=()=>chooseTool(button.dataset.tool));
  function nativeToolAction(action){
    if(cannotStart()||active||busy||closing||journalFailed||!dialog.open||document.querySelector(".handwriting-review[open],.ink-pencil-palette[open]"))return false;
    if(action==="switchEraser")return chooseTool(tool==="erase"?previousInkTool:"erase");
    if(action==="switchPrevious")return chooseTool(previousTool);
    if(!["showColorPalette","showInkAttributes","showContextualPalette"].includes(action))return false;
    const palette=document.createElement("dialog");palette.className="ink-pencil-palette";
    palette.setAttribute("aria-label","Pencil tools");
    const title=document.createElement("strong");title.textContent="Pencil tools";palette.append(title);
    const add=(name,fn)=>{const button=document.createElement("button");button.type="button";button.textContent=name;button.onclick=()=>{palette.close();fn();};palette.append(button);};
    if(action!=="showColorPalette"){add("Pen",()=>chooseTool("pen"));add("Highlight",()=>chooseTool("highlight"));add("Eraser",()=>chooseTool("erase"));add("Undo",()=>$("#undo").click());}
    for(const [name,color] of [["Blue","#214bcb"],["Black","#202020"],["Red","#bb2929"],["Green","#287c42"],["Purple","#6941a5"]])add(name,()=>{$("input[type=color]").value=color;chooseTool("pen");});
    add("Close",()=>{});palette.style.cssText="max-width:min(420px,90vw);padding:16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center";
    palette.addEventListener("close",()=>{palette.remove();window.learnPencilHost?.refresh();},{once:true});
    document.body.append(palette);palette.showModal();window.learnPencilHost?.refresh();return true;
  }
  function bindInk(slot){
    const {ink,view}=slot;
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
    function begin(e,native=false){
      if(e.pointerType==="pen")lastPenAt=performance.now();
      const penErase=e.pointerType==="pen"&&(e.button===2||e.button===5||Boolean(e.buttons&34));
      if(cannotStart()||busy||closing||journalFailed||active||!pages.get(slot.n)?.loaded||(!penErase&&e.button!==0)||tool==="move"||
        (e.pointerType==="touch"&&(!finger.checked||touches.size>1||performance.now()-lastPenAt<180)))return;
      pointer=e.pointerId;
      if(!native)ink.setPointerCapture(pointer);
      page=slot.n;
      if(tool==="erase"||penErase){
        active={page,erasing:true,erased:[],last:null};erase(e);return;
      }
      const marker=tool==="highlight";
      active={page,points:[],outlines:[],inkId:crypto.randomUUID(),created:Date.now(),samples:[],
        start:e.timeStamp,tool:e.pointerType,brush:marker?"highlight":"pen",
        width:(marker?14:1.8)*view.scale/view.width,opacity:marker?0.36:1,
        color:marker?[255,203,0]:$("input[type=color]").value.slice(1).match(/../g).map(v=>parseInt(v,16))};
      append(e);preview();
    }
    function erase(e){
      const entry=pages.get(slot.n),rect=ink.getBoundingClientRect();
      const events=e.getCoalescedEvents?.(),removed=[];
      for(const event of events?.length?events:[e]){
        const b=[event.clientX-rect.left,event.clientY-rect.top],a=active.last||b;
        for(const mark of entry.marks.values()){
          if(!erasedBy(mark,a,b,rect.width,rect.height))continue;
          active.erased.push(mark);removed.push({id:mark.inkId,page:mark.page});
          entry.marks.delete(mark.inkId);
        }
        active.last=b;
      }
      if(!removed.length)return;
      entry.generation++;
      if(!eraseFrame)eraseFrame=requestAnimationFrame(()=>{eraseFrame=null;repaint(slot.n);});
      record([],removed);
    }
    function preview(){
      extendOutline(active,ink.height/ink.width);
      paintActive(slot);
    }
    function move(e){
      if(e.pointerType==="pen")lastPenAt=performance.now();
      if(!active||e.pointerId!==pointer)return;
      if(active.erasing){erase(e);return;}
      append(e);
      preview();
    }
    function finish(e){
      if(e.pointerType==="pen")lastPenAt=performance.now();
      if(!active||pointer!==e.pointerId)return;
      if(active.erasing){
        if(e.type==="pointerup")erase(e);
        const erased=active.erased;active=null;
        if(eraseFrame){cancelAnimationFrame(eraseFrame);eraseFrame=null;}
        repaint(slot.n);
        if(erased.length){
          ownUndo.push({kind:"erase",page:slot.n,marks:erased});
          if(ownUndo.length>UNDO_LIMIT)ownUndo.shift();
        }
        controls();if(scroll.clientWidth!==renderedWidth)relayout(scale,continuous);
        return;
      }
      if(e.type==="pointerup")append(e);
      delete active.start;
      preview();
      const mark=active;active=null;bounds(mark);
      const entry=pages.get(mark.page);
      entry.marks.set(mark.inkId,mark);entry.generation++;
      // Commit one finished path to the persistent canvas without replaying
      // all marks. Existing paint was already sorted; if another device sent
      // newer ink for this page, repaint preserves canonical layering.
      if(slot.painted===entry.generation-1&&(!slot.latest||orderMarks(slot.latest,mark)<=0)){
        drawMark(slot.finishedCtx,mark);slot.painted=entry.generation;slot.latest=mark;
      }else paintFinished(slot);
      paintActive(slot);
      ownUndo.push({kind:"add",id:mark.inkId,page:mark.page});
      if(ownUndo.length>UNDO_LIMIT)ownUndo.shift();
      record([mark]);controls();
      if(scroll.clientWidth!==renderedWidth)relayout(scale,continuous);
    }
    // Browser and Android retain their original PointerEvent paths. A native
    // Pencil region is enabled only after its current geometry is acknowledged.
    // A browser pen stroke already in progress continues to its own completion.
    const nativeHost=window.learnPencilHost;
    ink.onpointerdown=e=>{if(e.pointerType!=="pen"||!nativeHost?.isCaptureEnabled(ink))begin(e);};
    ink.onpointermove=move;
    ink.onpointerup=ink.onlostpointercapture=ink.onpointercancel=finish;
    // With Move selected, tapping a cleaned-up text box edits its text.
    ink.addEventListener("click",async e=>{
      if(tool!=="move"||cannotStart()||busy||closing||journalFailed||active||!pages.get(slot.n)?.loaded)return;
      const rect=ink.getBoundingClientRect(),aspect=rect.height/rect.width;
      const {textBoxAt}=await import("./handwriting-cleanup.mjs");
      const mark=textBoxAt(pages.get(slot.n).marks.values(),(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,aspect);
      if(mark)editTextBox(slot.n,mark,aspect);
    });
    if(nativeHost)slot.nativePencilDispose=nativeHost.register(ink,batch=>{
      const rect=ink.getBoundingClientRect();
      const events=batch.samples.map(sample=>({
        clientX:rect.left+sample.x*rect.width,clientY:rect.top+sample.y*rect.height,
        pressure:sample.pressure,timeStamp:sample.time,pointerType:"pen",pointerId:batch.pointerId,button:0,
        altitudeAngle:sample.altitude>=0?sample.altitude:undefined,
        azimuthAngle:sample.azimuth>=0?sample.azimuth:undefined
      }));
      const first=events[0];
      const event={...first,pointerId:batch.pointerId,pointerType:"pen",button:0,
        type:batch.phase==="cancel"?"pointercancel":batch.phase==="end"&&events.length?"pointerup":"lostpointercapture",
        getCoalescedEvents:()=>events};
      if(batch.phase==="begin"&&first)begin(event,true);
      else if(batch.phase==="move"&&first)move(event);
      else if(batch.phase==="end"||batch.phase==="cancel")finish(event);
    },{
      key:()=>nativeReaderKey+":"+slot.n+":"+epoch,
      action:nativeToolAction,
      active:()=>!cannotStart()&&dialog.open&&!document.querySelector(".handwriting-review[open],.ink-pencil-palette[open]")&&!busy&&!closing&&!journalFailed&&tool!=="move"&&!!slot.view&&!!pages.get(slot.n)?.loaded
    });
  }
  $("#undo").onclick=async()=>{
    if(cannotStart())return;
    const i=undoIndex();if(i<0)return;
    const operation=ownUndo[i];
    if(operation.kind==="cleanup"&&operation.originals){
      busy=true;controls();
      try{
        if(!(await drainLocal()))throw Error("Save pending edits first.");
        const ids=operation.ids.filter(id=>pages.get(operation.page)?.marks.has(id));
        if(ids.length!==operation.ids.length)throw Error("Cleaned handwriting changed on another device; undo not applied.");
        const copies=operation.originals.map(m=>({...m,inkId:crypto.randomUUID()}));
        const deletes=ids.map(id=>({id,page:operation.page}));
        await commitCleanup(copies,deletes);
        for(let n=0;n<copies.length;n++)for(const prior of ownUndo){
          if(prior.kind==="add"&&prior.id===operation.originals[n].inkId)prior.id=copies[n].inkId;
          else if(prior.kind==="cleanup")prior.ids=prior.ids.map(id=>id===operation.originals[n].inkId?copies[n].inkId:id);
        }
        ownUndo.splice(i,1);say((operation.textEdit?"Previous text":"Original handwriting")+" restored · Saved on this device.");
      }catch(error){say("Couldn’t undo cleanup. "+error.message);}
      finally{busy=false;repaint(operation.page);controls();}
      return;
    }
    ownUndo.splice(i,1);
    if(operation.kind==="erase"){
      const restored=operation.marks.map(mark=>{
        // Never replay a tombstoned ID. Reinstating exact geometry is a new
        // mark; preserve the original timestamp and update older local undo
        // references so undo remains usable after an erase/restore cycle.
        const inkId=crypto.randomUUID();
        for(const prior of ownUndo){if(prior.kind==="add"&&prior.id===mark.inkId)prior.id=inkId;else if(prior.kind==="cleanup")prior.ids=prior.ids.map(id=>id===mark.inkId?inkId:id);}
        const copy={...mark,inkId};applyPage(copy.page,inkId,copy);return copy;
      });
      record(restored);
    }else if(operation.kind==="cleanup"){
      const ids=operation.ids.filter(id=>pages.get(operation.page)?.marks.has(id));
      for(const id of ids)applyPage(operation.page,id,null);
      if(ids.length)record([],ids.map(id=>({id,page:operation.page})));
    }else{
      applyPage(operation.page,operation.id,null);
      record([], [{id:operation.id,page:operation.page}]);
    }
    repaint(operation.page);controls();
  };
  async function commitCleanup(add,remove){
    if(layer){await layer.edit(add,remove,{requirePresent:true});dirtySinceSync=true;scheduleSync(3000);}
    else localOnly.push({add,remove});
    for(const m of remove)applyPage(m.page,m.id,null);
    for(const m of add)applyPage(m.page,m.inkId,m);
    for(const n of new Set([...remove.map(m=>m.page),...add.map(m=>m.page)]))repaint(n);
  }
  function editTextBox(target,mark,aspect){
    const box=document.createElement("dialog");box.className="handwriting-review text-box-edit";
    box.setAttribute("aria-label","Edit text box");
    box.innerHTML='<form method="dialog"><label>Text <input maxlength="400" autocomplete="off" spellcheck="true"></label><p role="alert"></p><div><button value="cancel" formnovalidate>Cancel</button><button value="save" id="save-text">Save</button></div></form>';
    const field=box.querySelector("input"),alert=box.querySelector("[role=alert]");field.value=mark.text;
    box.addEventListener("close",()=>box.remove(),{once:true});
    box.querySelector("form").onsubmit=async e=>{
      if(e.submitter?.value!=="save")return;
      e.preventDefault();
      if(field.value.trim()===mark.text){box.close();return;}
      if(busy||closing||cannotStart())return;
      busy=true;controls();
      try{
        if(!(await drainLocal()))throw Error("Save pending edits first.");
        if(!pages.get(target)?.marks.has(mark.inkId))throw Error("This text box changed on another device.");
        const {editedTextBox}=await import("./handwriting-cleanup.mjs");
        const copy=editedTextBox(mark,field.value,{aspect});
        await commitCleanup([copy],[{id:mark.inkId,page:target}]);
        ownUndo.push({kind:"cleanup",page:target,ids:[copy.inkId],originals:[mark],textEdit:true});
        if(ownUndo.length>UNDO_LIMIT)ownUndo.shift();
        box.close();say("Text box updated · Undo restores the previous text.");
      }catch(error){alert.textContent=error.message;}
      finally{busy=false;controls();}
    };
    dialog.append(box);box.showModal();field.focus();field.select();
  }
  $("#cancel-cleanup").onclick=()=>cleanupController?.abort();
  $("#clean-ink").onclick=async()=>{
    if(cannotStart()||busy||active||closing||journalFailed)return;
    const slot=currentSlot(),entry=pages.get(page),target=page;
    if(!entry?.loaded||!slot?.view)return;
    busy=true;cleanupController=new AbortController();controls();
    const signal=cleanupController.signal;
    try{
      if(!(await drainLocal()))throw Error("Retain pending marks before cleanup.");
      if(syncing)await syncing;
      const generation=entry.generation;
      const check=()=>!closed&&!closing&&!signal.aborted&&page===target&&pages.get(target)===entry&&entry.generation===generation;
      const {automaticPageCleanup}=await import("./handwriting-cleanup.mjs");
      const result=await automaticPageCleanup({page:target,aspect:slot.view.height/slot.view.width,marks:[...entry.marks.values()],signal,check,status:say});
      if(!check()||result.cancelled){say("Cleanup cancelled. Original ink is unchanged.");return;}
      if(!result.add.length){say("No readable text found. Original ink is unchanged.");return;}
      cleanupController=null;controls();
      await commitCleanup(result.add,result.remove);
      ownUndo.push({kind:"cleanup",page:target,ids:result.add.map(m=>m.inkId),originals:result.originals});
      if(ownUndo.length>UNDO_LIMIT)ownUndo.shift();
      say("Cleaned "+result.accepted+" text group"+(result.accepted===1?"":"s")+" into text boxes. Other ink retained. Choose Move and tap a text box to edit it; Undo restores the handwriting.");
    }catch(error){say(signal.aborted?"Cleanup cancelled. Original ink is unchanged.":"Couldn’t clean handwriting. "+error.message);}
    finally{cleanupController=null;busy=false;controls();if(renderedWidth!==scroll.clientWidth)relayout(scale,continuous);}
  };
  async function exportPdf() {
    if (busy || active || !pdf) return;
    const selection=await choosePdfExport(dialog,pdf.numPages,page);
    if(!selection||busy||active||closing||closed)return;
    busy = true;
    controls();
    status.textContent = "Preparing download…";
    try {
      let marks,partial=false,includePending=false;
      if(layer){
        if(!(await drainLocal())){
          // A local-storage write can fail e.g. quota exhausted. Don't trap
          // the user with no way to preserve geometry held only in memory.
          if(!confirm("Device storage could not save the latest marks. Export a backup of cached and pending annotations?"))return;
          marks=await layer.allMarks({localOnly:true,pages:selection.pages}).catch(()=>[...pages.values()].flatMap(p=>[...p.marks.values()]));
          const combined=new Map(marks.map(mark=>[mark.inkId,mark]));
          for(const op of pending){
            for(const mark of op.add)combined.set(mark.inkId,mark);
            for(const {id} of op.remove)combined.delete(id);
          }
          marks=[...combined.values()];partial=true;includePending=true;
        }else try{marks=await layer.allMarks({pages:selection.pages});}
        catch(error){
          // No silent partial export when a device has only cached pages.
          // Preserve the pre-v2 offline export workflow as an explicit choice.
          if(!layer.account||!confirm("Couldn’t verify all account marks. Export only cached annotations?"))throw error;
          marks=await layer.allMarks({localOnly:true,pages:selection.pages});partial=true;
        }
      }else{
        const result=new Map();
        for(const op of localOnly){for(const mark of op.add)result.set(mark.inkId,mark);for(const {id} of op.remove)result.delete(id);}
        marks=[...result.values()];
      }
      const selected=selection.pages&&new Set(selection.pages);
      const file=await preparePdfExport(lib,blob,marks,name,selection.pages);
      const delivered=await deliverPdfExport(file,selection.mode,{authorize:async()=>{if(closed||closing||!dialog.open||resume?.authorize&&await resume.authorize()===false)throw new DOMException('Reader access changed.','AbortError');return true;}});
      if(delivered?.cancelled){status.textContent="Export cancelled. Original unchanged.";return;}
      if(includePending&&!selected)backupIncludesPending=true;
      status.textContent=partial?"Cached annotation backup prepared. Account pages may be missing.":
        delivered?.saved?"PDF saved. Original unchanged.":delivered?.presented?"Export picker opened. Choose where to share or save.":
        delivered?.shareFallback?"Share unavailable in this browser; PDF download started.":"PDF download started. "+hint;
    } catch (e) {
      status.textContent = "Couldn’t download. " + e.message;
    } finally {
      busy = false;
      controls();
      if (renderedWidth !== scroll.clientWidth) relayout(scale,continuous);
    }
  }
  $("#save").onclick = sync;
  $("#download").onclick = exportPdf;
  function warn(e){
    if(pending.length||(!layer&&localOnly.length)){e.preventDefault();e.returnValue="";}
  }
  async function close(){
    if(busy||active||closing||closed)return;
    closing=true;controls();
    // Only await durable local persistence; a held account upload cannot
    // prevent closing the reader or reopening from its local page cache.
    if(layer&&!(await drainLocal())){
      if(!backupIncludesPending||!confirm("Pending marks could not be saved locally. Close after verifying your exported backup?")){
        closing=false;controls();say("Couldn’t save pending marks. Retry Save marks or export a backup before closing.");return;
      }
    }
    if(!layer&&localOnly.length&&!confirm("Close without exporting this PDF's marks?")){
      closing=false;controls();return;
    }
    position();
    clearTimeout(saveTimer);
    window.removeEventListener("pointerup",endTouch,true);
    window.removeEventListener("pointercancel",endTouch,true);
    closed=true;stopFling();unwatch?.();cancelAnimationFrame(eraseFrame);
    for(const n of pages.keys())layer?.releasePage(n);
    pages.clear();
    window.removeEventListener("beforeunload",warn);
    window.removeEventListener("online",reconnect);
    document.removeEventListener("visibilitychange",hidden);
    observer?.disconnect();
    window.removeEventListener("keydown",keys);window.removeEventListener("learn-release-required",compatibilityChanged);setTimeout(()=>window.dispatchEvent(new Event("learn-recovery-ready")),0);
    dispose();
    studyHost?.dispose();
    dialog.close();dialog.remove();
    void pdf?.destroy();
    // The shared outbox outlives the editor. Request a background flush even
    // after the window closes; on reopen it is available from IndexedDB.
    if(layer?.account)void layer.sync().catch(()=>{});
  }
  function hidden(){if(document.visibilityState==="hidden")void sync();}
  document.addEventListener("visibilitychange",hidden);
  $("#close").onclick=close;
  dialog.oncancel=e=>{e.preventDefault();if(cleanupController){cleanupController.abort();return;}if(studyHost?.active)studyHost.close();else void close();};
  window.addEventListener("beforeunload",warn);
  controls();
  try{
    pdf=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;
    if(!dialog.open)return pdf.destroy();
    const permissions=await pdf.getPermissions();
    if(!readOnly&&permissions&&!permissions.includes(lib.PermissionFlag.MODIFY_ANNOTATIONS))
      throw Error("This document restricts annotations.");
    input.max=pdf.numPages;
    $("#total").textContent=" / "+pdf.numPages;
    status.textContent=readOnly?"Read-only · Export and your existing annotations remain available.":layer?.message||hint;
    if(resume){
      if(!start)try{
        restore=JSON.parse(localStorage.getItem(positionKey));
        if(restore)scale=Math.max(ZOOMS[0],Math.min(ZOOMS[ZOOMS.length-1],Number(restore.scale)||1));
      }catch{}
      window.addEventListener("online",reconnect);
    }
    navigate(restore?.page||start||1);
    if(resume?.study?.open)studyHost?.open();
    if(!dialog.open)return;
    unwatch=layer?.watch(
      ()=>!closed&&!active&&!busy&&!pending.length,
      (added,removed,removedPages)=>{
        const affected=new Set();
        for(const item of removed){
          const id=typeof item==="string"?item:item.id,n=typeof item==="string"?(removedPages?.get?.(id)||removedPages?.[id]):item.page;
          if(n){if(applyPage(n,id,null))affected.add(n);}
          else for(const entry of pages.values())if(applyPage(entry.n,id,null))affected.add(entry.n);
        }
        for(const mark of added)if(applyPage(mark.page,mark.inkId,mark))affected.add(mark.page);
        for(const n of affected)repaint(n);
        controls();
      });
    observer = new ResizeObserver(() => {
      if(renderedWidth!==scroll.clientWidth)relayout(scale,continuous);
      else {fitLastPage();queueFrame();}
    });
    observer.observe(scroll);
  } catch (e) { await close(); throw e; }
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
