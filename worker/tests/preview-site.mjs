import assert from "node:assert/strict";
import test from "node:test";
import { previewAsset } from "../src/preview-site.js";
import worker from "../src/index.js";

const revision = "a".repeat(40);
test("preview static content comes from the exact commit with correct MIME", async () => {
  const r = await previewAsset("python-robotics/read/lessons/test-the-report.html", { method: "GET" }, async (url, options) => {
    assert.equal(url.href, "https://raw.githubusercontent.com/ddlyRabbit/knowledge_fountain/" + revision + "/python-robotics/read/lessons/test-the-report.html");
    assert.equal(options.redirect, "error");
    return new Response("<h1>Branch HTML</h1>");
  }, revision);
  assert.equal(r.headers.get("Content-Type"), "text/html; charset=utf-8");
  assert.equal(r.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.match(await r.text(), /Branch HTML/);
  for (const path of ["worker/wrangler.toml", "read/../worker-config", "read/.htaccess", "read/%2e%2e/example"]) {
    const denied = await previewAsset(path, {}, () => assert.fail("Must not fetch unintended files"), revision);
    assert.equal(denied.status, 404);
  }
  assert.equal((await previewAsset("index.html", {}, () => assert.fail("Must not fall back"), "")).status, 503);
});

test("guest preview renders a website and cannot reach sign-in, DB or upload handlers", async () => {
  const origin = "https://learn-fixture.example.workers.dev";
  const env = { LEARN_PREVIEW: "1", get DB() { assert.fail("Preview routes must not access the database"); } };
  const q = (path, method = "GET") => worker.fetch(new Request(origin + path, { method }), env);
  const home = await q("/");
  assert.equal(home.status, 200);
  assert.match(home.headers.get("Content-Security-Policy"), /connect-src 'self'/);
  assert.equal(home.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.match(await home.text(), /PR preview · Guest only/);
  assert.equal((await q("/login")).status, 404);
  assert.equal((await q("/state", "PUT")).status, 405);
  assert.equal((await q("/books/think-python", "POST")).status, 405);
  worker.scheduled(null, env, { waitUntil() { assert.fail("Production maintenance must not run"); } });
  const liveAPI=await worker.fetch(new Request("https://api.societyofmind.co/"), {});
  assert.equal((await liveAPI.json()).ok, true);
});
