// The quotas measure current books + reserved positive changes, not retained B2 versions.
import { signS3 } from "./s3.js";
import { verifiedPublicPaper } from "./public-paper-sources.mjs";

export const MAX_BOOK_BYTES = 100 * 1024 * 1024;
export const ACCOUNT_BOOK_BYTES = 150_000_000;
export const TOTAL_BOOK_BYTES = 9 * 1024 * 1024 * 1024;
const TRANSFER_MS = 2 * 60_000;
const LEASE_MS = 10 * 60_000;
const REAP_GRACE_MS = 15 * 60_000;
const RETRY_MS = 60 * 60_000;

export const BOOK_STORAGE_SCHEMA = [
  // Keep the most recent revision across delete/re-add, including for older clients.
  `CREATE TABLE IF NOT EXISTS book_objects (uid INTEGER NOT NULL, book TEXT NOT NULL,
    object_key TEXT, revision INTEGER NOT NULL, PRIMARY KEY (uid, book))`,
  `CREATE TABLE IF NOT EXISTS book_uploads (uid INTEGER NOT NULL, book TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE, before_revision INTEGER NOT NULL, growth INTEGER NOT NULL,
    expires INTEGER NOT NULL, PRIMARY KEY (uid, book))`,
  `CREATE TABLE IF NOT EXISTS book_cleanup (object_key TEXT PRIMARY KEY, retry_after INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS book_cleanup_due ON book_cleanup(retry_after)`
];

const userSum = `(SELECT COALESCE(SUM(size), 0) FROM books WHERE uid = params.uid)`;
const userPending = `(SELECT COALESCE(SUM(growth), 0) FROM book_uploads WHERE uid = params.uid AND expires > params.now)`;
const totalSum = `(SELECT COALESCE(SUM(size), 0) FROM books)`;
const totalPending = `(SELECT COALESCE(SUM(growth), 0) FROM book_uploads WHERE expires > params.now)`;
const legacyKey = (uid, book) => "users/" + uid + "/" + book + ".pdf";
const legacyKeySql = "'users/' || books.uid || '/' || books.book || '.pdf'";
const objectFromBook = `COALESCE(book_objects.object_key, ${legacyKeySql})`;

function storage(env, method, key, extraHeaders, fields) {
  return signS3({ method, endpoint: env.B2_ENDPOINT, region: env.B2_REGION, bucket: env.B2_BUCKET, key,
    accessKeyId: env.B2_KEY_ID, secretAccessKey: env.B2_APP_KEY, extraHeaders })
    .then(s => fetch(s.url, { method, headers: s.headers, ...(fields || {}) }));
}

function expireUploads(db, t) {
  return db.batch([
    db.prepare(`INSERT OR IGNORE INTO book_cleanup(object_key,retry_after)
      SELECT object_key, ? FROM book_uploads WHERE expires <= ?`).bind(t + REAP_GRACE_MS, t),
    db.prepare("DELETE FROM book_uploads WHERE expires <= ?").bind(t)
  ]);
}

function currentBook(db, uid, book) {
  return db.prepare(`SELECT books.size, books.updated, ${objectFromBook} AS object_key
    FROM books LEFT JOIN book_objects USING(uid,book) WHERE books.uid=? AND books.book=?`).bind(uid, book).first();
}

async function reserve(db, { uid, book, key, length, base, time }) {
  // Single SQLite statement: all quota reads and reservation are serialized by D1.
  return db.prepare(`WITH params(uid,book,object_key,length,base,now,expires,user_limit,total_limit)
    AS (VALUES(?,?,?,?,?,?,?,?,?)),
    current AS (
      SELECT params.*, COALESCE(books.size,0) AS old_size, COALESCE(books.updated,0) AS old_revision,
        MAX(0, params.length - COALESCE(books.size,0)) AS growth
      FROM params LEFT JOIN books ON books.uid=params.uid AND books.book=params.book
    )
    INSERT OR IGNORE INTO book_uploads(uid,book,object_key,before_revision,growth,expires)
    SELECT uid,book,object_key,old_revision,growth,expires FROM current AS params
    WHERE (base IS NULL OR base = old_revision)
      AND (growth = 0 OR
        (${userSum} + ${userPending} + growth <= user_limit
          AND ${totalSum} + ${totalPending} + growth <= total_limit))
    RETURNING before_revision`).bind(uid, book, key, length, base, time, time + LEASE_MS,
      ACCOUNT_BOOK_BYTES, TOTAL_BOOK_BYTES).first();
}

async function rejectedReservation(db, uid, book, base, length, time) {
  const old = await currentBook(db, uid, book);
  if (base !== null && base !== (old?.updated ?? 0)) return [409, "Book changed elsewhere. Download your edits before reopening."];
  if (await db.prepare("SELECT 1 FROM book_uploads WHERE uid=? AND book=?").bind(uid,book).first())
    return [409, "A sync is already in progress for this book. Your local copy is safe."];
  const counts = await db.prepare(`SELECT
    (SELECT COALESCE(SUM(size),0) FROM books WHERE uid=?)
      + (SELECT COALESCE(SUM(growth),0) FROM book_uploads WHERE uid=? AND expires>?) AS account_used,
    (SELECT COALESCE(SUM(size),0) FROM books)
      + (SELECT COALESCE(SUM(growth),0) FROM book_uploads WHERE expires>?) AS shared_used`).bind(uid, uid, time, time).first();
  const growth = Math.max(0, length - (old?.size ?? 0));
  if (growth && counts.account_used + growth > ACCOUNT_BOOK_BYTES)
    return [413, "Your cloud bookshelf has a 150 MB total limit. Remove a cloud book or keep this copy on your device."];
  if (growth && counts.shared_used + growth > TOTAL_BOOK_BYTES)
    return [507, "Cloud book storage is full right now. Your copy stays on this device."];
  return [409, "Another book sync changed storage. Try again; your local copy is safe."];
}

function abandon(db, key, t) {
  return db.batch([
    db.prepare(`INSERT OR IGNORE INTO book_cleanup(object_key,retry_after)
      SELECT object_key, ? FROM book_uploads WHERE object_key=?`).bind(t + REAP_GRACE_MS,key),
    db.prepare("DELETE FROM book_uploads WHERE object_key=?").bind(key)
  ]);
}

async function finalize(db, { uid, book, key, length, name, time }) {
  // This predicate also prevents an expired lease from changing the current pointer.
  const guard = `EXISTS (SELECT 1 FROM book_uploads u WHERE u.uid=? AND u.book=?
    AND u.object_key=? AND u.expires>? AND u.before_revision =
      COALESCE((SELECT updated FROM books WHERE uid=u.uid AND book=u.book),0))`;
  const params = [uid, book, key, time];
  const result = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO book_cleanup(object_key,retry_after)
      SELECT ${objectFromBook}, ? FROM books LEFT JOIN book_objects USING(uid,book)
      WHERE books.uid=? AND books.book=? AND ${guard}`).bind(time + REAP_GRACE_MS, uid, book, ...params),
    db.prepare(`INSERT INTO book_objects(uid,book,object_key,revision)
      SELECT ?,?,?,MAX(?,COALESCE((SELECT updated FROM books WHERE uid=? AND book=?),0)+1)
      WHERE ${guard}
      ON CONFLICT(uid,book) DO UPDATE SET object_key=excluded.object_key,
        revision=MAX(excluded.revision,book_objects.revision+1)`).bind(uid,book,key,time,uid,book,...params),
    db.prepare(`INSERT INTO books(uid,book,size,name,updated)
      SELECT uid,book,?,?,revision FROM book_objects WHERE uid=? AND book=? AND object_key=? AND ${guard}
      ON CONFLICT(uid,book) DO UPDATE SET size=excluded.size,name=excluded.name,updated=excluded.updated
      RETURNING updated`).bind(length,name,uid,book,key,...params),
    // Only remove the lease if the new object is the current book; otherwise the sweep handles it.
    db.prepare(`DELETE FROM book_uploads WHERE object_key=? AND EXISTS
      (SELECT 1 FROM book_objects WHERE uid=? AND book=? AND object_key=?)`).bind(key,uid,book,key)
  ]);
  return result[2].results?.[0] ?? null;
}

export function bookHandlers({ json, err, cors }) {
  async function listBooks(env, req, user, course = null, masters = []) {
    // Legacy clients must never see course-qualified IDs; quotas still sum all rows.
    const prefix = course ? course + "/" : null;
    const r = prefix
      ? await env.DB.prepare("SELECT SUBSTR(book, ?) AS book,size,name,updated FROM books WHERE uid=? AND SUBSTR(book,1,?)=?")
        .bind(prefix.length + 1, user.id, prefix.length, prefix).all()
      : await env.DB.prepare("SELECT book,size,name,updated FROM books WHERE uid=? AND INSTR(book,'/')=0").bind(user.id).all();
    const rows = r.results || [];
    const own = new Set(rows.map(row => row.book));
    // Read through to the identical master until this learner saves a copy.
    for (const {book,size,name,revision} of masters) {
      if (!own.has(book)) rows.push({book,size,name,updated:revision});
    }
    return json(env, req, { books: rows });
  }

  async function putBook(env, req, user, book, publicBook = book, master = null) {
    if (env.BOOK_SYNC_WRITES !== "enabled")
      return err(env,req,503,"Cloud book uploads are temporarily paused. Your local copy is safe; try again later.");
    const raw = req.headers.get("Content-Length") || "";
    if (!/^[1-9]\d*$/.test(raw) || !req.body) return err(env, req, 411, "The upload needs a valid size.");
    const length = Number(raw);
    if (!Number.isSafeInteger(length) || length > MAX_BOOK_BYTES)
      return err(env, req, 413, "That PDF is over 100 MB, so it stays on this device.");
    const bases = new URL(req.url).searchParams.getAll("base");
    let base = bases.length ? Number(bases[0]) : null;
    if (bases.length > 1 || (base !== null && (!/^(0|[1-9]\d*)$/.test(bases[0]) || !Number.isSafeInteger(base))))
      return err(env, req, 400, "Invalid book revision.");
    const uid = user.id, db = env.DB, time = Date.now();
    const key = "users/" + uid + "/" + book + "/" + crypto.randomUUID() + ".pdf";
    if (master) {
      // Map a confirmed edit of the immutable revision into a create-only lease.
      // Even if another request saves between this check and reserve(), the
      // atomic revision guard cannot replace the newer personal copy.
      if (!await currentBook(db, uid, book)) {
        if (base !== master.revision)
          return err(env, req, 409, "Course PDF changed. Reopen it before saving.");
        base = 0;
      }
    }
    await expireUploads(db,time);
    if (!await reserve(db,{uid,book,key,length,base,time})) {
      const [status,message] = await rejectedReservation(db,uid,book,base,length,time);
      return err(env,req,status,message);
    }
    let name = req.headers.get("X-Book-Name") || "";
    try { name = decodeURIComponent(name); } catch { /* use header verbatim */ }
    name = name.slice(0,200);
    const cancel = new AbortController();
    try {
      const { readable, writable } = new FixedLengthStream(length);
      const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(TRANSFER_MS)]);
      const complete = req.body.pipeTo(writable, { signal });
      const upload = storage(env,"PUT",key,{"content-type":"application/pdf","content-length":raw},{body:readable,signal})
        .then(r => { if (!r.ok) throw new Error("upload rejected"); });
      await Promise.all([upload,complete]);
    } catch {
      cancel.abort();
      await abandon(db,key,Date.now());
      return err(env,req,502,"Storage couldn't save this upload. Your previous cloud copy and local edits are unchanged.");
    }
    // Do not delete the staged key when the DB outcome is ambiguous; its durable lease/outbox
    // owns cleanup. A retry with the old revision either succeeds or gets an ordinary conflict.
    const saved = await finalize(db,{uid,book,key,length,name,time:Date.now()});
    if (!saved) {
      await abandon(db,key,Date.now());
      return err(env,req,409,"Book changed or the upload timed out. Your local copy is safe.");
    }
    return json(env,req,{book:publicBook,size:length,name,updated:saved.updated});
  }

  async function getBook(env, req, user, book, master = null) {
    const row = await currentBook(env.DB,user.id,book);
    if (!row && !master) return err(env,req,404,"Not in your account.");
    if (!row && master.source) {
      // A learner requests their own download of the pinned original. Do not
      // mirror this paper in a shared bucket or publicly redistributable repo.
      try {
        const bytes = await verifiedPublicPaper(master);
        return new Response(bytes, {headers:Object.assign({"Content-Type":"application/pdf","Content-Length":String(bytes.byteLength),"Cache-Control":"private, no-store"}, cors(env,req))});
      } catch (_) { return err(env,req,502,"The original paper could not be verified or downloaded. Retry shortly."); }
    }
    const r = await storage(env,"GET",row ? row.object_key || legacyKey(user.id,book) : master.objectKey);
    if (!r.ok) return err(env,req,502,"Storage couldn't send the book ("+r.status+").");
    const h = Object.assign({"Content-Type":"application/pdf","Cache-Control":"private, no-store"},cors(env,req));
    const length = r.headers.get("Content-Length");
    if (length) h["Content-Length"] = length;
    return new Response(r.body,{status:200,headers:h});
  }

  async function deleteBook(env, req, user, book) {
    const uid = user.id, db = env.DB, t = Date.now();
    await expireUploads(db,t);
    const unlocked = "NOT EXISTS(SELECT 1 FROM book_uploads WHERE uid=? AND book=?)";
    const slot = [uid,book,uid,book];
    const result = await db.batch([
      db.prepare(`INSERT OR IGNORE INTO book_cleanup(object_key,retry_after)
        SELECT ${objectFromBook},? FROM books LEFT JOIN book_objects USING(uid,book)
        WHERE books.uid=? AND books.book=? AND ${unlocked}`).bind(t+REAP_GRACE_MS,...slot),
      db.prepare(`INSERT INTO book_objects(uid,book,object_key,revision)
        SELECT uid,book,NULL,updated FROM books WHERE uid=? AND book=? AND ${unlocked}
        ON CONFLICT(uid,book) DO UPDATE SET object_key=NULL,
          revision=MAX(book_objects.revision,excluded.revision)`).bind(...slot),
      db.prepare(`DELETE FROM books WHERE uid=? AND book=? AND ${unlocked} RETURNING book`).bind(...slot)
    ]);
    if (!result[2].results?.length &&
        await db.prepare("SELECT 1 FROM book_uploads WHERE uid=? AND book=?").bind(uid,book).first())
      return err(env,req,409,"A sync is already in progress for this book. Retry after it finishes.");
    return json(env,req,{ok:true});
  }
  return {listBooks,putBook,getBook,deleteBook};
}

export async function sweepBookStorage(env) {
  const db = env.DB, t = Date.now();
  await expireUploads(db,t);
  // Claim before deleting so overlapping sweeps do not repeatedly operate on the same key.
  const due = await db.prepare(`UPDATE book_cleanup SET retry_after=?
    WHERE object_key IN (SELECT object_key FROM book_cleanup WHERE retry_after<=? LIMIT 10)
    RETURNING object_key`).bind(t+RETRY_MS,t).all();
  for (const row of due.results || []) {
    try {
      const r = await storage(env,"DELETE",row.object_key,undefined,{signal:AbortSignal.timeout(10_000)});
      if (r.ok || r.status === 404)
        await db.prepare("DELETE FROM book_cleanup WHERE object_key=?").bind(row.object_key).run();
    } catch { /* keep outbox entry for next eligible sweep */ }
  }
}

