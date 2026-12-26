// Verify the reproducibly pinned browser-only Notebooks engine. Normal CI does
// not need access to the other repository; updating the pin requires its
// exact source snapshot. Usage: node scripts/vendor-notebooks.mjs [--source
// /path/to/notebooks/web] [--sync] [--revision <git-sha>]
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,readdirSync,mkdirSync,statSync} from "node:fs";
import {join,dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../",import.meta.url)), dest=join(root,"notebooks");
const manifest=join(root,"notebooks-vendor.json"), args=process.argv.slice(2);
const source=args.includes("--source")?resolve(args[args.indexOf("--source")+1]):null;
const sync=args.includes("--sync"),revision=args.includes("--revision")?args[args.indexOf("--revision")+1]:null;
const hash=b=>createHash("sha256").update(b).digest("hex");
function listing(dir){return readdirSync(dir,{recursive:true}).filter(p=>statSync(join(dir,p)).isFile()).sort();}
const CLEANUP_MENU="toolsList.append(button('Restore original handwriting',()=>{close();return restoreCleanup();}),button('Handwriting language…',()=>{close();cleanupLanguageDialog();}),button('Selected handwriting / manual text…',()=>{close();manualCleanup();}));";
const CLEANUP_MENU_OFF="toolsList.append(button('Restore original handwriting',()=>{close();return restoreCleanup();}));if(!embedded)toolsList.append(button('Handwriting language…',()=>{close();cleanupLanguageDialog();}),button('Selected handwriting / manual text…',()=>{close();manualCleanup();}));";
const SEARCH_OCR="export async function searchRecognizer(language,signal,{download=false,progress=()=>{}}={}){";
function transform(p,bytes){
  if(p==="index.html")return Buffer.from(bytes.toString()
    .replace(/<!-- standalone-pwa-nav -->[\s\S]*?<!-- \/standalone-pwa-nav -->\r?\n?/g,"")
    .replace(/<!-- standalone-pwa-downloads -->[\s\S]*?<!-- \/standalone-pwa-downloads -->\r?\n?/g,"")
    .replace(/<!-- standalone-pwa-(head|script) -->[\s\S]*?<!-- \/standalone-pwa-\1 -->/g,""));
  if(p==="src/app.js"){
    const old="if(embedded){\n document.body.classList.add('embedded-notebooks');";
    const replacement=`if(embedded){
 // Learn Android does not request microphone permission. Existing voice notes remain playable.
 if(window.parent.tabletOffline){$('recordAudio').hidden=true;$('docSub').title='Voice recording is available on Learn web and in Notebooks.';}
${readFileSync(join(root,"scripts/notebooks-learn-chrome.js"),"utf8")} document.body.classList.add('embedded-notebooks');`;
    assert.ok(bytes.toString().includes(old),"Review upstream embedded mode before repinning");
    assert.ok(bytes.toString().includes(CLEANUP_MENU),"Review upstream handwriting menu before repinning");
    assert.ok(bytes.toString().includes("import('../local-ocr.mjs')"),"Review shared local OCR path before repinning");
    assert.ok(bytes.toString().includes("const scale=Math.min(aw/w,ah/h)*zoom;return {w:w*scale,h:h*scale};"),"Review adaptive writing-window and compact split fit before repinning");
    return Buffer.from(bytes.toString().replace(old,replacement)
      .replace("jump('Record voice note','recordAudio');","jump('Record voice note','recordAudio');if(embedded&&$('recordAudio').hidden)toolsList.append(el('p','Voice recording is available on Learn web and in Notebooks.',{class:'muted small'}));")
      .replace("jump('Lasso ink','lasso');","jump('Type text','insertText');jump('Insert image','insertImage');jump('Paper style','paperStyle');jump('Lasso ink','lasso');")
      .replace("const scale=Math.min(aw/w,ah/h)*zoom;return {w:w*scale,h:h*scale};","const scale=(embedded?aw/w:Math.min(aw/w,ah/h))*zoom;return {w:w*scale,h:h*scale};")
      .replace("import('../local-ocr.mjs')","import('../../local-ocr.mjs')")
      // Handwriting recognition is switched off in Learn; restoring earlier
      // cleaned-up ink stays available.
      .replace(CLEANUP_MENU,CLEANUP_MENU_OFF));
  }
  if(["src/reader.js","src/document-scan.js","src/pdf-export-core.js","src/link-import.js","src/section-export.js"].includes(p))return Buffer.from(bytes.toString().replaceAll("../vendor/pdf","../../vendor/pdf"));
  if(p==="src/search-content.js"){
    assert.ok(bytes.toString().includes(SEARCH_OCR),"Review upstream handwriting search before repinning");
    return Buffer.from(bytes.toString().replaceAll("../local-ocr.mjs","../../local-ocr.mjs").replace(SEARCH_OCR,SEARCH_OCR+"\n return null; // Handwriting recognition is switched off in Learn."));
  }
  if(p==="src/search-ui.js"){
    let text=bytes.toString();
    for(const [from,to] of [["Typed notes, PDF text and confidently recognized handwriting are indexed without changing your original ink. Optional on-device recognition can download a language model (up to 47 MB). Scanned PDFs", "Typed notes and PDF text are indexed without changing your original ink. Scanned PDFs"], ["this.renderResults(session),'primary'),enable,session.status", "this.renderResults(session),'primary'),session.status"]]){assert.ok(text.includes(from),"Review upstream search panel before repinning");text=text.replace(from,to);}
    return Buffer.from(text);
  }
  if(p==="src/handwriting.js"){
    const old="const bridgeDefault=()=>globalThis.Capacitor?.Plugins?.HandwritingNative;";
    const replacement=`const bridgeDefault=()=>{
  const own=globalThis.Capacitor?.Plugins?.HandwritingNative||globalThis.learnIOSHandwritingBridge;
  if(own)return own;
  // The pinned embedded editor may use the same on-device recognizer as the
  // Learn PDF reader, without exporting ink or obtaining cloud credentials.
  try{
    if(window.parent!==window&&window.parent.location.origin===window.location.origin&&
       new URLSearchParams(location.search).get('embed')==='1')
      return window.parent.Capacitor?.Plugins?.HandwritingNative||window.parent.learnIOSHandwritingBridge;
  }catch{}
};`;
    assert.ok(bytes.toString().includes(old),"Review upstream handwriting bridge before repinning");
    return Buffer.from(bytes.toString().replace(old,replacement));
  }
  if(p==="style.css"){
    return Buffer.concat([bytes,readFileSync(join(root,"scripts/notebooks-learn-theme.css"))]);
  }
  return bytes;
}
// Shared model runtime and license bytes are identical. Import them from
// Learn's existing root so the PDF reader and embedded notebooks use one
// local worker implementation/cache, with no duplicate model bundle.
const reused=["vendor/pdf-lib.mjs","vendor/pdf-lib-LICENSE.md","vendor/pdfjs/pdf.min.mjs","vendor/pdfjs/pdf.worker.min.mjs","vendor/pdfjs/LICENSE",
  "local-ocr.mjs","local-ocr-assets.mjs","local-ocr-worker.mjs","local-ocr-ctc.mjs",
  "vendor/ocr/LICENSE.txt","vendor/ocr/NOTICE.txt","vendor/ocr/ONNX-LICENSE.txt","vendor/ocr/latin-vocab.mjs","vendor/ocr/ort-wasm-simd-threaded.mjs","vendor/ocr/ort.wasm.bundle.min.mjs"];
// Standalone owns its Capacitor native host; Learn iOS uses a separate
// origin-gated UIKit/WKWebView host with the same shared adapter contract.
// The meeting runtime is large and unused by the embedded recording/ASR gate;
// only shared section metadata, user-authorized playback and text UI are pinned.
const standaloneOnly=["_headers","src/platform-downloads-config.js","src/platform-downloads.js","notebooks.webmanifest","notebooks-192.png","notebooks-512.png","notebooks-sw.js","notebooks-sw-assets.js","pwa.css","src/notebooks-home.js","src/pwa-install.js","src/macos-download.js","src/macos-release-config.js","native-pencil-host.js","microsoft-auth-redirect.html","src/microsoft-auth-redirect.js","vendor/apple-signin.png","vendor/apple-signin-white.png","vendor/google-signin.png","vendor/google-signin-dark.png","vendor/google-signin-ios.png","vendor/google-signin-ios-dark.png"];
const embeddedFiles=dir=>listing(dir).filter(p=>!reused.includes(p)&&!standaloneOnly.includes(p)&&!p.startsWith("vendor/meeting-asr/")&&!p.startsWith("vendor/meeting-qwen/")&&!p.startsWith("vendor/meeting-ggml/")&&!p.startsWith("vendor/msal-")&&!p.startsWith("src/vendor/noble-hashes/")&&p!=="src/meeting-web-qwen.js"&&!p.startsWith("meeting-runtime-notices/")&&!hostFiles.includes(p));
const hostFiles=["src/host-cloud.js"];
if(sync){
  assert.ok(source,"--sync needs an explicit reviewed source snapshot");
  const files=embeddedFiles(source);
  const records={};
  for(const p of files){
    assert.match(p,/^(?:index\.html|style\.css|src\/[\w.-]+|fonts\/[\w.-]+)$/);
    const bytes=readFileSync(join(source,p)),target=transform(p,bytes);
    mkdirSync(dirname(join(dest,p)),{recursive:true});writeFileSync(join(dest,p),target);
    records[p]={upstream:hash(bytes),learn:hash(target)};
  }
  for(const p of hostFiles)records[p]={upstream:null,learn:hash(readFileSync(join(dest,p)))};
  const shared={};
  for(const p of reused){const sha=hash(readFileSync(join(source,p)));assert.equal(hash(readFileSync(join(root,p))),sha,"Shared asset version mismatch "+p);shared[p]=sha;}
  writeFileSync(manifest,JSON.stringify({schemaVersion:1,revision:revision||null,files:records,reused:shared},null,2)+"\n");
}
const pin=JSON.parse(readFileSync(manifest));assert.equal(pin.schemaVersion,1);
assert.deepEqual(listing(dest),Object.keys(pin.files).sort(),"Unexpected/missing vendored file");
for(const [p,entry] of Object.entries(pin.files)){
  const local=readFileSync(join(dest,p));assert.equal(hash(local),entry.learn,"Learn vendored file changed: "+p);
  if(source&&entry.upstream){const upstream=readFileSync(join(source,p));assert.equal(hash(upstream),entry.upstream,"Upstream file changed: "+p);assert.equal(hash(transform(p,upstream)),entry.learn,"Transformation changed: "+p);}
}
if(source)assert.deepEqual(embeddedFiles(source),Object.entries(pin.files).filter(([,v])=>v.upstream).map(([p])=>p).sort(),"Unexpected upstream browser asset");
for(const [p,sha] of Object.entries(pin.reused)){assert.equal(hash(readFileSync(join(root,p))),sha,"Reused shared model/PDF asset changed");if(source)assert.equal(hash(readFileSync(join(source,p))),sha);}
console.log("PASS: "+Object.keys(pin.files).length+" exact shared editor files and "+Object.keys(pin.reused).length+" reused PDF/OCR assets"+(source?" match the upstream snapshot and documented transforms.":"."));
