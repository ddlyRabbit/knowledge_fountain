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
      const save = async file => {
        const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const ink = (await (await doc.getPage(1)).getAnnotations()).filter(a => a.subtype === "Ink").length;
        await doc.destroy();
        window.uploads.push(ink);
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
    // "Save PDF" starts a sync now; the upload is held open by the fake account.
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
    // The held upload finishes; the background sync then uploads both marks.
    await page.evaluate(() => { window.release(); window.release = null; });
    await page.waitForFunction(() => window.uploads.length === 2 && window.release);
    assert.deepEqual(await page.evaluate(() => window.uploads), [1, 2]);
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
    console.log("PASS: web ink syncs in the background without blocking the pen or closing.");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
