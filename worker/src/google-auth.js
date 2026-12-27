// Google identity and Drive access from one sign-in. The access token is handed
// over once; a refresh token is kept only encrypted, so notebooks and Colab
// copies can get short-lived drive.file access without another Google prompt.
import { sha256Hex } from './s3.js';
import { attemptCookie, attemptKey, browserNonce, clearAttemptCookie, OAUTH_ATTEMPT_MS } from './oauth-attempt.js';
import { cookie, cookieToken, AGE, webOrigin, webEnabled, selectUser } from './web-session.js';
import { iosS256, iosCallbackLocation } from './ios-auth.js';
import {nextUidSql,markUid,deleting,canonicalAccount} from "./account-core.js";
const API='https://api.societyofmind.co', CALLBACK=API+'/google/callback';
const FILE='https://www.googleapis.com/auth/drive.file', SCOPES=['openid','profile',FILE];
const ALLOWED=new Set([...SCOPES,'email','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile']);
const PROOF=/^[A-Za-z0-9_-]{43}$/, CODE=/^[A-Za-z0-9_-]{32}$/, TTL=120000, UID_BASE=1000000000000000;
export const GOOGLE_SCHEMA=[
  'CREATE TABLE IF NOT EXISTS google_identities (sub TEXT PRIMARY KEY, uid INTEGER NOT NULL UNIQUE)',
  'CREATE TABLE IF NOT EXISTS google_attempts (attempt_key TEXT PRIMARY KEY, return_to TEXT NOT NULL, platform TEXT NOT NULL, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, pkce TEXT NOT NULL, oidc_nonce TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS google_drive_grants (uid INTEGER PRIMARY KEY, sub TEXT NOT NULL, refresh_cipher TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS google_login_codes (code_hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, platform TEXT NOT NULL, challenge TEXT NOT NULL, native_nonce TEXT NOT NULL, grant_cipher TEXT, created INTEGER NOT NULL)'
];
export const authProvider=env=>env.LEARN_GOOGLE_AUTH==='1'?'google':'github';
export const googleEnabled=env=>env.LEARN_GOOGLE_AUTH==='1' && typeof env.LEARN_GOOGLE_CLIENT_ID==='string' && !!env.LEARN_GOOGLE_CLIENT_ID && typeof env.LEARN_GOOGLE_CLIENT_SECRET==='string' && !!env.LEARN_GOOGLE_CLIENT_SECRET && webEnabled(env);
// Kept in return_to, which native sign-in does not otherwise use.
export const PLAY_RETURN='app=play';
const encoder=new TextEncoder(), decoder=new TextDecoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const random=n=>b64(crypto.getRandomValues(new Uint8Array(n)));
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const failure=(status=400)=>new Response('Sign-in could not be completed. Return to Learn and sign in again.',{status,headers});
const grantCookie=(value,age)=>`__Host-learn-google-code=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
const redeemCookie=req=>{const a=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-learn-google-code='));const v=a.length===1?a[0].split('=')[1]:'';return PROOF.test(v)?v:null;};
export const accountUser=row=>row?{id:row.id,login:row.login,avatar:row.avatar,...(row.googleSub?{provider:'google',googleSub:row.googleSub}:row.appleSub?{provider:'apple'}:{}),...(row.appleSub?{appleLinked:true}:{})}:null;
export const identitySelect='SELECT u.id,u.login,u.avatar,g.sub AS googleSub,a.sub AS appleSub';
export const identityJoin=' JOIN users u ON u.id=s.uid AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.uid=u.id) LEFT JOIN google_identities g ON g.uid=u.id LEFT JOIN apple_identities a ON a.uid=u.id ';
export function nativeGoogleProof(url,platform){
 const challenge=url.searchParams.get('challenge'),nonce=url.searchParams.get('state');
 if (!PROOF.test(challenge||'')||!PROOF.test(nonce||'')||url.searchParams.getAll('challenge').length!==1||url.searchParams.getAll('state').length!==1||[...url.searchParams.keys()].some(k=>!['challenge','state','drive','link',...(platform==='android'?['app']:[])].includes(k)))return null;
 // The Google Play app and the direct APK can both be installed; return to the one that asked.
 const app=url.searchParams.getAll('app');if(app.length&&(app.length!==1||app[0]!=='play'))return null;
 return {platform,challenge,nonce,...(app.length?{app:'play'}:{})};
}
export async function googleStart(env,req,url,ret,proof=null,linkUID=null){
 if(!googleEnabled(env)||url.origin!==API||proof?.platform==='notebooks-macos'&&env.SOM_MAC_ACCOUNT_AUTH!=='1')return failure(503);
 if(!proof){try{const u=new URL(ret);if(u.origin!=='https://learn.societyofmind.co'||u.username||u.password)return failure();}catch{return failure();}}
 const state=random(24),browser=random(24),pkce=random(32),oidcNonce=random(32),now=Date.now(),key=await attemptKey(state,browser),platform=(proof?.platform||'web')+(linkUID?'-link':'');
 await env.DB.batch([
 env.DB.prepare('DELETE FROM google_attempts WHERE created <= ?').bind(now-OAUTH_ATTEMPT_MS),
 env.DB.prepare('DELETE FROM google_login_codes WHERE created <= ?').bind(now-TTL),
 env.DB.prepare('INSERT INTO google_attempts VALUES (?,?,?,?,?,?,?,?)').bind(key,ret||(proof?.app?PLAY_RETURN:''),platform,proof?.challenge||'',proof?.nonce||'',pkce,oidcNonce,now),
 ...(linkUID?[env.DB.prepare('INSERT INTO google_link_attempts VALUES (?,?,?)').bind(key,linkUID,now)]:[])]);
 const target=new URL('https://accounts.google.com/o/oauth2/v2/auth'),drive=!platform.startsWith('notebooks-')&&url.searchParams.get('drive')!=='0';
 const params={client_id:env.LEARN_GOOGLE_CLIENT_ID,redirect_uri:CALLBACK,response_type:'code',scope:(drive?SCOPES:SCOPES.slice(0,2)).join(' '),state,nonce:oidcNonce,code_challenge:await iosS256(pkce),code_challenge_method:'S256',access_type:drive?'offline':'online',include_granted_scopes:'false',prompt:drive?'select_account consent':'select_account'};
 for(const [k,v] of Object.entries(params))target.searchParams.set(k,v);
 return new Response(null,{status:302,headers:{...headers,Location:target.toString(),'Set-Cookie':attemptCookie(state,browser)}});
}
export async function verifyGoogleID(token,{clientId,nonce,fetcher=fetch,now=Date.now()}){
 if(typeof token!=='string'||token.length>16384)throw Error('Invalid identity');
 const p=token.split('.');if(p.length!==3||p.some(s=>!/^[A-Za-z0-9_-]+$/.test(s)))throw Error('Invalid identity');
 const head=JSON.parse(decoder.decode(unb64(p[0]))),claims=JSON.parse(decoder.decode(unb64(p[1])));
 if(head.alg!=='RS256'||typeof head.kid!=='string'||head.kid.length>256)throw Error('Invalid identity');
 const response=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{redirect:'manual'});
 if(!response.ok)throw Error('Identity keys unavailable');
 const keys=(await response.json()).keys;const matches=Array.isArray(keys)?keys.filter(k=>k.kid===head.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')):[];
 if(matches.length!==1)throw Error('Invalid identity key');
 const key=await crypto.subtle.importKey('jwk',matches[0],{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,unb64(p[2]),encoder.encode(p[0]+'.'+p[1])))throw Error('Invalid identity signature');
 const t=now/1000;
 if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||(claims.azp&&claims.azp!==clientId)||claims.nonce!==nonce||!Number.isFinite(claims.exp)||claims.exp<=t||!Number.isFinite(claims.iat)||claims.iat>t+60||claims.iat<t-3600||typeof claims.sub!=='string'||!/^\d{1,255}$/.test(claims.sub))throw Error('Invalid identity claims');
 return claims;
}
const cipherKey=async (env,purpose='handoff')=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode('learn-google-drive-'+purpose+'-v1\0'+env.LEARN_GOOGLE_CLIENT_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt']);
async function sealRefresh(env,token,uid,sub){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(uid+'|'+sub)},await cipherKey(env,'refresh'),encoder.encode(token))));}
async function openRefresh(env,cipher,uid,sub){const [iv,data]=cipher.split('.');return decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode(uid+'|'+sub)},await cipherKey(env,'refresh'),unb64(data)));}
async function encryptGrant(env,grant,aad){if(!grant)return null;const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(aad)},await cipherKey(env),encoder.encode(JSON.stringify(grant)));return b64(iv)+'.'+b64(new Uint8Array(data));}
async function decryptGrant(env,cipher,aad){if(!cipher)return null;const [iv,data]=cipher.split('.');const grant=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode(aad)},await cipherKey(env),unb64(data))));const expiresIn=Math.floor((grant.expiresAt-Date.now())/1000);if(expiresIn<=0)return null;delete grant.expiresAt;return {...grant,expiresIn};}
function callbackLocation(a,fragment){if(a.platform.startsWith('notebooks-')){const code=/^login=([A-Za-z0-9_-]{32})$/.exec(fragment);return (a.platform==='notebooks-macos'?'co.societyofmind.notebooks.mac':'co.societyofmind.notebooks')+'://account/'+a.native_nonce+'/'+(code?code[1]:'cancelled');}if(a.platform==='ios')return iosCallbackLocation(a,fragment);if(a.platform==='android')return 'https://learn.societyofmind.co/c++/android-return.html?state='+a.native_nonce+(a.return_to===PLAY_RETURN?'&'+PLAY_RETURN:'')+'#'+fragment;return a.return_to+'#'+fragment;}
function finish(a,fragment,state,redeem){const h=new Headers({...headers,Location:callbackLocation(a,fragment)});h.append('Set-Cookie',clearAttemptCookie(state));if(redeem)h.append('Set-Cookie',grantCookie(redeem,TTL/1000));return new Response(null,{status:302,headers:h});}
export async function googleCallback(env,req,url,ctx,notice,fetcher=fetch){
 if(!googleEnabled(env)||url.origin!==API)return failure(503);
 const state=url.searchParams.get('state')||'',browser=browserNonce(req,state);if(!browser||url.searchParams.getAll('state').length!==1)return failure();
 const now=Date.now(),db=env.DB,key=await attemptKey(state,browser);const a=await db.prepare('DELETE FROM google_attempts WHERE attempt_key=? RETURNING *').bind(key).first();
 if(!a||a.created>now||a.created<=now-OAUTH_ATTEMPT_MS)return failure();
 if(['notebooks-macos','notebooks-macos-link'].includes(a.platform)&&env.SOM_MAC_ACCOUNT_AUTH!=='1')return failure(503);
 let link=null;if(a.platform.endsWith('-link')){a.platform=a.platform.slice(0,-5);link=await db.prepare('DELETE FROM google_link_attempts WHERE attempt_key=? RETURNING uid,created').bind(key).first();if(!link||link.created<=now-OAUTH_ATTEMPT_MS||await deleting(env,link.uid))return finish(a,'login-error=expired',state);}
 const code=url.searchParams.get('code');if(url.searchParams.has('error')||!code||code.length>4096||url.searchParams.getAll('code').length!==1)return finish(a,'login-error=cancelled',state);
 try{
 const tokenReply=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:env.LEARN_GOOGLE_CLIENT_ID,client_secret:env.LEARN_GOOGLE_CLIENT_SECRET,redirect_uri:CALLBACK,grant_type:'authorization_code',code_verifier:a.pkce})});if(!tokenReply.ok)throw Error('Token exchange '+tokenReply.status+' '+String((await tokenReply.json().catch(()=>({}))).error||'').replace(/[^a-z_]/g,'').slice(0,60));
 const tokens=await tokenReply.json();const claims=await verifyGoogleID(tokens.id_token,{clientId:env.LEARN_GOOGLE_CLIENT_ID,nonce:a.oidc_nonce,fetcher});
 const scopes=typeof tokens.scope==='string'?tokens.scope.split(/\s+/).filter(Boolean):[];
 let grant=null,refresh=null;if(!a.platform.startsWith('notebooks-')&&scopes.includes(FILE)&&scopes.every(s=>ALLOWED.has(s))&&tokens.token_type?.toLowerCase()==='bearer'&&typeof tokens.access_token==='string'&&tokens.access_token.length<=4096&&Number.isFinite(tokens.expires_in)&&tokens.expires_in>0){
 try{const who=await fetcher('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'manual',headers:{Authorization:'Bearer '+tokens.access_token}});if(who.ok&&(await who.json()).sub===claims.sub)grant={accessToken:tokens.access_token,grantedScopes:scopes,googleSub:claims.sub,expiresAt:Date.now()+Math.min(tokens.expires_in,3600)*1000};}catch{/* Identity remains valid without Drive. */}
 if(grant&&typeof tokens.refresh_token==='string'&&tokens.refresh_token.length>0&&tokens.refresh_token.length<=2048)refresh=tokens.refresh_token;}
 const existing=await db.prepare('SELECT uid FROM google_identities WHERE sub=?').bind(claims.sub).first();
 if((existing&&await deleting(env,existing.uid))||(link&&existing&&existing.uid!==link.uid)||(link&&await db.prepare('SELECT 1 FROM google_identities WHERE uid=? AND sub!=?').bind(link.uid,claims.sub).first()))return finish(a,'login-error=expired',state);
 const name=typeof claims.name==='string'?claims.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120)||'Learner':'Learner';
 const avatar=typeof claims.picture==='string'&&/^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(claims.picture)?claims.picture.slice(0,2048):'';
 const oneTime=random(24),digest=await sha256Hex(oneTime),redeem=a.platform==='web'?random(32):null;
 const cipher=await encryptGrant(env,grant,digest+'|'+a.platform),time=Date.now();
 const result=await db.batch([
 db.prepare('INSERT OR IGNORE INTO google_identities(sub,uid) SELECT ?,COALESCE(?,'+nextUidSql+') WHERE ? IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=?))').bind(claims.sub,link?.uid??null,link?.uid??null,link?.uid??null,link?.uid??null),
 db.prepare('INSERT INTO users(id,login,avatar,created,seen) SELECT uid,?,?,?,? FROM google_identities WHERE sub=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=google_identities.uid) AND (? IS NULL OR uid=?) ON CONFLICT(id) DO UPDATE SET login=excluded.login,avatar=excluded.avatar,seen=excluded.seen').bind(name,avatar,time,time,claims.sub,link?.uid??null,link?.uid??null),
 db.prepare('INSERT INTO google_login_codes SELECT ?,uid,?,?,?,?,? FROM google_identities WHERE sub=? AND NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid=google_identities.uid) AND (? IS NULL OR uid=?)').bind(digest,a.platform,redeem?await sha256Hex(redeem):a.challenge,a.native_nonce,cipher,time,claims.sub,link?.uid??null,link?.uid??null)]);
 if(result[2]?.meta?.changes!==1)return finish(a,'login-error=expired',state);
 const uid=(await db.prepare('SELECT uid FROM google_identities WHERE sub=?').bind(claims.sub).first())?.uid;if(uid)await markUid(db,uid).run();
 if(uid&&refresh)await db.prepare('INSERT INTO google_drive_grants(uid,sub,refresh_cipher,created) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET sub=excluded.sub,refresh_cipher=excluded.refresh_cipher,created=excluded.created').bind(uid,claims.sub,await sealRefresh(env,refresh,uid,claims.sub),time).run();
 if(result[0]?.meta?.changes===1&&!link)notice(env,ctx,time,name,'google');
 return finish(a,'login='+oneTime,state,redeem);
 }catch(error){
  // Not a timeout: keep the reason in the Worker log and say so plainly.
  console.error('Google sign-in failed:',String(error?.message||error).slice(0,200));
  return finish(a,'login-error=google',state);
 }
}
// Short-lived drive.file access for the signed-in Google learner. The refresh
// token never leaves the Worker.
export async function driveToken(env,req,user,{json,err},fetcher=fetch){
 if(req.method!=='POST')return err(env,req,405,'Method not allowed.');
 if(!googleEnabled(env)||!user.googleSub)return err(env,req,404,'Google Drive is not connected to this account.');
 const row=await env.DB.prepare('SELECT sub,refresh_cipher FROM google_drive_grants WHERE uid=?').bind(user.id).first();
 if(!row||row.sub!==user.googleSub)return err(env,req,404,'Google Drive is not connected to this account.');
 const drop=()=>env.DB.prepare('DELETE FROM google_drive_grants WHERE uid=? AND refresh_cipher=?').bind(user.id,row.refresh_cipher).run();
 let refresh;try{refresh=await openRefresh(env,row.refresh_cipher,user.id,row.sub);}catch{await drop();return err(env,req,404,'Google Drive is not connected to this account.');}
 let reply,body;try{
  reply=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.LEARN_GOOGLE_CLIENT_ID,client_secret:env.LEARN_GOOGLE_CLIENT_SECRET,refresh_token:refresh,grant_type:'refresh_token'})});
  body=await reply.json();
 }catch{return err(env,req,502,'Google is unavailable. Try again.');}
 // Access removed in the Google account, or expired: forget it and sign in again.
 if(!reply.ok&&body?.error==='invalid_grant'){await drop();return err(env,req,404,'Google Drive access ended. Sign in with Google again.');}
 const scopes=typeof body?.scope==='string'?body.scope.split(/\s+/).filter(Boolean):[];
 if(!reply.ok||typeof body.access_token!=='string'||!body.access_token||body.access_token.length>4096||!Number.isFinite(body.expires_in)||body.expires_in<=0)return err(env,req,502,'Google is unavailable. Try again.');
 if(!scopes.includes(FILE)||!scopes.every(s=>ALLOWED.has(s))){await drop();return err(env,req,404,'Google Drive is not connected to this account.');}
 return json(env,req,{accessToken:body.access_token,grantedScopes:scopes,expiresIn:Math.min(body.expires_in,3600),googleSub:user.googleSub});
}
export async function redeemGoogle(env,req,helpers,platform,input=null){
 const {json,err,randomToken}=helpers;if(!googleEnabled(env)||platform==='notebooks-macos'&&env.SOM_MAC_ACCOUNT_AUTH!=='1')return err(env,req,503,'Google sign-in unavailable.');
 if(req.method!=='POST'||new URL(req.url).origin!==API||!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||'')|| (platform==='web'?!webOrigin(req):req.headers.has('Origin')||req.headers.has('Cookie')||req.headers.has('Authorization')))return err(env,req,403,'Invalid sign-in request.');
 if(!input){const reader=req.body?.getReader();if(!reader)return err(env,req,400,'Missing proof.');let bytes=[];try{while(true){const {value,done}=await reader.read();if(done)break;if(bytes.length+value.byteLength>4096){await reader.cancel();return err(env,req,400,'Invalid proof.');}bytes.push(...value);}input=JSON.parse(decoder.decode(new Uint8Array(bytes)));}catch{return err(env,req,400,'Invalid proof.');}}
 const native=platform!=='web';if(!input||!CODE.test(input.code||'')||(native&&(!PROOF.test(input.verifier||'')||!PROOF.test(input.nonce||'')||Object.keys(input).sort().join(',')!=='code,nonce,verifier')))return err(env,req,400,'Invalid proof.');
 const redemption=native?null:redeemCookie(req);if(!native&&!redemption)return err(env,req,401,'Missing browser sign-in proof.');
 const challenge=native?await iosS256(input.verifier):await sha256Hex(redemption),source=await sha256Hex(input.code),now=Date.now(),token=randomToken(32),digest=await sha256Hex(token),expiry=now+AGE*1000;
 const where='code_hash=? AND platform=? AND challenge=? AND native_nonce=? AND created>? AND created<=?',proof=[source,platform,challenge,native?input.nonce:'',now-TTL,now],db=env.DB;
 const row=await db.prepare('SELECT grant_cipher FROM google_login_codes WHERE '+where).bind(...proof).first();if(!row)return err(env,req,401,'Invalid or expired sign-in proof.');
 const bearer=platform==='android'||platform.startsWith('notebooks-');const table=bearer?'sessions':'web_sessions';
 const insert=bearer?'INSERT INTO sessions(token_hash,uid,created,expires) SELECT ?,uid,?,? FROM google_login_codes WHERE ':'INSERT INTO web_sessions(token_hash,uid,expires) SELECT ?,uid,? FROM google_login_codes WHERE ';
 const writes=[db.prepare(insert+where).bind(...(bearer?[digest,now,expiry]:[digest,expiry]),...proof),db.prepare('DELETE FROM google_login_codes WHERE '+where+' AND EXISTS (SELECT 1 FROM '+table+' WHERE token_hash=?)').bind(...proof,digest),db.prepare('DELETE FROM google_login_codes WHERE created<=?').bind(now-TTL),db.prepare('DELETE FROM '+table+' WHERE expires<=?').bind(now)];
 const old=platform==='web'?cookieToken(req):null;if(old)writes.push(db.prepare('DELETE FROM web_sessions WHERE token_hash=? AND EXISTS (SELECT 1 FROM web_sessions WHERE token_hash=?)').bind(await sha256Hex(old),digest));
 await db.batch(writes);const user=accountUser(await db.prepare(identitySelect+' FROM '+table+' s'+identityJoin+'WHERE s.token_hash=? AND s.expires>?').bind(digest,now).first());if(!user)return err(env,req,401,'Invalid or expired sign-in proof.');
 let driveGrant=null;try{driveGrant=await decryptGrant(env,row.grant_cipher,source+'|'+platform);}catch{}if(driveGrant?.googleSub!==user.googleSub)driveGrant=null;
 const identity=platform.startsWith('notebooks-')?{...user,...await canonicalAccount(env,user)}:user;const response=json(env,req,{...(bearer?{token}:{enabled:true}),user:identity,...(driveGrant?{driveGrant}:{})});if(!bearer)response.headers.append('Set-Cookie',cookie(token,AGE));if(platform==='web')response.headers.append('Set-Cookie',grantCookie('',0));response.headers.set('Referrer-Policy','no-referrer');return response;
}
