// Apple AuthenticationServices identity proof. Native IDs are exact bundle IDs,
// never email or a Drive token. Refresh credentials encrypted solely for revoke.
import {sha256Hex} from "./s3.js";
import {AGE,cookie,cookieToken} from "./web-session.js";
import {PLAY_RETURN} from "./google-auth.js";
import {boundedBody,canonicalAccount,deleting,nextUidSql,markUid,withCanonical} from "./account-core.js";
const API="https://api.societyofmind.co",APPLE="https://appleid.apple.com";
const PLATFORMS={"learn-ios":"co.societyofmind.learn.ios","notebooks-ios":"co.societyofmind.notebooks","notebooks-macos":"co.societyofmind.notebooks.mac"};
const enc=new TextEncoder(),dec=new TextDecoder(),TTL=10*60000;
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const proof=/^[A-Za-z0-9_-]{43}$/;
const token=/^[A-Za-z0-9_.-]{1,4096}$/;
const subject=/^[A-Za-z0-9._-]{1,255}$/;
const noRedirect={redirect:"manual"};
const keyBytes=env=>unb64(env.SOM_APPLE_REVOKE_KEY||"");
export const appleEnabled=env=>env.SOM_APPLE_AUTH==="1"&&/^[A-Z0-9]{10}$/.test(env.SOM_APPLE_TEAM_ID||"")&&/^[A-Z0-9]{10}$/.test(env.SOM_APPLE_KEY_ID||"")&&typeof env.SOM_APPLE_PRIVATE_KEY==="string"&&env.SOM_APPLE_PRIVATE_KEY.includes("BEGIN PRIVATE KEY")&&(()=>{try{return keyBytes(env).length===32;}catch{return false;}})();
function nativeOnly(req){return new URL(req.url).origin===API&&!req.headers.has("Origin");}
export async function nativeAccount(env,req){
 // An opaque Learn HttpOnly cookie installed by native iOS is read only
 // by its native coordinator. Browser cross-origin requests are rejected.
 const raw=cookieToken(req),bearer=(req.headers.get("Authorization")||"").match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 if(Boolean(raw)===Boolean(bearer))return null;
 const table=raw?"web_sessions":"sessions";
 return env.DB.prepare("SELECT u.id FROM "+table+" s JOIN users u ON u.id=s.uid WHERE s.token_hash=? AND s.expires>? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=u.id)").bind(await sha256Hex(raw||bearer),Date.now()).first();
}
export async function appleChallenge(env,req,{json,err}){
 if(!appleEnabled(env))return err(env,req,503,"Apple sign-in unavailable.");
 if(req.method!=="POST"||!nativeOnly(req))return err(env,req,403,"Native Apple sign-in only.");
 const input=await boundedBody(req,1024);
 if(!input||Object.keys(input).sort().join(",")!=="platform,purpose"||!Object.hasOwn(PLATFORMS,input.platform)||!["sign-in","link"].includes(input.purpose))return err(env,req,400,"Invalid Apple sign-in request.");
 if(input.platform==="notebooks-macos"&&env.SOM_MAC_ACCOUNT_AUTH!=="1")return err(env,req,503,"Mac sign-in unavailable.");
 const linked=input.purpose==="link"?await nativeAccount(env,req):null;
 if(input.purpose==="link"&&!linked)return err(env,req,401,"Sign in before linking Apple.");
 if(input.purpose==="sign-in"&&(req.headers.has("Cookie")||req.headers.has("Authorization")))return err(env,req,400,"Use explicit linking while signed in.");
 const challenge=random(),nonce=random(),now=Date.now();
 await env.DB.batch([
  env.DB.prepare("DELETE FROM apple_attempts WHERE created<=?").bind(now-TTL),
  env.DB.prepare("INSERT INTO apple_attempts VALUES(?,?,?,?,?,?)").bind(await sha256Hex(challenge),nonce,input.platform,input.purpose,linked?.id??null,now)
 ]);
 return json(env,req,{challenge,nonce});
}
async function verifiedAppleJWT(jwt,fetcher){
 if(typeof jwt!=="string"||jwt.length>16384)throw Error("Invalid Apple identity");
 const parts=jwt.split(".");if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error("Invalid Apple identity");
 const head=JSON.parse(dec.decode(unb64(parts[0]))),claims=JSON.parse(dec.decode(unb64(parts[1])));
 if(head.alg!=="RS256"||typeof head.kid!=="string"||head.kid.length>256)throw Error("Invalid Apple identity");
 const reply=await fetcher(APPLE+"/auth/keys",noRedirect);
 if(!reply.ok)throw Error("Apple keys unavailable");
 const keys=(await reply.json()).keys,matched=Array.isArray(keys)?keys.filter(k=>k.kid===head.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig")):[];
 if(matched.length!==1)throw Error("Invalid Apple key");
 const key=await crypto.subtle.importKey("jwk",matched[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,unb64(parts[2]),enc.encode(parts[0]+"."+parts[1])))throw Error("Invalid Apple signature");
 return claims;
}
export async function verifyAppleID(jwt,{audience,nonce,fetcher=fetch,now=Date.now(),allowTokenNonceAbsent=false}){
 const claims=await verifiedAppleJWT(jwt,fetcher),t=now/1000;
 if(claims.iss!==APPLE||claims.aud!==audience||!subject.test(claims.sub||"")||!Number.isFinite(claims.exp)||claims.exp<=t||!Number.isFinite(claims.iat)||claims.iat>t+60||claims.iat<t-3600||!(claims.nonce===nonce||(allowTokenNonceAbsent&&claims.nonce===undefined)))throw Error("Invalid Apple identity claims");
 return claims;
}
async function clientSecret(env,audience,now=Date.now()){
 const pem=env.SOM_APPLE_PRIVATE_KEY.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const t=Math.floor(now/1000),head=b64(enc.encode(JSON.stringify({alg:"ES256",kid:env.SOM_APPLE_KEY_ID}))),body=b64(enc.encode(JSON.stringify({iss:env.SOM_APPLE_TEAM_ID,iat:t,exp:t+300,aud:APPLE,sub:audience})));
 const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,enc.encode(head+"."+body));return head+"."+body+"."+b64(new Uint8Array(sig));
}
async function cipherKey(env){return crypto.subtle.importKey("raw",keyBytes(env),{name:"AES-GCM"},false,["encrypt","decrypt"]);}
async function encryptRefresh(env,value,aad){
 const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(aad)},await cipherKey(env),enc.encode(value));return b64(iv)+"."+b64(new Uint8Array(data));
}
const authorizedProofSQL="EXISTS(SELECT 1 FROM apple_auth_events WHERE sub_hash=? AND authorized_at>=? AND revoked_at<?)";
async function appleProofState(db,claims){
 const hash=await sha256Hex(claims.sub),issued=Math.floor(claims.iat),row=await db.prepare("SELECT revoked_at FROM apple_auth_events WHERE sub_hash=?").bind(hash).first();
 if(row&&row.revoked_at>=issued)throw Error("Apple credential revoked");
 return {hash,issued,write:db.prepare("INSERT INTO apple_auth_events VALUES(?,?,0) ON CONFLICT(sub_hash) DO UPDATE SET authorized_at=MAX(authorized_at,excluded.authorized_at) WHERE revoked_at<excluded.authorized_at").bind(hash,issued),bind:[hash,issued,issued]};
}
async function decryptRefresh(env,cipher,aad){
 const [iv,bytes]=cipher.split(".");return dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:enc.encode(aad)},await cipherKey(env),unb64(bytes)));
}
export async function appleComplete(env,req,{json,err,randomToken,notice=()=>{}},fetcher=fetch){
 if(!appleEnabled(env))return err(env,req,503,"Apple sign-in unavailable.");
 if(req.method!=="POST"||!nativeOnly(req))return err(env,req,403,"Native Apple sign-in only.");
 const input=await boundedBody(req);
 if(!input||Object.keys(input).sort().join(",")!=="authorizationCode,challenge,identityToken,platform"||!proof.test(input.challenge||"")||!Object.hasOwn(PLATFORMS,input.platform)||!token.test(input.authorizationCode||"")||typeof input.identityToken!=="string")return err(env,req,400,"Invalid Apple proof.");
 if(input.platform==="notebooks-macos"&&env.SOM_MAC_ACCOUNT_AUTH!=="1")return err(env,req,503,"Mac sign-in unavailable.");
 const db=env.DB,now=Date.now(),hash=await sha256Hex(input.challenge),link=await nativeAccount(env,req);
 if((req.headers.has("Cookie")||req.headers.has("Authorization"))&&!link)return err(env,req,401,"Invalid linked account session.");
 // Claim only a correctly bound native attempt. Replay/expired proof cannot
 // mint another session even if Apple authorization code remains available.
 const attempt=await db.prepare("DELETE FROM apple_attempts WHERE attempt_hash=? AND platform=? AND created>? AND created<=? AND ((purpose='sign-in' AND uid IS NULL AND ? IS NULL) OR (purpose='link' AND uid=?)) RETURNING *")
  .bind(hash,input.platform,now-TTL,now,link?.id??null,link?.id??null).first();
 if(!attempt)return err(env,req,401,"Apple proof expired or account changed.");
 const audience=PLATFORMS[input.platform];
 try{
  const claims=await verifyAppleID(input.identityToken,{audience,nonce:attempt.nonce,fetcher});
  const proofState=await appleProofState(db,claims);
  // Do not exchange (or consume provider grant for) an identity already
  // attached to a different account during a link attempt.
  const old=await db.prepare("SELECT uid FROM apple_identities WHERE sub=?").bind(claims.sub).first();
  if(attempt.purpose==="link"&&old&&old.uid!==attempt.uid)return err(env,req,409,"Apple identity is already attached to another account. No accounts were merged.");
  if(attempt.purpose==="link"&&(await deleting(env,attempt.uid)||await db.prepare("SELECT 1 FROM apple_identities WHERE uid=? AND sub!=?").bind(attempt.uid,claims.sub).first()))return err(env,req,409,"This account cannot link that Apple identity.");
  const exchange=await fetcher(APPLE+"/auth/token",{...noRedirect,method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:audience,client_secret:await clientSecret(env,audience),code:input.authorizationCode,grant_type:"authorization_code"})});
  if(!exchange.ok)throw Error("Apple exchange failed");
  const result=await exchange.json();
  const exchanged=await verifyAppleID(result.id_token,{audience,nonce:attempt.nonce,fetcher,allowTokenNonceAbsent:true});
  if(exchanged.sub!==claims.sub||typeof result.refresh_token!=="string"||!token.test(result.refresh_token))throw Error("Apple grant invalid");
  const encrypted=await encryptRefresh(env,result.refresh_token,claims.sub+"|"+audience);
  const proposed=attempt.uid??null;
  const allocated=await db.batch([
   db.prepare("INSERT OR IGNORE INTO apple_identities(sub,uid) SELECT ?,COALESCE(?,"+nextUidSql+") WHERE ? IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?))").bind(claims.sub,proposed,proposed,proposed,proposed),
   db.prepare("INSERT OR IGNORE INTO users(id,login,avatar,created,seen) SELECT uid,'Apple learner',NULL,?,? FROM apple_identities WHERE sub=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=apple_identities.uid)").bind(now,now,claims.sub)
  ]);
  const row=await db.prepare("SELECT u.id,u.login,u.avatar,g.sub AS googleSub,a.sub AS appleSub FROM apple_identities a JOIN users u ON u.id=a.uid LEFT JOIN google_identities g ON g.uid=u.id WHERE a.sub=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=u.id)").bind(claims.sub).first();
  if(!row||(proposed!==null&&row.id!==proposed))return err(env,req,409,"Apple identity link unavailable.");
  const session=randomToken(32),digest=await sha256Hex(session),expiry=now+AGE*1000,learn=input.platform==="learn-ios";
  const writes=[
   proofState.write,
   db.prepare("INSERT INTO apple_tokens(sub,client_id,refresh_cipher) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?)) AND "+authorizedProofSQL+" ON CONFLICT(sub,client_id) DO UPDATE SET refresh_cipher=excluded.refresh_cipher").bind(claims.sub,audience,encrypted,row.id,row.id,...proofState.bind),
   markUid(db,row.id),
   learn?db.prepare("INSERT INTO web_sessions(token_hash,uid,expires) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?) AND "+authorizedProofSQL).bind(digest,row.id,expiry,row.id,...proofState.bind):db.prepare("INSERT INTO sessions(token_hash,uid,created,expires) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?) AND "+authorizedProofSQL).bind(digest,row.id,now,expiry,row.id,...proofState.bind)
  ];
  const committed=await db.batch(writes);if(committed[3]?.meta?.changes!==1)return err(env,req,401,"Apple credential revoked or account unavailable.");
  const user=await withCanonical(env,{id:row.id,login:row.login,avatar:row.avatar,provider:row.googleSub?"google":"apple",...(row.googleSub?{googleSub:row.googleSub}:{}),appleLinked:true});
  if(allocated[1]?.meta?.changes===1&&proposed===null)notice(now);
  const response=json(env,req,{...(learn?{enabled:true}:{token:session}),user});
  if(learn)response.headers.append("Set-Cookie",cookie(session,AGE));
  response.headers.set("Referrer-Policy","no-referrer");return response;
 }catch{return err(env,req,401,"Apple sign-in could not be completed. No account was linked.");}
}
export async function revokeAppleTokens(env,uid,fetcher=fetch){
 const rows=(await env.DB.prepare("SELECT t.sub,t.client_id,t.refresh_cipher FROM apple_tokens t JOIN apple_identities a USING(sub) WHERE a.uid=?").bind(uid).all()).results||[];
 if(rows.length&&!appleEnabled(env))throw Error("Apple revocation unavailable");
 for(const row of rows){
  const value=await decryptRefresh(env,row.refresh_cipher,row.sub+"|"+row.client_id);
  const response=await fetcher(APPLE+"/auth/revoke",{...noRedirect,method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:row.client_id,client_secret:await clientSecret(env,row.client_id),token:value,token_type_hint:"refresh_token"})});
  if(!response.ok)throw Error("Apple revoke not confirmed");
  await env.DB.prepare("DELETE FROM apple_tokens WHERE sub=? AND client_id=?").bind(row.sub,row.client_id).run();
 }
}

// Sign in with Apple Services ID for the public web deletion route and
// cross-platform native Android accounts. Registration must group both apps
// and this Services ID under the same primary App ID in Apple's console.
const APPLE_CALLBACK=API+"/apple/callback";
const appleWebEnabledInternal=env=>appleEnabled(env)&&/^[a-zA-Z0-9.-]{3,255}$/.test(env.SOM_APPLE_WEB_CLIENT_ID||"");
export const appleWebEnabled=appleWebEnabledInternal;
const attemptCookieName="__Host-som-apple-attempt",redeemCookieName="__Host-som-apple-redeem";
function shortCookie(name,value,age,site){return name+"="+value+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite="+site;}
function getCookie(req,name){const matches=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));const v=matches.length===1?matches[0].slice(name.length+1):"";return proof.test(v)?v:null;}
const oauthHeaders={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const bad=()=>new Response("Apple sign-in could not be completed. Return to the app and try again.",{status:400,headers:oauthHeaders});
export async function appleWebStart(env,req,url,platform="web"){
 if(!appleWebEnabled(env)||req.method!=="GET"||url.origin!==API)return bad();
 let ret="",challenge="",nativeNonce="",linkUid=null;
 if(platform==="web"){
  if(url.searchParams.getAll("return").length!==1)return bad();
  try{const target=new URL(url.searchParams.get("return"));if(target.origin!=="https://learn.societyofmind.co"||target.username||target.password||target.hash||!["/","/c++/","/account/delete/"].includes(target.pathname))return bad();ret=target.href;}catch{return bad();}
 }else{
  if(!["notebooks-android","learn-android"].includes(platform))return bad();
  challenge=url.searchParams.get("challenge")||"";nativeNonce=url.searchParams.get("state")||"";
  if(!proof.test(challenge)||!proof.test(nativeNonce)||url.searchParams.getAll("challenge").length!==1||url.searchParams.getAll("state").length!==1||[...url.searchParams.keys()].some(k=>!["challenge","state","link",...(platform==="learn-android"?["app"]:[])].includes(k)))return bad();
  const app=url.searchParams.getAll("app");if(app.length){if(app.length!==1||app[0]!=="play")return bad();ret=PLAY_RETURN;}
 }
 if(url.searchParams.has("link")){
  const link=url.searchParams.get("link");
  if(!proof.test(link||"")||url.searchParams.getAll("link").length!==1)return bad();
  const row=await env.DB.prepare("DELETE FROM apple_link_codes WHERE code_hash=? AND created>? AND created<=? RETURNING uid").bind(await sha256Hex(link),Date.now()-120000,Date.now()).first();
  if(!row||await deleting(env,row.uid))return bad();linkUid=row.uid;
 }
 const state=random(),browser=random(),nonce=random(),now=Date.now();
 await env.DB.batch([
  env.DB.prepare("DELETE FROM apple_web_attempts WHERE created<=?").bind(now-TTL),
  env.DB.prepare("DELETE FROM apple_web_codes WHERE created<=?").bind(now-120000),
  env.DB.prepare("INSERT INTO apple_web_attempts VALUES(?,?,?,?,?,?,?,?)").bind(await sha256Hex(state+"|"+browser),nonce,ret,platform,challenge,nativeNonce,now,linkUid)
 ]);
 const target=new URL(APPLE+"/auth/authorize");
 for(const [k,v] of Object.entries({client_id:env.SOM_APPLE_WEB_CLIENT_ID,redirect_uri:APPLE_CALLBACK,response_type:"code id_token",response_mode:"form_post",state,nonce}))target.searchParams.set(k,v);
 return new Response(null,{status:302,headers:{...oauthHeaders,Location:target.href,"Set-Cookie":shortCookie(attemptCookieName,browser,600,"None")}});
}
function appleReturn(a,fragment,redeem=null){
 const code=/^apple-login=([A-Za-z0-9_-]{32})$/.exec(fragment)?.[1];
 const loc=a.platform==="web"?a.return_to+"#"+fragment:a.platform==="learn-android"?"https://learn.societyofmind.co/c++/android-return.html?state="+a.native_nonce+(a.return_to===PLAY_RETURN?"&"+PLAY_RETURN:"")+"#"+(code?"login="+code:"login-error=cancelled"):"co.societyofmind.notebooks://account/"+a.native_nonce+"/"+(code||"cancelled");
 const headers=new Headers({...oauthHeaders,Location:loc});headers.append("Set-Cookie",shortCookie(attemptCookieName,"",0,"None"));
 if(redeem)headers.append("Set-Cookie",shortCookie(redeemCookieName,redeem,120,"Lax"));
 return new Response(null,{status:303,headers});
}
export async function appleWebCallback(env,req,fetcher=fetch,notice=()=>{}){
 if(!appleWebEnabled(env)||req.method!=="POST"||new URL(req.url).origin!==API||!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return bad();
 const browser=getCookie(req,attemptCookieName);if(!browser)return bad();
 const reader=req.body?.getReader();if(!reader)return bad();
 let size=0,chunks=[];try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return bad();}chunks.push(value);}}catch{return bad();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 let raw;try{raw=dec.decode(bytes);}catch{return bad();}
 const body=new URLSearchParams(raw),state=body.get("state")||"";
 if(!proof.test(state)||body.getAll("state").length!==1)return bad();
 const db=env.DB,now=Date.now(),a=await db.prepare("DELETE FROM apple_web_attempts WHERE attempt_hash=? RETURNING *").bind(await sha256Hex(state+"|"+browser)).first();
 if(!a||a.created>now||a.created<=now-TTL)return bad();
 const code=body.get("code"),jwt=body.get("id_token");
 if(body.has("error")||!token.test(code||"")||body.getAll("code").length!==1||!jwt||body.getAll("id_token").length!==1)return appleReturn(a,"apple-error=cancelled");
 try{
 const audience=env.SOM_APPLE_WEB_CLIENT_ID,claims=await verifyAppleID(jwt,{audience,nonce:a.nonce,fetcher}),proofState=await appleProofState(db,claims);
 const old=await db.prepare("SELECT uid FROM apple_identities WHERE sub=?").bind(claims.sub).first();if(old&&await deleting(env,old.uid))return appleReturn(a,"apple-error=expired");
 if(a.link_uid!=null&&(old&&old.uid!==a.link_uid||await deleting(env,a.link_uid)||await db.prepare("SELECT 1 FROM apple_identities WHERE uid=? AND sub!=?").bind(a.link_uid,claims.sub).first()))return appleReturn(a,"apple-error=link-conflict");
 const reply=await fetcher(APPLE+"/auth/token",{...noRedirect,method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:audience,client_secret:await clientSecret(env,audience),code,grant_type:"authorization_code",redirect_uri:APPLE_CALLBACK})});
 if(!reply.ok)throw Error("Apple exchange failed");
 const result=await reply.json(),check=await verifyAppleID(result.id_token,{audience,nonce:a.nonce,fetcher,allowTokenNonceAbsent:true});
 if(check.sub!==claims.sub||!token.test(result.refresh_token||""))throw Error("Apple grant invalid");
 const encrypted=await encryptRefresh(env,result.refresh_token,claims.sub+"|"+audience);
 const allocated=await db.batch([
  db.prepare("INSERT OR IGNORE INTO apple_identities(sub,uid) SELECT ?,COALESCE(?,"+nextUidSql+") WHERE ? IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?))").bind(claims.sub,a.link_uid,a.link_uid,a.link_uid,a.link_uid),
  db.prepare("INSERT OR IGNORE INTO users(id,login,avatar,created,seen) SELECT uid,'Apple learner',NULL,?,? FROM apple_identities WHERE sub=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=apple_identities.uid)").bind(now,now,claims.sub)
 ]);
 const user=await db.prepare("SELECT uid FROM apple_identities WHERE sub=? AND EXISTS(SELECT 1 FROM users WHERE id=apple_identities.uid AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=users.id))").bind(claims.sub).first();
 if(!user||(a.link_uid!=null&&user.uid!==a.link_uid))return appleReturn(a,"apple-error=expired");
 const once=b64(crypto.getRandomValues(new Uint8Array(24))),redeem=a.platform==="web"?random():null;
 const writes=await db.batch([
  proofState.write,
  db.prepare("INSERT INTO apple_tokens(sub,client_id,refresh_cipher) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?) AND "+authorizedProofSQL+" ON CONFLICT(sub,client_id) DO UPDATE SET refresh_cipher=excluded.refresh_cipher").bind(claims.sub,audience,encrypted,user.uid,...proofState.bind),
  markUid(db,user.uid),
  db.prepare("INSERT INTO apple_web_codes SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?) AND "+authorizedProofSQL).bind(await sha256Hex(once),user.uid,a.platform,redeem?await sha256Hex(redeem):a.challenge,a.native_nonce,now,user.uid,...proofState.bind)
 ]);
 if(writes[3]?.meta?.changes!==1)return appleReturn(a,"apple-error=expired");
 if(allocated[1]?.meta?.changes===1&&a.link_uid==null)notice(now);
 return appleReturn(a,"apple-login="+once,redeem);
 }catch{return appleReturn(a,"apple-error=expired");}
}
export async function redeemAppleWeb(env,req,{json,err,randomToken},platform="web"){
 if(!appleWebEnabled(env)||req.method!=="POST"||new URL(req.url).origin!==API)return err(env,req,403,"Apple sign-in unavailable.");
 const web=platform==="web";
 if(web?req.headers.get("Origin")!=="https://learn.societyofmind.co":!nativeOnly(req)||req.headers.has("Cookie")||req.headers.has("Authorization"))return err(env,req,403,"Invalid Apple sign-in origin.");
 const input=await boundedBody(req,4096),code=input?.code;
 if(!input||!/^[A-Za-z0-9_-]{32}$/.test(code||"")||(web?Object.keys(input).join(",")!=="code":Object.keys(input).sort().join(",")!=="code,nonce,verifier"||!proof.test(input.nonce||"")||!proof.test(input.verifier||"")))return err(env,req,400,"Invalid Apple proof.");
 const redeem=web?getCookie(req,redeemCookieName):null;if(web&&!redeem)return err(env,req,401,"Missing Apple redemption proof.");
 const challenge=web?await sha256Hex(redeem):b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(input.verifier)))),now=Date.now(),session=randomToken(32),digest=await sha256Hex(session),expiry=now+AGE*1000,db=env.DB;
 const where="code_hash=? AND platform=? AND challenge=? AND native_nonce=? AND created>? AND created<=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=apple_web_codes.uid)",params=[await sha256Hex(code),platform,challenge,web?"":input.nonce,now-120000,now],table=web?"web_sessions":"sessions";
 await db.batch([
  db.prepare(web?"INSERT INTO web_sessions SELECT ?,uid,? FROM apple_web_codes WHERE "+where:"INSERT INTO sessions SELECT ?,uid,?,? FROM apple_web_codes WHERE "+where).bind(...(web?[digest,expiry]:[digest,now,expiry]),...params),
  db.prepare("DELETE FROM apple_web_codes WHERE "+where+" AND EXISTS(SELECT 1 FROM "+table+" WHERE token_hash=?)").bind(...params,digest)
 ]);
 const row=await db.prepare("SELECT u.id,u.login,u.avatar,g.sub AS googleSub FROM "+table+" s JOIN users u ON u.id=s.uid LEFT JOIN google_identities g ON g.uid=u.id WHERE s.token_hash=? AND s.expires>? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=u.id)").bind(digest,now).first();
 if(!row)return err(env,req,401,"Apple proof expired.");
 const user=await withCanonical(env,{id:row.id,login:row.login,avatar:row.avatar,provider:row.googleSub?"google":"apple",...(row.googleSub?{googleSub:row.googleSub}:{}),appleLinked:true});
 const response=json(env,req,{...(web?{enabled:true}:{token:session}),user});
 if(web){response.headers.append("Set-Cookie",cookie(session,AGE));response.headers.append("Set-Cookie",shortCookie(redeemCookieName,"",0,"Lax"));}
 return response;
}

// Apple signs app-group account-change notifications. Process only verified
// events and use a monotonic timestamp guard; stale/replayed notifications
// cannot revoke a newer explicit authorization. Revocation is NOT a request
// to erase the user's separately shared SoM account or its cloud files.
export async function appleAccountNotification(env,req,{json,err},fetcher=fetch){
 if(!appleEnabled(env)||req.method!=="POST"||new URL(req.url).origin!==API)return err(env,req,403,"Apple notifications unavailable.");
 const input=await boundedBody(req,32768);
 if(!input||Object.keys(input).join(",")!=="payload"||typeof input.payload!=="string")return err(env,req,400,"Invalid notification.");
 try{
  const claims=await verifiedAppleJWT(input.payload,fetcher),now=Math.floor(Date.now()/1000),event=claims.events;
  const audiences=new Set([...Object.values(PLATFORMS),env.SOM_APPLE_WEB_CLIENT_ID].filter(Boolean));
  if(claims.iss!==APPLE||!audiences.has(claims.aud)||typeof claims.jti!=="string"||claims.jti.length>256||!Number.isSafeInteger(claims.iat)||claims.iat>now+60||claims.iat<now-7*86400||!event||typeof event!=="object"||!subject.test(event.sub||"")||!Number.isSafeInteger(event.event_time)||event.event_time<now-7*86400||event.event_time>claims.iat+60||!["consent-revoked","account-deleted","email-enabled","email-disabled"].includes(event.type))throw Error();
  if(!["consent-revoked","account-deleted"].includes(event.type))return json(env,req,{ok:true});
  const db=env.DB,hash=await sha256Hex(event.sub),eventHash=await sha256Hex(claims.jti+"|"+event.sub);
  const pending="EXISTS(SELECT 1 FROM apple_event_receipts WHERE event_hash=? AND applied=0)";
  const applies="EXISTS(SELECT 1 FROM apple_auth_events WHERE sub_hash=? AND revoked_at>=authorized_at AND revoked_at=?) AND "+pending,params=[hash,event.event_time,eventHash];
  await db.batch([
   db.prepare("DELETE FROM apple_event_receipts WHERE created<?").bind(now-7*86400),
   db.prepare("INSERT OR IGNORE INTO apple_event_receipts SELECT ?,?,0 WHERE NOT EXISTS(SELECT 1 FROM apple_auth_events WHERE sub_hash=? AND revoked_at>=?)").bind(eventHash,now,hash,event.event_time),
   db.prepare("INSERT INTO apple_auth_events SELECT ?,0,? WHERE "+pending+" ON CONFLICT(sub_hash) DO UPDATE SET revoked_at=MAX(revoked_at,excluded.revoked_at)").bind(...params),
   ...["sessions","web_sessions","login_codes","google_login_codes","ios_login_codes","apple_web_codes","apple_link_codes","account_link_codes"].map(table=>db.prepare("DELETE FROM "+table+" WHERE uid IN (SELECT uid FROM apple_identities WHERE sub=?) AND "+applies).bind(event.sub,...params)),
   db.prepare("DELETE FROM apple_tokens WHERE sub=? AND "+applies).bind(event.sub,...params),
   db.prepare("UPDATE apple_event_receipts SET applied=1 WHERE event_hash=?").bind(eventHash)
  ]);
  return json(env,req,{ok:true});
 }catch{return err(env,req,401,"Invalid Apple notification.");}
}
