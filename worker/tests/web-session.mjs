import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { sha256Hex } from "../src/s3.js";
const sqlite = new DatabaseSync(":memory:");
const DB = {
  prepare(sql) {
    function bound(args) {
      return {
        bind(...next) { return bound(next); },
        async first() { return sqlite.prepare(sql).get(...args) ?? null; },
        async run() { return sqlite.prepare(sql).run(...args); },
        runSync() { return sqlite.prepare(sql).run(...args); },
      };
    }
    return bound([]);
  },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const out = statements.map((s) => s.runSync());
      sqlite.exec("COMMIT");
      return out;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};

const env = { DB, LEARN_WEB_COOKIE: "1" }, off = { DB };
const browser = "https://learn.societyofmind.co";
const request = (path, method = "GET", { origin = browser, cookie, id, token, data, flags = env } = {}) => {
  const headers = new Headers();
  if (origin) headers.set("Origin", origin);
  if (cookie) headers.set("Cookie", cookie);
  if (id) headers.set("X-Learn-Account", id);
  if (token) headers.set("Authorization", "Bearer " + token);
  if (data !== undefined) headers.set("Content-Type", "application/json");
  return worker.fetch(new Request("https://api.societyofmind.co" + path, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data)
  }), flags);
};
function sessionCookie(r) {
  const h = r.headers.get("Set-Cookie");
  assert.match(h, /^__Host-learn-session=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
  assert.doesNotMatch(h, /Domain=/i);
  return h.split(";")[0];
}

assert.deepEqual(await (await request("/web-session", "GET", { flags: off })).json(), { enabled: false });
assert.deepEqual(await (await request("/web-session")).json(), { enabled: true, user: null });
const credentialed = await request("/web-session", "OPTIONS");
assert.equal(credentialed.headers.get("Access-Control-Allow-Origin"), browser);
assert.equal(credentialed.headers.get("Access-Control-Allow-Credentials"), "true");
assert.match(credentialed.headers.get("Access-Control-Allow-Headers"), /X-Learn-Account/);
const foreign = await request("/web-session", "GET", { origin: "https://ddlyrabbit.github.io" });
assert.equal(foreign.status, 403);
assert.equal(foreign.headers.get("Access-Control-Allow-Credentials"), null);

const now = Date.now();
const native = "fixture-native-A-abc123xyz0123456789";
const legacy = "fixture-legacy-B-abc123xyz0123456789";
const code = "a".repeat(32);
const secondCode = "b".repeat(32);
const expiredCode = "c".repeat(32);
for (const [id, token] of [[1, native], [2, legacy]]) {
  sqlite.prepare("INSERT INTO users VALUES (?, ?, NULL, ?, ?)").run(id, "fixture-" + id, now, now);
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(await sha256Hex(token), id, now, now + 360000);
}
for (const [value,id,created] of [[code, 1, now], [secondCode,2,now], [expiredCode,1,now-180000]]) {
  sqlite.prepare("INSERT INTO login_codes VALUES (?, ?, ?)").run(await sha256Hex(value), id, created);
}
assert.equal((await request("/web-session", "POST", { data: { code: expiredCode } })).status, 401);
const signins = await Promise.all([1,2].map(() => request("/web-session", "POST", { data: { code } })));
assert.deepEqual(signins.map(r => r.status).sort(), [200, 401]);
const success = signins.find(r => r.status === 200);
const first = sessionCookie(success);
assert.deepEqual(await success.json(), { enabled: true, user: { id: 1, login: "fixture-1", avatar: null } });

assert.equal((await request("/state", "PUT", { cookie: first, id: 1, origin: "https://societyofmind.co", data: { data: { try: true } } })).status, 401);
assert.equal((await request("/me", "GET", { cookie: first })).status, 401);
assert.equal((await request("/me", "GET", { cookie: first, id: 2 })).status, 401);
assert.equal((await request("/me", "GET", { cookie: first, id: 1, flags: off })).status, 401);
assert.equal((await request("/me", "GET", { token: first.split("=")[1], origin: null })).status, 401);
assert.equal((await request("/me", "GET", { cookie: first, id: 1 })).status, 200);
assert.equal((await request("/state?base=0", "PUT", { cookie: first, id: 1, data: { data: { check: true } } })).status, 200);
assert.equal((await (await request("/web-session", "GET", { cookie: first })).json()).user.id, 1);
assert.equal((await request("/me", "GET", { token: native, origin: null })).status, 200);
const rotation = await request("/web-session", "POST", { cookie: first, data: { code: secondCode } });
const second = sessionCookie(rotation);
assert.notEqual(first, second);
assert.equal((await request("/me", "GET", { cookie: first, id: 1 })).status, 401);
assert.equal((await request("/me", "GET", { cookie: second, id: 1 })).status, 401);
assert.equal((await request("/me", "GET", { cookie: second, id: 2 })).status, 200);
assert.equal((await request("/web-session", "DELETE", { origin: null, cookie: second, id: 2 })).status, 403);
assert.equal((await request("/web-session", "DELETE", { cookie: second, id: 1 })).status, 401);
const logout = await request("/web-session", "DELETE", { cookie: second, id: 2 });
assert.match(logout.headers.get("Set-Cookie"), /Max-Age=0/);
assert.equal((await request("/me", "GET", { cookie: second, id: 2 })).status, 401);

const migration = await request("/web-session", "POST", { token: legacy, data: {} });
const migrated = sessionCookie(migration);
assert.equal((await migration.json()).user.id, 2);
assert.equal((await request("/me", "GET", { token: legacy, origin: null })).status, 401);
assert.equal((await request("/me", "GET", { cookie: migrated, id: 2 })).status, 200);
assert.equal((await request("/me", "GET", { token: native, origin: null })).status, 200);
assert.equal((await (await request("/state", "GET", { token: native, origin: null })).json()).data.check, true);
console.log("PASS: flag, origins, code race, HttpOnly cookie, refresh, UID guard, rotation, logout, native and browser migration");
