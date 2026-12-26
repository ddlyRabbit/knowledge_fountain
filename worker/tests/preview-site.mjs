import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import test from "node:test";
import { previewAsset, isPublicPreviewFile } from "../src/preview-site.js";
import {readFileSync} from "node:fs";
import worker from "../src/index.js";

const revision = "a".repeat(40);
test("preview assets are isolated to the bundle and identify the branch revision", async () => {
  const file="python-robotics/read/lessons/test-the-report.html";
  const files={ [file]:btoa("<h1>Branch HTML</h1>"), "worker/wrangler.toml":btoa("not public") };
  const r=previewAsset(file, {method:"GET"}, files, revision);
  assert.equal(r.headers.get("Content-Type"), "text/html; charset=utf-8");
  assert.equal(r.headers.get("X-Learn-Preview-Revision"), revision);
  assert.equal(r.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.match(await r.text(), /Branch HTML/);
  assert.equal(await previewAsset(file, {method:"HEAD"}, files, revision).text(), "");
  for (const path of ["worker/wrangler.toml", "read/../worker-config", "read/.htaccess", "read/%2e%2e/example", "index.html"]) {
    assert.equal(previewAsset(path, {}, files, revision).status, 404);
  }
  assert.equal(previewAsset("index.html", {}, files, "").status, 503);
});

test("guest preview renders a website and cannot reach sign-in, DB or upload handlers", async () => {
  const origin = "https://learn-fixture.example.workers.dev";
  const env = { LEARN_PREVIEW: "1", get DB() { assert.fail("Preview routes must not access the database"); } };
  const q = (path, method = "GET") => worker.fetch(new Request(origin + path, { method }), env);
  const home = await q("/");
  assert.equal(home.status, 200);
  assert.match(home.headers.get("Content-Security-Policy"), /connect-src 'self'/);
  assert.equal(home.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.match(await home.text(), /PR preview · Guest only/);
  assert.equal((await q("/login")).status, 404);
  assert.equal((await q("/state", "PUT")).status, 405);
  assert.equal((await q("/books/think-python", "POST")).status, 405);
  worker.scheduled(null, env, { waitUntil() { assert.fail("Production maintenance must not run"); } });
  const liveAPI=await worker.fetch(new Request("https://api.societyofmind.co/"), {});
  assert.equal((await liveAPI.json()).ok, true);
});

test("compressed preview modules are returned as JavaScript", async () => {
  const code="export const test = true;";
  for(const file of ["vendor/pdf-lib.mjs","handwriting-cleanup.mjs","handwriting-recognition.mjs","page-cleanup.mjs","local-ocr.mjs","local-ocr-assets.mjs","local-ocr-worker.mjs","local-ocr-ctc.mjs","trocr.mjs","trocr-assets.mjs","trocr-worker.mjs","vendor/ocr/ort.wasm.bundle.min.mjs","vendor/ocr/ort-wasm-simd-threaded.mjs","vendor/ocr/latin-vocab.mjs","vendor/handwriting/caveat-outline.mjs","ink-codec.mjs","ink-codec-worker.mjs","ink-wire.mjs","private-course-client.mjs","course-web.mjs","course-catalog.mjs","notebook-copies.mjs"]) {
    const response=previewAsset(file,{}, { [file]:"gzip:"+gzipSync(code).toString("base64") },revision);
    assert.equal(response.headers.get("Content-Type"),"application/javascript; charset=utf-8");
    assert.equal(await response.text(),code);
  }
  const license=previewAsset("vendor/handwriting/OFL.txt",{}, {"vendor/handwriting/OFL.txt":Buffer.from("SIL OFL").toString("base64")},revision);
  assert.equal(license.headers.get("Content-Type"),"text/plain; charset=utf-8");
  assert.equal(await license.text(),"SIL OFL");
});

// A 200 course shell is not sufficient: all static module imports must be
// bundled, otherwise the deployed guest preview has an empty main view.
test("guest course entry has every static module dependency in preview assets",()=>{
  for(const file of ["course-web.mjs","private-course-client.mjs","course-catalog.mjs"]){
    assert.ok(isPublicPreviewFile(file),file);
    const source=readFileSync(new URL("../../"+file,import.meta.url),"utf8");
    for(const m of source.matchAll(/from\s+["']\.\/([^"']+)["']/g)) assert.ok(isPublicPreviewFile(m[1]),file+" imports "+m[1]);
  }
});

test("compressed page and stylesheet bytes retain type, content and preview safety",async()=>{
  const pairs = [["index.html","text/html; charset=utf-8","<!doctype html><title>Learn preview</title>"],
    ["notebooks/src/tracker-section.css","text/css; charset=utf-8",".som-tracker { display: grid }"]];
  for(const [file,mime,source] of pairs){
    const r=previewAsset(file,{}, {[file]:"gzip:"+gzipSync(source).toString("base64")},revision);
    assert.equal(r.headers.get("Content-Type"),mime);
    assert.equal(r.headers.get("Cache-Control"),"no-store");
    assert.equal(r.headers.get("X-Robots-Tag"),"noindex, nofollow");
    assert.equal(r.headers.get("Content-Encoding"),null);
    assert.equal(await r.text(),source);
  }
});

test("the preview bundle stays inside its size budget", async () => {
  const {execFileSync}=await import("node:child_process"),root=new URL("../../",import.meta.url);let size=0;
  for(const file of execFileSync("git",["ls-files","-z"],{cwd:root,encoding:"utf8"}).split("\0").filter(isPublicPreviewFile)){const raw=readFileSync(new URL(file,root));size+=Math.min(raw.length,gzipSync(raw).length);}
  // Same limit as scripts/pin-preview.mjs, which otherwise fails only on Cloudflare.
  assert.ok(size<=3*1024*1024,"Preview assets: "+size+" bytes");
});
