// node tests/web-ink-sync.cjs
// Web PDF editor account sync: the pen keeps working while an upload is in
// flight, closing never waits, and the background upload carries every mark.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");

function fixture() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  return pdf + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/") {
    return res.writeHead(200, { "Content-Type": "text/html" })
      .end('<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/learn.css"><body></body>');
  }
  const file = path.resolve(ROOT, "." + url.pathname);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
});

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const confirms = [];
    page.on("dialog", d => { confirms.push(d.message()); d.accept(); });
    await page.goto(origin + "/");
    await page.evaluate(async bytes => {
      const editor = await import("/annotate.mjs");
      const lib = await import("/vendor/pdfjs/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = location.origin + "/vendor/pdfjs/pdf.worker.min.mjs";
      window.editor = editor;
      window.uploads = [];
      window.release = null;
      let revision = 1;
      // A slow account save: each upload waits until the test releases it.
      const save = async marks => {
        window.uploads.push(marks.length);
        await new Promise(resolve => { window.release = resolve; });
        revision++;
      };
      editor.openReader(lib, new Blob([bytes], { type: "application/pdf" }), 1, "Sync.pdf", save,
        { key: "sync-test", revision: () => revision });
    }, fixture());
    await page.locator(".ink-paper[data-ready]").first().waitFor();
    const pen = page.locator('.ink-paper[data-page="1"] canvas').last();
    const box = await pen.boundingBox();
    async function stroke(dy) {
      await page.mouse.move(box.x + 40, box.y + 60 + dy);
      await page.mouse.down();
      await page.mouse.move(box.x + 140, box.y + 90 + dy, { steps: 6 });
      await page.mouse.up();
    }
    const status = page.locator(".ink-reader [role=status]");

    await stroke(0);
    await status.filter({ hasText: "Saved on this device" }).waitFor();
    // "Save marks" starts a sync now; the upload is held open by the fake account.
    await page.locator(".ink-reader #save").click();
    await page.waitForFunction(() => window.uploads.length === 1 && window.release);
    await status.filter({ hasText: "Syncing to your account" }).waitFor();
    // The pen still works during the upload.
    await stroke(120);
    assert.ok(await page.locator(".ink-reader #undo").isEnabled(), "the new mark is pending and undoable");
    assert.ok(await page.locator(".ink-reader #close").isEnabled());
    // Closing does not wait for the upload, and asks nothing.
    await page.locator(".ink-reader #close").click();
    assert.equal(await page.locator(".ink-reader").count(), 0);
    assert.deepEqual(confirms, []);
    // The held upload finishes; the background sync then uploads only the new mark.
    await page.evaluate(() => { window.release(); window.release = null; });
    await page.waitForFunction(() => window.uploads.length === 2 && window.release);
    assert.deepEqual(await page.evaluate(() => window.uploads), [1, 1]);
    let settled = false;
    const done = page.evaluate(() => window.editor.settled("sync-test")).then(() => { settled = true; });
    await page.waitForTimeout(200);
    assert.equal(settled, false, "reopening waits for the background sync");
    await page.evaluate(() => window.release());
    await done;
    // Nothing is left in the local draft once the account has every mark.
    const drafts = await page.evaluate(() => new Promise(resolve => {
      const open = indexedDB.open("learn-reader-v1", 1);
      open.onsuccess = () => {
        const all = open.result.transaction("drafts").objectStore("drafts").getAll();
        all.onsuccess = () => { resolve(all.result.length); open.result.close(); };
      };
    }));
    assert.equal(drafts, 0);
    // Two independent browser stores plus the production Worker routes on SQLite.
    const {DatabaseSync}=require("node:sqlite");
    const {default:worker}=await import("../worker/src/index.js");
    const {sha256Hex}=await import("../worker/src/s3.js");
    const sqlite=new DatabaseSync(":memory:");
    const DB={
      prepare(sql){
        function bound(args){
          return {
            bind(...params){return bound(params)},
            async first(){return sqlite.prepare(sql).get(...args)||null},
            async all(){return {results:sqlite.prepare(sql).all(...args)}},
            async run(){return sqlite.prepare(sql).run(...args)}
          };
        }
        return bound([]);
      },
      async batch(list){for(const statement of list)await statement.run()}
    };
    const token="test_ink_profile_000000000001";
    await worker.fetch(new Request("https://api.societyofmind.co/me"),{DB});
    sqlite.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(12,"learner",0,0);
    sqlite.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(await sha256Hex(token),12,0,Date.now()+360000);
    const other=await browser.newPage({viewport:{width:1100,height:900}});
    await other.goto(origin+"/");
    for(const device of [page,other]){
      await device.exposeFunction("account",async(path,{method,body,headers})=>{
        assert.ok(path.startsWith("/books/emc/ink?doc="));
        const response=await worker.fetch(new Request("https://api.societyofmind.co"+path,
          {method,body,headers:{...headers,Authorization:"Bearer "+token}}),{DB});
        return {status:response.status,body:await response.text()};
      });
      await device.evaluate(async bytes=>{
        const {digest,openLayer}=await import("/ink-layer.mjs");
        const editor=await import("/annotate.mjs");
        const lib=await import("/vendor/pdfjs/pdf.min.mjs");
        lib.GlobalWorkerOptions.workerSrc=location.origin+"/vendor/pdfjs/pdf.worker.min.mjs";
        const blob=new Blob([bytes],{type:"application/pdf"});
        const hash=await digest(blob);
        const request=async(url,{method,headers,body})=>{
          if(window.offline)throw Error("Offline");
          const result=await account(url,{method,headers,body});
          return new Response(result.body,{status:result.status});
        };
        window.load=()=>openLayer(["12","cpp","emc"],hash,request);
        window.show=async()=>{
          const layer=await load();
          await editor.openReader(lib,blob,1,"Shared.pdf",async marks=>{
            await layer.edit(marks);
            return layer.sync();
          },{key:"shared",revision:()=>hash,layer});
        };
      },fixture());
    }
    const open=async device=>{
      await device.evaluate(()=>show());
      await device.locator(".ink-paper[data-ready]").first().waitFor();
    };
    const pixels=device=>device.locator('.ink-paper canvas').last().evaluate(c=>c.toDataURL());
    await open(page);
    await stroke(0);
    const before=await pixels(page);
    await page.locator("#save").click();
    await status.filter({hasText:"Synced to your account."}).waitFor();
    await open(other);
    assert.ok(before===await pixels(other),"reopened stroke changed pixel coverage");
    const fromWeb=await other.evaluate(async()=> (await load()).marks[0]);
    assert.ok(fromWeb.samples.length>4 && fromWeb.outlines.length>1);
    await other.locator("#close").click();
    // An Android-style pressure stroke, created offline, must sync without
    // round-tripping it through the browser's nib generator.
    const native=await other.evaluate(async id=>{
      window.offline=true;
      const layer=await load();
      const mark={inkId:crypto.randomUUID(),created:Date.now(),page:1,brush:"pen",tool:"InputToolType.STYLUS",
        points:[.1,.3,.2,.3],samples:[0,.2,0,1,15,.8,.1,1],width:.015,color:[22,18,206],opacity:1,
        outlines:[[.1,.299,.2,.29,.2,.31,.1,.301]],
        native:{frame:[0,0,100,100],xy:[10,30,20,30],size:1.5,epsilon:.1,argb:-1,unit:0}};
      await layer.edit([mark],[id]);
      await layer.sync();
      window.offline=false;
      return mark;
    },fromWeb.inkId);
    assert.deepEqual(await page.evaluate(async()=> (await load()).marks),[fromWeb]);
    await other.evaluate(()=>load());
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await page.waitForFunction(()=>{
      const c=document.querySelector(".ink-paper canvas:last-child");
      return c?.getContext("2d").getImageData(Math.round(c.width*.18),Math.round(c.height*.3),1,1).data[3]===255;
    });
    const refreshed=await pixels(page);
    await page.locator("#close").click();
    assert.deepEqual(await page.evaluate(async()=> (await load()).marks),[native]);
    await open(page);
    await open(other);
    assert.ok(refreshed===await pixels(page),"open-reader sync differed from reopening");
    assert.ok(await pixels(page)===await pixels(other),"native contours changed between stores");
    const alpha=await pen.evaluate(c=>c.getContext("2d").getImageData(Math.round(c.width*.18),Math.round(c.height*.3),1,1).data[3]);
    assert.equal(alpha,255);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM books").get().n,0);
    sqlite.close();
    console.log("PASS: two independent stores, offline edits, Android shape and sample fidelity, erasure, pixel parity and unchanged PDF storage.");
    console.log("PASS: web ink syncs in the background without blocking the pen or closing.");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
