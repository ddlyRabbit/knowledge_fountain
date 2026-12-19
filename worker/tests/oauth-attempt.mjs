// End-to-end Worker OAuth routes with synthetic credentials, SQLite D1, and mocked GitHub.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { OAUTH_ATTEMPT_MS } from "../src/oauth-attempt.js";

const sqlite = new DatabaseSync(":memory:");
const DB = {
  prepare(sql) {
    function statement(args) {
      return {
        bind(...values) { return statement(values); },
        async first() { return sqlite.prepare(sql).get(...args) ?? null; },
        async run() { return sqlite.prepare(sql).run(...args); }
      };
    }
    return statement([]);
  },
  async batch(statements) {
    for (const statement of statements) await statement.run();
  }
};

const api = "https://api.societyofmind.co";
const website = "https://learn.societyofmind.co/c++/";
const github = "https://provider.example.test";
const env = { DB, GITHUB_CLIENT_ID:"synthetic-client", GITHUB_CLIENT_SECRET:"synthetic-secret",
  GITHUB_BASE:github, GITHUB_API:github };
const nativeReturn = website + "android-return.html?state=" + "a".repeat(32);
const originalFetch = globalThis.fetch;
const originalNow = Date.now;
let clock = 1700000000000;
let upstream = 0;
let githubUnavailable = false;
Date.now = () => clock;
globalThis.fetch = async (url, options) => {
  assert.ok(String(url).startsWith(github + "/"), "network access is restricted to the mock");
  upstream++;
  if (githubUnavailable) throw new Error("mock transport failure");
  if (url === github + "/login/oauth/access_token") {
    assert.equal(options.method,"POST");
    assert.equal(JSON.parse(options.body).redirect_uri,api+"/callback");
    return Response.json({access_token:"synthetic-provider-token"});
  }
  assert.equal(url,github+"/user");
  assert.equal(options.headers.Authorization,"Bearer synthetic-provider-token");
  return Response.json({id:18,login:"fixture-user",avatar_url:""});
};

function request(path, options = {}) {
  return worker.fetch(new Request(api + path, options), env);
}
async function start(ret=website) {
  const r = await request("/login?" + new URLSearchParams({return:ret}));
  assert.equal(r.status,302);
  assert.equal(r.headers.get("Cache-Control"),"no-store");
  assert.equal(r.headers.get("Referrer-Policy"),"no-referrer");
  const location = new URL(r.headers.get("Location"));
  const state = location.searchParams.get("state");
  const header = r.headers.get("Set-Cookie");
  assert.match(state,/^[A-Za-z0-9_-]{32}$/);
  assert.equal(location.origin,github);
  assert.equal(location.searchParams.get("redirect_uri"),api+"/callback");
  assert.match(header, new RegExp("^__Host-learn-oauth-" + state +
    "=[A-Za-z0-9_-]{32}; Path=/; Max-Age=900; Secure; HttpOnly; SameSite=Lax$"));
  const cookie = header.split(";")[0];
  assert.notEqual(cookie.split("=")[1],state);
  assert.equal(sqlite.prepare("SELECT state FROM oauth_states WHERE state=?").get(state),undefined);
  return {state,cookie};
}
function finish(state, cookie, code="mock-code") {
  return request("/callback?" + new URLSearchParams({state,code}),
    cookie ? {headers:{Cookie:cookie}} : {});
}
function redeem(code) {
  return request("/session", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})});
}
function assertCleared(response, attempt) {
  assert.equal(response.headers.get("Set-Cookie"), attempt.cookie.split("=")[0] +
    "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
}

try {
  assert.equal((await request("/login?" + new URLSearchParams({return:"https://unsupported.example/"}))).status,400);

  const a = await start();
  const b = await start(nativeReturn);
  assert.equal((await finish(a.state)).status,400);
  assert.equal((await finish(a.state,b.cookie)).status,400);
  assert.equal((await finish(a.state,a.cookie+"; "+a.cookie)).status,400);
  assert.equal(upstream,0, "invalid browser bindings never contact provider");

  const callbacks = await Promise.all([
    finish(a.state,a.cookie+"; "+b.cookie),
    finish(a.state,a.cookie+"; "+b.cookie)
  ]);
  assert.deepEqual(callbacks.map(r=>r.status).sort(),[302,400]);
  const webResult = callbacks.find(r=>r.status===302);
  assertCleared(webResult,a);
  assert.equal(upstream,2);
  const returnURL = new URL(webResult.headers.get("Location"));
  assert.equal(returnURL.href.split("#")[0],website);
  const learnCode = returnURL.hash.replace(/^#login=/,"");
  assert.match(learnCode,/^[A-Za-z0-9_-]{32}$/);
  const handoffs = await Promise.all([redeem(learnCode),redeem(learnCode)]);
  assert.deepEqual(handoffs.map(r=>r.status).sort(),[200,400]);
  const session = await handoffs.find(r=>r.status===200).json();
  assert.equal(session.user.login,"fixture-user");
  const me = await request("/me",{headers:{Authorization:"Bearer "+session.token}});
  assert.equal(me.status,200);
  assert.equal((await me.json()).user.id,18);

  // Parallel login tabs don't clobber each other; preserve the Android return query and code format.
  const nativeResult = await finish(b.state,b.cookie);
  assert.equal(nativeResult.status,302);
  assertCleared(nativeResult,b);
  const nativeURL = new URL(nativeResult.headers.get("Location"));
  assert.equal(nativeURL.href.split("#")[0],nativeReturn);
  assert.match(nativeURL.hash,/^#login=[A-Za-z0-9_-]{32}$/);
  assert.equal((await redeem(nativeURL.hash.slice(7))).status,200);

  const cancelled = await start("https://ddlyrabbit.github.io/knowledge_fountain/");
  const cancelledResult = await finish(cancelled.state,cancelled.cookie,"");
  assert.equal(cancelledResult.headers.get("Location"),
    "https://ddlyrabbit.github.io/knowledge_fountain/#login-error=cancelled");
  assertCleared(cancelledResult,cancelled);
  const expired = await start("https://learn.societyofmind.co/");
  clock += OAUTH_ATTEMPT_MS;
  const expiredResult = await finish(expired.state,expired.cookie);
  assert.equal(expiredResult.headers.get("Location"),"https://learn.societyofmind.co/#login-error=expired");
  assertCleared(expiredResult,expired);
  assert.equal(upstream,4, "cancelled and expired attempts never contact provider");

  const failed = await start();
  githubUnavailable = true;
  const failedResult = await finish(failed.state,failed.cookie);
  assert.equal(failedResult.headers.get("Location"),website+"#login-error=github");
  assertCleared(failedResult,failed);
  assert.equal((await finish(failed.state,failed.cookie)).status,400);
  assert.equal(upstream,5);
  console.log("PASS: Learn OAuth browser binding and cookie flags, concurrent one-time callbacks and redeem, expiry, cancellation, GitHub failure, and desktop/Android return contracts");
} finally {
  globalThis.fetch=originalFetch;
  Date.now=originalNow;
  sqlite.close();
}
