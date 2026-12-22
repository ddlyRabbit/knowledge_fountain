// End-to-end Worker OAuth routes with synthetic credentials, SQLite D1, and mocked GitHub.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { OAUTH_ATTEMPT_MS } from "../src/oauth-attempt.js";

const sqlite = new DatabaseSync(":memory:");
let failRegistration = false;
const DB = {
  prepare(sql) {
    function statement(args) {
      return {
        bind(...values) { return statement(values); },
        async first() { return sqlite.prepare(sql).get(...args) ?? null; },
        async run() { return this.runSync(); },
        runSync() {
          if (failRegistration && sql.startsWith("INSERT INTO login_codes")) throw Error("injected D1 failure");
          const result = sqlite.prepare(sql).run(...args);
          return {meta:{changes:result.changes}};
        }
      };
    }
    return statement([]);
  },
  async batch(statements) {
    // D1 runs batch statements transactionally. Preserve each statement's
    // changes metadata to test the unique account insert under races.
    sqlite.exec("BEGIN");
    try {
      const results = statements.map(statement => statement.runSync());
      sqlite.exec("COMMIT");
      return results;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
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
let githubAccount = {id:18,login:"fixture-user",avatar_url:""};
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
  return Response.json(githubAccount);
};

const notices = [], scheduled = [];
let sendNotice = async () => ({messageId:"fixture-id"});
env.SIGNUP_EMAIL = {send(message) { notices.push(message); return sendNotice(); }};
env.LEARN_SIGNUP_EMAIL_FROM = "alerts@example.test";
env.LEARN_SIGNUP_EMAIL_TO = "owner@example.test";
const ctx = {waitUntil(promise) { scheduled.push(promise); }};
async function flushNotices() {
  await Promise.all(scheduled.splice(0));
}
function request(path, options = {}) {
  return worker.fetch(new Request(api + path, options), env, ctx);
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
  assert.equal(notices.length,0, "unconfigured opt-in never sends even with a binding");

  // Enabling notices does not backfill earlier registrations or send for a
  // returning user (including one whose GitHub login has since changed).
  githubUnavailable = false;
  env.LEARN_SIGNUP_EMAIL_ENABLED = "1";
  githubAccount = {id:18,login:"fixture-renamed",avatar_url:""};
  const again = await start();
  const existing = await finish(again.state,again.cookie);
  assert.equal(existing.status,302);
  assert.equal((await (await redeem(new URL(existing.headers.get("Location")).hash.slice(7))).json()).user.login,"fixture-renamed");
  assert.equal(notices.length,0);

  githubAccount = {id:19,login:"private-fixture-login",avatar_url:""};
  let release;
  sendNotice = () => new Promise(resolve => { release = resolve; });
  const tabs = await Promise.all([start(),start(nativeReturn)]);
  // Both tabs successfully sign in at the same frozen clock time. The one
  // unique INSERT, not a timestamp, identifies the only new account.
  const registration = Promise.all(tabs.map(a => finish(a.state,a.cookie)));
  let latencyTimer;
  const completed = await Promise.race([registration, new Promise((_,reject) => {
    latencyTimer = setTimeout(() => reject(Error("Login waited for email sending")),2000);
  })]).finally(() => clearTimeout(latencyTimer));
  assert.deepEqual(completed.map(r=>r.status),[302,302]);
  assert.equal(notices.length,1);
  assert.equal(scheduled.length,1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM users WHERE id=19").get().count,1);
  assert.deepEqual(notices[0], {
    from:"alerts@example.test", to:"owner@example.test", subject:"New Learn sign-up",
    text:"A new learner registered via GitHub on Society of Mind Learn.\n" +
      "GitHub username: @private-fixture-login\n" +
      "Registered at: " + new Date(clock).toISOString() + "\n"
  });
  assert.equal((await redeem(new URL(completed[0].headers.get("Location")).hash.slice(7))).status,200);
  release({messageId:"fixture-sent"});
  await flushNotices();

  // A committed signup remains usable if the email service rejects.
  githubAccount = {id:20,login:"mail-failure",avatar_url:""};
  sendNotice = async () => { throw Error("mock delivery failure"); };
  const failure = await start();
  const newUser = await finish(failure.state,failure.cookie);
  assert.equal(newUser.status,302);
  assert.equal((await redeem(new URL(newUser.headers.get("Location")).hash.slice(7))).status,200);
  await flushNotices();
  assert.equal(notices.length,2);
  const retryLogin = await start();
  assert.equal((await finish(retryLogin.state,retryLogin.cookie)).status,302);
  assert.equal(notices.length,2, "repeat login cannot duplicate a failed notice");

  // Incomplete private settings must not break login or accidentally send.
  githubAccount = {id:21,login:"missing-config",avatar_url:""};
  delete env.LEARN_SIGNUP_EMAIL_TO;
  const missing = await start();
  assert.equal((await finish(missing.state,missing.cookie)).status,302);
  assert.equal(notices.length,2);
  env.LEARN_SIGNUP_EMAIL_TO = "owner@example.test";
  sendNotice = async () => ({messageId:"fixture-id"});

  // Never mail a registration whose D1 transaction did not commit.
  githubAccount = {id:22,login:"rollback-fixture",avatar_url:""};
  const rollback = await start();
  failRegistration = true;
  const rejected = await finish(rollback.state,rollback.cookie);
  failRegistration = false;
  assert.equal(rejected.status,503);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM users WHERE id=22").get().count,0);
  assert.equal(notices.length,2);
  assert.equal(scheduled.length,0);
  const eventual = await start();
  assert.equal((await finish(eventual.state,eventual.cookie)).status,302);
  await flushNotices();
  assert.equal(notices.length,3);

  // GitHub's validated handle and registration time are the only learner
  // details emailed. Malformed handles (including line breaks and overlong
  // values) are omitted rather than transformed, and never affect sign-in.
  for (const [id,login] of [[23,"bad\nBcc: injected@example.test"],[24,"bad\n"],[25,"a".repeat(40)],[26,"--bad"],[27,""],[28,"a".repeat(39)]]) {
    githubAccount = {id,login,avatar_url:"https://example.test/avatar-private"};
    const attempt = await start();
    const result = await finish(attempt.state,attempt.cookie);
    assert.equal(result.status,302);
    assert.equal((await redeem(new URL(result.headers.get("Location")).hash.slice(7))).status,200);
    await flushNotices();
    const latest = notices.at(-1);
    assert.equal(latest.text,
      "A new learner registered via GitHub on Society of Mind Learn.\n" +
      (id === 28 ? "GitHub username: @" + login + "\n" : "") +
      "Registered at: " + new Date(clock).toISOString() + "\n");
  }
  assert.equal(notices.length,9);
  const privacy = await worker.fetch(new Request("https://learn.societyofmind.co/privacy/"),env,ctx);
  assert.equal(privacy.status,200);
  assert.match(await privacy.text(),/first sign-in may generate an operational email to the site owner containing your GitHub username and registration time/);
  console.log("PASS: Learn OAuth browser binding and cookie flags, concurrent one-time callbacks and redeem, expiry, cancellation, GitHub failure, desktop/Android return contracts, and opt-in first-signup email (concurrent, failed, missing config, rollback)");
} finally {
  globalThis.fetch=originalFetch;
  Date.now=originalNow;
  sqlite.close();
}
