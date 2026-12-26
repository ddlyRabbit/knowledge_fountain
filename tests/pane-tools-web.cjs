// node tests/pane-tools-web.cjs
// Day view: a paper linked in a Depth note opens in a new tab, and viewer
// page zoom is remembered per website. Learn, its API and pages are local.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const pages = "https://ddlyrabbit.github.io";
const paper = "https://arxiv.org/abs/1011.0686";
const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";

const course = structuredClone(published.courses.find(c => c.id === "python-robotics"));
Object.assign(course, { id: "private-tools", path: "/private-tools/", title: "Tools fixture", progressKey: "som-private-tools-progress-v1" });
course.plan.booklist = [];
for (const day of course.plan.days) {
  for (const c of day.concepts) { delete c.slug; c.read = "https://manipulation.csail.mit.edu/pose.html"; c.readTitle = "Chapter 4"; }
  Object.assign(day, { refs: [], build: "", done: "" });
}
const day1 = course.plan.days[0];
day1.depth = "<p>Papers: " + link(paper, "DAgger") + "</p>";
day1.problems = [link(pages + "/knowledge_fountain/manipulation/exercises/pose-06.html", "4.6 Bunny ICP"),
  link(pages + "/knowledge_fountain/manipulation/exercises/pose-07.html", "4.7 RANSAC")];
day1.slots = { problems: ["pose-6", "pose-7"] };

(async () => {
  const { homePage } = await import("../worker/src/home.js");
  const { validateHostedCourse } = await import("../course-catalog.mjs");
  validateHostedCourse(course, { maxBooks: 100 });
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i, '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if (url.origin === pages) return route.fulfill({ contentType: "text/html", path: path.join(ROOT, url.pathname.replace(/^\/knowledge_fountain\//, "")) });
      if (url.origin === "https://arxiv.org") return route.fulfill({ contentType: "text/html", body: "<title>paper</title>" });
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: { id: 42, login: "fixture" } } });
      if (url.pathname === "/private-course-catalog/v1.json") return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [], copies: {} } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/c++/?course=private-tools#/day/1");
    await page.getByRole("heading", { name: "Depth", exact: true }).waitFor();

    await page.getByRole("link",{name:"Full plan",exact:true}).first().click();
    const dayDetails=page.locator("details.lesson").first();
    await dayDetails.locator("summary").click();
    const depthLink=dayDetails.getByRole("link",{name:"DAgger",exact:true});
    assert.equal(await depthLink.getAttribute("href"),paper);
    assert.doesNotMatch(await dayDetails.innerText(),/<a href=/);
    await page.evaluate(()=>location.hash="#/day/1");
    await page.getByRole("heading", { name: "Depth", exact: true }).waitFor();

    // A paper in the Depth note opens in a new tab even before any item is open.
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "DAgger" }).click();
    const tab = await popup;
    assert.equal(tab.url(), paper);
    await tab.close();

    // Viewer zoom: step up twice, remembered for this site.
    await page.getByRole("button", { name: "Open 4.6 Bunny ICP here" }).click();
    const frame = page.locator(".p-body iframe");
    await frame.waitFor();
    const zoom = page.locator(".pane-zoom");
    assert.equal(await zoom.getByRole("button", { name: "Reset zoom" }).textContent(), "100%");
    await zoom.getByRole("button", { name: "Zoom in" }).click();
    await zoom.getByRole("button", { name: "Zoom in" }).click();
    assert.equal(await zoom.getByRole("button", { name: "Reset zoom" }).textContent(), "125%");
    assert.match(await frame.getAttribute("style"), /scale\(1\.25\)/);
    const box = await frame.boundingBox(), body = await page.locator(".p-body").boundingBox();
    assert.ok(Math.abs(box.width - body.width) < 3, "the scaled frame still fills the pane");
    // Another page from the same site opens at the same zoom; a reload keeps it.
    await page.getByRole("button", { name: "Open 4.7 RANSAC here" }).click();
    await page.waitForFunction(() => document.querySelector(".pane-zoom [aria-label='Reset zoom']")?.textContent === "125%");
    await page.reload();
    await page.getByRole("button", { name: "Open 4.6 Bunny ICP here" }).click();
    await page.waitForFunction(() => document.querySelector(".pane-zoom [aria-label='Reset zoom']")?.textContent === "125%");
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("learn-pane-zoom-v1"))), { "ddlyrabbit.github.io": 1.25 });
    // Reset returns to the default layout.
    await page.locator(".pane-zoom").getByRole("button", { name: "Reset zoom" }).click();
    assert.ok(!(await page.locator(".p-body iframe").getAttribute("style")), "no zoom styles left");
    assert.deepEqual(errors, []);
    console.log("PASS: Depth papers open in a new tab; viewer zoom is remembered per website.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
