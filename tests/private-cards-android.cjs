// After `node android/package-site.mjs` and `package-test-fixture.mjs`:
//   node tests/private-cards-android.cjs
// The packaged Android library shows saved private cards at once, keeps them
// while the server is unreachable, and clears them when the account signs out.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { resolve, extname } = require("node:path");
const root = resolve(__dirname, "../android/app/build/site/public");
const base = JSON.parse(readFileSync(resolve(root, "../../catalog-test/course-catalog-fixture.json"), "utf8"));
const course = structuredClone(base.courses.find(c => c.id === "python-robotics"));
Object.assign(course, { id: "private-fixture", path: "/private-fixture/", title: "Fixture private course",
  progressKey: "som-private-fixture-progress-v1" });
for (const day of course.plan.days) for (const concept of day.concepts)
  if (concept.slug) concept.read = concept.read.replace("/python-robotics/", course.path);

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
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("cpp-refresh-account-v1", JSON.stringify({ token: "A".repeat(43), user: { id: 42, login: "fixture" } }));
      }
      const handles = new Map(); let next = 0;
      window.Capacitor = { Plugins: { Tablet: {
        fetchCourseCatalog: async () => { const bytes = new TextEncoder().encode(catalog); const id = String(++next); handles.set(id, bytes); return { id, size: bytes.length }; },
        courseCatalogPart: async ({ id, offset }) => { const all = handles.get(id); const end = Math.min(all.length, offset + 32768);
          const data = btoa(String.fromCharCode(...all.slice(offset, end))); if (end === all.length) handles.delete(id); return { offset, data }; },
        cancelCourseCatalog: async ({ id }) => { handles.delete(id); },
        offlineSession: async () => {}, setBarSurfaces: async () => {}, versionInfo: async () => ({ versionCode: 1, versionName: "debug" }),
        offlineInfo: async () => ({ entry: null }),
      } } };
    }, JSON.stringify(base));
    let mode = "ok", hold = null;
    await context.route("https://api.societyofmind.co/**", async route => {
      const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Allow-Methods": "GET,OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (hold) await hold;
      if (mode === "error") return route.fulfill({ status: 503, headers, json: {} });
      return route.fulfill({ headers, json: { schemaVersion: 1, courses: mode === "ok" ? [course] : [] } });
    });
    const page = await context.newPage();
    const card = page.locator(".courses > .course", { hasText: "Fixture private course" });
    await page.goto(url + "/");
    await card.waitFor();
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("learn-private-courses-v1"))).owner, "42");

    // Saved card shows while the server is held.
    let release;
    hold = new Promise(r => { release = r; });
    await page.reload();
    await card.waitFor({ timeout: 3000 });
    release(); hold = null;

    // Server unreachable: the card stays.
    mode = "error";
    await page.reload();
    await card.waitFor();
    await page.waitForTimeout(800);
    assert.equal(await card.count(), 1);

    await page.locator(".mind-launch").click();
    await page.locator(".cm-toggle").click();
    await page.getByText("Clear all",{exact:true}).click();
    await page.getByLabel("Fixture private course",{exact:true}).check();
    await page.getByLabel("Hide courses").click();
    await page.getByLabel("Find a concept").fill("Dictionaries");
    await page.getByLabel("Find a concept").press("Enter");
    await page.locator('.cm-source[href*="private-fixture"]').first().waitFor();
    // Sign out: the card and the saved list are removed.
    await page.evaluate(() => localStorage.setItem("cpp-refresh-account-v1", "{}"));
    await page.evaluate(()=>window.dispatchEvent(new Event("som-catalog-resume")));
    await page.locator("#concept-mind").waitFor({state:"detached",timeout:5000});
    await page.locator(".mind-launch").click();
    await page.locator("#concept-mind").waitFor();
    assert.doesNotMatch(await page.locator("#concept-mind").textContent(),/Fixture private course/);
    await page.reload();
    await page.waitForFunction(() => localStorage.getItem("learn-private-courses-v1") === null);
    assert.equal(await card.count(), 0);
    console.log("PASS: Android shows saved private cards at once, keeps them offline, and clears them on sign-out.");
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
