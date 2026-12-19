// cpp-refresh-api: GitHub sign-in, synced progress and private book storage for the C++ refresh site.
// Bindings: DB (D1). Vars: B2_ENDPOINT, B2_BUCKET, B2_REGION, GITHUB_CLIENT_ID.
// Secrets: B2_KEY_ID, B2_APP_KEY, GITHUB_CLIENT_SECRET.
import { signS3, sha256Hex } from "./s3.js";
import { homePage } from "./home.js";
import { attemptCookie, attemptKey, browserNonce, clearAttemptCookie, OAUTH_ATTEMPT_MS } from "./oauth-attempt.js";

const BOOK_IDS = ["emc", "tour", "ccia", "pr", "labbe", "lav", "mr"];
const DEFAULT_SITES = ["https://learn.societyofmind.co/c++/", "https://ddlyrabbit.github.io/knowledge_fountain/", "https://learn.societyofmind.co/"];
// learn.societyofmind.co is the course home page; /c++/ serves the C++ site from GitHub Pages, which stays the source.
const SITE_HOST = "learn.societyofmind.co";
const SITE_PREFIX = "/c++/";
const PAGES_BASE = "https://ddlyrabbit.github.io/knowledge_fountain/";
const MAX_BOOK = 100 * 1024 * 1024;          // Workers request body limit on the free plan
const MAX_TOTAL = 9 * 1024 * 1024 * 1024;    // stay inside B2's 10 GB free storage
const MAX_STATE = 256 * 1024;
const SESSION_DAYS = 30;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, login TEXT NOT NULL, avatar TEXT, created INTEGER NOT NULL, seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, return_to TEXT NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS login_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS user_state (uid INTEGER PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS books (uid INTEGER NOT NULL, book TEXT NOT NULL, size INTEGER NOT NULL, name TEXT, updated INTEGER NOT NULL, PRIMARY KEY (uid, book))"
];
let schemaReady = null;
function ensureSchema(env) {
  if (!schemaReady) schemaReady = env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}

function sites(env) {
  return (env.SITES ? env.SITES.split(",") : DEFAULT_SITES).map((s) => s.trim()).filter(Boolean);
}
function allowedOrigin(env, origin) {
  return !!origin && sites(env).some((s) => new URL(s).origin === origin);
}
function cors(env, req) {
  const o = req.headers.get("Origin");
  const h = { "Vary": "Origin" };
  if (allowedOrigin(env, o)) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, PUT, POST, DELETE, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Book-Name";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}
function json(env, req, body, status) {
  return new Response(JSON.stringify(body), { status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, cors(env, req)) });
}
function err(env, req, status, msg) { return json(env, req, { error: msg }, status); }

function randomToken(bytes) {
  const b = crypto.getRandomValues(new Uint8Array(bytes || 32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function now() { return Date.now(); }

// A return address must sit under one of the site's own addresses.
function safeReturn(env, ret) {
  let u;
  try { u = new URL(ret); } catch (e) { return null; }
  u.hash = "";
  const s = u.toString();
  return sites(env).some((base) => s.startsWith(base)) ? s : null;
}

async function currentUser(env, req) {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.login, u.avatar FROM sessions s JOIN users u ON u.id = s.uid WHERE s.token_hash = ? AND s.expires > ?"
  ).bind(await sha256Hex(m[1]), now()).first();
  return row || null;
}

function githubBase(env) { return (env.GITHUB_BASE || "https://github.com").replace(/\/$/, ""); }
function githubApi(env) { return (env.GITHUB_API || "https://api.github.com").replace(/\/$/, ""); }
function callbackUrl(env, req) { return new URL("/callback", req.url).toString(); }

async function login(env, req, url) {
  const ret = safeReturn(env, url.searchParams.get("return") || sites(env)[0]);
  if (!ret) return new Response("That return address isn't allowed.", { status: 400 });
  if (!env.GITHUB_CLIENT_ID) return new Response("Sign-in isn't set up yet (GITHUB_CLIENT_ID missing).", { status: 503 });
  const state = randomToken(24);
  const nonce = randomToken(24);
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE created < ?").bind(t - OAUTH_ATTEMPT_MS),
    env.DB.prepare("DELETE FROM login_codes WHERE created < ?").bind(t - 5 * 60 * 1000),
    env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(t),
    env.DB.prepare("INSERT INTO oauth_states (state, return_to, created) VALUES (?, ?, ?)").bind(await attemptKey(state, nonce), ret, t)
  ]);
  const gh = new URL(githubBase(env) + "/login/oauth/authorize");
  gh.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  gh.searchParams.set("redirect_uri", callbackUrl(env, req));
  gh.searchParams.set("state", state);
  gh.searchParams.set("allow_signup", "true");
  return new Response(null, {
    status: 302,
    headers: { ...OAUTH_RESPONSE_HEADERS, Location: gh.toString(), "Set-Cookie": attemptCookie(state, nonce) }
  });
}

const OAUTH_RESPONSE_HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function backTo(ret, frag, state) {
  return new Response(null, {
    status: 302,
    headers: { ...OAUTH_RESPONSE_HEADERS, Location: ret + "#" + frag, "Set-Cookie": clearAttemptCookie(state) }
  });
}

function expiredLogin(state) {
  const headers = { ...OAUTH_RESPONSE_HEADERS };
  if (state) headers["Set-Cookie"] = clearAttemptCookie(state);
  return new Response("This sign-in link has expired. Go back to the site and sign in again.", { status: 400, headers });
}

async function callback(env, req, url) {
  const states = url.searchParams.getAll("state");
  const state = states.length === 1 ? states[0] : "";
  const code = url.searchParams.get("code") || "";
  const nonce = browserNonce(req, state);
  if (!nonce) return expiredLogin();
  // Claim the matched browser's attempt in one D1 write. Another callback cannot claim it again.
  const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state = ? RETURNING return_to, created")
    .bind(await attemptKey(state, nonce)).first();
  if (!row) return expiredLogin(state);
  if (now() - row.created >= OAUTH_ATTEMPT_MS) return backTo(row.return_to, "login-error=expired", state);
  if (!code) return backTo(row.return_to, "login-error=cancelled", state);

  let gu;
  try {
    const tokRes = await fetch(githubBase(env) + "/login/oauth/access_token", {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json", "User-Agent": "cpp-refresh-api" },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: callbackUrl(env, req) })
    });
    const tok = await tokRes.json();
    if (!tokRes.ok || typeof tok?.access_token !== "string" || !tok.access_token) {
      return backTo(row.return_to, "login-error=github", state);
    }
    const userRes = await fetch(githubApi(env) + "/user", {
      headers: { "Authorization": "Bearer " + tok.access_token, "Accept": "application/vnd.github+json", "User-Agent": "cpp-refresh-api" }
    });
    gu = await userRes.json();
    if (!userRes.ok || typeof gu?.id !== "number") return backTo(row.return_to, "login-error=github", state);
  } catch {
    return backTo(row.return_to, "login-error=github", state);
  }

  const t = now();
  const loginCode = randomToken(24);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, login, avatar, created, seen) VALUES (?, ?, ?, ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET login = excluded.login, avatar = excluded.avatar, seen = excluded.seen")
        .bind(gu.id, String(gu.login || ""), String(gu.avatar_url || ""), t, t),
      env.DB.prepare("INSERT INTO login_codes (code_hash, uid, created) VALUES (?, ?, ?)").bind(await sha256Hex(loginCode), gu.id, t)
    ]);
  } catch {
    return new Response("Sign-in is temporarily unavailable. Please start again.", {
      status: 503,
      headers: { ...OAUTH_RESPONSE_HEADERS, "Set-Cookie": clearAttemptCookie(state) }
    });
  }
  // The GitHub token is not kept; it was only needed to learn who signed in.
  return backTo(row.return_to, "login=" + loginCode, state);
}

async function session(env, req) {
  const body = await req.json().catch(() => ({}));
  const h = await sha256Hex(String(body.code || ""));
  const row = await env.DB.prepare("DELETE FROM login_codes WHERE code_hash = ? RETURNING uid, created").bind(h).first();
  if (!row) return err(env, req, 400, "That sign-in code isn't valid. Sign in again.");
  if (now() - row.created > 2 * 60 * 1000) return err(env, req, 400, "That sign-in code has expired. Sign in again.");
  const token = randomToken(32);
  const t = now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, uid, created, expires) VALUES (?, ?, ?, ?)")
    .bind(await sha256Hex(token), row.uid, t, t + SESSION_DAYS * 86400 * 1000).run();
  const user = await env.DB.prepare("SELECT id, login, avatar FROM users WHERE id = ?").bind(row.uid).first();
  return json(env, req, { token, user });
}

async function logout(env, req) {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/);
  if (m) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(m[1])).run();
  return json(env, req, { ok: true });
}

async function getState(env, req, user) {
  const row = await env.DB.prepare("SELECT data, updated FROM user_state WHERE uid = ?").bind(user.id).first();
  return json(env, req, row ? { data: JSON.parse(row.data), updated: row.updated, conditional: true } : { data: null, updated: 0, conditional: true });
}
async function putState(env, req, user) {
  const txt = await req.text();
  if (txt.length > MAX_STATE) return err(env, req, 413, "Progress is too large to save.");
  let body;
  try { body = JSON.parse(txt); } catch (e) { return err(env, req, 400, "Not JSON."); }
  if (!body || typeof body.data !== "object" || body.data === null || Array.isArray(body.data)) return err(env, req, 400, "Missing data.");
  const payload=JSON.stringify(body.data);
  const revisions = new URL(req.url).searchParams.getAll("base");
  if (revisions.length > 1) return err(env,req,400,"Invalid progress revision.");
  const supplied = revisions.length ? revisions[0] : null;
  if(supplied !== null) {
    if(!/^(0|[1-9]\d*)$/.test(supplied) || !Number.isSafeInteger(Number(supplied)) || Number(supplied) >= Number.MAX_SAFE_INTEGER)
      return err(env,req,400,"Invalid progress revision.");
    const base=Number(supplied);
    // Conditional INSERT/UPDATE is one atomic D1 statement, including first-write conflict detection.
    const t=Math.max(now(),base+1);
    const updated=await env.DB.prepare("INSERT INTO user_state (uid,data,updated) SELECT ?,?,? WHERE ?=0 OR EXISTS (SELECT 1 FROM user_state WHERE uid=? AND updated=?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data, updated=excluded.updated WHERE user_state.updated=? RETURNING updated")
      .bind(user.id,payload,t,base,user.id,base,base).first();
    if(!updated)return err(env,req,409,"Progress changed elsewhere. Sync again to reconcile both copies.");
    return json(env,req,{updated:updated.updated,conditional:true});
  }
  // Legacy web clients keep their current route. Revisions remain monotonic across all writers.
  const t = now();
  const saved=await env.DB.prepare("INSERT INTO user_state (uid,data,updated) VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data, updated=MAX(excluded.updated,user_state.updated+1) RETURNING updated")
    .bind(user.id,payload,t).first();
  return json(env, req, { updated: saved.updated });
}

function objectKey(uid, book) { return "users/" + uid + "/" + book + ".pdf"; }
function s3(env, method, key, extraHeaders) {
  return signS3({ method, endpoint: env.B2_ENDPOINT, region: env.B2_REGION, bucket: env.B2_BUCKET, key,
    accessKeyId: env.B2_KEY_ID, secretAccessKey: env.B2_APP_KEY, extraHeaders });
}

async function listBooks(env, req, user) {
  const r = await env.DB.prepare("SELECT book, size, name, updated FROM books WHERE uid = ?").bind(user.id).all();
  return json(env, req, { books: r.results || [] });
}

async function putBook(env, req, user, book) {
  const len = parseInt(req.headers.get("Content-Length") || "", 10);
  if (!(len > 0)) return err(env, req, 411, "The upload needs a size.");
  if (len > MAX_BOOK) return err(env, req, 413, "That PDF is over 100 MB, so it stays in this browser only.");
  const old = await env.DB.prepare("SELECT size, updated FROM books WHERE uid = ? AND book = ?").bind(user.id, book).first();
  const base = new URL(req.url).searchParams.get("base");
  if (base !== null && base !== String(old ? old.updated : 0))
    return err(env, req, 409, "Book changed elsewhere. Download your edits before reopening.");
  const tot = await env.DB.prepare("SELECT COALESCE(SUM(size), 0) AS t FROM books").first();
  if (tot.t - (old ? old.size : 0) + len > MAX_TOTAL) return err(env, req, 507, "Cloud book storage is full right now. Your copy stays in this browser.");
  let name = req.headers.get("X-Book-Name") || "";
  try { name = decodeURIComponent(name); } catch (e) { /* keep as sent */ }
  name = name.slice(0, 200);
  const s = await s3(env, "PUT", objectKey(user.id, book), { "content-type": "application/pdf", "content-length": String(len) });
  const { readable, writable } = new FixedLengthStream(len);
  req.body.pipeTo(writable).catch(() => {});
  const r = await fetch(s.url, { method: "PUT", headers: s.headers, body: readable });
  if (!r.ok) return err(env, req, 502, "Storage refused the upload (" + r.status + ").");
  const t = now();
  await env.DB.prepare("INSERT INTO books (uid, book, size, name, updated) VALUES (?, ?, ?, ?, ?) " +
    "ON CONFLICT(uid, book) DO UPDATE SET size = excluded.size, name = excluded.name, updated = excluded.updated")
    .bind(user.id, book, len, name, t).run();
  return json(env, req, { book, size: len, name, updated: t });
}

async function getBook(env, req, user, book) {
  const row = await env.DB.prepare("SELECT size FROM books WHERE uid = ? AND book = ?").bind(user.id, book).first();
  if (!row) return err(env, req, 404, "Not in your account.");
  const s = await s3(env, "GET", objectKey(user.id, book));
  const r = await fetch(s.url, { headers: s.headers });
  if (!r.ok) return err(env, req, 502, "Storage couldn't send the book (" + r.status + ").");
  const h = Object.assign({ "Content-Type": "application/pdf", "Cache-Control": "private, no-store" }, cors(env, req));
  const cl = r.headers.get("Content-Length");
  if (cl) h["Content-Length"] = cl;
  return new Response(r.body, { status: 200, headers: h });
}

async function deleteBook(env, req, user, book) {
  const s = await s3(env, "DELETE", objectKey(user.id, book));
  const r = await fetch(s.url, { method: "DELETE", headers: s.headers });
  if (!r.ok && r.status !== 404) return err(env, req, 502, "Storage couldn't delete the book (" + r.status + ").");
  await env.DB.prepare("DELETE FROM books WHERE uid = ? AND book = ?").bind(user.id, book).run();
  return json(env, req, { ok: true });
}

function redirect(to, status) {
  return new Response(null, { status: status || 302, headers: { Location: to, "Cache-Control": "no-store" } });
}
async function serveSite(req, env, url) {
  const pages = env.PAGES_BASE || PAGES_BASE;
  let p = url.pathname.replace(/^\/c%2B%2B(?=\/|$)/i, "/c++");
  if (p === "/" || p === "/index.html") {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    return new Response(req.method === "HEAD" ? null : homePage(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
  }
  if (p === "/cpp" || p === "/c++") return redirect(SITE_PREFIX + url.search);
  if (p.startsWith("/cpp/")) return redirect(SITE_PREFIX + p.slice(5) + url.search);
  if (!p.startsWith(SITE_PREFIX)) return new Response("Not found", { status: 404 });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const r = await fetch(pages + p.slice(SITE_PREFIX.length) + url.search, { method: req.method, redirect: "manual", cf: { cacheTtl: 300 } });
  const h = new Headers(r.headers);
  const loc = h.get("Location");
  if (loc && loc.startsWith(pages)) h.set("Location", SITE_PREFIX + loc.slice(pages.length));
  else if (loc && loc.startsWith(new URL(pages).pathname)) h.set("Location", SITE_PREFIX + loc.slice(new URL(pages).pathname.length));
  return new Response(r.body, { status: r.status, headers: h });
}

async function handle(req, env) {
  const url = new URL(req.url);
  if (url.hostname === (env.SITE_HOST || SITE_HOST)) return serveSite(req, env, url);
  const p = url.pathname;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env, req) });
  if (p === "/" && req.method === "GET") return json(env, req, { ok: true, service: "cpp-refresh-api" });
  await ensureSchema(env);
  if (p === "/login" && req.method === "GET") return login(env, req, url);
  if (p === "/callback" && req.method === "GET") return callback(env, req, url);
  if (p === "/session" && req.method === "POST") return session(env, req);
  if (p === "/logout" && req.method === "POST") return logout(env, req);

  const user = await currentUser(env, req);
  if (!user) return err(env, req, 401, "Not signed in.");
  if (p === "/me" && req.method === "GET") return json(env, req, { user });
  if (p === "/state" && req.method === "GET") return getState(env, req, user);
  if (p === "/state" && req.method === "PUT") return putState(env, req, user);
  if (p === "/books" && req.method === "GET") return listBooks(env, req, user);
  const m = p.match(/^\/books\/([a-z]+)$/);
  if (m) {
    if (BOOK_IDS.indexOf(m[1]) < 0) return err(env, req, 404, "Unknown book.");
    if (req.method === "PUT") return putBook(env, req, user, m[1]);
    if (req.method === "GET") return getBook(env, req, user, m[1]);
    if (req.method === "DELETE") return deleteBook(env, req, user, m[1]);
  }
  return err(env, req, 404, "Not found.");
}

export default {
  async fetch(req, env) {
    try { return await handle(req, env); }
    catch (e) { return err(env, req, 500, "Server error."); }
  }
};
