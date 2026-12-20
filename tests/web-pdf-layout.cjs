// node tests/web-pdf-layout.cjs
// Web PDF editor layout: two pages side by side, and zoom below 100%.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");

function fixture() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R] /Count 4 >>",
    ...Array(4).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>"),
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
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto(origin + "/");
    const open = () => page.evaluate(async bytes => {
      const editor = await import("/annotate.mjs");
      const lib = await import("/vendor/pdfjs/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = location.origin + "/vendor/pdfjs/pdf.worker.min.mjs";
      editor.openReader(lib, new Blob([bytes], { type: "application/pdf" }), 1, "Layout.pdf", null, { key: "layout", revision: () => 1 });
    }, fixture());
    await open();
    await page.locator(".ink-paper[data-ready]").first().waitFor();
    const width = () => page.locator(".ink-paper").first().evaluate(e => e.getBoundingClientRect().width);
    const tops = () => page.locator(".ink-paper").evaluateAll(es => es.map(e => Math.round(e.getBoundingClientRect().top)));
    const single = await width();

    // Two pages side by side, scrolling continuously; Next moves by two pages.
    await page.locator(".ink-reader #spread").click();
    await page.locator('.ink-paper[data-page="2"]').waitFor();
    assert.equal(await page.locator(".ink-reader #spread").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".ink-reader #continuous").getAttribute("aria-pressed"), "true");
    const rows = await tops();
    assert.equal(rows.length, 4);
    assert.equal(rows[0], rows[1]); assert.equal(rows[2], rows[3]); assert.ok(rows[2] > rows[0]);
    assert.ok(await width() < single * 0.6, "each page takes half the width");
    await page.locator(".ink-reader #next").click();
    assert.equal(await page.locator(".ink-reader input[type=number]").inputValue(), "3");
    // Zoomed in, the pages stay paired.
    await page.locator(".ink-reader #more").click();
    await page.waitForFunction(() => document.querySelectorAll(".ink-paper").length === 4);
    const zoomedRows = await tops();
    assert.equal(zoomedRows[0], zoomedRows[1]);

    // Back to one page, then zoom below 100%.
    await page.locator(".ink-reader #fit").click();
    await page.locator(".ink-reader #spread").click();
    await page.waitForFunction(() => !document.querySelector(".ink-scroll.spread"));
    const fitted = await width();
    await page.locator(".ink-reader #less").click();
    await page.waitForFunction(w => document.querySelector(".ink-paper").getBoundingClientRect().width < w - 10, fitted);
    for (let i = 0; i < 3; i++) if (await page.locator(".ink-reader #less").isEnabled()) await page.locator(".ink-reader #less").click();
    assert.ok(await page.locator(".ink-reader #less").isDisabled(), "stops at 50%");
    assert.ok(Math.abs(await width() - fitted * 0.5) < 3, "50% of the fitted width");
    const box = await page.locator(".ink-paper").first().boundingBox(), view = await page.locator(".ink-scroll").boundingBox();
    assert.ok(Math.abs((box.x + box.width / 2) - (view.x + view.width / 2)) < 20, "a narrow page is centred");

    // The two-page choice is remembered.
    await page.locator(".ink-reader #spread").click();
    await page.locator(".ink-reader #close").click();
    await open();
    await page.locator(".ink-paper[data-ready]").first().waitFor();
    assert.equal(await page.locator(".ink-reader #spread").getAttribute("aria-pressed"), "true");
    console.log("PASS: web PDF editor shows two pages side by side and zooms below 100%.");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
