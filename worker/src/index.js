import {conceptPage,conceptPaths,filterScript} from "./concept-library.js";
// cpp-refresh-api: GitHub sign-in, synced progress and private book storage for the C++ refresh site.
// Bindings: DB (D1). Vars: B2_ENDPOINT, B2_BUCKET, B2_REGION, GITHUB_CLIENT_ID.
// Secrets: B2_KEY_ID, B2_APP_KEY, GITHUB_CLIENT_SECRET.
import { PRIVATE_MASTER_IMPORT_SCHEMA, runPrivateMasterImport } from "./private-master-import.mjs";
import { sha256Hex } from "./s3.js";
import { publicPaperMasters } from "./public-paper-sources.mjs";
import { BOOK_STORAGE_SCHEMA, bookHandlers, sweepBookStorage } from "./book-storage.js";
import { COURSE_PROGRESS_SCHEMA, courseSync } from "./course-sync.js";
import { enrolledCourses, isPrivateCourseId, courseMasters, PRIVATE_CATALOG_PATH, PRIVATE_COURSE_SCHEMA } from "./private-courses.mjs";
import { QUIZ_SCHEMA, QUIZ_PACK_PATH, QUIZ_ATTEMPTS_PATH, quizHandlers } from "./quiz.js";
import { NOTEBOOK_COPIES_SCHEMA, NOTEBOOK_PATH, notebookCopies } from "./notebook-copies.js";
import {listings,readingGuide,summaryPage,publicCourseHTML,sitemap} from "./discovery.js";
import { homePage } from "./home.js";
import { privacyPage, legalFooterCSS, legalFooterLinks } from "./privacy.js";
import { COURSE_CATALOG_PATH } from "../../course-catalog.mjs";
import { hostedCourseCatalogResponse, publishedRuntimeCourses } from "./course-catalog.js";
import { secureLearnSite } from "./site-security.js";
import { previewAsset, previewResponse } from "./preview-site.js";
import { attemptCookie, attemptKey, browserNonce, clearAttemptCookie, OAUTH_ATTEMPT_MS } from "./oauth-attempt.js";
import { WEB_SCHEMA, webOrigin, browserAccount, browserSession } from "./web-session.js";
import { IOS_RETURN, IOS_SCHEMA, iosAttemptParams, iosBeginWrites, claimIosAttempt, iosCodeWrite, iosCallbackLocation, iosWebSession } from "./ios-auth.js";

import { ACCOUNT_SCHEMA, canonicalAccount, boundedBody, requestDeletion, deletionStatus, processAccountDeletions, deleting } from "./account-core.js";
import { appleEnabled, appleWebEnabled, appleChallenge, appleComplete, revokeAppleTokens, appleWebStart, appleWebCallback, redeemAppleWeb, appleAccountNotification } from "./apple-auth.js";
import { ACCOUNT_DELETE_PAGE, accountDeletePage } from "./account-delete-page.js";

import { GOOGLE_SCHEMA, authProvider, googleEnabled, nativeGoogleProof, googleStart, googleCallback, redeemGoogle, driveToken, accountUser, identitySelect, identityJoin } from "./google-auth.js";

import { membershipEnabled, membershipPath, membershipHandlers } from "./membership.js";
import {membershipTerms} from "./membership-terms.js";
const DEFAULT_SITES = ["https://learn.societyofmind.co/c++/", "https://ddlyrabbit.github.io/knowledge_fountain/", "https://learn.societyofmind.co/"];
// learn.societyofmind.co is the course home page; /c++/ serves the C++ site from GitHub Pages, which stays the source.
const SITE_HOST = "learn.societyofmind.co";
const SITE_PREFIX = "/c++/";
const PAGES_BASE = "https://ddlyrabbit.github.io/knowledge_fountain/";
const MAX_STATE = 256 * 1024;
const SESSION_DAYS = 30;

const SCHEMA = [
  WEB_SCHEMA,
  ...IOS_SCHEMA,
  ...GOOGLE_SCHEMA,
  ...ACCOUNT_SCHEMA,
  "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, login TEXT NOT NULL, avatar TEXT, created INTEGER NOT NULL, seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, return_to TEXT NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS login_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS legacy_android_login_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS user_state (uid INTEGER PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS books (uid INTEGER NOT NULL, book TEXT NOT NULL, size INTEGER NOT NULL, name TEXT, updated INTEGER NOT NULL, PRIMARY KEY (uid, book))",
  ...BOOK_STORAGE_SCHEMA,
  COURSE_PROGRESS_SCHEMA,
  ...PRIVATE_COURSE_SCHEMA,
  ...PRIVATE_MASTER_IMPORT_SCHEMA,
  NOTEBOOK_COPIES_SCHEMA,
  ...QUIZ_SCHEMA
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
    if (webOrigin(req)) {
      h["Access-Control-Allow-Credentials"] = "true";
      h["Access-Control-Allow-Headers"] += ", X-Learn-Account";
    }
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
    identitySelect+" FROM sessions s"+identityJoin+"WHERE s.token_hash=? AND s.expires>?"
  ).bind(await sha256Hex(m[1]), now()).first();
  return accountUser(row);
}

function githubBase(env) { return (env.GITHUB_BASE || "https://github.com").replace(/\/$/, ""); }
function githubApi(env) { return (env.GITHUB_API || "https://api.github.com").replace(/\/$/, ""); }
function callbackUrl(env, req) { return new URL("/callback", req.url).toString(); }

// Existing signed Android previews use a browser-bound GitHub attempt followed
// by a 32-hex pending-state return. Keep only this exact old transport while the
// web uses Google. Do not accept legacy browser codes on the new native path.
function legacyAndroidReturn(value) {
  try {
    const u=new URL(value);
    if(u.origin!=="https://learn.societyofmind.co"||u.username||u.password||u.hash||u.pathname!=="/c++/android-return.html")return null;
    if([...u.searchParams.keys()].join(",")!=="state"||!/^[a-f0-9]{32}$/.test(u.searchParams.get("state")||""))return null;
    return u.href;
  }catch{return null;}
}
const legacyAndroidEnabled=env=>env.LEARN_ANDROID_LEGACY_COMPAT!=="0"&&!!env.GITHUB_CLIENT_ID&&!!env.GITHUB_CLIENT_SECRET;
async function login(env, req, url, iosProof = null) {
  const ret = iosProof ? IOS_RETURN : safeReturn(env, url.searchParams.get("return") || sites(env)[0]);
  if (!ret) return new Response("That return address isn't allowed.", { status: 400 });
  if (!env.GITHUB_CLIENT_ID) return new Response("Sign-in isn't set up yet (GITHUB_CLIENT_ID missing).", { status: 503 });
  const state = randomToken(24);
  const nonce = randomToken(24);
  const t = now(), key = await attemptKey(state, nonce);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE created < ?").bind(t - OAUTH_ATTEMPT_MS),
    env.DB.prepare("DELETE FROM login_codes WHERE created < ?").bind(t - 5 * 60 * 1000),
    env.DB.prepare("DELETE FROM legacy_android_login_codes WHERE created < ?").bind(t - 5 * 60 * 1000),
    env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(t),
    env.DB.prepare("INSERT INTO oauth_states (state, return_to, created) VALUES (?, ?, ?)").bind(key, ret, t),
    ...(iosProof ? iosBeginWrites(env, key, iosProof, t) : [])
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

async function callback(env, req, url, ctx, legacyOnly=false) {
  const states = url.searchParams.getAll("state");
  const state = states.length === 1 ? states[0] : "";
  const code = url.searchParams.get("code") || "";
  const nonce = browserNonce(req, state);
  if (!nonce) return legacyOnly?err(env,req,404,"GitHub browser sign-in disabled."):expiredLogin();
  // Claim the matched browser's attempt in one D1 write. Another callback cannot claim it again.
  const key = await attemptKey(state, nonce);
  const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state = ? RETURNING return_to, created")
    .bind(key).first();
  if (!row) return expiredLogin(state);
  if(legacyOnly&&!legacyAndroidReturn(row.return_to))return expiredLogin(state);
  const ios = row.return_to === IOS_RETURN ? await claimIosAttempt(env, key) : null;
  if (row.return_to === IOS_RETURN && !ios) return expiredLogin(state);
  const finish = frag => ios ? new Response(null, { status: 302, headers: {
    ...OAUTH_RESPONSE_HEADERS, Location: iosCallbackLocation(ios, frag), "Set-Cookie": clearAttemptCookie(state)
  }}) : backTo(row.return_to, frag, state);
  if (now() - row.created >= OAUTH_ATTEMPT_MS) return finish("login-error=expired");
  if (!code || ((ios||legacyOnly) && url.searchParams.getAll("code").length !== 1)) return finish("login-error=cancelled");

  let gu;
  try {
    const tokRes = await fetch(githubBase(env) + "/login/oauth/access_token", {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json", "User-Agent": "cpp-refresh-api" },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: callbackUrl(env, req) })
    });
    const tok = await tokRes.json();
    if (!tokRes.ok || typeof tok?.access_token !== "string" || !tok.access_token) {
      return finish("login-error=github");
    }
    const userRes = await fetch(githubApi(env) + "/user", {
      headers: { "Authorization": "Bearer " + tok.access_token, "Accept": "application/vnd.github+json", "User-Agent": "cpp-refresh-api" }
    });
    gu = await userRes.json();
    if (!userRes.ok || !Number.isSafeInteger(gu?.id) || gu.id<=0 || gu.id>=1000000000000000 || (legacyOnly&&await deleting(env,gu.id))) return finish("login-error=github");
  } catch {
    return finish("login-error=github");
  }

  const t = now();
  const loginCode = randomToken(24);
  let isNewUser = false;
  try {
    // The unique GitHub ID and atomic D1 batch decide who registered first.
    // A same-millisecond callback cannot confuse an existing user's created
    // timestamp with a fresh insert, and a failed batch never sends an email.
    const results = await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, login, avatar, created, seen) VALUES (?, ?, ?, ?, ?) " +
        "ON CONFLICT(id) DO NOTHING")
        .bind(gu.id, String(gu.login || ""), String(gu.avatar_url || ""), t, t),
      env.DB.prepare("UPDATE users SET login = ?, avatar = ?, seen = ? WHERE id = ?")
        .bind(String(gu.login || ""), String(gu.avatar_url || ""), t, gu.id),
      ios ? iosCodeWrite(env, await sha256Hex(loginCode), gu.id, ios, t) :
        env.DB.prepare("INSERT INTO "+(legacyOnly?"legacy_android_login_codes":"login_codes")+" (code_hash, uid, created) VALUES (?, ?, ?)").bind(await sha256Hex(loginCode), gu.id, t)
    ]);
    isNewUser = results?.[0]?.meta?.changes === 1;
  } catch {
    return new Response("Sign-in is temporarily unavailable. Please start again.", {
      status: 503,
      headers: { ...OAUTH_RESPONSE_HEADERS, "Set-Cookie": clearAttemptCookie(state) }
    });
  }
  // Only committed, first-ever registrations qualify. Failure to send a
  // best-effort owner alert must not delay or invalidate sign-in.
  if (isNewUser) queueSignupNotice(env, ctx, t, gu.login);
  // The GitHub token is not kept; it was only needed to learn who signed in.
  return finish("login=" + loginCode);
}

// The destination, sender, and opt-in switch are private operator settings.
// Include only a valid public GitHub handle and registration time, never a
// numeric ID, learner address, avatar, token or course data.
function queueSignupNotice(env, ctx, created, username, provider="github") {
  if (env.LEARN_SIGNUP_EMAIL_ENABLED !== "1" || env.LEARN_PREVIEW === "1") return;
  const from = env.LEARN_SIGNUP_EMAIL_FROM;
  const to = env.LEARN_SIGNUP_EMAIL_TO;
  // Accept just one address per setting, not recipient lists or mail headers.
  const singleAddress = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (typeof ctx?.waitUntil !== "function" || typeof env.SIGNUP_EMAIL?.send !== "function" ||
      typeof from !== "string" || typeof to !== "string" ||
      from.trim() !== from || to.trim() !== to ||
      !singleAddress.test(from) || !singleAddress.test(to)) {
    console.warn("Learn signup email is enabled but not configured.");
    return;
  }
  // GitHub user names are 1–39 ASCII alphanumerics and single hyphens,
  // with no leading or trailing hyphen. Omit malformed names entirely.
  const handle = provider==="github" && typeof username === "string" && username.length <= 39 &&
    username === username.trim() && /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(username)
    ? "GitHub username: @" + username + "\n" : "";
  const send = Promise.resolve().then(() => env.SIGNUP_EMAIL.send({
    from, to,
    subject: "New Learn sign-up",
    text: "A new learner registered via " + (provider==="google"?"Google":provider==="apple"?"Apple":"GitHub") + " on Society of Mind Learn.\n" +
      handle + "Registered at: " + new Date(created).toISOString() + "\n"
  })).catch(() => {
    // Do not log recipient addresses, provider errors, or learner details.
    console.warn("Learn signup email could not be sent.");
  });
  try { ctx.waitUntil(send); }
  catch { console.warn("Learn signup email could not be scheduled."); }
}

async function session(env, req, legacyOnly=false) {
  if(legacyOnly&&req.headers.has("Origin")&&req.headers.get("Origin")!=="https://learn.societyofmind.co")return err(env,req,403,"Origin not allowed.");
  const body = legacyOnly?await boundedBody(req,256):await req.json().catch(() => ({}));
  if(legacyOnly&&(!body||Object.keys(body).join(",")!=="code"||!/^[A-Za-z0-9_-]{32}$/.test(body.code||"")))return err(env,req,404,"Legacy Android sign-in code unavailable.");
  const h = await sha256Hex(String(body?.code || ""));
  const row = await env.DB.prepare("DELETE FROM "+(legacyOnly?"legacy_android_login_codes":"login_codes")+" WHERE code_hash = ? RETURNING uid, created").bind(h).first();
  if (!row) return err(env, req, legacyOnly?404:400, "That sign-in code isn't valid. Sign in again.");
  if(legacyOnly&&await deleting(env,row.uid))return err(env,req,401,"Account unavailable.");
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

const handleCourseSync = courseSync({ json, err, books: bookHandlers({ json, err, cors }), getState, putState });
const publicQuizCourse = (courses, id) => isPrivateCourseId(id) ? null :
  courses.find(course=>course.status==="available" && course.id===id);

function redirect(to, status) {
  return new Response(null, { status: status || 302, headers: { Location: to, "Cache-Control": "no-store" } });
}
// The canonical site serves one renderer and the same public catalog for every course.
// The plain Pages index still works independently for legacy direct links.
function courseEntryHTML(html, preview) {
  const entry = /<script src="app\.js\?v=([a-z0-9._-]+)"><\/script>/i;
  if (!entry.test(html)) throw new TypeError("Invalid course shell");
  if (preview) {
    html = html.replace("<body>", '<body data-learn-preview><p class="wrap" role="status">PR preview · Progress stays in this browser. Sign-in and sync are off.</p>')
      .replace('href="https://learn.societyofmind.co/"', 'href="/"')
      .replace(/<a[^>]*id="acct-btn"[^>]*>[^<]*<\/a>/, "")
      .replace('</head>', '<style>a[href^="https://api.societyofmind.co/"]{display:none!important}</style></head>');
  }
  if (!preview) html=html.replace("</head>", '<link rel="manifest" href="/c++/learn.webmanifest"><link rel="apple-touch-icon" href="/c++/learn-192.png"><link rel="stylesheet" href="/c++/study.css"></head>');
  return html
    .replace("</head>", legalFooterCSS + "</head>")
    .replace("</footer>", legalFooterLinks() + "</footer>")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/((?:src|href)=")((?:style\.css|learn\.css|layers\.svg|books\.js|learn-web-session\.js)(?:\?[^"]*)?)"/gi, '$1/c++/$2"')
    .replace(/learn-web-session\.js\?v=1/g, "learn-web-session.js?v=2")
    .replace(entry, '<script type="module" src="/c++/course-web.mjs?v=5&amp;app=$1"></script>');
}

async function serveSite(req, env, url, courses, handleQuiz) {
  const preview = env.LEARN_PREVIEW === "1";
  const pages = env.PAGES_BASE || PAGES_BASE;
  let p = url.pathname.replace(/^\/c%2B%2B(?=\/|$)/i, "/c++");
  if (p === COURSE_CATALOG_PATH) return hostedCourseCatalogResponse(req);
  // Only published public questions go through this unauthenticated site path.
  // Private questions and user history use the existing authenticated API.
  const quizCourse = QUIZ_PACK_PATH.exec(p)?.[1];
  if (quizCourse) return handleQuiz.getPack(env,req,publicQuizCourse(courses,quizCourse));
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const publicText = (body,type) => new Response(req.method === "HEAD" ? null : body, {
    headers: {"Content-Type":type+"; charset=utf-8","Cache-Control":"public, max-age=300"}
  });
  if (p === "/concepts") return redirect("/concepts/");
  if (p === "/concepts/filter.js") return publicText(filterScript,"application/javascript");
  if (p.startsWith("/concepts/")) {
    const html=await conceptPage(p,courses,preview?null:env.DB);
    return html ? publicText(html,"text/html") : new Response("Not found",{status:404});
  }
  if (p === "/robots.txt") return publicText(preview ? "User-agent: *\nDisallow: /\n" :
    "User-agent: *\nAllow: /\n\nSitemap: https://learn.societyofmind.co/sitemap.xml\n", "text/plain");
  if (!preview && (p === "/llms.txt" || p === "/sitemap.xml" || p === "/" || p === "/index.html" || /^\/courses\/[a-z0-9-]+\/$/.test(p))) {
    let summaries;
    try { summaries = await listings(env.DB); }
    catch {
      if (p.startsWith("/courses/")) return new Response("Unavailable",{status:503});
      summaries = [];
    }
    if (p === "/llms.txt") return publicText(readingGuide(courses,summaries),"text/plain");
    if (p === "/sitemap.xml") return publicText(sitemap(courses,summaries,conceptPaths),"application/xml");
    if (p.startsWith("/courses/")) {
      const summary = summaries.find(c=>c.path===p);
      return summary ? publicText(summaryPage(summary,{authProvider:authProvider(env)}),"text/html") : new Response("Not found",{status:404});
    }
    return publicText(homePage(courses,{summaries,website:true,authProvider:authProvider(env),appleAvailable:appleWebEnabled(env),notebooksWebUrl:env.SOM_NOTEBOOKS_WEB_URL}),"text/html");
  }
  if (p === "/support") return redirect("/support/");
  if (p === "/support/") {
    const email=/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(env.SOM_PUBLIC_SUPPORT_EMAIL||"")?env.SOM_PUBLIC_SUPPORT_EMAIL:null;
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Society of Mind support</title><link rel="stylesheet" href="/c++/learn.css"></head><body class="library"><main class="privacy-notice"><h1>Society of Mind support</h1><p>For Learn and SoM Notebooks.</p><h2>Account and privacy</h2><p><a href="/account/delete/">Delete your account or check a deletion receipt</a> · <a href="/privacy/">Privacy notice</a></p><h2>Membership</h2><p>Use Restore purchases in the app with your original account. Manage or cancel subscriptions in <a href="https://apps.apple.com/account/subscriptions">Apple</a> or <a href="https://play.google.com/store/account/subscriptions">Google Play</a>.</p><h2>Contact</h2>${email?`<p><a href="mailto:${email}">${email}</a></p>`:"<p>Support contact is not configured. Store distribution is not yet enabled.</p>"}<p>Never send your password, access tokens, or private notebook data.</p><p><a href="/">Return to Learn</a></p></main></body></html>`;
    return new Response(req.method==="HEAD"?null:html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
  }
  if (p === "/account/delete") return redirect("/account/delete/");
  if (p === ACCOUNT_DELETE_PAGE) return new Response(req.method==="HEAD"?null:accountDeletePage({enabled:env.SOM_ACCOUNT_DELETION==="1"}),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
  if (p === "/membership-terms") return redirect("/membership-terms/" + url.search);
  if (p === "/membership-terms/") return publicText(membershipTerms(),"text/html");
  if (p === "/privacy") return redirect("/privacy/" + url.search);
  if (p === "/privacy/") {
    return new Response(req.method === "HEAD" ? null : privacyPage({authProvider:authProvider(env)}), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  if (p === "/" || p === "/index.html") {
    return new Response(req.method === "HEAD" ? null : homePage(courses, { preview, website:true,authProvider:authProvider(env),appleAvailable:!preview&&appleWebEnabled(env) }), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
  }
  if (p === "/cpp" || p === "/c++") return redirect(SITE_PREFIX + url.search);
  if (p.startsWith("/cpp/")) return redirect(SITE_PREFIX + p.slice(5) + url.search);
  const course = courses.find(c => c.status === "available" && (p.startsWith(c.path) || p === c.path.slice(0,-1)));
  if (!course) return new Response("Not found", { status: 404 });
  if (p === course.path.slice(0,-1)) return redirect(course.path + url.search);

  const isEntry = p === course.path || p === course.path + "index.html";
  const isLegacyRoot = course.path === SITE_PREFIX;
  const suffix = isEntry
    ? (p.endsWith("index.html") ? "index.html" : "")
    : (isLegacyRoot ? p.slice(SITE_PREFIX.length) : p.slice(1));
  const upstream = new URL(suffix + url.search, pages);
  const response = preview
    ? await previewAsset(suffix.endsWith("/") || !suffix ? suffix + "index.html" : suffix, { method: req.method })
    : await fetch(upstream, { method: req.method, redirect: "manual", cf: { cacheTtl: 300 } });
  const headers = new Headers(response.headers);
  if (!preview && p === "/c++/learn-sw.js" && response.ok) {
    headers.set("Service-Worker-Allowed", "/");
    headers.set("Cache-Control", "no-cache");
    headers.set("Content-Type", "application/javascript; charset=utf-8");
  }
  if (p === "/c++/learn.webmanifest") headers.set("Content-Type", "application/manifest+json");
  const target = headers.get("Location");
  if (target) {
    const root = new URL(pages);
    const resolved = new URL(target, upstream);
    if (resolved.origin !== root.origin || !resolved.pathname.startsWith(root.pathname))
      return new Response("Invalid course redirect", { status: 502 });
    const targetSuffix = resolved.pathname.slice(root.pathname.length);
    if (!isEntry && !isLegacyRoot && !targetSuffix.startsWith(course.path.slice(1)))
      return new Response("Invalid course redirect", { status: 502 });
    const redirectPath = isEntry ? course.path : isLegacyRoot ? SITE_PREFIX + targetSuffix : "/" + targetSuffix;
    headers.set("Location", redirectPath + resolved.search + resolved.hash);
  }
  if (isEntry && response.ok && /^text\/html\b/i.test(headers.get("Content-Type") || "")) {
    for (const key of ["Content-Length", "Content-Encoding", "ETag", "Last-Modified"]) headers.delete(key);
    headers.set("Cache-Control", "public, max-age=60");
    const generic = url.searchParams.has("course") || url.searchParams.has("shell");
    if (generic) headers.set("X-Robots-Tag","noindex, nofollow");
    let body = null;
    if (req.method === "GET") {
      try {
        body = courseEntryHTML(await response.text(), preview);
        if (!generic && !preview) body = publicCourseHTML(body,course);
      }
      catch (_) { return new Response("Course unavailable", { status: 502, headers: { "Cache-Control": "no-store" } }); }
    }
    return new Response(body, { status: response.status, headers });
  }
  return new Response(response.body, { status: response.status, headers });
}

async function handle(req, env, courses, ctx, handleQuiz, membership) {
  const url = new URL(req.url);
  if (env.LEARN_PREVIEW === "1") {
    return previewResponse(secureLearnSite(await serveSite(req, env, url, courses, handleQuiz), url.protocol === "https:",url.pathname));
  }
  if (url.hostname === (env.SITE_HOST || SITE_HOST)) {
    return secureLearnSite(await serveSite(req, env, url, courses, handleQuiz), url.protocol === "https:",url.pathname);
  }
  const p = url.pathname;
  if(membershipPath(p)){if(membershipEnabled(env))await ensureSchema(env);return membership.handle(req,env);}
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env, req) });
  if (p === "/" && req.method === "GET") return json(env, req, { ok: true, service: "cpp-refresh-api" });
  const quizCourse = QUIZ_PACK_PATH.exec(p)?.[1];
  const quizAttempts = QUIZ_ATTEMPTS_PATH.exec(p)?.[1];
  // Public quiz packs work for signed-out Android and web learners; guest
  // reads neither require authentication nor touch account storage.
  if (quizCourse && !isPrivateCourseId(quizCourse) && !url.searchParams.has("day") &&
      !url.searchParams.has("revision") && !req.headers.has("Authorization") &&
      !req.headers.has("X-Learn-Account")) {
    return handleQuiz.getPack(env,req,publicQuizCourse(courses,quizCourse));
  }
  await ensureSchema(env);
  if (p === "/auth-config" && req.method === "GET") return json(env, req, {authProvider:authProvider(env),enabled:authProvider(env)==="google"?googleEnabled(env):!!env.GITHUB_CLIENT_ID,appleEnabled:appleEnabled(env),appleWebEnabled:appleWebEnabled(env),accountDeletion:env.SOM_ACCOUNT_DELETION==="1",...(authProvider(env)==="google"&&/^AIza[\w-]{20,70}$/.test(env.LEARN_GOOGLE_PICKER_KEY||"")&&/^\d{5,20}$/.test(env.LEARN_GOOGLE_PROJECT_NUMBER||"")?{drivePicker:{apiKey:env.LEARN_GOOGLE_PICKER_KEY,projectNumber:env.LEARN_GOOGLE_PROJECT_NUMBER}}:{})});
  const primaryGoogle=authProvider(env)==="google";
  if(p==="/account/apple/notification")return appleAccountNotification(env,req,{json,err});
  if(p==="/apple-login")return appleWebStart(env,req,url);
  if(p==="/apple/callback")return appleWebCallback(env,req,fetch,created=>queueSignupNotice(env,ctx,created,null,"apple"));
  if(p==="/apple-web-session")return redeemAppleWeb(env,req,{json,err,randomToken});
  if(p==="/learn-apple-login")return appleWebStart(env,req,url,"learn-android");
  if(p==="/learn-apple-session")return redeemAppleWeb(env,req,{json,err,randomToken},"learn-android");
  if(p==="/notebooks-apple-login")return appleWebStart(env,req,url,"notebooks-android");
  if(p==="/notebooks-apple-session")return redeemAppleWeb(env,req,{json,err,randomToken},"notebooks-android");
  if(p==="/account/apple/challenge")return appleChallenge(env,req,{json,err});
  if(p==="/account/apple/complete")return appleComplete(env,req,{json,err,randomToken,notice:created=>queueSignupNotice(env,ctx,created,null,"apple")});
  if(p==="/account/deletion/status")return deletionStatus(env,req,{json,err});
  async function startGoogle(ret,proof=null){
    let uid=null;
    if(url.searchParams.has("link")){
      const link=url.searchParams.get("link");if(!/^[A-Za-z0-9_-]{43}$/.test(link||"")||url.searchParams.getAll("link").length!==1)return err(env,req,400,"Invalid link proof.");
      const row=await env.DB.prepare("DELETE FROM account_link_codes WHERE code_hash=? AND created>? AND created<=? RETURNING uid").bind(await sha256Hex(link),Date.now()-120000,Date.now()).first();
      if(!row||await deleting(env,row.uid))return err(env,req,401,"Link proof expired.");
      uid=row.uid;
    }
    return googleStart(env,req,url,ret,proof,uid);
  }
  if(p==="/notebooks-macos-login"){
    if(env.SOM_MAC_ACCOUNT_AUTH!=="1")return err(env,req,503,"Mac sign-in unavailable.");
    const proof=req.method==="GET"&&nativeGoogleProof(url,"notebooks-macos");
    return primaryGoogle&&proof?startGoogle(null,proof):err(env,req,400,"Mac sign-in unavailable or invalid proof.");
  }
  if(p==="/notebooks-macos-session")return redeemGoogle(env,req,{json,err,randomToken},"notebooks-macos");
  if(p==="/notebooks-android-login"||p==="/notebooks-ios-login"){
    const platform=p.includes("android")?"notebooks-android":"notebooks-ios",proof=nativeGoogleProof(url,platform);
    return primaryGoogle&&proof?startGoogle(null,proof):err(env,req,400,"Notebooks sign-in unavailable.");
  }
  if(p==="/notebooks-android-session"||p==="/notebooks-ios-session")return redeemGoogle(env,req,{json,err,randomToken},p.includes("android")?"notebooks-android":"notebooks-ios");
  if (p === "/login" && req.method === "GET") {
    const old=primaryGoogle&&legacyAndroidReturn(url.searchParams.get("return"));
    if(old){
      if(!legacyAndroidEnabled(env)||[...url.searchParams.keys()].join(",")!=="return")return err(env,req,503,"Legacy Android sign-in unavailable. Update the app.");
      return login(env,req,url);
    }
    return primaryGoogle?startGoogle(safeReturn(env,url.searchParams.get("return")||sites(env)[0])):login(env,req,url);
  }
  if (p === "/google/callback" && req.method === "GET") return googleCallback(env,req,url,ctx,queueSignupNotice);
  if (p === "/android-login" && req.method === "GET") {
    const proof=nativeGoogleProof(url,"android");
    return primaryGoogle && proof?startGoogle(null,proof):err(env,req,400,"Android sign-in unavailable or invalid proof.");
  }
  if(p === "/android-session")return redeemGoogle(env,req,{json,err,randomToken},"android");
  if (p === "/ios-login" && req.method === "GET") {
    if(primaryGoogle){const proof=nativeGoogleProof(url,"ios");return proof && env.LEARN_IOS_AUTH==="1"?startGoogle(null,proof):err(env,req,400,"iOS sign-in unavailable or invalid proof.");}
    const proof = iosAttemptParams(env, req, url);
    if (!proof) return err(env, req, 400, "iOS sign-in unavailable or invalid proof.");
    return login(env, req, url, proof);
  }
  if (p === "/ios-web-session") return primaryGoogle?redeemGoogle(env,req,{json,err,randomToken},"ios"):iosWebSession(env, req, { json, err, randomToken });
  if (p === "/callback" && req.method === "GET") return primaryGoogle&&!legacyAndroidEnabled(env)?err(env,req,404,"GitHub sign-in disabled."):callback(env,req,url,ctx,primaryGoogle);
  if (p === "/web-session") return browserSession(env, req, { json, err, randomToken });
  if (p === "/session" && req.method === "POST") return primaryGoogle&&!legacyAndroidEnabled(env)?err(env,req,404,"Use native Google sign-in."):session(env,req,primaryGoogle);
  if (p === "/logout" && req.method === "POST") return logout(env, req);

  const user = await browserAccount(env, req) || await currentUser(env, req);
  if (!user) return err(env, req, 401, "Not signed in.");
  if (p === "/me" && req.method === "GET") return json(env, req, { user });
  if(p==="/account/me"&&req.method==="GET")return json(env,req,{user:{...user,...await canonicalAccount(env,user)}});
  if(p==="/drive/token"){
    if(req.headers.has("Origin")&&!webOrigin(req))return err(env,req,403,"Origin not allowed.");
    return driveToken(env,req,user,{json,err});
  }
  if(p==="/account/delete")return requestDeletion(env,req,user,{json,err,randomToken});
  if((p==="/account/link/google"||p==="/account/link/apple")&&req.method==="POST"){
    const apple=p.endsWith("/apple");
    if(req.headers.has("Origin")&&!webOrigin(req))return err(env,req,403,"Origin not allowed.");
    if(apple?!appleWebEnabled(env):!primaryGoogle)return err(env,req,503,"Account linking unavailable.");
    const body=await boundedBody(req,512);if(!body||body.confirm!==(apple?"LINK APPLE":"LINK GOOGLE")||Object.keys(body).join(",")!=="confirm")return err(env,req,400,"Confirm explicit account linking.");
    const code=randomToken(32),table=apple?"apple_link_codes":"account_link_codes";await env.DB.batch([env.DB.prepare("DELETE FROM "+table+" WHERE uid=? OR created<=?").bind(user.id,Date.now()-120000),env.DB.prepare("INSERT INTO "+table+" VALUES(?,?,?)").bind(await sha256Hex(code),user.id,Date.now())]);
    return json(env,req,{code,expiresIn:120});
  }
  if (quizCourse || quizAttempts) {
    if (req.headers.has("Origin") && !webOrigin(req)) return err(env,req,403,"Origin not allowed.");
    const id = quizCourse || quizAttempts;
    const entry = isPrivateCourseId(id)
      ? (await enrolledCourses(env,user,id))[0] : publicQuizCourse(courses,id);
    if (!entry) return err(env,req,404,"Unknown course.");
    return quizCourse ? handleQuiz.getPack(env,req,entry,user)
      : handleQuiz.attempts(env,req,user,entry);
  }
  if (p === PRIVATE_CATALOG_PATH) {
    // No private manifest is emitted through site or guest routes. Existing
    // client sign-in rules still permit only the course site's allowed origin.
    if (req.method !== "GET") return err(env, req, 405, "Method not allowed.");
    if (req.headers.has("Origin") && !webOrigin(req)) return err(env, req, 403, "Origin not allowed.");
    return json(env, req, { schemaVersion: 1, courses: await enrolledCourses(env, user) });
  }
  const requestedCourse = /^\/courses\/([^/]+)\//.exec(p)?.[1];
  const notebookCourse = NOTEBOOK_PATH.exec(p)?.[1];
  if (notebookCourse) {
    if (req.headers.has("Origin") && !webOrigin(req)) return err(env, req, 403, "Origin not allowed.");
    const open = isPrivateCourseId(notebookCourse)
      ? (await enrolledCourses(env, user, notebookCourse)).length > 0
      : courses.some(course => course.status === "available" && course.id === notebookCourse && course.id !== "cpp");
    if (!open) return err(env, req, 404, "Unknown course.");
    return notebookCopies(env, req, user, notebookCourse, { json, err });
  }
  if (isPrivateCourseId(requestedCourse)) {
    if (req.headers.has("Origin") && !webOrigin(req)) return err(env, req, 403, "Origin not allowed.");
    const [privateCourse] = await enrolledCourses(env, user, requestedCourse);
    if (!privateCourse) return err(env, req, 404, "Unknown course.");
    const allowed = {
      id: privateCourse.id, status: "available", syncBooks: privateCourse.plan.booklist.map(book => book.id),
      masters: p.includes("/books") && !p.endsWith("/ink") ? await courseMasters(env, privateCourse) : [],
    };
    const response = await handleCourseSync(env, req, user, p, [allowed]);
    return response ?? err(env, req, 404, "Not found.");
  }
  const publicCourse = courses.find(c => c.id === requestedCourse && c.status === "available");
  if (publicCourse && p.includes("/books") && !p.endsWith("/ink")) {
    const masters = publicPaperMasters(publicCourse);
    if (masters.length) {
      if (req.headers.has("Origin") && !webOrigin(req)) return err(env, req, 403, "Origin not allowed.");
      const response = await handleCourseSync(env, req, user, p, [{...publicCourse, masters}]);
      return response ?? err(env, req, 404, "Not found.");
    }
  }
  const syncResponse = await handleCourseSync(env, req, user, p, courses);
  if (syncResponse) return syncResponse;
  return err(env, req, 404, "Not found.");
}

export function createWorker(courses = publishedRuntimeCourses, {quizPacks,quizWires,membershipStore,membershipNow}={}) {
  const membership=membershipHandlers({authenticate:async(env,req)=>await browserAccount(env,req)||await currentUser(env,req),store:membershipStore,now:membershipNow,...(membershipStore?{configured:()=>true}:{})});
  const handleQuiz=quizHandlers({json,err},quizPacks,quizWires);
  return {
    scheduled(event, env, ctx) {
      if (env.LEARN_PREVIEW === "1") return;
      // The temporary 3-minute stage trigger never runs the established quota cleanup.
      if (event.cron === "*/3 * * * *") {
        ctx.waitUntil(ensureSchema(env).then(() => runPrivateMasterImport(env)).catch(() => {
          console.warn("Scheduled private master import did not finish.");
        }));
      } else {
        ctx.waitUntil(ensureSchema(env).then(async()=>{await env.DB.batch([env.DB.prepare("DELETE FROM google_attempts WHERE created<=?").bind(Date.now()-OAUTH_ATTEMPT_MS),env.DB.prepare("DELETE FROM google_login_codes WHERE created<=?").bind(Date.now()-120000)]);await membership.sweep(env).catch(()=>console.warn("Membership reconciliation deferred."));await sweepBookStorage(env);return processAccountDeletions(env,{revokeApple:revokeAppleTokens});}));
      }
    },
    async fetch(req, env, ctx) {
      try { return await handle(req, env, courses, ctx, handleQuiz, membership); }
      catch (e) { return err(env, req, 500, "Server error."); }
    }
  };
}
export default createWorker();
