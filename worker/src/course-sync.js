import { ink } from "./ink.js";
// Course-scoped state is additive. C++ remains a direct alias of the legacy state and shelf.
export const COURSE_PROGRESS_SCHEMA = "CREATE TABLE IF NOT EXISTS course_state (uid INTEGER NOT NULL, course TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(uid,course))";
const LEGACY_BOOK_IDS = ["emc", "tour", "ccia", "pr", "labbe", "lav", "mr"];
const MAX_STATE_BYTES = 256 * 1024;
const scopedPath = /^\/courses\/([a-z][a-z0-9-]{0,39})(\/(?:state|books(?:\/[a-z][a-z0-9-]{0,39}(?:\/ink)?)?))$/;
const bookPath = /^\/books\/([a-z][a-z0-9-]{0,39})(\/ink)?$/;

async function boundedJSON(req, limit=MAX_STATE_BYTES) {
  if (!req.body) return {error:400};
  let size = 0;
  let text = "";
  const decoder = new TextDecoder("utf-8", {fatal:true});
  const reader = req.body.getReader();
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        // Do not buffer the remainder or wait on the client's stream to close.
        void reader.cancel().catch(() => {});
        return {error:413};
      }
      text += decoder.decode(value, {stream:true});
    }
    text += decoder.decode();
    return {body:JSON.parse(text)};
  } catch {
    void reader.cancel().catch(() => {});
    return {error:400};
  } finally {
    reader.releaseLock();
  }
}

export function courseSync({json,err,books,getState,putState}) {
  async function scopedState(env,req,user,course) {
    if (req.method === "GET") {
      const row = await env.DB.prepare("SELECT data, updated FROM course_state WHERE uid=? AND course=?")
        .bind(user.id,course).first();
      return json(env,req,row ? {data:JSON.parse(row.data),updated:row.updated,conditional:true} : {data:null,updated:0,conditional:true});
    }
    if (req.method !== "PUT") return err(env,req,405,"Method not allowed.");
    const revisions = new URL(req.url).searchParams.getAll("base");
    const base = Number(revisions[0]);
    if (revisions.length !== 1 || !/^(0|[1-9]\d*)$/.test(revisions[0]) ||
        !Number.isSafeInteger(base) || base >= Number.MAX_SAFE_INTEGER)
      return err(env,req,400,"A valid progress revision is required.");
    const parsed = await boundedJSON(req);
    if (parsed.error)
      return err(env,req,parsed.error,parsed.error===413 ? "Progress is too large to save." : "Not JSON.");
    const data = parsed.body?.data;
    if (!data || typeof data!=="object" || Array.isArray(data))
      return err(env,req,400,"Missing data.");
    const revision = Math.max(Date.now(),base+1);
    const saved = await env.DB.prepare("INSERT INTO course_state(uid,course,data,updated) SELECT ?,?,?,? WHERE ?=0 OR EXISTS (SELECT 1 FROM course_state WHERE uid=? AND course=? AND updated=?) ON CONFLICT(uid,course) DO UPDATE SET data=excluded.data, updated=excluded.updated WHERE course_state.updated=? RETURNING updated")
      .bind(user.id,course,JSON.stringify(data),revision,base,user.id,course,base,base).first();
    if (!saved) return err(env,req,409,"Progress changed elsewhere. Sync again to reconcile both copies.");
    return json(env,req,{updated:saved.updated,conditional:true});
  }

  return async function handleCourseSync(env,req,user,path,courses) {
    let scope = null;
    if (path.startsWith("/courses/")) {
      const m = path.match(scopedPath);
      if (!m) return err(env,req,404,"Not found.");
      const entry = courses.find(course=>course.status==="available" && course.id===m[1]);
      if (!entry) return err(env,req,404,"Unknown course.");
      // Keep the old C++ database and PDFs byte-for-byte; there is no copy job.
      scope = entry.id==="cpp" ? null : entry;
      path = m[2];
      if (scope && path==="/state") return scopedState(env,req,user,scope.id);
    }
    if (path==="/state" && req.method==="GET") return getState(env,req,user);
    if (path==="/state" && req.method==="PUT") return putState(env,req,user);
    if (path==="/books" && req.method==="GET") return books.listBooks(env,req,user,scope?.id,scope?.masters);
    const m = path.match(bookPath);
    if (!m) return null;
    const book = m[1], ids = scope ? scope.syncBooks : LEGACY_BOOK_IDS;
    if (!Array.isArray(ids) || !ids.includes(book)) return err(env,req,404,"Unknown book.");
    // The separator cannot appear in either ID. Reuse the same atomic quota and lease logic.
    const storageBook = scope ? scope.id+"/"+book : book;
    if (m[2]) return ink(env,req,user,storageBook,{json,err,boundedJSON});
    const master = scope?.masters?.find(doc => doc.book === book);
    if (req.method==="PUT") return books.putBook(env,req,user,storageBook,book,master);
    if (req.method==="GET") return books.getBook(env,req,user,storageBook,master);
    if (req.method==="DELETE") return books.deleteBook(env,req,user,storageBook);
    return null;
  };
}
