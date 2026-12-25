// Shared Learn & Notebooks membership. Entitlements are keyed to server-issued
// account UUID, not a device, an e-mail address, or a store account name.
import { Buffer } from 'node:buffer';
import { sha256Hex } from './s3.js';
import {canonicalAccount} from './account-core.js';
import { APPS,PRODUCTS,uuid,appleId,playToken,appPlatform,appStoreEnabled,StoreFault,createStoreVerifier } from './membership-store.js';
const PREFIX='/membership/v1',API='https://api.societyofmind.co',HOUR=3600000;
const FRESH=30*60*1000, RETRY=2*60*1000, MAX_STALE=6*HOUR, OFFLINE=HOUR, LOCK=15*60*1000, PENDING=72*HOUR;
const enc=new TextEncoder(),dec=new TextDecoder(),b64=x=>Buffer.from(x).toString('base64url'),unb64=x=>Buffer.from(x,'base64url');
export const MEMBERSHIP_SCHEMA=[
 'CREATE TABLE IF NOT EXISTS account_ids(uid INTEGER PRIMARY KEY, canonical_id TEXT NOT NULL UNIQUE)',
 'CREATE TABLE IF NOT EXISTS membership_history(account_id TEXT PRIMARY KEY, ever_member INTEGER NOT NULL DEFAULT 0, trial_used INTEGER NOT NULL DEFAULT 0)',
 'CREATE TABLE IF NOT EXISTS membership_purchases(purchase_key TEXT PRIMARY KEY, account_id TEXT NOT NULL, store TEXT NOT NULL, app TEXT NOT NULL, kind TEXT NOT NULL, product TEXT NOT NULL, receipt_cipher TEXT NOT NULL, state TEXT NOT NULL, valid_until INTEGER, auto_renew INTEGER NOT NULL, trial INTEGER NOT NULL, verified_at INTEGER NOT NULL, refresh_after INTEGER NOT NULL, acknowledged INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS membership_purchases_account ON membership_purchases(account_id)',
 'CREATE INDEX IF NOT EXISTS membership_purchases_refresh ON membership_purchases(state,refresh_after)',
 'CREATE TABLE IF NOT EXISTS membership_inflight(account_id TEXT PRIMARY KEY, lock_id TEXT NOT NULL, app TEXT NOT NULL, store TEXT NOT NULL, kind TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS membership_notices(event_key TEXT PRIMARY KEY, processed INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS membership_rate(account_id TEXT NOT NULL, hour INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(account_id,hour))'
];
function sandboxOrigin(env){
 if(env.MEMBERSHIP_TEST_ONLY!=='1'||env.MEMBERSHIP_STORE_ENV!=='sandbox')return null;
 try{const u=new URL(env.MEMBERSHIP_TEST_ORIGIN);if(u.protocol==='https:'&&u.origin===env.MEMBERSHIP_TEST_ORIGIN&&u.origin!==API&&u.hostname!=='learn.societyofmind.co')return u.origin;}catch{}
 return null;
}
const membershipOrigin=env=>sandboxOrigin(env)||API;
export const membershipEnabled=env=>env.MEMBERSHIP_ENABLED==='1'&&(env.MEMBERSHIP_STORE_ENV==='production'&&env.MEMBERSHIP_TEST_ONLY!=='1'||!!sandboxOrigin(env));
export const membershipPath=p=>p===PREFIX||p.startsWith(PREFIX+'/');
const ready=new WeakMap();
async function ensureMembershipSchema(env){
 if(!env.DB)problem(503,'Membership storage not configured.');
 if(!ready.has(env.DB)){
  const job=env.DB.batch(MEMBERSHIP_SCHEMA.map(x=>env.DB.prepare(x))).catch(e=>{ready.delete(env.DB);throw e;});ready.set(env.DB,job);
 }
 return ready.get(env.DB);
}
export function membershipConfigured(env){
 try{
  if(unb64(env.MEMBERSHIP_RECEIPT_KEY||'').length!==32)return false;
  const jwk=JSON.parse(env.MEMBERSHIP_LEASE_PRIVATE_JWK||'{}');
  if(jwk.kty!=='EC'||jwk.crv!=='P-256'||!jwk.d||!jwk.x||!jwk.y)return false;
  const vals=['MEMBERSHIP_PLAY_SERVICE_ACCOUNT','MEMBERSHIP_PLAY_PRIVATE_KEY','MEMBERSHIP_PLAY_RTDN_SERVICE_ACCOUNT','MEMBERSHIP_PLAY_RTDN_AUDIENCE','MEMBERSHIP_APPLE_KEY_ID','MEMBERSHIP_APPLE_ISSUER_ID','MEMBERSHIP_APPLE_PRIVATE_KEY','MEMBERSHIP_APPLE_ROOTS_BASE64'];
  if(vals.some(k=>typeof env[k]!=='string'||!env[k]))return false;
  if(!env.MEMBERSHIP_PLAY_SERVICE_ACCOUNT.endsWith('.gserviceaccount.com')||!env.MEMBERSHIP_PLAY_RTDN_SERVICE_ACCOUNT.endsWith('.gserviceaccount.com')||env.MEMBERSHIP_PLAY_RTDN_AUDIENCE!==membershipOrigin(env)+PREFIX+'/notifications/google')return false;
  if(env.MEMBERSHIP_STORE_ENV==='production'&&['LEARN','NOTEBOOKS'].some(a=>!/^\d+$/.test(env['MEMBERSHIP_APPLE_'+a+'_APP_ID']||'')))return false;
  return true;
 }catch{return false;}
}
function problem(status,message){throw new StoreFault(message,status);}
const isInteger=x=>typeof x==='number'&&Number.isSafeInteger(x);
const rowActive=(r,now)=>r.state==='active'&&r.verified_at>=now-MAX_STALE&&(r.kind==='lifetime'||r.valid_until>now);
const rowBlocking=(r,now)=>['active','pending','hold'].includes(r.state);
function appKey(store,app,reference){return sha256Hex('som-membership-v1\0'+store+'\0'+app+'\0'+reference);}
export async function membershipAccount(env,user){
 try{const account=await canonicalAccount(env,user);if(!uuid.test(account.canonicalId||''))problem(503,'Membership account unavailable.');return account.canonicalId.toLowerCase();}
 catch(e){if(e instanceof StoreFault)throw e;problem(401,'Sign in to an active Society of Mind account.');}
}
// Account deletion removes the identity mapping in the account authority.
// Keep only pseudonymous purchase history for refunds/reconciliation; clear
// transient checkout/rate state. Never cancel a store subscription silently.
export async function detachMembershipAccount(env,uid){
 const row=await env.DB.prepare('SELECT canonical_id FROM account_ids WHERE uid=?').bind(uid).first();
 if(!row)return;
 await env.DB.batch([
  env.DB.prepare('DELETE FROM membership_inflight WHERE account_id=?').bind(row.canonical_id),
  env.DB.prepare('DELETE FROM membership_rate WHERE account_id=?').bind(row.canonical_id)
 ]);
}
function sandboxClient(env){
 const origin=sandboxOrigin(env);if(!origin)return null;
 if(!env.MEMBERSHIP_TEST_CLIENT_ORIGIN)return origin;
 try{const u=new URL(env.MEMBERSHIP_TEST_CLIENT_ORIGIN);if(u.protocol==='https:'&&u.origin===env.MEMBERSHIP_TEST_CLIENT_ORIGIN&&u.origin!==API&&u.hostname!=='learn.societyofmind.co')return u.origin;}catch{}
 return origin;
}
function requestAllowed(env,req){
 if(new URL(req.url).origin!==membershipOrigin(env))return false;
 const o=req.headers.get('Origin');
 if(!o)return !req.headers.has('Cookie'); // native bearer or server callbacks only
 if(sandboxOrigin(env))return o===sandboxClient(env)&&!req.headers.has('Cookie');
 if(o==='https://learn.societyofmind.co')return true;
 // Only an explicitly configured first-party web origin may use bearer auth;
 // never accept Learn cookies on other origins, including Notebooks.
 return !!env.MEMBERSHIP_NOTEBOOKS_ORIGIN&&o===env.MEMBERSHIP_NOTEBOOKS_ORIGIN&&o.match(/^https:\/\/[A-Za-z0-9.-]+$/)&&!req.headers.has('Cookie');
}
export function membershipCors(env,req){
 const o=req.headers.get('Origin'),headers={Vary:'Origin'};
 const test=sandboxOrigin(env);
 if(test?o&&o===sandboxClient(env):o==='https://learn.societyofmind.co'||o&&o===env.MEMBERSHIP_NOTEBOOKS_ORIGIN&&/^https:\/\/[A-Za-z0-9.-]+$/.test(o)){
  headers['Access-Control-Allow-Origin']=o;
  headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';
  headers['Access-Control-Allow-Headers']='Authorization, Content-Type, X-Learn-Account';
  headers['Access-Control-Max-Age']='600';
  if(!test&&o==='https://learn.societyofmind.co')headers['Access-Control-Allow-Credentials']='true';
 }
 return headers;
}
function response(env,req,data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...membershipCors(env,req)}});}
async function body(req,limit=140000){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))problem(415,'Use JSON.');
 const reader=req.body?.getReader();if(!reader)problem(400,'Missing request.');
 let size=0,parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();problem(413,'Request too large.');}parts.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
  const data=JSON.parse(dec.decode(bytes));if(!data||Array.isArray(data)||typeof data!=='object')problem(400,'Invalid request.');return data;
 }catch(e){if(e instanceof StoreFault)throw e;problem(400,'Invalid JSON.');}
}
function shape(obj,keys){if(Object.keys(obj).sort().join(',')!==keys.slice().sort().join(','))problem(400,'Invalid request fields.');}
function receiptInput(env,data){
 shape(data,['app','store','kind','reference']);
 const {app,store,kind,reference}=data;
 if(!appStoreEnabled(env,app,store)||!['monthly','lifetime'].includes(kind)||typeof reference!=='string'||!(store==='apple'?appleId:playToken).test(reference))problem(400,'Invalid purchase receipt.');
 return {app,store,kind,reference};
}
async function receiptKey(env){
 const key=unb64(env.MEMBERSHIP_RECEIPT_KEY||'');if(key.length!==32)problem(503,'Membership storage not configured.');
 return crypto.subtle.importKey('raw',key,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function seal(env,receipt,purchaseKey){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const out=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(purchaseKey)},await receiptKey(env),enc.encode(receipt));
 return b64(iv)+'.'+b64(out);
}
async function unseal(env,row){
 const [iv,cipher]=row.receipt_cipher.split('.');
 return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode(row.purchase_key)},await receiptKey(env),unb64(cipher)));
}
async function signLease(env,claims){
 // Optional until deployment supplies an ES256 public key pinned in client
 // builds. Without it, clients receive online status but no offline grant.
 if(!env.MEMBERSHIP_LEASE_PRIVATE_JWK)return null;
 let key;try{const jwk=JSON.parse(env.MEMBERSHIP_LEASE_PRIVATE_JWK);if(jwk.kty!=='EC'||jwk.crv!=='P-256'||!jwk.d)throw Error();key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);}
 catch{problem(503,'Membership lease configuration unavailable.');}
 const unsigned=b64(enc.encode(JSON.stringify({alg:'ES256',typ:'som-membership+jwt',v:1})))+'.'+b64(enc.encode(JSON.stringify(claims)));
 return unsigned+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(unsigned)));
}
async function getRows(env,id){return (await env.DB.prepare("SELECT * FROM membership_purchases WHERE account_id=? ORDER BY CASE WHEN state IN ('active','pending','hold') THEN 0 ELSE 1 END, verified_at DESC LIMIT 32").bind(id).all()).results||[];}
async function status(env,id,now){
 const db=env.DB,rows=await getRows(env,id);
 const live=rows.filter(r=>rowActive(r,now)),lifetimes=live.filter(r=>r.kind==='lifetime');
 const chosen=lifetimes.sort((a,b)=>b.verified_at-a.verified_at)[0]||live.sort((a,b)=>b.valid_until-a.valid_until)[0];
 const history=await db.prepare('SELECT ever_member,trial_used FROM membership_history WHERE account_id=?').bind(id).first();
 const lock=await db.prepare('SELECT lock_id,expires FROM membership_inflight WHERE account_id=? AND expires>?').bind(id,now).first();
 const blocked=rows.some(r=>rowBlocking(r,now));
 const active=!!chosen,pending=Boolean(lock)||rows.some(r=>r.state==='pending'||r.state==='hold');
 const leaseUntil=active?Math.min(now+OFFLINE,chosen.verified_at+MAX_STALE,chosen.kind==='monthly'?chosen.valid_until:Number.MAX_SAFE_INTEGER):null;
 const lease=active&&leaseUntil>now?await signLease(env,{iss:membershipOrigin(env),aud:'som-workspace',sub:id,iat:now,exp:leaseUntil,premium:true}):null;
 return {enabled:true,signedIn:true,accountToken:id,premium:active,entitlement:active?chosen.kind:pending?'pending':blocked?'verification-required':'none',validUntil:active?chosen.valid_until:null,store:active?chosen.store:null,sourceApp:active?chosen.app:null,autoRenew:active&&!!chosen.auto_renew,trial:active&&!!chosen.trial,trialEligible:!history?.ever_member&&!history?.trial_used,purchaseAvailable:!active&&!blocked&&!lock,purchaseInProgress:pending,duplicatePurchases:live.length>1,checkedAt:now,leaseUntil,lease,products:PRODUCTS};
}
async function rate(env,id,now){
 const hour=Math.floor(now/HOUR);const r=await env.DB.prepare('INSERT INTO membership_rate(account_id,hour,count) VALUES (?,?,1) ON CONFLICT(account_id,hour) DO UPDATE SET count=count+1 WHERE count<80').bind(id,hour).run();
 if(r.meta?.changes===0)problem(429,'Too many membership requests. Please try later.');
}
async function persist(env,store,result,{accountId=null,verifiedAt,knownKey=null}){
 // Provider result comes exclusively from the injected server verification
 // implementation. Validate identity and type again at this durable boundary.
 if(!appPlatform(result.app,result.store)||!['monthly','lifetime'].includes(result.kind)||!['active','pending','hold','expired','revoked'].includes(result.state)||typeof result.reference!=='string'||!(result.store==='apple'?appleId:playToken).test(result.reference)||result.accountToken&&!uuid.test(result.accountToken))problem(422,'Store purchase could not be verified.');
 let id=result.accountToken?.toLowerCase()||null;
 const db=env.DB,key=await appKey(result.store,result.app,result.reference);
 if(knownKey&&key!==knownKey)problem(422,'Store receipt changed unexpectedly.');
 const existing=await db.prepare('SELECT account_id,kind FROM membership_purchases WHERE purchase_key=?').bind(key).first();
 if(existing&&(existing.kind!==result.kind||id&&id!==existing.account_id))problem(409,'This purchase belongs to a different account.');
 if(existing)id=existing.account_id;
 let linkedKey=null;
 if(result.linkedReference){linkedKey=await appKey(result.store,result.app,result.linkedReference);const previous=await db.prepare('SELECT account_id FROM membership_purchases WHERE purchase_key=?').bind(linkedKey).first();if(previous){if(id&&id!==previous.account_id)problem(409,'This purchase belongs to a different account.');id=previous.account_id;}}
 if(!id||accountId&&accountId!==id)problem(403,'Restore this purchase using its original Society of Mind account.');
 const account=await db.prepare('SELECT uid FROM account_ids WHERE canonical_id=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE account_deletions.uid=account_ids.uid)').bind(id).first();
 // Deleted/unknown accounts remain unclaimable; receipts already recorded
 // still reconcile for refund/retention, but cannot grant another account.
 if(!account&&!existing)problem(403,'Store account is not linked to Society of Mind.');
 const valid=result.kind==='monthly'&&Number.isSafeInteger(result.validUntil)?result.validUntil:null;
 if(result.kind==='monthly'&&result.state==='active'&&!(valid>0))problem(422,'Invalid subscription expiry.');
 const cipher=await seal(env,result.reference,key),refresh=result.state==='pending'||!result.acknowledged?verifiedAt+30*1000:result.state==='active'&&result.kind==='monthly'&&valid>verifiedAt?Math.min(valid,verifiedAt+FRESH):verifiedAt+(result.kind==='lifetime'?2*HOUR:FRESH);
 const writes=[db.prepare(`INSERT INTO membership_purchases(purchase_key,account_id,store,app,kind,product,receipt_cipher,state,valid_until,auto_renew,trial,verified_at,refresh_after,acknowledged)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(purchase_key) DO UPDATE SET product=excluded.product,receipt_cipher=excluded.receipt_cipher,state=excluded.state,valid_until=excluded.valid_until,auto_renew=excluded.auto_renew,trial=excluded.trial,verified_at=excluded.verified_at,refresh_after=excluded.refresh_after,acknowledged=excluded.acknowledged
  WHERE account_id=excluded.account_id AND kind=excluded.kind AND verified_at<=excluded.verified_at`).bind(key,id,result.store,result.app,result.kind,result.product,cipher,result.state,valid,result.autoRenew?1:0,result.trial?1:0,verifiedAt,refresh,result.acknowledged?1:0)];
 if(result.state!=='pending'&&result.everPurchased!==false)writes.push(db.prepare('INSERT INTO membership_history(account_id,ever_member,trial_used) VALUES (?,?,?) ON CONFLICT(account_id) DO UPDATE SET ever_member=MAX(ever_member,excluded.ever_member),trial_used=MAX(trial_used,excluded.trial_used)').bind(id,1,result.trial?1:0));
 if(result.state==='pending')writes.push(db.prepare('UPDATE membership_inflight SET expires=MAX(expires,?) WHERE account_id=? AND app=? AND store=? AND kind=?').bind(verifiedAt+PENDING,id,result.app,result.store,result.kind));
 else writes.push(db.prepare('DELETE FROM membership_inflight WHERE account_id=? AND app=? AND store=? AND kind=?').bind(id,result.app,result.store,result.kind));
 if(linkedKey&&result.state==='active')writes.push(db.prepare("UPDATE membership_purchases SET state='expired',valid_until=?,auto_renew=0,verified_at=?,refresh_after=? WHERE purchase_key=? AND account_id=? AND verified_at<=?").bind(verifiedAt,verifiedAt,verifiedAt+MAX_STALE,linkedKey,id,verifiedAt));
 await db.batch(writes);
 const durable=await db.prepare('SELECT account_id,verified_at,acknowledged,state FROM membership_purchases WHERE purchase_key=?').bind(key).first();
 if(durable?.account_id!==id)problem(409,'Receipt is already associated with a different account.');
 // Never acknowledge unless the verified receipt was durably claimed by this
 // account. A lost ack will retry on restore or scheduled reconciliation.
 if(result.state==='active'&&result.store==='google'&&!result.acknowledged&&durable?.state==='active'&&durable.verified_at===verifiedAt){
  try{await store.acknowledge(env,result);await db.prepare('UPDATE membership_purchases SET acknowledged=1 WHERE purchase_key=? AND account_id=? AND verified_at=?').bind(key,id,verifiedAt).run();}
  catch{problem(503,'Purchase verified. Google Play confirmation is retrying; do not buy again.');}
 }
 return id;
}
async function refreshRow(env,store,row,now){
 const claim=await env.DB.prepare('UPDATE membership_purchases SET refresh_after=? WHERE purchase_key=? AND refresh_after<=?').bind(now+RETRY,row.purchase_key,now).run();
 if(claim.meta?.changes===0)return;
 try{
  const reference=await unseal(env,row);
  const result=await store.verify(env,{store:row.store,app:row.app,kind:row.kind,reference});
  await persist(env,store,result,{accountId:row.account_id,verifiedAt:now,knownKey:row.purchase_key});
 }catch(e){
  if(e instanceof StoreFault&&e.status===404){
   // A missing receipt is not by itself a lifetime refund. Stop granting
   // stale access after 6h and require explicit provider verification.
   if(row.state==='pending'&&row.verified_at+PENDING<=now||row.kind==='monthly'&&row.valid_until&&row.valid_until<=now)await env.DB.prepare("UPDATE membership_purchases SET state='expired',auto_renew=0,refresh_after=? WHERE purchase_key=? AND verified_at<=?").bind(now+MAX_STALE,row.purchase_key,now).run();
  }
 }
}
export function membershipHandlers({authenticate,store=null,now=()=>Date.now(),configured=membershipConfigured}={}){
 store=store||createStoreVerifier();
 if(typeof authenticate!=='function')throw Error('Membership requires verified authentication.');
 async function getStatus(env,id,t){const rows=await getRows(env,id);await Promise.all(rows.filter(r=>r.refresh_after<=t&&['active','pending','hold'].includes(r.state)).slice(0,5).map(r=>refreshRow(env,store,r,t)));return status(env,id,t);}
 async function handle(req,env){
  const path=new URL(req.url).pathname,endpoint=path.slice(PREFIX.length);
  if(!requestAllowed(env,req))return response(env,req,{error:'Origin not allowed.'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:membershipCors(env,req)});
  if(!membershipEnabled(env))return endpoint==='/status'&&req.method==='GET'?response(env,req,{enabled:false,premium:false}):response(env,req,{error:'Membership is not enabled.'},404);
  if(!configured(env))return response(env,req,{error:'Membership verification is temporarily unavailable.'},503);
  try{
   await ensureMembershipSchema(env);
   const t=now(),db=env.DB;
   if(endpoint.startsWith('/notifications/')){
    if(req.method!=='POST')problem(405,'Use POST.');
    if(req.headers.has('Origin')||req.headers.has('Cookie'))problem(403,'Server notification required.');
    const data=await body(req),match=/^\/notifications\/apple\/(learn|notebooks|notebooks-macos)$/.exec(endpoint);
    if(match&&!appStoreEnabled(env,match[1],'apple'))problem(404,'Unknown notification.');
    const clue=match?await store.appleNotification(env,match[1],data.signedPayload):endpoint==='/notifications/google'?await store.googleNotification(env,req,data):null;
    if(!clue?.id)problem(404,'Unknown notification.');
    const eventKey=await sha256Hex(endpoint+'\0'+clue.id);
    if(await db.prepare('SELECT event_key FROM membership_notices WHERE event_key=?').bind(eventKey).first())return response(env,req,{ok:true,duplicate:true});
    if(clue.reference){
     let result;
     try{result=await store.verify(env,clue);}
     catch(e){
      if(!(clue.revoked&&clue.kind==='lifetime'&&e instanceof StoreFault&&e.status===404))throw e;
      const key=await appKey(clue.store,clue.app,clue.reference);
      await db.prepare("UPDATE membership_purchases SET state='revoked',auto_renew=0,verified_at=?,refresh_after=? WHERE purchase_key=? AND kind='lifetime' AND verified_at<=?").bind(t,t+MAX_STALE,key,t).run();
     }
     try{if(result){if(clue.revoked&&clue.kind==='lifetime'&&result.state==='active')result={...result,state:'revoked',autoRenew:false};await persist(env,store,result,{verifiedAt:t});}}
     catch(e){if(!(e instanceof StoreFault&&e.status===403))throw e;/* unlinked receipt cannot grant; restoration needs account proof */}
    }
    await db.prepare('INSERT OR IGNORE INTO membership_notices(event_key,processed) VALUES (?,?)').bind(eventKey,t).run();
    return response(env,req,{ok:true});
   }
   const actor=await authenticate(env,req);
   if(!actor){if(endpoint==='/status'&&req.method==='GET')return response(env,req,{enabled:true,signedIn:false,premium:false,entitlement:'none'});problem(401,'Sign in to Society of Mind.');}
   const id=await membershipAccount(env,actor);
   if(endpoint==='/status'&&req.method==='GET')return response(env,req,await getStatus(env,id,t));
   if(req.method!=='POST')problem(405,'Use POST.');
   await rate(env,id,t);
   const data=await body(req,16000);
   if(endpoint==='/begin'){
    shape(data,['app','store','kind']);const {app,store:provider,kind}=data;
    if(!appStoreEnabled(env,app,provider)||!['monthly','lifetime'].includes(kind))problem(400,'Invalid product.');
    // Require a fresh status check before launching any purchase UI.
    const current=await getStatus(env,id,t);
    if(!current.purchaseAvailable)problem(409,'A membership or purchase is already active. Check or restore it instead.');
    const lockId=crypto.randomUUID();
    const r=await db.prepare(`INSERT INTO membership_inflight(account_id,lock_id,app,store,kind,created,expires)
     SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM membership_purchases WHERE account_id=? AND (state IN ('pending','hold','active')))
     ON CONFLICT(account_id) DO UPDATE SET lock_id=excluded.lock_id,app=excluded.app,store=excluded.store,kind=excluded.kind,created=excluded.created,expires=excluded.expires WHERE expires<=?`).bind(id,lockId,app,provider,kind,t,t+LOCK,id,t).run();
    if(r.meta?.changes!==1)problem(409,'Another purchase is in progress; do not buy twice.');
    const product=kind==='lifetime'?PRODUCTS[provider].lifetime:provider==='apple'&&current.trialEligible?PRODUCTS.apple.intro:PRODUCTS[provider].monthly;
    return response(env,req,{accountToken:id,lockId,expires:t+LOCK,app,store:provider,kind,product,trialEligible:current.trialEligible,basePlan:provider==='google'&&kind==='monthly'?PRODUCTS.google.basePlan:null,offer:provider==='google'&&kind==='monthly'&&current.trialEligible?PRODUCTS.google.intro:null});
   }
   if(endpoint==='/pending'){
    shape(data,['lockId']);if(!uuid.test(data.lockId||''))problem(400,'Invalid purchase session.');
    await db.prepare('UPDATE membership_inflight SET expires=MAX(expires,?) WHERE account_id=? AND lock_id=? AND expires>?').bind(t+PENDING,id,data.lockId,t).run();
    return response(env,req,await status(env,id,t));
   }
   if(endpoint==='/cancel'){
    shape(data,['lockId']);if(!uuid.test(data.lockId||''))problem(400,'Invalid purchase session.');
    // Used only after native store explicitly cancelled BEFORE any pending
    // payment. Pending store rows always block even if the lock disappears.
    await db.prepare('DELETE FROM membership_inflight WHERE account_id=? AND lock_id=? AND NOT EXISTS(SELECT 1 FROM membership_purchases WHERE account_id=? AND state IN (\'pending\',\'hold\'))').bind(id,data.lockId,id).run();
    return response(env,req,await status(env,id,t));
   }
   if(endpoint==='/verify'){
    const receipt=receiptInput(env,data),verified=await store.verify(env,receipt);
    await persist(env,store,verified,{accountId:id,verifiedAt:t});
    return response(env,req,{...await status(env,id,t),verifiedReceipt:{state:verified.state,finish:verified.state!=='pending'}});
   }
   problem(404,'Membership endpoint not found.');
  }catch(e){return response(env,req,{error:e instanceof StoreFault?e.message:'Membership service is temporarily unavailable.'},e instanceof StoreFault?e.status:503);}
 }
 async function sweep(env){
  if(!membershipEnabled(env)||!configured(env))return;
  await ensureMembershipSchema(env);
  const t=now();const rows=(await env.DB.prepare("SELECT * FROM membership_purchases WHERE state IN ('active','pending','hold') AND refresh_after<=? ORDER BY refresh_after LIMIT 5").bind(t).all()).results||[];
  for(const row of rows)await refreshRow(env,store,row,t);
  await env.DB.batch([env.DB.prepare('DELETE FROM membership_inflight WHERE expires<=?').bind(t),env.DB.prepare('DELETE FROM membership_rate WHERE hour<?').bind(Math.floor(t/HOUR)-48),env.DB.prepare('DELETE FROM membership_notices WHERE processed<?').bind(t-30*24*HOUR)]);
 }
 return {handle,sweep};
}
