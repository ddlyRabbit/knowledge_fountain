// After `node android/package-site.mjs` (and package-test-fixture.mjs):
//   node tests/notebook-copies-android.cjs
// The packaged Android shell opens a private course whose problems link Colab
// notebooks. Copies saved to the Learn account open from each problem; there is
// no Google setup in the app, and empty sections are skipped. API is intercepted.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { resolve, extname } = require("node:path");
const root = resolve(__dirname, "../android/app/build/site/public");
const base = JSON.parse(readFileSync(resolve(root, "../../catalog-test/course-catalog-fixture.json"), "utf8"));
const ref = "0123456789abcdef0123456789abcdef01234567";
const colab = p => "https://colab.research.google.com/github/RussTedrake/manipulation/blob/" + ref + "/book/" + p + ".ipynb";
const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
const prompt = "https://ddlyrabbit.github.io/knowledge_fountain/manipulation/exercises/pose-06.html";

const course = structuredClone(base.courses.find(c => c.id === "python-robotics"));
// Keep fixture notebooks independent of edits to the public Python course.
course.plan.days = course.plan.days.slice(0, 2);
for (const day of course.plan.days) {
  day.problems = [];
  day.slots = {};
}
Object.assign(course, { id: "private-notebook-fixture", path: "/private-notebook-fixture/", title: "Notebook fixture",
  progressKey: "som-private-notebook-fixture-progress-v1" });
for (const day of course.plan.days) {
  for (const c of day.concepts) { delete c.slug; c.read = "https://manipulation.csail.mit.edu/pose.html"; c.readTitle = "Chapter 4"; }
  Object.assign(day, { refs: [], depth: "", build: "", done: "" });
}
course.plan.booklist = [];
course.plan.days[0].problems = [
  link(prompt, "4.6 Bunny ICP") + " · " + link(colab("pose/exercises/bunny_icp"), "MIT notebook"),
  link(prompt, "4.7 RANSAC") + " · " + link(colab("pose/exercises/ransac"), "MIT notebook"),
];
course.plan.days[0].slots = { problems: ["pose-6", "pose-7"] };

const mime = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".html": "text/html", ".css": "text/css" };
const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const file = resolve(root, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
    assert(file.startsWith(root + "/"));
    res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream" }).end(readFileSync(file));
  } catch (_) { if (!res.headersSent) res.writeHead(404); res.end(); }
});

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 412, height: 867 } });
    await context.addInitScript(catalog => {
      localStorage.setItem("cpp-refresh-account-v1", JSON.stringify({ token: "A".repeat(43), user: { id: 42, login: "fixture" } }));
      const handles = new Map(); let next = 0;
      window.Capacitor = { Plugins: { Tablet: {
        fetchCourseCatalog: async () => { const bytes = new TextEncoder().encode(catalog); const id = String(++next); handles.set(id, bytes); return { id, size: bytes.length }; },
        courseCatalogPart: async ({ id, offset }) => { const all = handles.get(id); const end = Math.min(all.length, offset + 32768);
          const data = btoa(String.fromCharCode(...all.slice(offset, end))); if (end === all.length) handles.delete(id); return { offset, data }; },
        cancelCourseCatalog: async ({ id }) => { handles.delete(id); },
        offlineSession: async () => {}, setBarSurfaces: async () => {}, versionInfo: async () => ({ versionCode: 1, versionName: "debug" }), offlineInfo: async () => ({ entry: null }),
      } } };
    }, JSON.stringify(base));
    let googleRequests = 0;
    await context.route("**/*", async route => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin === url) return route.fallback();
      if (/google/.test(u.hostname)) { googleRequests++; return route.abort(); }
      if (u.origin !== "https://api.societyofmind.co") return route.abort();
      const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if(u.pathname==="/auth-config"){
        assert.equal(req.headers().authorization,undefined);
        return route.fulfill({headers,json:{enabled:true,authProvider:"github"}});
      }
      assert.equal(req.headers().authorization, "Bearer " + "A".repeat(43));
      if (u.pathname === "/private-course-catalog/v1.json") return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      if (u.pathname === "/courses/" + course.id + "/notebooks")
        return route.fulfill({ headers, json: { copies: { "RussTedrake/manipulation:book/pose/exercises/bunny_icp.ipynb": "1androidFixtureDriveId" } } });
      return route.fulfill({ headers, json: u.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [] } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url + "/c++/index.html?course=" + course.id);
    const panel = page.locator(".notebook-setup");
    await panel.waitFor();
    await panel.getByText("1 of 2 notebooks are set up.", { exact: false }).waitFor();
    assert.match(await panel.innerText(), /open this course on the Learn website/);
    assert.equal(await panel.getByRole("button").count(), 0);
    await page.locator(".lesson summary").first().click();
    assert.deepEqual(await page.locator(".lesson").first().locator(".resources h4").allTextContents(), ["Learn concepts", "Problems", "Daily Quiz"]);
    await page.evaluate(() => location.hash = "#/day/1");
    await page.getByRole("heading", { name: "Problems", exact: true }).waitFor();
    for (const name of ["Build", "Done when", "Depth"]) assert.equal(await page.getByRole("heading", { name, exact: true }).count(), 0);
    const mine = page.getByRole("link", { name: "Open my notebook in Colab ↗" });
    await mine.first().waitFor();
    assert.equal(await mine.count(), 1);
    assert.equal(await mine.getAttribute("href"), "https://colab.research.google.com/drive/1androidFixtureDriveId");
    assert.equal(await page.getByRole("button", { name: "Set up my notebooks" }).count(), 0);
    assert.equal(googleRequests, 0);
    assert.deepEqual(errors, []);
    console.log("PASS: Android opens account-saved notebook copies, has no Google setup, and skips empty sections.");
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
