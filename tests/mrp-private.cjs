// CHROMIUM_PATH=/path/to/chromium node tests/mrp-private.cjs
// Multi-robot planning as a private course: hosted PDFs open in the reader,
// and the two books Learn can't host are added by the learner. The canonical
// origins are intercepted locally. No account or server is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const owner = { id: 42, login: "fixture-owner" };
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";

function blankPdf() {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 350] /Resources <<>> >>"];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((obj, i) => { const at = body.length; body += `${i + 1} 0 obj\n${obj}\nendobj\n`; return at; });
  return Buffer.from(body + `xref\n0 4\n0000000000 65535 f \n${offsets.map(i => String(i).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
const pdf = blankPdf();

(async () => {
  const { manifest } = await import("../multi-robot-planning/tools/build-course.mjs");
  const course = await manifest();
  const scope = "/courses/" + course.id;
  const hosted = course.plan.booklist.filter(b => b.unit !== "your copy");
  const own = course.plan.booklist.filter(b => b.unit === "your copy");
  const deckIds = hosted.filter(b => b.id.startsWith("marl-")).map(b => b.id);
  assert.equal(deckIds.length, 9);
  assert.deepEqual(course.plan.days.slice(18,21).flatMap(d => d.concepts.flatMap(c => c.readOptions))
    .filter(o => o.title.startsWith("Slides")).map(o => o.url), deckIds.map(id => api + scope + "/books/" + id));
  assert.deepEqual(own.map(b => b.id), ["springer-handbook", "korsah-2013"]);
  assert.ok(!published.courses.some(c => c.id === "multi-robot-planning"), "the public course is retired");
  // Every Read is a hosted, annotatable course PDF.
  for (const day of course.plan.days) for (const c of day.concepts) if (c.read)
    assert.ok(c.read.startsWith(api + scope + "/books/") || /smart-mapf/.test(c.read), c.id + " " + c.read);
  assert.ok(!JSON.stringify(course).includes("Lecture 18 lab") && !JSON.stringify(course).includes("No ready public exercise"));

  const { homePage } = await import("../worker/src/home.js");
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i, '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const requests = [], uploads = new Map();
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account, X-Book-Name, X-Base-Revision",
        "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      requests.push([req.method(), url.pathname]);
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: owner } });
      if (url.pathname === "/private-course-catalog/v1.json") return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      if (url.pathname === scope + "/books") return route.fulfill({ headers, json: { books: [
        ...hosted.map(b => ({ book: b.id, size: pdf.length, name: b.id + ".pdf", updated: 1 })),
        ...[...uploads].map(([book, row]) => ({ book, ...row })),
      ] } });
      const book = url.pathname.startsWith(scope + "/books/") && url.pathname.slice((scope + "/books/").length);
      if (book && !book.includes("/")) {
        if (req.method() === "PUT") {
          const row = { size: req.postDataBuffer().length, name: book + ".pdf", updated: Date.now() };
          uploads.set(book, row);
          return route.fulfill({ headers, json: { updated: row.updated } });
        }
        if (hosted.some(b => b.id === book) || uploads.has(book)) return route.fulfill({ headers, contentType: "application/pdf", body: pdf });
        return route.fulfill({ status: 404, headers, json: { error: "Unknown book." } });
      }
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : url.pathname.endsWith("/ink") ? { changes: [], more: false } : {} });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.goto(origin + "/");
    // Card, 25 days and every Build brief, shared with the previous public checks.
    await require("./mrp-briefs.cjs")(page, course.plan.days);
    assert.equal(await page.evaluate(() => window.hostedCourse.privateOwner), "42");
    // Labels: no invented "lab" day, capstones are projects, setup is a warm-up.
    assert.deepEqual(course.plan.days.filter(d => /Lecture 18/.test(d.label)).map(d => d.label), ["Lecture 18, part 1", "Lecture 18, part 2"]);
    assert.deepEqual(course.plan.days.filter(d => d.kind === "project").map(d => d.label), ["Capstone 1", "Capstone 2"]);
    assert.equal(course.plan.days[0].kind, "warmup");

    // A hosted Read opens in the annotation reader at its page.
    await page.evaluate(() => location.hash = "#/day/20");
    const read = page.getByRole("button", { name: "Read Learning MAPF policies from RL and demonstrations", exact: true });
    await read.click();
    const reader = page.getByRole("dialog", { name: "Annotate PDF" });
    await reader.waitFor();
    assert.ok(requests.some(([m, p]) => m === "GET" && p === scope + "/books/sartoretti-2019"));
    await reader.getByRole("button", { name: "Close PDF editor", exact: true }).click();
    await reader.waitFor({ state: "detached" });

    await page.setViewportSize({width:360,height:800});
    for (const [day, id] of [[19,"marl-ch1"], [20,"marl-ch9-part1"], [21,"marl-ch9-part2"]]) {
      await page.evaluate(n => location.hash = "#/day/" + n, day);
      await page.waitForFunction(n => document.querySelector(".day-switch label")?.textContent.startsWith("Day "+n+" of"),day);
      assert.doesNotMatch(await page.locator(".day-meta").innerText(), /Practice|lab/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
      const title = course.plan.days[day-1].concepts[0].readOptions.find(o => o.url.endsWith("/"+id)).title;
      await page.getByRole("button", {name:"Read " + title}).click();
      await reader.waitFor();
      assert.ok(requests.some(([m,p]) => m === "GET" && p === scope + "/books/" + id));
      await reader.getByRole("button", { name:"Close PDF editor" }).click();
      await reader.waitFor({ state:"detached" });
    }
    // Day 2 takes the learner directly to the handbook upload.
    await page.evaluate(() => location.hash = "#/day/2");
    await page.locator(".sec-depth .open").click();
    await page.getByRole("heading", { name: "Course PDFs", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /^Read and annotate / }).count(), hosted.length);
    await page.getByRole("heading", { name: "Your copies", exact: true }).waitFor();
    assert.equal(await page.locator('input[type="file"]').count(), own.length);
    const add = page.getByRole("button", { name: "Add your PDF for " + own[0].title, exact: true });
    await add.waitFor();
    await page.waitForFunction(() => document.activeElement.getAttribute("aria-label")?.includes("Springer Handbook"));
    assert.ok(await add.evaluate(el => el.getBoundingClientRect().top < innerHeight));
    const chooser = page.waitForEvent("filechooser");
    await add.click();
    await (await chooser).setFiles({ name: "handbook-chapter-53.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.getByRole("button", { name: "Replace PDF for " + own[0].title, exact: true }).waitFor();
    // Own copies never go through the hosted-document check.
    assert.ok(!requests.some(([m, p]) => m === "GET" && p === scope + "/books/springer-handbook"));
    await page.waitForFunction(() => document.querySelector(".book .refs input")?.value === "1");
    await page.evaluate(() => location.hash = "#/day/2");
    await page.locator(".sec-depth .open").click();
    await reader.waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: private Multi-robot planning: 25 days and briefs, labels, hosted PDFs in the reader, learner copies for unhostable books");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
