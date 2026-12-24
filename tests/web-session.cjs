const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const AKEY = "cpp-refresh-account-v1";
const GUEST = "cpp-refresh-progress-v1:guest";
const ACCOUNT = "cpp-refresh-progress-v1:42";
const user = { id: 42, login: "cookie-test-account", avatar: null };
const accountNotes = { notes: { "v2-1": "existing scoped account note" } };
const guestNotes = { notes: { "v2-1": "unrelated guest note" } };
const legacyToken = "legacy-test-bearer-only-for-migration";
const legacy = { user, token: legacyToken, dirty: true };
const flag = process.env.CHROMIUM_PATH;

(async () => {
  const browser = await chromium.launch({ ...(flag ? { executablePath: flag } : {}), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext();
    await context.addInitScript(({ AKEY, GUEST, ACCOUNT, legacy, guestNotes, accountNotes }) => {
      if (localStorage.getItem("session-test-initialized")) return;
      localStorage.setItem("session-test-initialized", "1");
      localStorage.setItem(AKEY, JSON.stringify(legacy));
      localStorage.setItem(GUEST, JSON.stringify(guestNotes));
      localStorage.setItem(ACCOUNT, JSON.stringify(accountNotes));
    }, { AKEY, GUEST, ACCOUNT, legacy, guestNotes, accountNotes });
    let authed = false;
    let migrations = 0;
    let wrongHeader = false;
    let version = 0;
    let currentProgress = null;
    await context.route(origin + "/**", async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      let source = pathname.replace(/^\/c\+\+\//, "") || "index.html";
      const full = path.resolve(ROOT, source);
      const mime = { ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".html": "text/html" };
      if (full.startsWith(ROOT + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile())
        await route.fulfill({ status: 200, contentType: mime[path.extname(full)] || "application/octet-stream", path: full });
      else await route.fulfill({ status: 404, body: "unknown asset" });
    });
    await context.route(api + "/**", async (route) => {
      const r = route.request(), name = new URL(r.url()).pathname, method = r.method();
      const headers = {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Learn-Account",
        "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
        "Cache-Control": "no-store",
      };
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
      let status = 200, json;
      if (name === "/auth-config") {
        if(r.headers().authorization||r.headers()["x-learn-account"])wrongHeader=true;
        json={enabled:true,authProvider:"github"};
      } else if (name === "/web-session") {
        if (method === "POST") {
          if (r.headers().authorization === "Bearer " + legacyToken) migrations++;
          else wrongHeader = true;
          authed = true;
        } else if (method === "DELETE") {
          if (r.headers()["x-learn-account"] !== "42") wrongHeader = true;
          authed = false;
        }
        json = { enabled: true, authProvider:"github", user: authed ? user : null };
      } else if (!authed) { status = 401; json = { error: "not signed in" }; }
      else {
        if (r.headers()["x-learn-account"] !== "42" || r.headers().authorization) wrongHeader = true;
        if (name === "/state" && method === "PUT") { version++; currentProgress = r.postDataJSON().data; }
        json = name === "/state" ? { data: currentProgress, updated: version, conditional: true } : { books: [] };
      }
      await route.fulfill({ status, headers, json });
    });
    const page = await context.newPage();
    await page.goto(origin + "/c++/#/settings");
    await page.getByText(/Signed in as/).waitFor();
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).token === undefined, AKEY);
    assert.equal(migrations, 1);
    assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).cookie, AKEY), true);
    await page.reload();
    await page.getByText(/Signed in as/).waitFor();
    assert.equal(migrations, 1);
    assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).notes["v2-1"], ACCOUNT), accountNotes.notes["v2-1"]);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.locator(".card.account").getByRole("link", { name: "Sign in with GitHub", exact:true }).waitFor();
    assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).notes["v2-1"], GUEST), guestNotes.notes["v2-1"]);
    assert.equal(authed, false);
    assert.equal(wrongHeader, false);
    console.log("PASS: canonical browser migrates only once, stores no token, reloads, signs out, preserves account and guest notes");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
