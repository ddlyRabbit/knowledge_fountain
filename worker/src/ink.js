// Learn ink v2: page-indexed immutable stroke identities. A tombstone is the
// only mutation of a stroke; a new stroke (including an undo) gets a new ID.
// Monotonic row sequences are page cursors and never rewind on retries.
// Clients pack Float64 stroke geometry losslessly before upload. D1 stores
// those exact binary records, not an entire document, with no server gzip.
import { INK_WIRE_MAX_PUT,INK_WIRE_MAX_GET,INK_WIRE_MAX_ROWS,decodeInkChanges,encodeInkPage,validInkText,stripInkText } from "../../ink-wire.mjs";
export const INK_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ink_v2 (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, book TEXT NOT NULL, doc TEXT NOT NULL,
    page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 1000000),
    id TEXT NOT NULL, data BLOB, data_bytes INTEGER NOT NULL CHECK(data_bytes BETWEEN 0 AND 1500000),
    CHECK(data_bytes=COALESCE(length(data),0)), UNIQUE(uid,book,doc,id))`,
  "CREATE INDEX IF NOT EXISTS ink_v2_page_changes ON ink_v2(uid,book,doc,page,seq)",
  `CREATE TABLE IF NOT EXISTS ink_v2_heads (
    uid INTEGER NOT NULL,book TEXT NOT NULL,doc TEXT NOT NULL,page INTEGER NOT NULL,seq INTEGER NOT NULL,
    PRIMARY KEY(uid,book,doc,page)) WITHOUT ROWID`
];
const schemaReady = new WeakMap();
function ensureInkSchema(db) {
  let ready = schemaReady.get(db);
  if (!ready) {
    ready = db.batch(INK_SCHEMA.map(sql => db.prepare(sql))).catch(error => {
      schemaReady.delete(db);
      throw error;
    });
    schemaReady.set(db, ready);
  }
  return ready;
}
export const INK_PUT_BYTES = INK_WIRE_MAX_PUT;
export const INK_GET_BYTES = INK_WIRE_MAX_GET;
export const INK_BATCH_ROWS = INK_WIRE_MAX_ROWS;
// A modest normal fetch budget bounds D1's byte-array conversion cost on
// Workers Free. A single larger stroke may still fit on its own.
const READ_BATCH_BYTES=256_000;
const INDEX_ROWS=4096,MAX_PAGE=1_000_000;
// D1's BLOB binding converts a TypedArray to a JS number array byte-by-byte.
// SQLite hex/unhex and V8's native hex functions avoid that cost for normal
// records while retaining compact BLOB storage at rest. Use raw BLOB transfer
// for exceptional >900KB strokes so no intermediate SQL string exceeds 2 MB.
const MAX_HEX_DATA=900_000;
const hexNative=typeof Uint8Array.prototype.toHex==="function"&&typeof Uint8Array.fromHex==="function";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const record = m => m !== null && typeof m === "object" && !Array.isArray(m);
const array = a => Array.isArray(a)||a instanceof Float64Array;
const only = (m, keys) => record(m) && Object.keys(m).every(k => keys.has(k));
const markKeys = new Set(["inkId","created","page","points","samples","brush","width","color","opacity","outlines","tool","native","text"]);
const nativeKeys = new Set(["xy","frame","argb","size","epsilon","unit"]);
function vector(a,min,max) {
  if(!array(a)||a.length<2||a.length%2)return false;
  for(let i=0;i<a.length;i++)if(!Number.isFinite(a[i])||a[i]<min||a[i]>max)return false;
  return true;
}
function valid(m,page,id) {
  if(!only(m,markKeys) || m.inkId!==id || m.page!==page ||
     !array(m.points) || !Array.isArray(m.outlines) ||
     (m.tool!==undefined && (typeof m.tool!=="string" || m.tool.length>32)) || !validInkText(m)) return false;
  if(m.native!=null) {
    const n=m.native;
    if(!only(n,nativeKeys)||!vector(n.xy,-1e7,1e7)||n.xy.length!==m.points.length||
       !vector(n.frame,-1e7,1e7)||n.frame.length!==4||n.frame[2]<=n.frame[0]||n.frame[3]<=n.frame[1]||
       !Number.isInteger(n.argb)||![n.size,n.epsilon,n.unit].every(Number.isFinite)||
       n.size<=0||n.epsilon<=0||n.size<n.epsilon) return false;
  } else if(m.outlines.length!==m.points.length-1) return false;
  return Number.isSafeInteger(m.created) && m.created>=0 && ['pen','highlight'].includes(m.brush) &&
    vector(m.points,0,1) && m.outlines.length>0 &&
    m.outlines.every(p=>vector(p,-1,2)&&p.length>=6) &&
    array(m.samples) && m.samples.length===m.points.length*2 && m.samples.every(Number.isFinite) &&
    Array.isArray(m.color) && m.color.length===3 && m.color.every(n=>Number.isInteger(n)&&n>=0&&n<=255) &&
    Number.isFinite(m.width) && m.width>0 && m.width<=1 &&
    Number.isFinite(m.opacity) && m.opacity>=0 && m.opacity<=1;
}

class SizeLimit extends Error {}
function d1Message(error) { return String(error)+" "+String(error?.cause||""); }
function storageFull(error) {
  return /SQLITE_FULL|database or disk is full|Exceeded maximum DB size|maximum account storage limit/i.test(d1Message(error));
}
function exhaustedDaily(error) {
  return /free tier daily row (?:read|write) limit/i.test(d1Message(error));
}
function quotaResponse(error,env,req,err) {
  if(storageFull(error))return err(env,req,507,"Cloud annotation storage is full; keep your edits on this device until sync can resume.");
  if(exhaustedDaily(error))return err(env,req,429,"Daily cloud annotation capacity reached; keep your queued edits and retry later.");
  return null;
}
async function collect(stream,limit) {
  const reader=stream.getReader();
  const chunks=[];
  let length=0;
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if(done) break;
      length+=value.byteLength;
      if(length>limit) throw new SizeLimit();
      chunks.push(value);
    }
    if(chunks.length===1) return chunks[0];
    const result=new Uint8Array(length);
    let offset=0;
    for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
    return result;
  } catch(error) {
    void reader.cancel().catch(()=>{});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
async function bodyChanges(req) {
  if(!req.body ||
     !/^application\/octet-stream(?:\s*;.*)?$/i.test(req.headers.get("Content-Type")||"") ||
     (req.headers.has("Content-Encoding") && req.headers.get("Content-Encoding")!=="identity"))
    return {error:400};
  const contentLength=req.headers.get("Content-Length");
  if(contentLength && Number(contentLength)>INK_PUT_BYTES) {
    void req.body.cancel().catch(()=>{});
    return {error:413};
  }
  try {
    const bytes=await collect(req.body,INK_PUT_BYTES);
    // Use Float64 views for validation. Do not format/recompress numeric
    // geometry, or allocate a second array of values for every stroke.
    return {changes:decodeInkChanges(bytes,{views:true,packed:true})};
  } catch(error) {
    return {error:error instanceof SizeLimit?413:400};
  }
}
function binary(env,req,json,rows,more) {
  const bytes=encodeInkPage(rows,more);
  const headers=new Headers(json(env,req,{}).headers);
  headers.set("Content-Type","application/octet-stream");
  headers.delete("Content-Length");
  headers.set("Cache-Control","private, no-store, no-transform");
  headers.set("X-Content-Type-Options","nosniff");
  return new Response(bytes,{status:200,headers});
}
function integerParam(params,key,min,max,otherwise) {
  const values=params.getAll(key);
  if(!values.length) return otherwise;
  const n=Number(values[0]);
  return values.length===1 && /^(0|[1-9]\d*)$/.test(values[0]) && Number.isSafeInteger(n) && n>=min && n<=max?n:null;
}
export async function ink(env,req,user,book,{json,err}) {
  const params=new URL(req.url).searchParams,doc=params.get("doc");
  const bad=()=>err(env,req,400,"Invalid ink request.");
  if(params.getAll("v").length!==1||params.get("v")!=="2")
    return err(env,req,426,"Update Learn to use the new annotation sync.");
  if(params.getAll("doc").length!==1||!/^[0-9a-f]{64}$/.test(doc||"")) return bad();
  if(req.method!=="GET"&&req.method!=="PUT") return err(env,req,405,"Method not allowed.");
  const index=params.get("index");
  if(params.getAll("index").length>1||(index!==null&&index!=="1"))return bad();
  const isIndex=index==="1";
  const page=integerParam(params,"page",1,MAX_PAGE,null);
  const after=integerParam(params,"after",0,isIndex?MAX_PAGE:Number.MAX_SAFE_INTEGER,0);
  if(after===null || (isIndex?(req.method!=="GET"||params.has("page")):page===null) ||
     (req.method==="PUT"&&params.has("after"))) return bad();
  // Schema creation is scoped to annotation access, avoiding unrelated site
  // failures if a dedicated ink binding is temporarily unavailable.
  const db=env.INK_DB||env.DB;
  try { await ensureInkSchema(db); }
  catch(error) {
    const response=quotaResponse(error,env,req,err);
    if(response)return response;
    throw error;
  }
  const key=[user.id,book,doc];
  if(req.method==="GET"&&isIndex) {
    const {results}=await db.prepare(
      "SELECT page,seq FROM ink_v2_heads WHERE uid=? AND book=? AND doc=? AND page>? ORDER BY page LIMIT ?"
    ).bind(...key,after,INDEX_ROWS+1).all();
    return json(env,req,{pages:results.slice(0,INDEX_ROWS),more:results.length>INDEX_ROWS});
  }
  if(req.method==="GET") {
    // First read only candidate metadata, then join the bounded records.
    // The budget includes exact 32-byte record wire headers; the component
    // query cannot pull a 256 x 1.5 MB BLOB result into a Worker.
    const {results}=await db.prepare(`
      WITH candidates AS (
        SELECT seq,data_bytes FROM ink_v2
        WHERE uid=? AND book=? AND doc=? AND page=? AND seq>? ORDER BY seq LIMIT ?
      ), budget AS (
        SELECT seq,ROW_NUMBER() OVER (ORDER BY seq) AS n,COUNT(*) OVER () AS total,
          SUM(data_bytes+32) OVER (ORDER BY seq ROWS UNBOUNDED PRECEDING) AS bytes FROM candidates
      )
      SELECT i.seq,i.id,i.page,
        CASE WHEN i.data_bytes<=? AND i.data IS NOT NULL THEN hex(i.data) END AS hex_data,
        CASE WHEN i.data_bytes>? THEN i.data END AS data,b.total FROM budget b
      JOIN ink_v2 i ON i.seq=b.seq
      WHERE b.n<=? AND (b.n=1 OR b.bytes<=?) ORDER BY i.seq
    `).bind(...key,page,after,INK_BATCH_ROWS+1,hexNative?MAX_HEX_DATA:0,hexNative?MAX_HEX_DATA:0,INK_BATCH_ROWS,READ_BATCH_BYTES-16).all();
    const more=results.length>0 && Number(results[0].total)>results.length;
    // Clients that understand editable text boxes ask with text=1; earlier
    // builds get the same records without the "text" field.
    const texts=params.get("text")==="1";
    return binary(env,req,json,results.map(r=>{
      const data=r.hex_data===null?r.data:Uint8Array.fromHex(r.hex_data);
      return {...r,data:data&&!texts?stripInkText(data):data};
    }),more);
  }

  const parsed=await bodyChanges(req);
  if(parsed.error)return err(env,req,parsed.error,"Invalid ink payload.");
  const changes=parsed.changes;
  const ids=new Set();
  for(const {id,mark} of changes) {
    if(typeof id!=="string"||!UUID.test(id)||ids.has(id)||(mark!==null&&!valid(mark,page,id)))return bad();
    ids.add(id);
  }
  // The first addition of a stroke ID wins. A delete wins over every older
  // or concurrent add and may itself arrive before the original addition.
  // Reusing an ID for another page or live geometry is a conflict. The
  // deliberate NOT NULL violation aborts the whole atomic batch before ack.
  const writes=changes.map(({id,data})=>{
    const asHex=hexNative&&data!==null&&data.byteLength<=MAX_HEX_DATA;
    return db.prepare(`
      INSERT INTO ink_v2(uid,book,doc,page,id,data,data_bytes)
      VALUES(?,?,?,?,?,${asHex?"unhex(?)":"?"},?)
      ON CONFLICT(uid,book,doc,id) DO UPDATE SET
        seq=excluded.seq,
        page=CASE WHEN ink_v2.page<>excluded.page OR
          (ink_v2.data IS NOT NULL AND excluded.data IS NOT NULL AND ink_v2.data<>excluded.data)
          THEN NULL ELSE ink_v2.page END,
        data=excluded.data,data_bytes=excluded.data_bytes
      WHERE ink_v2.page<>excluded.page OR
        (ink_v2.data IS NOT NULL AND (excluded.data IS NULL OR ink_v2.data<>excluded.data))
    `).bind(...key,page,id,asHex?data.toHex():data,data?.byteLength||0);
  });
  // Publish the page head in the same transaction as its strokes. Index polling
  // reads one row per annotated page, not thousands of individual strokes.
  // MAX(seq) uses the page cursor index and no-op retries leave it unchanged.
  const head=db.prepare(`
    INSERT INTO ink_v2_heads(uid,book,doc,page,seq)
    SELECT ?,?,?,?,MAX(seq) FROM ink_v2 WHERE uid=? AND book=? AND doc=? AND page=?
    HAVING MAX(seq) IS NOT NULL
    ON CONFLICT(uid,book,doc,page) DO UPDATE SET seq=excluded.seq WHERE excluded.seq>ink_v2_heads.seq
  `).bind(...key,page,...key,page);
  try {
    await db.batch([...writes,head]);
  } catch(error) {
    if(/NOT NULL constraint failed: ink_v2\.page/i.test(d1Message(error)))
      return err(env,req,409,"An annotation ID already belongs to a different page or stroke.");
    const response=quotaResponse(error,env,req,err);
    if(response)return response;
    throw error;
  }
  return json(env,req,{saved:writes.length});
}
