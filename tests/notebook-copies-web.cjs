// CHROMIUM_PATH=/path/to/chromium node tests/notebook-copies-web.cjs
// Set up my notebooks on the Learn website. Learn, its API, Google sign-in,
// Google Drive and GitHub are all intercepted locally; nothing is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const owner = { id: 42, login: "fixture-owner" };
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const ref = "0123456789abcdef0123456789abcdef01234567";
const colab = p => "https://colab.research.google.com/github/RussTedrake/manipulation/blob/" + ref + "/book/" + p + ".ipynb";
const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
const pages = "https://ddlyrabbit.github.io";
const prompt = pages + "/knowledge_fountain/manipulation/exercises/pose-06.html";

const course = structuredClone(published.courses.find(c => c.id === "python-robotics"));
// Keep fixture notebooks independent of edits to the public Python course.
course.plan.days = course.plan.days.slice(0, 2);
for (const day of course.plan.days) {
  day.problems = [];
  day.slots = {};
}
Object.assign(course, { id: "private-manipulation", path: "/private-manipulation/", title: "Notebook fixture",
  progressKey: "som-private-manipulation-progress-v1" });
course.plan.booklist = [];
course.plan.days.forEach(day => {
  day.concepts.forEach(c => { delete c.slug; c.read = "https://manipulation.csail.mit.edu/pose.html"; c.readTitle = "Chapter 4"; });
  day.refs = []; day.depth = ""; day.build = ""; day.done = "";
});
const day1 = course.plan.days[0];
day1.problems = [
  link(prompt, "4.6 Bunny ICP") + " · " + link(colab("pose/exercises/bunny_icp"), "MIT notebook"),
  link(prompt, "4.7 RANSAC") + " · " + link(colab("pose/exercises/ransac"), "MIT notebook"),
  link(prompt, "4.1 How many points do you need?"),
];
day1.slots = { problems: ["pose-6", "pose-7", "pose-1"] };
course.plan.days[1].problems = [];
course.plan.days[1].slots = {};

(async () => {
  const { validateHostedCourse } = await import("../course-catalog.mjs");
  validateHostedCourse(course, { maxBooks: 100 });
  const { homePage } = await import("../worker/src/home.js");
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,
      '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    args: ["--no-sandbox"] });
  let driveFiles = [], uploads = 0, consents = 0, granted = true, accountCopies = {}, accountPuts = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile())
          return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if (url.origin === pages) return route.fulfill({ contentType: "text/html",
        path: path.join(ROOT, url.pathname.replace(/^\/knowledge_fountain\//, "")) });
      if (url.href === "https://accounts.google.com/gsi/client") {
        return route.fulfill({ contentType: "text/javascript", body: `window.google={accounts:{oauth2:{
          hasGrantedAllScopes:(r,s)=>r.scope===s,
          initTokenClient:o=>({requestAccessToken(){window.__consents=(window.__consents||0)+1;
            setTimeout(()=>window.__granted===false?o.callback({error:"access_denied"}):o.callback({access_token:"fixture-token",scope:o.scope}),0);}})}}};` });
      }
      if (url.origin === "https://raw.githubusercontent.com") {
        assert.ok(url.pathname.startsWith("/RussTedrake/manipulation/" + ref + "/book/pose/exercises/"));
        return route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, contentType: "text/plain",
          body: JSON.stringify({ cells: [], metadata: {}, nbformat: 4, nbformat_minor: 5 }) });
      }
      if (url.origin === "https://www.googleapis.com") {
        const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type" };
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        assert.equal(req.headers().authorization, "Bearer fixture-token");
        if (req.method() === "GET" && url.pathname === "/drive/v3/files") {
          assert.match(url.searchParams.get("q"), /appProperties has \{ key='learnCourse' and value='private-manipulation' \}/);
          return route.fulfill({ headers: cors, json: { files: driveFiles.filter(f => !f.trashed) } });
        }
        if (req.method() === "POST" && url.pathname === "/drive/v3/files") {
          const meta = JSON.parse(req.postData());
          assert.equal(meta.mimeType, "application/vnd.google-apps.folder");
          const file = { id: "folder-" + driveFiles.length, mimeType: meta.mimeType, appProperties: meta.appProperties };
          driveFiles.push(file);
          return route.fulfill({ headers: cors, json: { id: file.id } });
        }
        if (req.method() === "POST" && url.pathname === "/upload/drive/v3/files") {
          const body = req.postData();
          const meta = JSON.parse(/\r\n\r\n(\{.*?\})\r\n--/s.exec(body)[1]);
          assert.equal(meta.mimeType, "application/vnd.google.colaboratory");
          assert.equal(meta.parents.length, 1);
          uploads++;
          const file = { id: "1nbFixtureDriveId-" + uploads, mimeType: meta.mimeType, appProperties: meta.appProperties };
          driveFiles.push(file);
          return route.fulfill({ headers: cors, json: { id: file.id } });
        }
        return route.fulfill({ status: 404, headers: cors });
      }
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: owner } });
      if (url.pathname === "/private-course-catalog/v1.json")
        return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      if (url.pathname === "/courses/private-manipulation/notebooks") {
        assert.equal(req.headers()["x-learn-account"], "42");
        if (req.method() === "PUT") { accountPuts++; accountCopies = JSON.parse(req.postData()).copies; return route.fulfill({ headers, json: { saved: 1 } }); }
        return route.fulfill({ headers, json: { copies: accountCopies } });
      }
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [] } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/c++/?course=private-manipulation");
    await page.getByRole("heading", { name: "Notebook fixture", exact: true }).first().waitFor();

    // Full plan: notebook panel, renamed section, and no empty sections.
    const panel = page.locator(".notebook-setup");
    await panel.waitFor();
    await panel.getByText("Copy all 2 starter notebooks into your Google Drive once.", { exact: false }).waitFor();
    await page.locator(".lesson summary").first().click();
    const resources = page.locator(".lesson").first().locator(".resources h4");
    assert.deepEqual(await resources.allTextContents(), ["Learn concepts", "Problems", "Daily Quiz"]);
    assert.deepEqual(await page.locator(".lesson").nth(1).locator(".resources h4").allTextContents(), ["Learn concepts", "Daily Quiz"]);

    // Declined consent leaves everything unchanged.
    await page.evaluate(() => { window.__granted = false; });
    await panel.getByRole("button", { name: "Set up my notebooks" }).click();
    await panel.getByText("Google Drive access was not granted.").waitFor();
    assert.equal(uploads, 0);

    // First setup copies each notebook once into one folder.
    await page.evaluate(() => { window.__granted = true; });
    await panel.getByRole("button", { name: "Set up my notebooks" }).click();
    await panel.getByText("Copied 2 notebooks to your Google Drive.").waitFor();
    assert.equal(uploads, 2);
    assert.equal(driveFiles.filter(f => f.mimeType === "application/vnd.google-apps.folder").length, 1);

    // Setup again (as on another device) finds the copies and creates nothing.
    await page.evaluate(() => localStorage.removeItem("som-notebooks-v1:private-manipulation:42"));
    await panel.getByRole("button", { name: /my notebooks/ }).click();
    await panel.getByText("All 2 notebooks are already in your Google Drive.").waitFor();
    assert.equal(uploads, 2);

    // A deleted copy is recreated; the other is kept.
    driveFiles.find(f => f.id === "1nbFixtureDriveId-1").trashed = true;
    await panel.getByRole("button", { name: "Check my notebooks" }).click();
    await panel.getByText("Copied 1 notebook to your Google Drive.").waitFor();
    assert.equal(uploads, 3);

    // Day view: Problems rows open the learner's copy; rows without a notebook get nothing.
    await page.evaluate(() => location.hash = "#/day/1");
    await page.getByRole("heading", { name: "Problems", exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Build", exact: true }).count(), 0);
    assert.equal(await page.getByRole("heading", { name: "Done when", exact: true }).count(), 0);
    const mine = page.getByRole("link", { name: "Open my notebook in Colab ↗" });
    await mine.first().waitFor();
    assert.equal(await mine.count(), 2);
    assert.deepEqual(await mine.evaluateAll(a => a.map(x => [x.href, x.target])),
      [["https://colab.research.google.com/drive/1nbFixtureDriveId-3", "_blank"], ["https://colab.research.google.com/drive/1nbFixtureDriveId-2", "_blank"]]);
    // The original MIT notebook opens in a new tab, not inside the viewer.
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "MIT notebook" }).first().click();
    await (await popup).close();
    assert.equal(await page.locator(".p-body iframe").count(), 0);
    // The prompt opens in the viewer.
    await page.getByRole("button", { name: "Open 4.6 Bunny ICP · MIT notebook here" }).click();
    assert.equal(await page.locator(".p-body iframe").getAttribute("src"), prompt);
    assert.equal(await page.getByRole("button", { name: "Jump to section" }).count(), 0);
    assert.equal(await page.locator(".resume-link").count(), 0);

    // Elsewhere in the course, the top bar leads back to the same task.
    await page.evaluate(() => location.hash = "#/books");
    const back = page.locator(".tabs .resume-link");
    await back.waitFor();
    assert.equal(await back.textContent(), "↩ Back to Day 1");
    await back.click();
    await page.getByRole("heading", { name: "Problems", exact: true }).waitFor();
    await page.waitForFunction(src => document.querySelector(".p-body iframe")?.getAttribute("src") === src, prompt);
    assert.equal(await page.locator(".items li.current").count(), 1);
    assert.match(await page.locator(".items li.current").innerText(), /4\.6 Bunny ICP/);
    assert.deepEqual(errors, []);

    // Setup saved the copies to the Learn account, so another browser with no
    // local list (or the Android app) shows the same buttons without setup.
    assert.ok(accountPuts >= 3);
    assert.deepEqual(accountCopies, {
      "RussTedrake/manipulation:book/pose/exercises/bunny_icp.ipynb": "1nbFixtureDriveId-3",
      "RussTedrake/manipulation:book/pose/exercises/ransac.ipynb": "1nbFixtureDriveId-2",
    });
    const other = await context.newPage();
    await other.goto(origin + "/c++/?course=private-manipulation");
    await other.locator(".notebook-setup").waitFor();
    await other.evaluate(() => localStorage.removeItem("som-notebooks-v1:private-manipulation:42"));
    await other.reload();
    await other.locator(".notebook-setup").waitFor();
    await other.locator(".notebook-setup").getByText("All 2 notebooks are set up.", { exact: false }).waitFor();
    await other.evaluate(() => location.hash = "#/day/1");
    await other.getByRole("link", { name: "Open my notebook in Colab ↗" }).first().waitFor();
    assert.equal(await other.getByRole("link", { name: "Open my notebook in Colab ↗" }).count(), 2);
    await other.close();

    // C++ is unchanged: no notebook panel, original section names.
    const cpp = await context.newPage();
    await cpp.goto(origin + "/c++/");
    await cpp.locator(".plan-hero").first().waitFor();
    await cpp.locator(".lesson summary").first().click();
    assert.deepEqual(await cpp.locator(".lesson").first().locator(".resources h4").allTextContents(),
      ["Learn concepts", "Depth", "Build", "Problems", "Daily Quiz"]);
    await cpp.waitForTimeout(300);
    assert.equal(await cpp.locator(".notebook-setup").count(), 0);
    console.log("notebook copies web: ok");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
