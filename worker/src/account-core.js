// Shared SoM account identity and deletion lifecycle. User-owned Drive,
// OneDrive and iCloud files are deliberately outside this service's deletion.
import {sha256Hex} from "./s3.js";
import {INK_SCHEMA} from "./ink.js";
import {cookie,cookieToken,webOrigin} from "./web-session.js";
export const ACCOUNT_SCHEMA=[
 "CREATE TABLE IF NOT EXISTS account_ids (uid INTEGER PRIMARY KEY, canonical_id TEXT NOT NULL UNIQUE)",
 "CREATE TABLE IF NOT EXISTS account_uid_sequence (slot INTEGER PRIMARY KEY CHECK(slot=1), value INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS apple_identities (sub TEXT PRIMARY KEY, uid INTEGER NOT NULL UNIQUE)",
 "CREATE TABLE IF NOT EXISTS apple_event_receipts (event_hash TEXT PRIMARY KEY, created INTEGER NOT NULL, applied INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS apple_auth_events (sub_hash TEXT PRIMARY KEY, authorized_at INTEGER NOT NULL, revoked_at INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS apple_tokens (sub TEXT NOT NULL, client_id TEXT NOT NULL, refresh_cipher TEXT NOT NULL, PRIMARY KEY(sub,client_id))",
 "CREATE TABLE IF NOT EXISTS apple_web_attempts (attempt_hash TEXT PRIMARY KEY, nonce TEXT NOT NULL, return_to TEXT NOT NULL, platform TEXT NOT NULL, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, created INTEGER NOT NULL, link_uid INTEGER)",
 "CREATE TABLE IF NOT EXISTS apple_web_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, platform TEXT NOT NULL, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, created INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS apple_attempts (attempt_hash TEXT PRIMARY KEY, nonce TEXT NOT NULL, platform TEXT NOT NULL, purpose TEXT NOT NULL, uid INTEGER, created INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS apple_link_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS account_link_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS google_link_attempts (attempt_key TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS account_deletions (uid INTEGER PRIMARY KEY, ticket_hash TEXT NOT NULL UNIQUE, requested INTEGER NOT NULL, stage TEXT NOT NULL, retry_after INTEGER NOT NULL, completed INTEGER)",
];
export const UID_BASE=1000000000000000;
export const nextUidSql="MAX(1000000000000000,COALESCE((SELECT MAX(id)+1 FROM users),1000000000000000),COALESCE((SELECT MAX(uid)+1 FROM google_identities),1000000000000000),COALESCE((SELECT MAX(uid)+1 FROM apple_identities),1000000000000000),COALESCE((SELECT value+1 FROM account_uid_sequence WHERE slot=1),1000000000000000))";
export function markUid(db,uid){return db.prepare("INSERT INTO account_uid_sequence(slot,value) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET value=MAX(value,excluded.value)").bind(uid);}
export async function canonicalAccount(env,user){
 if(!user||!Number.isSafeInteger(Number(user.id))||Number(user.id)<1)throw Error("Invalid account");
 const uid=Number(user.id);
 await env.DB.prepare("INSERT OR IGNORE INTO account_ids(uid,canonical_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?) AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?)").bind(uid,crypto.randomUUID(),uid,uid).run();
 const row=await env.DB.prepare("SELECT canonical_id FROM account_ids WHERE uid=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?)").bind(uid,uid).first();
 if(!row)throw Error("Account unavailable");
 return {uid,canonicalId:row.canonical_id};
}
export async function withCanonical(env,user){return user?{...user,...await canonicalAccount(env,user),id:user.id}:null;}
export const deleting=async(env,uid)=>!!await env.DB.prepare("SELECT 1 FROM account_deletions WHERE uid=?").bind(uid).first();
const ticketPattern=/^[A-Za-z0-9_-]{43}$/;
const guard=env=>env.SOM_ACCOUNT_DELETION==="1";
export async function boundedBody(req,max=32768){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return null;
 const reader=req.body?.getReader();if(!reader)return null;
 let chunks=[],size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(value);}
 const b=new Uint8Array(size);let i=0;for(const v of chunks){b.set(v,i);i+=v.length;}const out=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));return out&&Object.getPrototypeOf(out)===Object.prototype?out:null;
 }catch{return null;}
}
export async function requestDeletion(env,req,user,{json,err,randomToken}){
 if(!guard(env))return err(env,req,503,"Account deletion is not configured yet.");
 if(req.method!=="POST")return err(env,req,405,"Method not allowed.");
 if(req.headers.has("Origin")&&!webOrigin(req))return err(env,req,403,"Origin not allowed.");
 const body=await boundedBody(req,512);
 if(!body||Object.keys(body).join(",")!=="confirm"||body.confirm!=="DELETE MY ACCOUNT")return err(env,req,400,"Explicit deletion confirmation is required.");
 const db=env.DB,uid=user.id,t=Date.now(),ticket=randomToken(32),digest=await sha256Hex(ticket);
 // Keep provider identities until the job completes so they cannot re-create
 // a pending account. All sessions and proof codes are revoked atomically.
 const writes=[
 db.prepare("INSERT OR IGNORE INTO account_deletions(uid,ticket_hash,requested,stage,retry_after) SELECT ?,?,?, 'queued', ? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)").bind(uid,digest,t,t+15*60000,uid),
 markUid(db,uid),
 ...["sessions","web_sessions","login_codes","legacy_android_login_codes","google_login_codes","ios_login_codes","apple_web_codes","apple_link_codes","account_link_codes"].map(table=>db.prepare("DELETE FROM "+table+" WHERE uid=?").bind(uid)),
 db.prepare("DELETE FROM apple_attempts WHERE uid=?").bind(uid),
 db.prepare("DELETE FROM apple_web_attempts WHERE link_uid=?").bind(uid),
 db.prepare("DELETE FROM google_link_attempts WHERE uid=?").bind(uid)
 ];
 const results=await db.batch(writes);if(results[0]?.meta?.changes!==1)return err(env,req,409,"Deletion is already pending.");
 const response=json(env,req,{status:"queued",ticket,requested:t,cloudFiles:"Deleting Learn-hosted account and synced data. User-owned files in your storage provider are not deleted."},202);
 response.headers.append("Set-Cookie",cookie("",0));return response;
}
export async function deletionStatus(env,req,{json,err}){
 if(req.method!=="POST")return err(env,req,405,"Method not allowed.");
 if(req.headers.has("Origin")&&!webOrigin(req))return err(env,req,403,"Origin not allowed.");
 const body=await boundedBody(req,512);
 if(!body||Object.keys(body).join(",")!=="ticket"||!ticketPattern.test(body.ticket||""))return err(env,req,400,"Invalid deletion receipt.");
 const row=await env.DB.prepare("SELECT requested,stage,completed FROM account_deletions WHERE ticket_hash=?").bind(await sha256Hex(body.ticket)).first();
 return row?json(env,req,{status:row.stage==="done"?"completed":"queued",requested:row.requested,completed:row.completed??null}):err(env,req,404,"Deletion receipt not found or expired.");
}
const USER_TABLES=["user_state","course_state","quiz_attempts","private_course_enrollment","notebook_copies","sessions","web_sessions","login_codes","legacy_android_login_codes","google_login_codes","ios_login_codes","apple_web_codes","apple_link_codes","account_link_codes","google_link_attempts","google_drive_grants","apple_attempts"];
async function detachMembership(env,uid,canonicalId){const db=env.DB;const rows=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('membership_inflight','membership_rate')").all()).results||[];if(rows.length)await db.batch(rows.map(x=>db.prepare("DELETE FROM "+x.name+" WHERE account_id=?").bind(canonicalId)));}
export async function processAccountDeletions(env,{revokeApple=async()=>{},detachBilling=detachMembership,now=Date.now()}={}){
 if(!guard(env))return;
 const db=env.DB,rows=(await db.prepare("UPDATE account_deletions SET retry_after=? WHERE uid IN (SELECT uid FROM account_deletions WHERE stage!='done' AND retry_after<=? ORDER BY requested LIMIT 2) RETURNING uid,stage")
   .bind(now+15*60000,now).all()).results||[];
 for(const row of rows){
  const uid=row.uid,prefix="users/"+uid+"/";
  try{
   if(row.stage==="queued"){
    // Reject unexpected keys before deleting any pointer. Never guess that an
    // unknown prefix belongs to the account or erase its storage association.
    const unexpected=await db.prepare("SELECT object_key FROM book_objects WHERE uid=? AND object_key IS NOT NULL AND SUBSTR(object_key,1,?)!=? UNION ALL SELECT object_key FROM book_uploads WHERE uid=? AND SUBSTR(object_key,1,?)!=? LIMIT 1").bind(uid,prefix.length,prefix,uid,prefix.length,prefix).first();
    if(unexpected)throw Error("Unexpected private object prefix");
    // S3 object keys come only from account-owned storage rows. The existing
    // durable cleanup outbox handles transient B2 failures and lifecycle.
    await db.batch([
     db.prepare("INSERT OR IGNORE INTO book_cleanup(object_key,retry_after) SELECT COALESCE(book_objects.object_key,'users/'||books.uid||'/'||books.book||'.pdf'),? FROM books LEFT JOIN book_objects USING(uid,book) WHERE books.uid=? AND SUBSTR(COALESCE(book_objects.object_key,'users/'||books.uid||'/'||books.book||'.pdf'),1,?)=?").bind(now+15*60000,uid,prefix.length,prefix),
     db.prepare("INSERT OR IGNORE INTO book_cleanup(object_key,retry_after) SELECT object_key,? FROM book_uploads WHERE uid=? AND SUBSTR(object_key,1,?)=?").bind(now+15*60000,uid,prefix.length,prefix),
     db.prepare("INSERT OR IGNORE INTO book_cleanup(object_key,retry_after) SELECT object_key,? FROM book_objects WHERE uid=? AND object_key IS NOT NULL AND SUBSTR(object_key,1,?)=?").bind(now+15*60000,uid,prefix.length,prefix),
     ...["books","book_uploads","book_objects",...USER_TABLES].map(table=>db.prepare("DELETE FROM "+table+" WHERE uid=?").bind(uid)),
     db.prepare("UPDATE account_deletions SET stage='storage' WHERE uid=?").bind(uid)
    ]);
   }
   // Main and annotation bindings can differ; cleanup is idempotent and
   // repeated after failures. No progress or shared course master is touched.
   const ink=env.INK_DB||db;
   await ink.batch(INK_SCHEMA.map(sql=>ink.prepare(sql)));
   await ink.batch([ink.prepare("DELETE FROM ink_v2 WHERE uid=?").bind(uid),ink.prepare("DELETE FROM ink_v2_heads WHERE uid=?").bind(uid)]);
   async function legacyInk(binding){
    const legacy=(await binding.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ink','ink_heads','ink_v1','ink_v1_heads')").all()).results||[];
    for(const {name} of legacy){
      const columns=(await binding.prepare("PRAGMA table_info("+name+")").all()).results||[];
      if(!columns.some(c=>c.name==="uid"))throw Error("Unknown legacy annotation ownership");
      await binding.prepare("DELETE FROM "+name+" WHERE uid=?").bind(uid).run();
    }
   }
   await legacyInk(ink);
   if(ink!==db){await legacyInk(db);
    const known=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ink_v2','ink_v2_heads')").all()).results||[];
    if(known.length)await db.batch(known.map(x=>db.prepare("DELETE FROM "+x.name+" WHERE uid=?").bind(uid)));
   }
   if(await db.prepare("SELECT 1 FROM book_cleanup WHERE SUBSTR(object_key,1,?)=? LIMIT 1").bind(prefix.length,prefix).first())continue;
   await revokeApple(env,uid);
   const appleIdentity=await db.prepare("SELECT sub FROM apple_identities WHERE uid=?").bind(uid).first();
   if(appleIdentity)await db.prepare("DELETE FROM apple_auth_events WHERE sub_hash=?").bind(await sha256Hex(appleIdentity.sub)).run();
   const account=await db.prepare("SELECT canonical_id FROM account_ids WHERE uid=?").bind(uid).first();
   if(account)await detachBilling(env,uid,account.canonical_id);
   await db.batch([
    db.prepare("DELETE FROM apple_tokens WHERE sub IN (SELECT sub FROM apple_identities WHERE uid=?)").bind(uid),
    db.prepare("DELETE FROM apple_identities WHERE uid=?").bind(uid),
    db.prepare("DELETE FROM google_identities WHERE uid=?").bind(uid),
    db.prepare("DELETE FROM account_ids WHERE uid=?").bind(uid),
    markUid(db,uid),
    db.prepare("DELETE FROM users WHERE id=?").bind(uid),
    db.prepare("UPDATE account_deletions SET stage='done',completed=?,retry_after=? WHERE uid=?").bind(now,now,uid)
   ]);
  }catch{ console.warn("Account deletion job deferred"); /* retry; never confirm incomplete deletion */ }
 }
 await db.prepare("DELETE FROM account_deletions WHERE stage='done' AND completed<?").bind(now-30*86400000).run();
}
