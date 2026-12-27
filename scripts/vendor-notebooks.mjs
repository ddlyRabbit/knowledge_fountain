// Verify the reproducibly pinned browser-only Notebooks engine. Normal CI does
// not need access to the other repository; updating the pin requires its
// exact source snapshot. Usage: node scripts/vendor-notebooks.mjs [--source
// /path/to/notebooks/web] [--sync] [--revision <git-sha>]
// How notebooks are stored in Drive follows Notebooks more closely than the
// editor does: those files come from a later revision, given with
// [--storage-source /path/to/later/web] [--storage-revision <git-sha>].
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,readdirSync,mkdirSync,rmSync,statSync} from "node:fs";
import {join,dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {SYNC_EDITS} from "./notebooks-learn-sync.mjs";
import {PAGE_EDITS} from "./notebooks-learn-pages.mjs";
const root=fileURLToPath(new URL("../",import.meta.url)), dest=join(root,"notebooks");
const manifest=join(root,"notebooks-vendor.json"), args=process.argv.slice(2);
const source=args.includes("--source")?resolve(args[args.indexOf("--source")+1]):null;
const storageSource=args.includes("--storage-source")?resolve(args[args.indexOf("--storage-source")+1]):null;
const storageRevision=args.includes("--storage-revision")?args[args.indexOf("--storage-revision")+1]:null;
const storageFiles=["src/notebook-files.js","src/cloud.js","src/sync.js","src/ink.js","src/library.js","src/folder-model.js"];
const from=p=>storageFiles.includes(p)?storageSource:source;
assert.equal(!source,!storageSource,"--source and --storage-source go together");
const sync=args.includes("--sync"),revision=args.includes("--revision")?args[args.indexOf("--revision")+1]:null;
const hash=b=>createHash("sha256").update(b).digest("hex");
function listing(dir){return readdirSync(dir,{recursive:true}).filter(p=>statSync(join(dir,p)).isFile()).sort();}
// Exact upstream text each Learn change replaces. A missing one stops the sync,
// so an upstream redesign is reviewed instead of silently half-applied.
const EDITS={
  "index.html":[['title="Click anywhere on the page to type">Text</button>','title="Tap the page to add a text box">Text box</button>']],
  "src/app.js":[
    ["if(embedded){\n document.body.classList.add('embedded-notebooks');","if(embedded){\n"+readFileSync(join(root,"scripts/notebooks-learn-chrome.js"),"utf8")+" document.body.classList.add('embedded-notebooks');"],
    // A lesson opens straight at its own page; keep the one long notebook there too.
    ["Math.min(4,saved.zoom)):1;continuous.setEnabled(true);}","Math.min(4,saved.zoom)):1;continuous.setEnabled(true);}else if(embedded&&previous?.id!==id)continuous.setEnabled(true);"],
    // Each lesson opens its own page. If another notebook was chosen there, this
    // device comes back to that one; choosing the lesson's notebook forgets it.
    ["await showPage(authority);return Boolean(","await showPage(authority);if(embedded)keepLessonChoice(id);return Boolean("],
    ["let routeGeneration=0,routeQueue=Promise.resolve();","let routeGeneration=0,routeQueue=Promise.resolve(),lessonHome=null;\nfunction keepLessonChoice(id){if(!lessonHome)return;try{if(id===lessonHome.docId)localStorage.removeItem(lessonHome.key);else localStorage.setItem(lessonHome.key,id);}catch{}}"],
    ["pageIndex=target;zoom=1;const opened=await","pageIndex=target;zoom=1;lessonHome=null;const opened=await"],
    ["docId:result.document.id,pageId:result.pageId});\n   scheduleSync(true);","docId:result.document.id,pageId:result.pageId});\n   {const key='som-learn-open:'+result.document.id+':'+result.pageId;let chosen=null;try{chosen=localStorage.getItem(key);}catch{}\n    if(chosen&&docs.some(d=>d.id===chosen&&!d.lockMasked)&&!await openDoc(chosen).catch(()=>false)){if(generation!==routeGeneration)return;pageIndex=target;await openDoc(result.document.id,{keepPage:true});}\n    if(generation!==routeGeneration)return;lessonHome={key,docId:result.document.id};}\n   if(!readOnly)void fileCourses().catch(()=>{});\n   if(current?.id===result.document.id){updateContents();goToLesson(continuous,result.pageId);}\n   scheduleSync(true);"],
    // Course notebooks go in the Learn folder.
    ["async function openCourseContext(context,readOnly=false){","async function fileCourses(){const {fileCourseNotebook}=await import('./learn-folder.js'),binding=await courses.connection();let moved=false;for(const d of await courses.list())moved=await fileCourseNotebook(library,d.id,binding)||moved;if(moved){await refreshLibrary();scheduleSync(true);}}\nasync function openCourseContext(context,readOnly=false){"],
    ["async function openPrivatePdf(context,readOnly=false){","async function openPrivatePdf(context,readOnly=false){\n lessonHome=null;"],
    // Lesson headings, and space between content (learn-pages.js).
    ["import {createFolderUI} from './folder-ui.js';","import {createFolderUI} from './folder-ui.js';\nimport {lessonDays,showLessonHeadings,goToLesson,createSpaceTool} from './learn-pages.js';\nimport {byDay,headedDays,writeHeadings,findHeading,untouched,gridPaper,HALF_SPACING,TEXT_SIZE} from './learn-headings.js';"],
    ["continuous.setInset('contents',current.pages[0].id,titleBlock);let list=[];","continuous.setInset('contents',current.pages[0].id,titleBlock);showLessonHeadings(continuous,current,titleBlock,headed.id===current.id?headed.days:null);let list=[];"],
    ["list=[...headingsOf(current),...meetings]","list=[...lessonDays(current,headed.id===current.id?headed.days:null),...headingsOf(current).map(h=>current.course&&!byDay(current)?{...h,level:Math.min(3,h.level+1)}:h),...meetings]"],
    ["function goToHeading(h){\n","function goToHeading(h){\n if(h.lesson){goToLesson(continuous,h.pageId,true);return;}\n"],
    ["async function takeBack(redo){","const spaceTool=createSpaceTool({continuous,library,ink,courses,inkDocumentId,editOrder,history:objectEditor.history,getDoc:()=>current,setDoc:d=>{current=d;},canEdit:canEditWorkspace,busy:()=>viewRefreshBlocked(),commit:()=>objectEditor.commitText(),toast,onEnd:()=>$('insertSpace')?.setAttribute('aria-pressed','false'),\n addPage:async(doc,page,after)=>{const before=new Set((await library.get(doc.id)).pages.map(p=>p.id)),next=doc.course?await courses.addPage(doc.id,page.context,after,page.template,{paper:page.paper}):await library.addPage(doc.id,page.template,after,{paper:page.paper});return next.pages.find(p=>!before.has(p.id)).id;},\n refresh:async(pageId,pages)=>{const id=current.id,doc=await library.get(id);if(current?.id!==id)return;const open=currentPage()?.id;current=doc;pageIndex=Math.max(0,doc.pages.findIndex(p=>p.id===(doc.pages.some(p=>p.id===open)?open:pageId)));continuous.invalidate(pages);await showPage();updateContents();scheduleSync();}});\nasync function takeBack(redo){"],
    ["kind=>kind==='ink'?stroke():objectEditor.changeHistory(redo)","async kind=>{if(kind.space){const next=await kind.space.take(redo);if(redo&&next){Object.assign(kind.space,{entries:next.entries,pages:next.pages});current=await library.get(doc.id);await showPage();}}else await (kind==='ink'?stroke():objectEditor.changeHistory(redo));}"],
    ["import('../trocr.mjs')","import('../../trocr.mjs')"]],
  "src/page-cleanup.js":[["'../page-cleanup.mjs'","'../../page-cleanup.mjs'"]],
  "src/meeting-section.js":[["import('../trocr-assets.mjs')","import('../../trocr-assets.mjs')"]],
  "src/search-content.js":[["import('../trocr.mjs')","import('../../trocr.mjs')"],
    ["export async function searchRecognizer(language,signal,{download=false,progress=()=>{}}={}){","export async function searchRecognizer(language,signal,{download=false,progress=()=>{}}={}){\n return null; // Handwriting recognition is switched off in Learn."]],
  "src/search-ui.js":[
    ["Typed notes, PDF text and confidently recognized handwriting are indexed without changing your original ink. Optional on-device recognition needs one model download. Scanned PDFs","Typed notes and PDF text are indexed without changing your original ink. Scanned PDFs"],
    ["this.renderResults(session),'primary'),enable,session.status","this.renderResults(session),'primary'),session.status"]]
};
for(const [p,edits] of [SYNC_EDITS,PAGE_EDITS].flatMap(Object.entries))EDITS[p]=[...(EDITS[p]||[]),...edits];
function edit(p,text){for(const [from,to] of EDITS[p]||[]){assert.ok(text.includes(from),"Review upstream "+p+" before repinning: "+from.slice(0,80));text=text.replace(from,()=>to);}return text;}
function transform(p,bytes){
  if(p==="index.html")return Buffer.from(edit(p,bytes.toString()
    .replace(/<!-- standalone-pwa-nav -->[\s\S]*?<!-- \/standalone-pwa-nav -->\r?\n?/g,"")
    .replace(/<!-- standalone-pwa-downloads -->[\s\S]*?<!-- \/standalone-pwa-downloads -->\r?\n?/g,"")
    .replace(/<!-- standalone-pwa-(head|script) -->[\s\S]*?<!-- \/standalone-pwa-\1 -->/g,"")));
  if(["src/reader.js","src/document-scan.js","src/pdf-export-core.js","src/link-import.js","src/section-export.js"].includes(p))return Buffer.from(bytes.toString().replaceAll("../vendor/pdf","../../vendor/pdf"));
  if(EDITS[p])return Buffer.from(edit(p,bytes.toString()));
  if(p==="style.css"){
    return Buffer.concat([bytes,readFileSync(join(root,"scripts/notebooks-learn-theme.css"))]);
  }
  return bytes;
}
// Shared model runtime and license bytes are identical. Import them from
// Learn's existing root so the PDF reader and embedded notebooks use one
// local worker implementation/cache, with no duplicate model bundle.
const reused=["vendor/pdf-lib.mjs","vendor/pdf-lib-LICENSE.md","vendor/pdfjs/pdf.min.mjs","vendor/pdfjs/pdf.worker.min.mjs","vendor/pdfjs/LICENSE",
  "trocr.mjs","trocr-worker.mjs","page-cleanup.mjs",
  "vendor/ocr/ONNX-LICENSE.txt","vendor/ocr/ort-wasm-simd-threaded.mjs","vendor/ocr/ort.wasm.bundle.min.mjs"];
// Same purpose, separately maintained: Learn keeps its own copy of these.
const learnOwn=["trocr-assets.mjs","vendor/ocr/NOTICE.txt","vendor/ocr/TROCR-NOTICE.txt"];
// Standalone owns its Capacitor native host; Learn iOS uses a separate
// origin-gated UIKit/WKWebView host with the same shared adapter contract.
// The meeting runtime is large and unused by the embedded recording/ASR gate;
// only shared section metadata, user-authorized playback and text UI are pinned.
const standaloneOnly=["_headers","src/platform-downloads-config.js","src/platform-downloads.js","notebooks.webmanifest","notebooks-192.png","notebooks-512.png","notebooks-sw.js","notebooks-sw-assets.js","pwa.css","src/notebooks-home.js","src/pwa-install.js","src/macos-download.js","src/macos-release-config.js","native-pencil-host.js","microsoft-auth-redirect.html","src/microsoft-auth-redirect.js","vendor/apple-signin.png","vendor/apple-signin-white.png","vendor/google-signin.png","vendor/google-signin-dark.png","vendor/google-signin-ios.png","vendor/google-signin-ios-dark.png"];
const embeddedFiles=dir=>listing(dir).filter(p=>!reused.includes(p)&&!learnOwn.includes(p)&&!standaloneOnly.includes(p)&&!p.startsWith("vendor/meeting-asr/")&&!p.startsWith("vendor/meeting-qwen/")&&!p.startsWith("vendor/meeting-ggml/")&&!p.startsWith("vendor/msal-")&&p!=="src/meeting-web-qwen.js"&&!p.startsWith("meeting-runtime-notices/")&&!hostFiles.includes(p));
const hostFiles=["src/host-cloud.js","src/learn-notebook-files.js","src/learn-folder.js","src/learn-pages.js","src/learn-headings.js"];
if(sync){
  assert.ok(source,"--sync needs an explicit reviewed source snapshot");
  const files=[...new Set([...embeddedFiles(source),...storageFiles])].sort();
  const records={};
  for(const p of files){
    assert.match(p,/^(?:index\.html|style\.css|src\/(?:vendor\/noble-hashes\/)?[\w.-]+|fonts\/[\w.-]+)$/);
    const bytes=readFileSync(join(from(p),p)),target=transform(p,bytes);
    mkdirSync(dirname(join(dest,p)),{recursive:true});writeFileSync(join(dest,p),target);
    records[p]={upstream:hash(bytes),learn:hash(target)};
  }
  for(const p of hostFiles)records[p]={upstream:null,learn:hash(readFileSync(join(dest,p)))};
  // Files upstream no longer ships.
  for(const p of listing(dest))if(!records[p])rmSync(join(dest,p));
  const shared={};
  for(const p of reused){const sha=hash(readFileSync(join(source,p)));assert.equal(hash(readFileSync(join(root,p))),sha,"Shared asset version mismatch "+p);shared[p]=sha;}
  writeFileSync(manifest,JSON.stringify({schemaVersion:1,revision:revision||null,storage:{revision:storageRevision||null,files:storageFiles},files:records,reused:shared},null,2)+"\n");
}
const pin=JSON.parse(readFileSync(manifest));assert.equal(pin.schemaVersion,1);
assert.deepEqual(listing(dest),Object.keys(pin.files).sort(),"Unexpected/missing vendored file");
for(const [p,entry] of Object.entries(pin.files)){
  const local=readFileSync(join(dest,p));assert.equal(hash(local),entry.learn,"Learn vendored file changed: "+p);
  if(source&&entry.upstream){const upstream=readFileSync(join(from(p),p));assert.equal(hash(upstream),entry.upstream,"Upstream file changed: "+p);assert.equal(hash(transform(p,upstream)),entry.learn,"Transformation changed: "+p);}
}
assert.deepEqual(pin.storage.files,storageFiles);
if(source)assert.deepEqual([...new Set([...embeddedFiles(source),...storageFiles])].sort(),Object.entries(pin.files).filter(([,v])=>v.upstream).map(([p])=>p).sort(),"Unexpected upstream browser asset");
for(const [p,sha] of Object.entries(pin.reused)){assert.equal(hash(readFileSync(join(root,p))),sha,"Reused shared model/PDF asset changed");if(source)assert.equal(hash(readFileSync(join(source,p))),sha);}
console.log("PASS: "+Object.keys(pin.files).length+" exact shared editor files and "+Object.keys(pin.reused).length+" reused PDF/OCR assets"+(source?" match the upstream snapshot and documented transforms.":"."));
