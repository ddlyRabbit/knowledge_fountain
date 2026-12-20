// Web only. Copies a course's starter notebooks into the learner's Google Drive
// and remembers which Drive file belongs to which notebook. A course opts in by
// linking MIT-style "Open in Colab" GitHub notebooks from its exercise rows.
//
// The Drive scope is drive.file: Learn can only see the files it creates. Each
// copy carries its course and notebook in appProperties, so a later setup (on
// any device, same Google account) finds existing copies and never overwrites
// one. Nothing is stored on Learn's server.
const CLIENT_ID = "1029426721779-4bbc11tes012flcho0f3n4k7o13n0j0q.apps.googleusercontent.com";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
const COLAB_FILE = "application/vnd.google.colaboratory";
const FOLDER = "application/vnd.google-apps.folder";
const MAX_NOTEBOOK = 20 * 1024 * 1024;
const COLAB_GITHUB = /^https:\/\/colab\.research\.google\.com\/github\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([A-Za-z0-9_.-]+)\/((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.ipynb)$/;

// A notebook's stable identity ignores the pinned revision, so a later pin never duplicates a copy.
export function notebookFromUrl(url) {
  const m = COLAB_GITHUB.exec(String(url || "").replace(/&amp;/g, "&"));
  if (!m) return null;
  const key = m[1] + "/" + m[2] + ":" + m[4];
  if (new TextEncoder().encode("learnNotebook" + key).byteLength > 124) return null;
  return { key, owner: m[1], repo: m[2], ref: m[3], path: m[4],
    raw: "https://raw.githubusercontent.com/" + m[1] + "/" + m[2] + "/" + m[3] + "/" + m[4],
    name: m[4].split("/").pop() };
}

export function notebooksInHtml(html) {
  const found = [];
  for (const m of String(html || "").matchAll(/href="([^"]+)"/g)) {
    const nb = notebookFromUrl(m[1]);
    if (nb && !found.some(item => item.key === nb.key)) found.push(nb);
  }
  return found;
}

export function courseNotebooks(days) {
  const all = new Map();
  for (const day of days || []) for (const row of day.problems || []) {
    for (const nb of notebooksInHtml(row)) if (!all.has(nb.key)) all.set(nb.key, nb);
  }
  return [...all.values()];
}

export const colabUrl = fileId => "https://colab.research.google.com/drive/" + encodeURIComponent(fileId);

const storeKey = (courseId, owner) => "som-notebooks-v1:" + courseId + ":" + owner;
export function savedCopies(courseId, owner) {
  try {
    const value = JSON.parse(localStorage.getItem(storeKey(courseId, owner)) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch (_) { return {}; }
}
function saveCopies(courseId, owner, copies) {
  try { localStorage.setItem(storeKey(courseId, owner), JSON.stringify(copies)); } catch (_) {}
}
// Copies saved to the Learn account win over this device's list; copies only
// this device knows about are kept.
export function rememberCopies(courseId, owner, account) {
  const copies = savedCopies(courseId, owner);
  if (account && typeof account === "object" && !Array.isArray(account)) {
    for (const [key, id] of Object.entries(account)) {
      if (typeof id === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(id)) copies[key] = id;
    }
  }
  saveCopies(courseId, owner, copies);
  return copies;
}

let gis;
export function loadGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gis ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => window.google?.accounts?.oauth2 ? resolve() : reject(Error("Google sign-in unavailable"));
    script.onerror = () => { gis = null; reject(Error("Google sign-in could not load. Check your connection.")); };
    document.head.appendChild(script);
  });
  return gis;
}

// Must start from the click itself so the browser allows Google's consent window.
function requestToken() {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE,
      callback: r => r?.access_token && window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)
        ? resolve(r.access_token) : reject(Error("Google Drive access was not granted.")),
      error_callback: e => reject(Error(e?.type === "popup_closed" ? "Google sign-in was closed before finishing." :
        e?.type === "popup_failed_to_open" ? "Allow pop-ups for Learn, then try again." : "Google sign-in failed.")),
    });
    client.requestAccessToken();
  });
}

async function drive(token, url, init = {}) {
  const response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: "Bearer " + token } });
  if (!response.ok) throw Error(response.status === 401 || response.status === 403
    ? "Google Drive refused the request. Try setup again." : "Google Drive is unavailable (" + response.status + ").");
  return response.json();
}

const quote = value => "'" + value.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
async function listOwn(token, courseId) {
  const q = "appProperties has { key='learnCourse' and value=" + quote(courseId) + " } and trashed = false";
  const files = [];
  let page = "";
  do {
    const data = await drive(token, DRIVE + "?" + new URLSearchParams({ q, spaces: "drive", pageSize: "1000",
      fields: "nextPageToken,files(id,mimeType,appProperties)", ...(page && { pageToken: page }) }));
    files.push(...(data.files || []));
    page = data.nextPageToken || "";
  } while (page);
  return files;
}

async function starter(nb) {
  const response = await fetch(nb.raw, { credentials: "omit", redirect: "error" });
  if (!response.ok) throw Error("Could not download " + nb.name + " from GitHub.");
  const body = await response.text();
  if (body.length > MAX_NOTEBOOK) throw Error(nb.name + " is too large to copy.");
  const parsed = JSON.parse(body);
  if (!Array.isArray(parsed?.cells)) throw Error(nb.name + " is not a notebook.");
  return body;
}

async function upload(token, metadata, body) {
  const boundary = "learn" + crypto.getRandomValues(new Uint32Array(2)).join("");
  const payload = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(metadata) +
    "\r\n--" + boundary + "\r\nContent-Type: " + COLAB_FILE + "\r\n\r\n" + body + "\r\n--" + boundary + "--";
  return drive(token, UPLOAD, { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body: payload });
}

// Copies every missing notebook. Existing copies are kept as they are.
export async function setUpNotebooks({ courseId, courseTitle, owner, notebooks, progress = () => {} }) {
  await loadGoogle();
  const token = await requestToken();
  progress("Checking your Google Drive…");
  const own = await listOwn(token, courseId);
  const copies = {};
  for (const file of own) {
    const key = file.appProperties?.learnNotebook;
    if (key && file.mimeType !== FOLDER && !copies[key]) copies[key] = file.id;
  }
  saveCopies(courseId, owner, copies);
  const missing = notebooks.filter(nb => !copies[nb.key]);
  if (!missing.length) return { copies, created: 0 };
  let folder = own.find(file => file.mimeType === FOLDER && file.appProperties?.learnFolder === "1")?.id;
  if (!folder) {
    folder = (await drive(token, DRIVE + "?fields=id", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: courseTitle + " notebooks", mimeType: FOLDER, appProperties: { learnCourse: courseId, learnFolder: "1" } }) })).id;
  }
  let created = 0;
  for (const nb of missing) {
    progress("Copying " + (created + 1) + " of " + missing.length + ": " + nb.name);
    const file = await upload(token, { name: nb.name, mimeType: COLAB_FILE, parents: [folder],
      appProperties: { learnCourse: courseId, learnNotebook: nb.key } }, await starter(nb));
    copies[nb.key] = file.id;
    created++;
    saveCopies(courseId, owner, copies);
  }
  return { copies, created };
}
