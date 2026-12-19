// Per-attempt browser binding. A separate nonce never appears in the OAuth URL;
// hashing both values uses the existing D1 primary key without a migration.
import { sha256Hex } from "./s3.js";

export const OAUTH_ATTEMPT_MS = 15 * 60 * 1000;
const ATTEMPT = /^[A-Za-z0-9_-]{32}$/;

function cookieName(state) {
  return "__Host-learn-oauth-" + state;
}

export function attemptCookie(state, nonce, maxAge = OAUTH_ATTEMPT_MS / 1000) {
  return cookieName(state) + "=" + nonce + "; Path=/; Max-Age=" + maxAge +
    "; Secure; HttpOnly; SameSite=Lax";
}

export function clearAttemptCookie(state) {
  return attemptCookie(state, "", 0);
}

export function browserNonce(req, state) {
  if (!ATTEMPT.test(state)) return null;
  const prefix = cookieName(state) + "=";
  const matching = (req.headers.get("Cookie") || "").split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matching.length !== 1) return null;
  const value = matching[0].slice(prefix.length);
  return ATTEMPT.test(value) ? value : null;
}

export function attemptKey(state, nonce) {
  return sha256Hex(state + "." + nonce);
}
