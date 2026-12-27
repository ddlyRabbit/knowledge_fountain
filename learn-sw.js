// Only the public shell is handled here. Course data is validated by the
// renderer. Auth, user PDFs, API requests and third-party content bypass us.
const prefix="learn-public-shell-";
const version=prefix+"47";
const root="/c++/";
const lazyAssets=new Set(["vendor/ocr/ort.wasm.bundle.min.mjs","vendor/ocr/ort-wasm-simd-threaded.mjs","vendor/ocr/latin-vocab.mjs"].map(x=>root+x));
const assets=new Set([
  "learn.webmanifest","layers.svg","learn-192.png","learn-512.png",
  "tour.mjs","sign-in.mjs","tour.css","account-delete.mjs","vendor/apple-signin.png","vendor/apple-signin-white.png","vendor/google-signin.png","vendor/google-signin-dark.png","vendor/google-signin-ios.png","vendor/google-signin-ios-dark.png","learn-web-session.js","books.js","course-web.mjs","app.js","learn.css","style.css",
  "vendor/cytoscape-3.33.1.mjs","concept-layout.mjs","concept-mind.mjs","concept-graph.mjs","concept-registry.mjs","concept-mind.css",
  "membership-client.mjs","membership-key.mjs","membership-learn.mjs","study-mode.mjs","study-mode.css","drive-session.mjs","course-notebook-setup.mjs","study.css","study.mjs","web-study.mjs","pwa-install.mjs","learn-release-policy.mjs","course-catalog.mjs","private-course-client.mjs","private-course-validate-worker.mjs","private-course-zip.mjs","private-course-format.mjs","private-course-store.mjs","private-course-picker.mjs","private-course-template.mjs","private-course-ui.mjs","private-course-progress.mjs","private-course-pdf.mjs","private-course.css","daily-quiz.mjs","quiz.mjs","annotate.mjs","ink-layer.mjs","ink-codec.mjs","ink-codec-worker.mjs","ink-wire.mjs","handwriting-recognition.mjs","handwriting-cleanup.mjs","vendor/handwriting/caveat-outline.mjs","vendor/handwriting/OFL.txt","vendor/pdf-lib.mjs","progress-sync.mjs","vendor/pdfjs/pdf.min.mjs","vendor/pdfjs/pdf.worker.min.mjs","page-cleanup.mjs","local-ocr.mjs","local-ocr-assets.mjs","local-ocr-worker.mjs","local-ocr-ctc.mjs","trocr.mjs","trocr-assets.mjs","trocr-worker.mjs",
  "alpine.webp","observatory.webp"
].map(x=>root+x));
const notebookAssets=new Set(["notebooks/fonts/Carlito-Bold.ttf","notebooks/fonts/Carlito-OFL.txt","notebooks/fonts/Carlito-Regular.ttf","notebooks/fonts/Caveat-Bold.ttf","notebooks/fonts/Caveat-OFL.txt","notebooks/fonts/Caveat-Regular.ttf","notebooks/fonts/CourierPrime-Bold.ttf","notebooks/fonts/CourierPrime-OFL.txt","notebooks/fonts/CourierPrime-Regular.ttf","notebooks/fonts/DancingScript-OFL.txt","notebooks/fonts/DancingScript.ttf","notebooks/fonts/Lora-OFL.txt","notebooks/fonts/Lora.ttf","notebooks/fonts/Nunito-OFL.txt","notebooks/fonts/Nunito.ttf","notebooks/fonts/Oswald-OFL.txt","notebooks/fonts/Oswald.ttf","notebooks/fonts/PatrickHand-OFL.txt","notebooks/fonts/PatrickHand-Regular.ttf","notebooks/fonts/PlayfairDisplay-OFL.txt","notebooks/fonts/PlayfairDisplay.ttf","notebooks/fonts/Poppins-Bold.ttf","notebooks/fonts/Poppins-OFL.txt","notebooks/fonts/Poppins-Regular.ttf","notebooks/fonts/RobotoSlab-LICENSE.txt","notebooks/fonts/RobotoSlab.ttf","notebooks/index.html","notebooks/src/account.js","notebooks/src/app.js","notebooks/src/audio.js","notebooks/src/bulk-export.js","notebooks/src/camera.js","notebooks/src/clipboard.js","notebooks/src/cloud.js","notebooks/src/color-picker.js","notebooks/src/config.js","notebooks/src/continuous-pages.js","notebooks/src/course-notebooks.js","notebooks/src/course-pdfs.js","notebooks/src/document-scan.js","notebooks/src/edit-order.js","notebooks/src/editable-archive.js","notebooks/src/find-bar.js","notebooks/src/folder-lock.js","notebooks/src/folder-model.js","notebooks/src/folder-ui.js","notebooks/src/font-menu.js","notebooks/src/fonts.js","notebooks/src/grammar-regex.js","notebooks/src/handwriting.js","notebooks/src/host-cloud.js","notebooks/src/ink-pako-LICENSE.txt","notebooks/src/ink-pako.js","notebooks/src/ink-tools.js","notebooks/src/ink.js","notebooks/src/learn-folder.js","notebooks/src/learn-headings.js","notebooks/src/learn-notebook-files.js","notebooks/src/learn-pages.js","notebooks/src/library.js","notebooks/src/link-import.js","notebooks/src/meeting-ai-pack.js","notebooks/src/meeting-archive-audio.js","notebooks/src/meeting-asr-models.js","notebooks/src/meeting-asr-window.js","notebooks/src/meeting-asr-worker.js","notebooks/src/meeting-asr.js","notebooks/src/meeting-audio-import.js","notebooks/src/meeting-capture.js","notebooks/src/meeting-compose.js","notebooks/src/meeting-ggml-engine.js","notebooks/src/meeting-ggml-model.js","notebooks/src/meeting-ggml-opfs.js","notebooks/src/meeting-ggml-selftest.js","notebooks/src/meeting-ggml-webgpu-gate.js","notebooks/src/meeting-ggml-worker.js","notebooks/src/meeting-header.js","notebooks/src/meeting-language.js","notebooks/src/meeting-model.js","notebooks/src/meeting-native-android-speech.js","notebooks/src/meeting-native-audio-import.js","notebooks/src/meeting-native-inference.js","notebooks/src/meeting-note-evidence.js","notebooks/src/meeting-nudge.js","notebooks/src/meeting-online-capture.js","notebooks/src/meeting-overlay.js","notebooks/src/meeting-processing-eligibility.js","notebooks/src/meeting-processing-queue.js","notebooks/src/meeting-qwen-grounding.js","notebooks/src/meeting-recording-journal.js","notebooks/src/meeting-section.css","notebooks/src/meeting-section.js","notebooks/src/meeting-speakers.js","notebooks/src/meeting-speech-selector.js","notebooks/src/meeting-storage.js","notebooks/src/meeting-sustained-switch.js","notebooks/src/meeting-template-gate.js","notebooks/src/meeting-vad.js","notebooks/src/meeting-web-ggml.js","notebooks/src/membership-client.js","notebooks/src/membership-key.js","notebooks/src/native-device.js","notebooks/src/native-meeting-audio.js","notebooks/src/native-pencil-adapter.js","notebooks/src/notebook-files.js","notebooks/src/notebook-lock.js","notebooks/src/object-history.js","notebooks/src/object-model.js","notebooks/src/objects.js","notebooks/src/obsidian-import.js","notebooks/src/page-cleanup.js","notebooks/src/paper.js","notebooks/src/pasted-summary.js","notebooks/src/pdf-byte-source.js","notebooks/src/pdf-export-core.js","notebooks/src/pdf-export-worker.js","notebooks/src/phone-gemma.js","notebooks/src/preset-authority.js","notebooks/src/primary-language.js","notebooks/src/reader.js","notebooks/src/release-policy-config.js","notebooks/src/release-policy-ui.js","notebooks/src/release-policy.js","notebooks/src/reliability-ui.js","notebooks/src/search-client.js","notebooks/src/search-content.js","notebooks/src/search-index.js","notebooks/src/search-ui.js","notebooks/src/search-worker.js","notebooks/src/section-export.js","notebooks/src/section-model.js","notebooks/src/section-templates.js","notebooks/src/share-output.js","notebooks/src/stay-awake.js","notebooks/src/storage-action-ui.js","notebooks/src/stored-zip.js","notebooks/src/study.js","notebooks/src/sync.js","notebooks/src/text-blocks.js","notebooks/src/text-models.js","notebooks/src/tour.js","notebooks/src/tracker-section.css","notebooks/src/tracker-section.js","notebooks/src/trash-model.js","notebooks/src/updates.js","notebooks/src/vendor/noble-hashes/LICENSE","notebooks/src/vendor/noble-hashes/_md.js","notebooks/src/vendor/noble-hashes/_u64.js","notebooks/src/vendor/noble-hashes/sha2.js","notebooks/src/vendor/noble-hashes/utils.js","notebooks/src/web-cloud-config.js","notebooks/src/web-google-drive.js","notebooks/src/web-microsoft-drive.js","notebooks/style.css"].map(x=>root+x));
function shellKey(url,mode) {
  if(url.origin!==self.location.origin)return;
  const path=url.pathname;
  if(assets.has(path)||lazyAssets.has(path)||notebookAssets.has(path))return path;
  if(mode!=="navigate")return;
  if(path==="/"||path==="/index.html")return "/";
  if(path==="/privacy/")return path;
  // Public and enrolled courses share a generic entry HTML. Never store
  // a navigation response containing account parameters or course content.
  if(/^\/[a-z0-9][a-z0-9+_-]*\/(?:index\.html)?$/.test(path))return root;
}
async function fresh(path){
  const response=await fetch(path===root ? root+"?shell=1" : path,{credentials:"omit",redirect:"error",cache:"no-cache"});
  const mime=response.headers.get("content-type")||"";
  if(!response.ok || response.redirected || /no-store|private/i.test(response.headers.get("cache-control")||"") ||
    (path.endsWith("/") || path.endsWith("/notebooks/index.html") ? !mime.includes("text/html") : mime.includes("text/html")))throw Error("Unavailable shell asset "+path);
  return response;
}
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(version);
  await Promise.all(["/",root,"/privacy/",...assets].map(async path=>{
    await cache.put(path,await fresh(path));
  }));
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("message",event=>{
  if(event.data==="activate-learn")event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET"||request.headers.has("authorization")||request.headers.has("range"))return;
  const url=new URL(request.url);
  const key=shellKey(url,request.mode);
  if(!key)return;
  // Only serve the generic course shell for known public paths.
  const cache=caches.open(version);
  const lookup=(async()=>{
    if(key===root && ![root,root+"index.html"].includes(url.pathname)){
      const saved=await (await caches.open("learn-web-catalog-v1")).match("/course-catalog/v1.json?cap=optional-read");
      if(!saved||!(await saved.json()).courses.some(c=>c.status==="available"&&c.path===url.pathname.replace(/index\.html$/,"")))return;
    }
    return (await cache).match(key);
  })().catch(()=>null);
  // Navigation HTML describes the requested course. Keep only the generic
  // offline shell in the shared cache, never a course or an account URL.
  if(key===root){
    event.respondWith(fetch(request).catch(async error=>{
      const fallback=await lookup;
      if(fallback)return fallback;
      throw error;
    }));
    return;
  }
  const update=lookup.then(async hit=>{
    if(!hit){
      if(!notebookAssets.has(key)&&!lazyAssets.has(key))return fetch(request);
      const response=await fresh(key);await (await cache).put(key,response.clone());return response;
    }
    const response=await fresh(key);
    await (await cache).put(key,response);
  });
  event.waitUntil(update.catch(()=>{}));
  event.respondWith(lookup.then(hit=>hit||update));
});
