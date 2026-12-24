// Additive, proof-bound iOS sign-in. Existing Android/browser code tables are
// deliberately NOT used for iOS credentials. All proofs expire independently.
import { sha256Hex } from "./s3.js";
import { webEnabled, cookie as webCookie, selectUser, AGE } from "./web-session.js";
import { OAUTH_ATTEMPT_MS } from "./oauth-attempt.js";

export const IOS_RETURN = "internal-ios-proof-v1"; // not a valid safeReturn URL
export const IOS_CALLBACK = "co.societyofmind.learn.ios://signin";
export const IOS_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS ios_oauth_attempts (attempt_key TEXT PRIMARY KEY, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ios_login_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, created INTEGER NOT NULL)"
];
export const iosEnabled = env => env.LEARN_IOS_AUTH === "1" && webEnabled(env);
const API_ORIGIN = "https://api.societyofmind.co";
const PROOF_TTL = 120000;
const PROOF = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[A-Za-z0-9_-]{32}$/;

export function iosAttemptParams(env, req, url) {
  if (!iosEnabled(env) || new URL(req.url).origin !== API_ORIGIN ||
      url.searchParams.getAll("challenge").length !== 1 ||
      url.searchParams.getAll("state").length !== 1 ||
      [...url.searchParams.keys()].some(k => !["challenge", "state"].includes(k))) return null;
  const challenge = url.searchParams.get("challenge"), nonce = url.searchParams.get("state");
  return PROOF.test(challenge) && PROOF.test(nonce) ? { challenge, nonce } : null;
}
export function iosBeginWrites(env, attemptKey, proof, time) {
  return [
    env.DB.prepare("DELETE FROM ios_oauth_attempts WHERE created <= ?").bind(time - OAUTH_ATTEMPT_MS),
    env.DB.prepare("DELETE FROM ios_login_codes WHERE created <= ?").bind(time - PROOF_TTL),
    env.DB.prepare("INSERT INTO ios_oauth_attempts (attempt_key, challenge, native_nonce, created) VALUES (?, ?, ?, ?)")
      .bind(attemptKey, proof.challenge, proof.nonce, time)
  ];
}
export async function claimIosAttempt(env, key) {
  if (!iosEnabled(env)) return null;
  const row = await env.DB.prepare("DELETE FROM ios_oauth_attempts WHERE attempt_key = ? RETURNING challenge, native_nonce, created")
    .bind(key).first();
  if (!row || !PROOF.test(row.challenge) || !PROOF.test(row.native_nonce) || Date.now() - row.created < 0 || Date.now() - row.created >= OAUTH_ATTEMPT_MS) return null;
  return row;
}
export function iosCodeWrite(env, digest, uid, proof, time) {
  return env.DB.prepare("INSERT INTO ios_login_codes (code_hash, uid, challenge, native_nonce, created) VALUES (?, ?, ?, ?, ?)")
    .bind(digest, uid, proof.challenge, proof.native_nonce, time);
}
export function iosCallbackLocation(proof, fragment) {
  if (!PROOF.test(proof?.native_nonce || "")) throw Error("Invalid native sign-in state");
  const code = /^login=([A-Za-z0-9_-]{32})$/.exec(fragment);
  if (code) return IOS_CALLBACK + "/" + proof.native_nonce + "/" + code[1];
  const error = /^login-error=(expired|cancelled|github)$/.exec(fragment)?.[1] || "expired";
  return "co.societyofmind.learn.ios://signin-error/" + proof.native_nonce + "/" + error;
}
export async function iosS256(verifier) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function boundedJson(req) {
  if (!req.body) return null;
  const reader = req.body.getReader();
  let size = 0, chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return null; }
}
export async function iosWebSession(env, req, { json, err, randomToken }) {
  if (!iosEnabled(env)) return err(env, req, 503, "iOS sign-in is not enabled.");
  // Native URLSession only; the proof, not a spoofable Origin header, is the
  // credential. Browser requests cannot use this endpoint inadvertently.
  if (new URL(req.url).origin !== API_ORIGIN || req.headers.has("Origin")) return err(env, req, 403, "Native sign-in endpoint.");
  if (req.method !== "POST") return err(env, req, 405, "Method not allowed.");
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type") || "")) return err(env, req, 415, "Use JSON.");
  if (req.headers.has("Authorization") || req.headers.has("Cookie")) return err(env, req, 400, "Provide only the native proof.");
  const input = await boundedJson(req);
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Object.keys(input).sort().join(",") !== "code,nonce,verifier" ||
      typeof input.code !== "string" || !CODE.test(input.code) ||
      typeof input.verifier !== "string" || !PROOF.test(input.verifier) ||
      typeof input.nonce !== "string" || !PROOF.test(input.nonce)) {
    return err(env, req, 400, "Invalid native sign-in proof.");
  }
  const token = randomToken(32);
  const digest = await sha256Hex(token), source = await sha256Hex(input.code);
  const challenge = await iosS256(input.verifier), now = Date.now(), expiry = now + AGE * 1000;
  // D1 batch is transactional: invalid or concurrent proofs cannot mint a
  // session, nor consume the valid code. Other endpoints use different tables.
  const predicate = "code_hash = ? AND challenge = ? AND native_nonce = ? AND created > ? AND created <= ?";
  const proof = [source, challenge, input.nonce, now-PROOF_TTL, now];
  const db = env.DB;
  await db.batch([
    db.prepare("INSERT INTO web_sessions (token_hash, uid, expires) SELECT ?, uid, ? FROM ios_login_codes WHERE "+predicate)
      .bind(digest, expiry, ...proof),
    db.prepare("DELETE FROM ios_login_codes WHERE "+predicate+" AND EXISTS (SELECT 1 FROM web_sessions WHERE token_hash = ?)")
      .bind(...proof, digest),
    db.prepare("DELETE FROM ios_login_codes WHERE created <= ?").bind(now-PROOF_TTL),
    db.prepare("DELETE FROM web_sessions WHERE expires <= ?").bind(now)
  ]);
  const user = await db.prepare(selectUser).bind(digest, now).first();
  if (!user) return err(env, req, 401, "Invalid or expired native sign-in proof. Sign in again.");
  const response = json(env, req, { enabled: true, user });
  response.headers.append("Set-Cookie", webCookie(token, AGE));
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
