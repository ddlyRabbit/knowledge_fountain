import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import { secureLearnSite } from "../src/site-security.js";

const learn = "https://learn.societyofmind.co";
const req = (path, init) => new Request(learn + path, init);
const context = {};
let fetched = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (address, options) => {
  const { pathname } = new URL(address);
  fetched.push([pathname, options.method]);
  if (pathname.endsWith(".js")) {
    return new Response("const test = 42;", {
      headers: { "Content-Type": "application/javascript", "Cache-Control": "max-age=50" }
    });
  }
  if (pathname.endsWith("/go")) {
    return new Response(null, { status: 302, headers: { Location: "https://ddlyrabbit.github.io/knowledge_fountain/read/" } });
  }
  return new Response(options.method === "HEAD" ? null : "<h1>Fixture</h1>", {
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Content-Security-Policy": "object-src 'none'",
      "Strict-Transport-Security": "max-age=63072000",
      "Cache-Control": "max-age=90",
    },
  });
};
test.after(() => { globalThis.fetch = realFetch; });

test("Learn home has HSTS, origin-only cross-site referrer and frame protection", async () => {
  const r = await worker.fetch(req("/"), context);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Society of Mind/);
  assert.equal(r.headers.get("Strict-Transport-Security"), "max-age=31536000");
  assert.equal(r.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(r.headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(r.headers.get("Content-Security-Policy"), "frame-ancestors 'self'");
  assert.match(r.headers.get("Content-Security-Policy-Report-Only"), /frame-src 'self' blob: https:\/\/www.youtube.com/);
  assert.match(r.headers.get("Content-Security-Policy-Report-Only"), /worker-src 'self' blob:/);
});
test("proxied HTML and HEAD preserve bytes/cache/stronger upstream headers", async () => {
  const r = await worker.fetch(req("/c++/read/index.html"), context);
  assert.equal(await r.text(), "<h1>Fixture</h1>");
  assert.equal(r.headers.get("Cache-Control"), "max-age=90");
  assert.equal(r.headers.get("Strict-Transport-Security"), "max-age=63072000");
  assert.equal(r.headers.get("Content-Security-Policy"), "object-src 'none', frame-ancestors 'self'");
  const h = await worker.fetch(req("/c++/", { method: "HEAD" }), context);
  assert.equal(await h.text(), "");
  assert.match(h.headers.get("Content-Security-Policy"), /frame-ancestors/);
  assert.deepEqual(fetched.at(-1), ["/knowledge_fountain/", "HEAD"]);
});
test("proxy redirects and asset content types still work; API is unaffected", async () => {
  const redirect = await worker.fetch(req("/c++/go"), context);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), "/c++/read/");
  const asset = await worker.fetch(req("/c++/app.js?v=44"), context);
  assert.equal(asset.headers.get("Content-Type"), "application/javascript");
  assert.equal(asset.headers.get("Content-Security-Policy"), null);
  assert.equal(await asset.text(), "const test = 42;");
  const api = await worker.fetch(new Request("https://api.societyofmind.co/"), context);
  assert.equal(api.headers.get("Content-Security-Policy"), null);
  assert.equal((await api.json()).ok, true);
});
test("HSTS is not added to an HTTP response", () => {
  assert.equal(secureLearnSite(new Response(null, { status: 204 }), false).headers.get("Strict-Transport-Security"), null);
});
