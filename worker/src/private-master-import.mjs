import { sha256Hex, signS3 } from "./s3.js";
import multiRobotSources from "../../multi-robot-planning/sources.json" with { type: "json" };

const MAX_ITEMS = 200;
const MAX_TOTAL = 512 * 1024 * 1024;
// GCBF+ (Multi-robot planning) is 19.8 MB, the largest approved source.
const MAX_FILE = 24 * 1024 * 1024;
const RUN_ITEMS = 6;
const RUN_BYTES = 48 * 1024 * 1024;
const LEASE_MS = 10 * 60_000;
const SOURCE = /^https:\/\/rail\.eecs\.berkeley\.edu\/deeprlcourse-sp26\/static\/(?:homeworks|misc|sections|slides)\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.pdf$/;
// Exact, reviewed open-access sources for Multi-robot planning; each import
// row also pins the size and SHA-256 that sources.json records for it.
const EXACT_SOURCES = new Set(Object.values(multiRobotSources).map(row => row.source));
const COURSE = /^private-[a-z0-9][a-z0-9-]{0,30}$/;
const BOOK = /^[a-z][a-z0-9-]{0,39}$/;

export const PRIVATE_MASTER_IMPORT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS private_master_import (
    course TEXT NOT NULL, book TEXT NOT NULL, revision INTEGER NOT NULL,
    source TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'held' CHECK(state IN ('held','queued','running','verified','failed')),
    lease TEXT, started INTEGER, finished INTEGER, error TEXT,
    PRIMARY KEY(course,book,revision)
  )`,
  `CREATE TRIGGER IF NOT EXISTS private_master_import_immutable
    BEFORE UPDATE OF course,book,revision,source,size,sha256 ON private_master_import
    BEGIN SELECT RAISE(ABORT,'Stage a new revision instead'); END`,
];

const identity = row => [row.course,row.book,row.revision];
const typedPDF = value => /^application\/pdf(?:\s*;|\s*$)/i.test(value || "");
function simpleSource(value) {
  return typeof value === "string" && (SOURCE.test(value) || EXACT_SOURCES.has(value)) && new URL(value).href === value;
}
function valid(row) {
  return COURSE.test(row.course) && BOOK.test(row.book) &&
    Number.isSafeInteger(row.revision) && row.revision > 0 && row.revision < Number.MAX_SAFE_INTEGER &&
    Number.isSafeInteger(row.size) && row.size >= 6 && row.size <= MAX_FILE &&
    /^[0-9a-f]{64}$/.test(row.sha256) && simpleSource(row.source);
}
function error(code) { throw new Error(code); }
const cancel = response => { if (response.body) void response.body.cancel().catch(() => {}); };

async function readBounded(response, max, exact = false, code = "read_failed") {
  const length = response.headers.get("Content-Length");
  if (response.status !== 200 || response.redirected || !response.body ||
      (length !== null && (!/^\d+$/.test(length) || Number(length) > max || (exact && Number(length) !== max)))) {
    cancel(response);
    return error(code);
  }
  const data = new Uint8Array(max);
  const reader = response.body.getReader();
  let seen = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      if (seen + value.length > max) return error(code);
      data.set(value,seen);
      seen += value.length;
    }
  } catch (e) {
    void reader.cancel().catch(() => {});
    throw e;
  } finally { reader.releaseLock(); }
  if (exact && seen !== max) return error(code);
  return data.subarray(0,seen);
}

async function verifiedPDF(response, row, code) {
  // GitHub Raw labels pinned MARL PDFs as binary. Only accept that type for
  // the reviewed source download. Storage reads must still be application/pdf.
  const type = response.headers.get("Content-Type");
  const deck = code === "source_verification_failed" && row.source.startsWith("https://raw.githubusercontent.com/marl-book/slides/") &&
    EXACT_SOURCES.has(row.source) && /^application\/octet-stream(?:\s*;|\s*$)/i.test(type);
  if (!deck && !typedPDF(type)) { cancel(response); return error(code); }
  const bytes = await readBounded(response,row.size,true,code);
  if (![37,80,68,70,45].every((x,i)=>bytes[i]===x) || await sha256Hex(bytes) !== row.sha256)
    return error(code);
  return bytes;
}

function privateOnlyXML(xml) {
  // Backblaze's private ACL is one owner CanonicalUser/FULL_CONTROL grant.
  // No entity expansion; no permissive fallback for malformed/unknown grants.
  const owner = xml.match(/<Owner>\s*<ID>([A-Za-z0-9-]+)<\/ID>[\s\S]*?<\/Owner>/)?.[1];
  const list = xml.match(/<AccessControlList>([\s\S]*?)<\/AccessControlList>/)?.[1];
  if (!owner || !list || /<!DOCTYPE|<!ENTITY/i.test(xml) || /<URI>|xsi:type="Group"/i.test(xml)) return false;
  const grant = /^\s*<Grant>\s*<Grantee\b[^>]*\bxsi:type="CanonicalUser"[^>]*>\s*<ID>([A-Za-z0-9-]+)<\/ID>(?:\s*<DisplayName>[^<]*<\/DisplayName>)?\s*<\/Grantee>\s*<Permission>FULL_CONTROL<\/Permission>\s*<\/Grant>\s*$/.exec(list);
  return Boolean(grant && grant[1]===owner);
}

function storage(env,fetchResource,method,key,body,bucketACL=false) {
  if (!/^https:\/\/s3\.[a-z0-9-]+\.backblazeb2\.com\/?$/i.test(env.B2_ENDPOINT || "") ||
      !/^[a-zA-Z0-9-]{6,50}$/.test(env.B2_BUCKET || "") || !env.B2_REGION ||
      !env.B2_KEY_ID || !env.B2_APP_KEY) return error("storage_unconfigured");
  return signS3({ method, endpoint:env.B2_ENDPOINT, region:env.B2_REGION, bucket:env.B2_BUCKET,
    key, bucketACL, accessKeyId:env.B2_KEY_ID, secretAccessKey:env.B2_APP_KEY,
    extraHeaders:body ? { "content-type":"application/pdf", "content-length":String(body.length),
      "cache-control":"private, no-store" } : undefined,
  }).then(s=>fetchResource(s.url,{method,headers:s.headers,body,redirect:"manual",
    credentials:"omit",signal:AbortSignal.timeout(25_000)}));
}

const update = "UPDATE private_master_import SET state=?,finished=?,error=? WHERE course=? AND book=? AND revision=? AND state='running' AND lease=?";
const runnable = "state='queued' OR (state='running' AND started<?)";
export async function runPrivateMasterImport(env,{fetchResource=(...args)=>fetch(...args),now=Date.now}={}) {
  if (env.LEARN_PREVIEW==="1") return;
  const db=env.DB;
  const t=now();
  const totals=await db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(MAX(0,size)),0) AS bytes FROM private_master_import").first();
  if (!totals || totals.n>MAX_ITEMS || totals.bytes>MAX_TOTAL) return;
  const {results=[]}=await db.prepare("SELECT * FROM private_master_import WHERE "+runnable+
    " ORDER BY course,book,revision LIMIT ?").bind(t-LEASE_MS,RUN_ITEMS).all();
  if (!results.length) return;

  // Prove privacy before a single write. Bucket ACLs govern all B2 object ACLs.
  try {
    const acl=await storage(env,fetchResource,"GET","",undefined,true);
    const xml=new TextDecoder("utf-8",{fatal:true}).decode(await readBounded(acl,4096,false,"storage_privacy_unverified"));
    if (!privateOnlyXML(xml)) return error("storage_privacy_unverified");
  } catch (_) {
    await db.prepare("UPDATE private_master_import SET error='storage_privacy_unverified' WHERE state='queued'").run();
    return;
  }

  let runBytes=0;
  for (const row of results) {
    if (valid(row) && runBytes+row.size>RUN_BYTES) break;
    const lease=crypto.randomUUID();
    const claimed=await db.prepare("UPDATE private_master_import SET state='running',lease=?,started=?,finished=NULL,error=NULL "+
      "WHERE course=? AND book=? AND revision=? AND ("+runnable+") RETURNING *")
      .bind(lease,now(),...identity(row),now()-LEASE_MS).first();
    if (!claimed) continue;
    let code="invalid_stage";
    try {
      if (!valid(claimed)) return error(code);
      runBytes+=claimed.size;
      const key="private-course-masters/"+claimed.course+"/"+claimed.book+"/"+claimed.revision+".pdf";
      code="storage_preflight_failed";
      const existing=await storage(env,fetchResource,"GET",key);
      if (existing.status===404 && !existing.redirected) {
        cancel(existing);
        code="source_verification_failed";
        const source=await fetchResource(claimed.source,{
          method:"GET",redirect:"manual",credentials:"omit",
          // Some publishers refuse requests without a User-Agent.
          headers:{Accept:"application/pdf","User-Agent":"Mozilla/5.0 (compatible; Learn private course importer)"},
          signal:AbortSignal.timeout(20_000),
        });
        if (source.url && source.url!==claimed.source) { cancel(source); return error(code); }
        const bytes=await verifiedPDF(source,claimed,code);
        // The lease is much longer than the combined request timeouts. Recheck
        // ownership directly before PUT, and never replace an existing key.
        code="lease_changed";
        const renewed=now();
        const owner=await db.prepare("UPDATE private_master_import SET started=? "+
          "WHERE course=? AND book=? AND revision=? AND state='running' AND lease=? AND started>=? RETURNING lease")
          .bind(renewed,...identity(claimed),lease,renewed-LEASE_MS).first();
        if (owner?.lease!==lease) return;
        code="storage_write_failed";
        const put=await storage(env,fetchResource,"PUT",key,bytes);
        cancel(put);
        if (!put.ok || put.redirected) return error(code);
        code="storage_readback_failed";
        await verifiedPDF(await storage(env,fetchResource,"GET",key),claimed,code);
      } else {
        code="storage_existing_unverified";
        await verifiedPDF(existing,claimed,code);
      }
      await db.prepare(update).bind("verified",now(),null,...identity(claimed),lease).run();
    } catch (_) {
      // Store fixed diagnostic codes only: no URLs, response data or credentials.
      await db.prepare(update).bind("failed",now(),code,...identity(claimed),lease).run();
    }
  }
}
