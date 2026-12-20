import { validateHostedCourse } from "./course-catalog.mjs";

const endpoint = "https://api.societyofmind.co/private-course-catalog/v1.json";
const accountKey = "cpp-refresh-account-v1";
const maxResponse = 1024 * 1024 + 4096;
export const isPrivateCourseId = id => /^private-[a-z0-9][a-z0-9-]{0,30}$/.test(id);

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
  // Older Android WebViews lack AbortSignal.any. Cover the response body too.
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 10000);
  try {
    return await readCatalog(account, headers, controller.signal);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}

async function readCatalog(account, headers, signal) {
  const response = await fetch(endpoint, { cache: "no-store", credentials: account.token ? "omit" : "include",
    redirect: "error", signal, headers });
  if (response.status === 401 && account.token) {
    throw Object.assign(Error("Sign in again"), { status: 401 });
  }
  if ([401,403,404].includes(response.status)) return [];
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
  const seen = new Set(), accepted = [];
  for (const raw of data.courses) try {
    const course = validateHostedCourse(raw, { maxBooks: 100 });
    if (!isPrivateCourseId(course.id) || course.status !== "available" ||
        course.path !== "/" + course.id + "/" ||
        course.progressKey !== "som-" + course.id + "-progress-v1" || seen.has(course.id)) continue;
    seen.add(course.id); accepted.push(course);
  } catch (_) { /* Keep other enrolled courses usable. */ }
  return accepted;
}
