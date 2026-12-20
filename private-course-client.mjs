import { validateHostedCourse } from "./course-catalog.mjs";

const endpoint = "https://api.societyofmind.co/private-course-catalog/v1.json";
const accountKey = "cpp-refresh-account-v1";
const maxResponse = 1024 * 1024 + 4096;
export const isPrivateCourseId = id => /^private-[a-z0-9][a-z0-9-]{0,30}$/.test(id);

// The last private course list this device received, for one account. Cards
// show from it at once; the server's answer then replaces it. It is removed on
// sign-out and ignored for any other account. Opening a course still needs
// the online access check.
const cacheKey = "learn-private-courses-v1";
function accept(list) {
  const seen = new Set(), accepted = [];
  for (const raw of Array.isArray(list) ? list.slice(0, 12) : []) try {
    const course = validateHostedCourse(raw, { maxBooks: 100 });
    if (!isPrivateCourseId(course.id) || course.status !== "available" ||
        course.path !== "/" + course.id + "/" ||
        course.progressKey !== "som-" + course.id + "-progress-v1" || seen.has(course.id)) continue;
    seen.add(course.id); accepted.push(course);
  } catch (_) { /* Keep other enrolled courses usable. */ }
  return accepted;
}
export function cachedPrivate(owner) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey) || "null");
    return saved && String(saved.owner) === String(owner) ? accept(saved.courses) : [];
  } catch (_) { return []; }
}
function rememberPrivate(owner, courses) {
  try { localStorage.setItem(cacheKey, JSON.stringify({ owner: String(owner), courses })); } catch (_) {}
}
export function forgetPrivate() {
  try { localStorage.removeItem(cacheKey); } catch (_) {}
}

export function storedAccount() {
  try { return JSON.parse(localStorage.getItem(accountKey) || "{}"); }
  catch (_) { return {}; }
}
export function nativePrivateAccount() {
  const account = storedAccount();
  if (!/^[0-9]{1,20}$/.test(String(account?.user?.id)) ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(account?.token || "")) return null;
  return { id: String(account.user.id), token: account.token };
}

export async function privateCatalog(account, options = {}) {
  if (!account || !/^[0-9]{1,20}$/.test(String(account.id))) return [];
  const headers = account.token ? { Authorization: "Bearer " + account.token } :
    { "X-Learn-Account": String(account.id) };
  const timeout = AbortSignal.timeout(10000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const response = await fetch(endpoint, { cache: "no-store", credentials: account.token ? "omit" : "include",
    redirect: "error", signal, headers });
  // An explicit refusal removes the saved cards; a network failure keeps them.
  // A request cancelled meanwhile (for example by sign-out) must not save anything.
  if ([401,403,404].includes(response.status)) { signal.throwIfAborted(); rememberPrivate(account.id, []); return []; }
  if (!response.ok || !/^application\/json\b/i.test(response.headers.get("Content-Type") || "")) throw Error("Private catalog unavailable");
  const reader = response.body?.getReader();
  if (!reader) throw Error("Private catalog unavailable");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResponse) { void reader.cancel().catch(() => {}); throw Error("Private catalog too large"); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally { reader.releaseLock(); }
  const data = JSON.parse(text);
  if (data?.schemaVersion !== 1 || !Array.isArray(data.courses) || data.courses.length > 12) throw Error("Invalid private catalog");
  const accepted = accept(data.courses);
  signal.throwIfAborted();
  rememberPrivate(account.id, accepted);
  return accepted;
}
