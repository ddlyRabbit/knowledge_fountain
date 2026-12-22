// node tests/private-cards-cache.cjs
// Saved private course cards on the web library: shown at once for the same
// account, kept when the server is unreachable, removed when it refuses, never
// shown to another account, and cleared on sign-out. Everything is intercepted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const owner = { id: 42, login: "fixture-owner" };
const other = { id: 53, login: "fixture-other" };
const course = structuredClone(published.courses.find(c => c.id === "python-robotics"));
Object.assign(course, { id: "private-fixture", path: "/private-fixture/", title: "Fixture private course",
  progressKey: "som-private-fixture-progress-v1" });
for (const day of course.plan.days) for (const concept of day.concepts)
  if (concept.slug) concept.read = concept.read.replace("/python-robotics/", course.path);

(async () => {
  const { homePage } = await import("../worker/src/home.js");
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    let who = null, mode = "ok", hold = null, requests = 0;
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses,{summaries:[{path:"/courses/fixture/",title:course.title,description:course.tagline,topics:course.topics}]}) });
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account", "Access-Control-Allow-Methods": "GET, OPTIONS, DELETE" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: who } });
      if (url.pathname === "/private-course-catalog/v1.json") {
        requests++;
        if (hold) await hold;
        if (mode === "error") return route.fulfill({ status: 503, headers, json: { error: "down" } });
        const admitted = who && String(who.id) === req.headers()["x-learn-account"] && who === owner && mode === "ok";
        return route.fulfill({ headers, json: { schemaVersion: 1, courses: admitted ? [course] : [] } });
      }
      return route.fulfill({ headers, json: {} });
    });
    const page = await context.newPage();
    const listing = page.locator(".listing");
    const card = page.locator(".courses .course[data-key]", { hasText: "Fixture private course" });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("learn-private-courses-v1") || "null"));

    // A guest sees every public chip and no private plan or cached catalog.
    for (const width of [390,768,1440]) {
      await page.setViewportSize({width,height:900});
      await page.goto(origin+"/");
      await listing.waitFor();
      assert.deepEqual(await listing.locator(".topics li").allTextContents(),course.topics);
      assert.equal(await page.evaluate(()=>window.PLAN===undefined),true);
      assert.equal(await saved(),null);
      assert.equal(requests,0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    who=owner;

    // 1. First visit: the card arrives from the server and is saved for this account.
    await page.goto(origin + "/");
    await card.waitFor();
    assert.equal(await listing.isVisible(),false);
    assert.deepEqual(await card.locator(".topics li").allTextContents(),course.topics);
    assert.equal((await saved()).owner, "42");

    // 2. Saved card shows at once while the server is still answering.
    let release;
    hold = new Promise(r => { release = r; });
    const before = requests;
    await page.reload();
    await card.waitFor({ timeout: 3000 });
    await page.waitForFunction(n => true, before);
    assert.ok(requests > before, "the server is still asked");
    release(); hold = null;

    // 3. Server unreachable: the saved card stays.
    mode = "error";
    await page.reload();
    await card.waitFor();
    await page.waitForTimeout(800);
    assert.equal(await card.count(), 1);

    // 4. Server says no access: the card and the saved list are removed.
    mode = "denied";
    await page.reload();
    await page.waitForFunction(() => !document.querySelector(".courses .course[data-key] h2") ||
      ![...document.querySelectorAll(".courses .course[data-key] h2")].some(h => h.textContent === "Fixture private course"));
    await page.waitForTimeout(300);
    assert.equal(await card.count(), 0);
    assert.deepEqual((await saved()).courses, []);
    assert.ok(await listing.isVisible());

    // 5. Another account never sees this account's saved cards.
    mode = "ok";
    await page.reload();
    await card.waitFor();
    who = other;
    hold = new Promise(r => { release = r; });
    await page.reload();
    await page.waitForTimeout(1200);
    assert.equal(await card.count(), 0, "saved cards belong to another account");
    release(); hold = null;
    await page.waitForTimeout(500);
    assert.equal(await card.count(), 0);

    // 6. Signed out: the saved list is gone.
    who = owner;
    await page.reload();
    await card.waitFor();
    assert.ok(await saved());
    // A list request that started before the sign-out answer arrives late; it must not save cards again.
    who = null;
    hold = new Promise(r => { release = r; });
    await page.reload();
    await page.waitForFunction(() => localStorage.getItem("learn-private-courses-v1") === null);
    release(); hold = null;
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => localStorage.getItem("learn-private-courses-v1")), null, "a late list request saved cards after sign-out");
    assert.equal(await card.count(), 0);
    assert.ok(await listing.isVisible());
    assert.equal(await listing.getAttribute("href"),"/courses/fixture/");
    assert.deepEqual(await listing.locator(".topics li").allTextContents(),course.topics);
    console.log("PASS: saved private cards show at once, survive outages, follow refusals and accounts, and clear on sign-out.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
