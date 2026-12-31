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
      .end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/learn.css"><body></body>');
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
    const open = (reader = page) => reader.evaluate(async bytes => {
      const editor = await import("/annotate.mjs");
      const lib = await import("/vendor/pdfjs/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = location.origin + "/vendor/pdfjs/pdf.worker.min.mjs";
      editor.openReader(lib, new Blob([bytes], { type: "application/pdf" }), 1, "Layout.pdf", { key: "layout" });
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
    const phone = await browser.newPage({viewport:{width:390,height:768},isMobile:true,hasTouch:true});
    await phone.goto(origin + "/");
    await open(phone);
    const ready = () => phone.locator(".ink-paper[data-ready]").first().waitFor();
    await ready();
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type,...touchPoints) => cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
    async function swipe(x,y,dx,dy) {
      await touch("touchStart",{x,y});
      for (let i=1;i<=8;i++) await touch("touchMove",{x:x+dx*i/8,y:y+dy*i/8});
      await touch("touchEnd");
    }
    const tap = selector => phone.locator(".ink-reader "+selector).tap();
    const position = () => phone.locator(".ink-scroll").evaluate(s => [s.scrollLeft,s.scrollTop]);
    const current = () => phone.locator(".ink-reader input[type=number]").inputValue();
    const undo = phone.locator(".ink-reader #undo");
    for (const tool of ["pen","highlight","erase"]) {
      await tap("[data-tool="+tool+"]");
      await phone.locator(".ink-scroll").evaluate(s => s.scrollTop=0);
      await swipe(200,400,8,-120);
      assert.ok((await position())[1]>=110,tool+" lets a finger scroll");
      assert.ok(await undo.isDisabled(),"navigation left no ink");
      await phone.touchscreen.tap(160,310); // stop momentum
    }
    await tap("#more");
    await ready();
    await swipe(260,380,-74,0);
    await phone.touchscreen.tap(180,310);
    const x=(await position())[0];
    assert.ok(x>0,"can pan into the reading column");
    await tap("#lock-x");
    await swipe(110,400,75,-130);
    await phone.touchscreen.tap(180,310);
    assert.equal((await position())[0],x);
    await tap("#continuous");
    await ready();
    assert.equal(await phone.locator("#continuous").getAttribute("aria-pressed"),"false");
    assert.equal(await phone.locator("#continuous").evaluate(e=>getComputedStyle(e).backgroundColor),"rgba(0, 0, 0, 0)");
    const initial=Number(await current());
    await swipe(310,320,-200,8);
    await ready();
    assert.equal(Number(await current()),initial+1);
    assert.equal((await position())[0],x,"page turn preserves the locked column");
    await swipe(60,350,210,0);
    await ready();
    assert.equal(Number(await current()),initial);
    await phone.locator("[data-tool=highlight]").click();
    assert.equal(await phone.locator("[data-tool=highlight]").getAttribute("aria-pressed"),"true");
    await phone.locator(".ink-finger input").check();
    await swipe(70,280,200,10);
    assert.equal(Number(await current()),initial,"a finger stroke doesn't turn a page");
    assert.ok(await undo.isEnabled());
    await phone.locator("#undo").click();
    await touch("touchStart",{x:150,y:250,id:1},{x:240,y:250,id:2});
    await touch("touchMove",{x:120,y:250,id:1},{x:270,y:250,id:2});
    await touch("touchEnd");
    await ready();
    assert.equal(Number(await current()),initial);
    assert.ok(await undo.isDisabled(),"a pinch doesn't draw");
    assert.ok((await phone.locator(".ink-paper").first().boundingBox()).width>650,"pinch magnifies the PDF");
    await phone.locator(".ink-finger input").uncheck();
    await tap("#lock-x");
    const before=(await position())[0];
    await swipe(100,350,38,-55);
    assert.ok((await position())[0]<before,"unlock restores horizontal panning");
    await phone.close();
    console.log("PASS: touch scroll, lock, paged swipes, opt-in ink and pinch.");
    console.log("PASS: web PDF editor shows two pages side by side and zooms below 100%.");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
