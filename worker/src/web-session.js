// Canonical web sessions are separate from the native bearer credential family.
import { sha256Hex } from "./s3.js";
import { accountUser, identitySelect, identityJoin, authProvider, redeemGoogle } from "./google-auth.js";

export const WEB_ORIGIN = "https://learn.societyofmind.co";
const API_ORIGIN = "https://api.societyofmind.co";
const COOKIE = "__Host-learn-session";
export const AGE = 30 * 86400;
export const WEB_SCHEMA =
  "CREATE TABLE IF NOT EXISTS web_sessions (token_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, expires INTEGER NOT NULL)";
export const webOrigin = (req) =>
  new URL(req.url).origin === API_ORIGIN && req.headers.get("Origin") === WEB_ORIGIN;
export const webEnabled = (env) => env.LEARN_WEB_COOKIE === "1";

const bearer = (req) => (req.headers.get("Authorization") || "").match(/^Bearer ([A-Za-z0-9_-]{20,128})$/)?.[1];
export const cookieToken = (req) => {
  const matches = (req.headers.get("Cookie") || "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(COOKIE + "="));
  const token = matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
};
export const cookie = (token, age) => `${COOKIE}=${token}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
export const selectUser = "SELECT u.id, u.login, u.avatar FROM web_sessions s JOIN users u ON u.id = s.uid WHERE s.token_hash = ? AND s.expires > ? AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.uid=u.id)";
async function webUser(env, req) {
  const token = cookieToken(req);
  if (!token) return null;
  const sql=identitySelect+" FROM web_sessions s"+identityJoin+"WHERE s.token_hash=? AND s.expires>?";
  return accountUser(await env.DB.prepare(sql).bind(await sha256Hex(token), Date.now()).first());
}

export async function browserAccount(env, req) {
  if (!webEnabled(env) || !webOrigin(req)) return null;
  const uid = req.headers.get("X-Learn-Account");
  if (!uid || !/^[0-9]{1,20}$/.test(uid)) return null;
  const account = await webUser(env, req);
  return account && String(account.id) === uid ? account : null;
}

export async function browserSession(env, req, helpers) {
  const { json, err, randomToken } = helpers;
  if (!webOrigin(req)) return err(env, req, 403, "Browser session origin is not allowed.");
  if (!webEnabled(env)) return json(env, req, { enabled: false });
  if (req.method === "GET") return json(env, req, { enabled: true, user: await webUser(env, req), ...(authProvider(env)==="google"?{authProvider:"google"}:{}) });
  if (req.method === "DELETE") {
    const account = await browserAccount(env, req);
    if (!account) return err(env, req, 401, "The browser account changed. Refresh before signing out.");
    await env.DB.prepare("DELETE FROM web_sessions WHERE token_hash = ?").bind(await sha256Hex(cookieToken(req))).run();
    const response = json(env, req, { ok: true });
    response.headers.append("Set-Cookie", cookie("", 0));
    return response;
  }
  if (req.method !== "POST") return err(env, req, 405, "Method not allowed.");
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type") || "")) {
    return err(env, req, 415, "Use JSON for browser sign-in.");
  }

  if(authProvider(env)==="google")return redeemGoogle(env,req,helpers,"web");
  const input = await req.json().catch(() => null);
  const code = typeof input?.code === "string" && /^[A-Za-z0-9_-]{32}$/.test(input.code) ? input.code : null;
  const oldBearer = bearer(req);
  if (!input || (Boolean(code) === Boolean(oldBearer)) || ("code" in input && !code)) {
    return err(env, req, 400, "Provide one sign-in credential.");
  }

  const token = randomToken(32);
  const digest = await sha256Hex(token);
  const source = await sha256Hex(code || oldBearer);
  const now = Date.now();
  const expiry = now + AGE * 1000;
  // The first write only succeeds for a still-valid source. The one-shot source
  // is consumed in the same D1 transaction, so concurrent requests cannot each
  // mint a session from the same code or legacy credential.
  const table = code ? "login_codes" : "sessions";
  const hash = code ? "code_hash" : "token_hash";
  const predicate = code ? "created > ?" : "expires > ?";
  const minimum = code ? now - 120000 : now;
  const db = env.DB;
  const writes = [
    db.prepare(`INSERT INTO web_sessions (token_hash, uid, expires) SELECT ?, uid, ? FROM ${table} WHERE ${hash} = ? AND ${predicate}`)
      .bind(digest, expiry, source, minimum),
    db.prepare(`DELETE FROM ${table} WHERE ${hash} = ? AND EXISTS (SELECT 1 FROM web_sessions WHERE token_hash = ?)`)
      .bind(source, digest),
    db.prepare("DELETE FROM web_sessions WHERE expires <= ?").bind(now),
  ];
  const oldCookie = cookieToken(req);
  if (oldCookie) writes.push(db.prepare(
    "DELETE FROM web_sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM web_sessions WHERE token_hash = ?)"
  ).bind(await sha256Hex(oldCookie), digest));
  await db.batch(writes);
  const user = accountUser(await db.prepare(identitySelect+" FROM web_sessions s"+identityJoin+"WHERE s.token_hash=? AND s.expires>?").bind(digest,now).first());
  if (!user) return err(env, req, 401, "This credential is no longer valid. Sign in again.");
  const response = json(env, req, { enabled: true, user });
  response.headers.append("Set-Cookie", cookie(token, AGE));
  return response;
}
