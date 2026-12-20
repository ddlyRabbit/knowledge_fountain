// Which Google Drive file holds each of a learner's notebook copies, so every
// device (including the Android app, which cannot use Google sign-in) can open
// them. Only Drive file IDs are stored: no Google token, code or output.
export const NOTEBOOK_COPIES_SCHEMA = "CREATE TABLE IF NOT EXISTS notebook_copies (uid INTEGER NOT NULL, course TEXT NOT NULL, notebook TEXT NOT NULL, file_id TEXT NOT NULL, PRIMARY KEY(uid,course,notebook))";
export const NOTEBOOK_PATH = /^\/courses\/([a-z][a-z0-9-]{0,39})\/notebooks$/;
const KEY = /^[A-Za-z0-9_.-]{1,39}\/[A-Za-z0-9_.-]{1,100}:(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.ipynb$/;
const FILE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const MAX_COPIES = 300;
const MAX_BYTES = 64 * 1024;

export function validCopies(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_COPIES) return null;
  for (const [key, id] of entries) {
    if (key.length > 110 || !KEY.test(key) || typeof id !== "string" || !FILE_ID.test(id)) return null;
  }
  return entries;
}

// `course` must already be one the user may open (public, or enrolled private).
export async function notebookCopies(env, req, user, course, { json, err }) {
  if (req.method === "GET") {
    const rows = await env.DB.prepare("SELECT notebook, file_id FROM notebook_copies WHERE uid=? AND course=?")
      .bind(user.id, course).all();
    return json(env, req, { copies: Object.fromEntries((rows.results || []).map(r => [r.notebook, r.file_id])) });
  }
  if (req.method !== "PUT") return err(env, req, 405, "Method not allowed.");
  const length = Number(req.headers.get("Content-Length") || 0);
  if (length > MAX_BYTES) return err(env, req, 413, "Too many notebooks.");
  let body;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return err(env, req, 413, "Too many notebooks.");
    body = JSON.parse(text);
  } catch { return err(env, req, 400, "Not JSON."); }
  const entries = validCopies(body?.copies);
  if (!entries) return err(env, req, 400, "Invalid notebook copies.");
  // Setup lists every copy it finds in Drive, so the submitted set replaces the old one.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM notebook_copies WHERE uid=? AND course=?").bind(user.id, course),
    ...entries.map(([key, id]) => env.DB.prepare("INSERT INTO notebook_copies(uid,course,notebook,file_id) VALUES (?,?,?,?)")
      .bind(user.id, course, key, id)),
  ]);
  return json(env, req, { saved: entries.length });
}
