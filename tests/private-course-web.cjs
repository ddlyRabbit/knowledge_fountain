// CHROMIUM_PATH=/path/to/chromium node tests/private-course-web.cjs
// The canonical origins are intercepted locally. No account or server is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const owner = { id: 42, login: "fixture-owner" };
const other = { id: 53, login: "fixture-other" };
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const course = structuredClone(published.courses.find(c => c.id === "python-robotics"));
const privateTitle = "Fixture private course";
function blankPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    ...Array(2).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 350] /Resources <<>> >>")
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((obj, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    return at;
  });
  return Buffer.from(body + `xref\n0 5\n0000000000 65535 f \n${offsets.map(i => String(i).padStart(10,"0") + " 00000 n \n").join("")}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
const pdf = blankPdf();
Object.assign(course, { id: "private-fixture", path: "/private-fixture/", title: privateTitle,
  progressKey: "som-private-fixture-progress-v1" });
for (const day of course.plan.days) for (const concept of day.concepts)
  if (concept.slug) concept.read = concept.read.replace("/python-robotics/", course.path);
const unslided = course.plan.days[0].concepts[0];
Object.assign(unslided,{title:"Video-only lecture",readOptions:[],watch:"https://www.youtube.com/watch?v=NrfIikpUVXQ",watchTitle:"Full recording"});
for (const key of ["slug","read","readTitle","watchSteps"]) delete unslided[key];
const pdfLesson = course.plan.days[0].concepts[1];
// This fixture tests a protected PDF both as a lesson and a Depth reference.
// Do not inherit book references from the evolving live Python course, whose
// optional online textbook no longer requires a PDF.
const pdfBook = "fixture-slides";
course.plan.booklist = [{id:pdfBook,title:"Fixture course slides",unit:"chapter"}];
course.plan.days[0].depth = "";
course.plan.days[0].refs = [{b:pdfBook,k:"chapter",x:"1",l:"Ch. 1",t:"Cached reading"}];
delete pdfLesson.slug;
Object.assign(pdfLesson, {title:"Annotatable slides",readOptions:[],readTitle:"Slides",
  read:api + "/courses/" + course.id + "/books/" + pdfBook + "#page=2"});


(async () => {
  const { homePage } = await import("../worker/src/home.js");
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,
      '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
    let who = null, requests = [], unavailable = true, holdPdf, awaitingPdf;
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile())
          return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account", "Access-Control-Allow-Methods": "GET, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      requests.push([url.pathname, req.headers()["x-learn-account"], req.headers().authorization]);
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: who } });
      if (!who || String(who.id) !== req.headers()["x-learn-account"])
        return route.fulfill({ status: 401, headers, json: {} });
      if (url.pathname === "/private-course-catalog/v1.json")
        return route.fulfill({ headers, json: { schemaVersion: 1, courses: who === owner ? [course] : [] } });
      if (url.pathname === "/courses/" + course.id + "/books")
        return route.fulfill({ headers, json: { books: [{ book: pdfBook, size: pdf.length, name:"Course slides.pdf", updated:1 }] } });
      if (url.pathname === "/courses/" + course.id + "/books/" + pdfBook) {
        if (holdPdf) { awaitingPdf(); await holdPdf; }
        return unavailable ? route.fulfill({ status:503, headers, json:{ error:"Slides temporarily unavailable." } })
          : route.fulfill({ headers, contentType:"application/pdf", body:pdf });
      }
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [] } });
    });
    const page = await context.newPage();
    const deepLink = origin + "/c++/?course=private-fixture";
    await page.goto(deepLink);
    await page.getByRole("heading", { name: "Course unavailable" }).waitFor();
    assert.match(await page.locator("main").innerText(), /sign in to Learn/);
    assert.doesNotMatch(await page.locator("main").innerText(), /enrolled account/);
    assert.equal(requests.filter(([p]) => p.includes("private-course-catalog")).length, 0);
    assert.equal(await page.getByText(privateTitle).count(), 0);
    assert.equal(await page.evaluate(() => window.PLAN), undefined);

    who = other;
    await page.reload();
    await page.getByRole("heading", { name: "Course unavailable" }).waitFor();
    assert.match(await page.locator("main").innerText(), /sign in to Learn/);
    assert.doesNotMatch(await page.locator("main").innerText(), /enrolled account/);
    assert.equal(await page.getByText(privateTitle).count(), 0);
    assert.equal(await page.evaluate(() => window.PLAN), undefined);

    who = owner;
    await page.goto(origin + "/");
    await page.getByRole("link", { name: privateTitle }).click();
    await page.getByRole("heading", { name: privateTitle, exact: true }).first().waitFor();
    assert.equal(await page.evaluate(() => window.hostedCourse.privateOwner), "42");
    assert.equal(await page.evaluate(() => Boolean(window.PLAN.days.length)), true);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("cpp-refresh-account-v1")).token), undefined);
    await page.waitForFunction(() => /fixture-owner/i.test(document.body.innerText));
    assert.ok(requests.some(([p,id]) => p === "/private-course-catalog/v1.json" && id === "42"));
    assert.ok(requests.every(([, , bearer]) => !bearer));
    await page.evaluate(() => location.hash = "#/books");
    await page.getByRole("heading",{name:"Course PDFs",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/^Read and annotate /}).count(),course.plan.booklist.length);
    assert.equal(await page.locator('input[type="file"]').count(),0);
    await page.evaluate(() => location.hash = "#/day/1");
    const watch = page.getByRole("button", {name:"Watch Video-only lecture",exact:true});
    await watch.waitFor();
    assert.equal(await watch.locator("xpath=ancestor::li[1]").locator('[data-source-kind="read"]').count(),0);
    await watch.click();
    assert.match(await page.locator(".p-body iframe").getAttribute("data-video-src"),/NrfIikpUVXQ/);

    await page.evaluate(() => { AbortSignal.timeout = undefined; });
    await page.getByRole("button",{name:"Close viewer",exact:true}).click();
    const slide = page.getByRole("button",{name:"Read Annotatable slides",exact:true});
    const reader = page.getByRole("dialog",{name:"Annotate PDF"});
    await slide.click();
    await page.getByText("Couldn’t open PDF. Slides temporarily unavailable.",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Annotate",exact:true}).count(),0);
    unavailable = false;
    let releasePdf;
    const seen = new Promise(resolve => { awaitingPdf = resolve; });
    holdPdf = new Promise(resolve => { releasePdf = resolve; });
    await page.getByRole("button",{name:"Retry",exact:true}).click();
    await seen;
    await page.getByText("Downloading PDF…",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Close viewer",exact:true}).click();
    const finishedPdf = page.waitForResponse(r => r.url().endsWith("/books/" + pdfBook) && r.status() === 200);
    releasePdf();
    await finishedPdf;
    holdPdf = null;

    await slide.click();
    await reader.waitFor();
    await page.waitForFunction(() => !document.querySelector(".day.open") &&
      document.querySelector(".ink-reader input[type=number]")?.value === "2" &&
      !document.querySelector(".ink-reader [data-tool=pen]")?.disabled);
    assert.equal(await reader.getByRole("button",{name:"Pen",exact:true}).isEnabled(),true);
    assert.equal(await page.getByText("Open your private annotatable copy.",{exact:true}).count(),0);
    await reader.getByRole("button",{name:"Close PDF editor",exact:true}).click();
    await reader.waitFor({state:"detached"});
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Read Annotatable slides");
    assert.equal(await page.locator(".day.open").count(),0);
    // Depth references the same file. Even when the download route is
    // unavailable, a cached chapter needs only an enrollment check.
    unavailable = true;
    const downloads = () => requests.filter(([p]) => p.endsWith("/books/" + pdfBook)).length;
    const before = downloads();
    await page.evaluate(() => {
      window.downloadUI = [];
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
          if (/Downloading PDF|^Retry$/.test(node.textContent)) window.downloadUI.push(node.textContent);
      }).observe(document.body,{subtree:true,childList:true});
    });
    await page.getByRole("button",{name:"Open Fixture course slides · Ch. 1 · Cached reading here",exact:true}).click();
    await reader.waitFor();
    await page.waitForFunction(() => !document.querySelector(".day.open") &&
      document.querySelector(".ink-reader input[type=number]")?.value === "1");
    assert.equal(downloads(),before);
    assert.deepEqual(await page.evaluate(() => window.downloadUI),[]);
    await reader.getByRole("button",{name:"Close PDF editor",exact:true}).click();
    await reader.waitFor({state:"detached"});
    const check = slide.locator("xpath=ancestor::li[1]").getByRole("checkbox");
    assert.equal(await check.isChecked(),false);
    await check.check();
    assert.equal(await check.isChecked(),true);



    who = null;
    await page.reload();
    await page.getByRole("heading", { name: "Course unavailable" }).waitFor();
    assert.match(await page.locator("main").innerText(), /sign in to Learn/);
    assert.doesNotMatch(await page.locator("main").innerText(), /enrolled account/);
    assert.equal(await page.getByText(privateTitle).count(), 0);
    await page.goto(origin + "/c++/");
    await page.getByRole("heading", { name: "C++ refresh", exact: true }).first().waitFor();
    assert.equal(await page.getByText(privateTitle).count(), 0);
    console.log("PASS: enrolled cookie owner discovers/opens course; guest, wrong owner, and stale browser identity cannot open it; public C++ unchanged");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
