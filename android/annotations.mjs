// PDF.js 4.10 reports PDF-space InkList and QuadPoints. Convert them into
// viewport-normalized geometry, including page rotation/CropBox/UserUnit.
const finite = Number.isFinite;
const limit = (n, min, max) => Math.max(min, Math.min(max, n));
const opacity = (a, fallback) => finite(a.opacity) ? limit(a.opacity, 0, 1) : fallback;
const color = (a, fallback) => a.color?.length === 3 && Array.from(a.color).every(finite)
  ? Array.from(a.color, x => limit(Math.round(x), 0, 255)) : fallback;

export async function readPageMarks(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const view = page.getViewport({scale:1});
  const {width, height} = view;
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0) return [];
  const transform = (x, y) => view.convertToViewportPoint(x, y);
  const normalize = ([x,y]) => [x/width, y/height];
  const annotations = await page.getAnnotations({intent:"display"});
  const marks = [];
  const popup = a => typeof a.popupRef === "string" ? {popupRef:a.popupRef} : {};
  for (const a of annotations) {
    // Keep hidden/no-view annotations hidden. The parser accepts ordinary indirect
    // object IDs and direct annotation IDs; only the writer decides deletability.
    if (typeof a.id !== "string" || (a.annotationFlags & (2|32))) continue;
    if (a.subtype === "Ink") {
      const units = finite(a.borderStyle?.width) && a.borderStyle.width > 0 ? a.borderStyle.width : 1;
      const scale = Math.hypot(view.transform[0], view.transform[1]);
      const strokeWidth = units * (scale || 1) / width;
      const style = {id:a.id,...popup(a),page:pageNumber,width:strokeWidth,color:color(a,[0,0,0]),opacity:opacity(a,1),kind:"Ink"};
      if (!style.opacity) continue;
      for (const path of a.inkLists || []) {
        // A malformed path must not invalidate other annotations on the page.
        if (path.length < 2 || path.length % 2 || !Array.from(path).every(finite)) continue;
        const points = [];
        for (let j=0;j<path.length;j+=2) points.push(...normalize(transform(path[j],path[j+1])));
        marks.push({...style,points});
      }
    } else if (a.subtype === "Highlight") {
      // PDF.js canonicalizes quad ordering (top-left, top-right, bottom-left,
      // bottom-right in PDF-space). Preserve that polygon exactly; a centerline
      // also supports eraser hit tests / fallback renderers.
      const q = a.quadPoints;
      if (!q?.length || q.length % 8) continue;
      const style = {id:a.id,...popup(a),page:pageNumber,color:color(a,[255,255,0]),opacity:opacity(a,0.35),kind:"Highlight"};
      if (!style.opacity) continue;
      for (let j=0;j<q.length;j+=8) {
        const raw = Array.from(q.slice(j,j+8));
        if (!raw.every(finite)) continue;
        const p = [0,2,4,6].map(i=>transform(raw[i],raw[i+1]));
        const center = (a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
        const side = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
        const strokeWidth = (side(p[0],p[2])+side(p[1],p[3]))/2/width;
        if (!(strokeWidth > 0)) continue;
        marks.push({...style,width:strokeWidth,
          points:[...normalize(center(p[0],p[2])),...normalize(center(p[1],p[3]))],
          quad:[...normalize(p[0]),...normalize(p[1]),...normalize(p[3]),...normalize(p[2])]});
      }
    }
  }
  return marks;
}

// Convenience for tests and tools. Interactive readers should use readPageMarks
// incrementally so a large PDF need not be scanned before displaying a chapter.
export async function readStoredMarks(lib,blob) {
  const pdf=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;
  try {
    const marks=[];
    for (let n=1;n<=pdf.numPages;n++) marks.push(...await readPageMarks(pdf,n));
    return marks;
  } finally {await pdf.destroy();}
}

// Only complete imports from the exact immutable generation can be reused.
// A recovered journal can refer to an older base, so the caller bypasses cache.
export async function importForReading({source,pdfjs,stored,current,active,initial,append,warn}) {
  const key=stored?.generation && "/__ink/v1/"+[stored.owner,stored.course||"cpp",stored.book].map(encodeURIComponent).join("/");
  let cache, hit;
  if(key)try {
    cache=await caches.open("learn-ink-v1");
    const response=await cache.match(key);
    if(response?.headers.get("generation")===stored.generation)hit=await response.json();
  } catch { /* optional local index */ }
  if(Array.isArray(hit))return initial(hit);
  const lib=await pdfjs();
  const pdf=await lib.getDocument({data:new Uint8Array(await (await source()).arrayBuffer())}).promise;
  const remaining=new Set(Array.from({length:pdf.numPages},(_,i)=>i+1));
  async function readNext(){
    const visible=current();
    const n=[visible,visible+1,visible-1].find(n=>remaining.has(n))||remaining.values().next().value;
    remaining.delete(n);
    return readPageMarks(pdf,n);
  }
  let all;
  try {
    all=await readNext();
    await initial(all);
  } catch(error) {
    await pdf.destroy();
    throw error;
  }
  async function background(){
    try {
      while(remaining.size && active()){
        const batch=await readNext();
        if(!active())return;
        if(batch.length){
          await append(batch);
          all=all.concat(batch);
        }
        if(remaining.size%8===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(cache && !remaining.size && active()){
        const body=JSON.stringify(all);
        if(body.length<2000000)await cache.put(key,new Response(body,{headers:{generation:stored.generation}})).catch(()=>{});
      }
    } finally { await pdf.destroy(); }
  }
  void background().catch(warn);
}
