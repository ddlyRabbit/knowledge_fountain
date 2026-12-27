import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/index.js';
import {processAccountDeletions,canonicalAccount} from '../src/account-core.js';
import {revokeAppleTokens} from '../src/apple-auth.js';
import {sha256Hex} from '../src/s3.js';
const db=new DatabaseSync(':memory:');
const DB={prepare(sql){const q=(a)=>({bind:(...b)=>q(b),first:async()=>db.prepare(sql).get(...a)??null,all:async()=>({results:db.prepare(sql).all(...a)}),run:async()=>({meta:db.prepare(sql).run(...a)}),runSync:()=>db.prepare(sql).run(...a)});return q([]);},async batch(q){db.exec('BEGIN');try{const out=q.map(x=>({meta:x.runSync()}));db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
const enc=x=>Buffer.from(x).toString('base64url');
const rsa=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const ec=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const pkcs8=Buffer.from(await crypto.subtle.exportKey('pkcs8',ec.privateKey)).toString('base64');
const env={DB,SOM_ACCOUNT_DELETION:'1',SOM_APPLE_AUTH:'1',SOM_APPLE_TEAM_ID:'ABCD123456',SOM_APPLE_KEY_ID:'ABCD123457',SOM_APPLE_PRIVATE_KEY:'-----BEGIN PRIVATE KEY-----\n'+pkcs8+'\n-----END PRIVATE KEY-----',SOM_APPLE_REVOKE_KEY:enc(crypto.getRandomValues(new Uint8Array(32))),LEARN_GOOGLE_AUTH:'1',LEARN_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',LEARN_GOOGLE_CLIENT_SECRET:'fixture',LEARN_WEB_COOKIE:'1',LEARN_IOS_AUTH:'1'};
const jwk={...await crypto.subtle.exportKey('jwk',rsa.publicKey),kid:'fixture',alg:'RS256',use:'sig'};
const call=(path,method='GET',data=null,token=null,origin=null)=>worker.fetch(new Request('https://api.societyofmind.co'+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{})},body:data?JSON.stringify(data):undefined}),env,{waitUntil(){}});
let nonce,sub='fixture.apple.1',revoked=0,exchanges=0;
async function jwt(aud='co.societyofmind.notebooks',override={}){const h=enc(JSON.stringify({alg:'RS256',kid:'fixture'})),p=enc(JSON.stringify({iss:'https://appleid.apple.com',aud,sub,nonce,exp:Math.floor(Date.now()/1000)+300,iat:Math.floor(Date.now()/1000),...override}));return h+'.'+p+'.'+enc(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',rsa.privateKey,Buffer.from(h+'.'+p)));}
globalThis.fetch=async(url,options)=>{
 if(url==='https://appleid.apple.com/auth/keys')return Response.json({keys:[jwk]});
 if(url==='https://appleid.apple.com/auth/token'){assert.equal(options.redirect,'manual');exchanges++;return Response.json({id_token:await jwt(options.body.get('client_id')),refresh_token:'fixture-refresh-secret'});}
 if(url==='https://appleid.apple.com/auth/revoke'){assert.equal(options.body.get('token'),'fixture-refresh-secret');revoked++;return new Response('',{status:200});}
 throw Error('unexpected fixture fetch '+url);
};
assert.equal((await(await call('/auth-config')).json()).appleEnabled,true);
const challenge=async(purpose='sign-in',token=null,platform='notebooks-ios')=>{const r=await call('/account/apple/challenge','POST',{platform,purpose},token);assert.equal(r.status,200);const x=await r.json();nonce=x.nonce;return x.challenge;};
const complete=async(challenge,token=null,override={})=>call('/account/apple/complete','POST',{platform:'notebooks-ios',challenge,authorizationCode:'fixture-code',identityToken:await jwt('co.societyofmind.notebooks',override)},token);
const c=await challenge();const wrong=await complete(c,null,{nonce:'bad'});assert.equal(wrong.status,401);assert.equal(exchanges,0);
const cc=await challenge(),r=await complete(cc);assert.equal(r.status,200);const result=await r.json(),u=result.user,token=result.token;assert.match(u.canonicalId,/^[a-f0-9-]{36}$/);assert.equal(u.provider,'apple');assert.equal((await complete(cc)).status,401);
assert.equal((await (await call('/account/me','GET',null,token)).json()).user.canonicalId,u.canonicalId);
// Separate Apple audience, same account only when provider verifies same subject.
const macPlatform='notebooks-macos',macAud='co.societyofmind.notebooks.mac';
assert.equal((await call('/account/apple/challenge','POST',{platform:macPlatform,purpose:'sign-in'})).status,503);
env.SOM_MAC_ACCOUNT_AUTH='1';
const macComplete=async(c,aud)=>call('/account/apple/complete','POST',{platform:macPlatform,challenge:c,authorizationCode:'fixture-code',identityToken:await jwt(aud)});
const badMac=await challenge('sign-in',null,macPlatform),before=exchanges;
assert.equal((await macComplete(badMac,'co.societyofmind.notebooks')).status,401);assert.equal(exchanges,before);
const mac=await challenge('sign-in',null,macPlatform),macRes=await macComplete(mac,macAud);assert.equal(macRes.status,200);
const macUser=await macRes.json();assert.equal(macUser.user.canonicalId,u.canonicalId);assert(macUser.token);
assert.equal((await macComplete(mac,macAud)).status,401);
const disabledMac=await challenge('sign-in',null,macPlatform);delete env.SOM_MAC_ACCOUNT_AUTH;
assert.equal((await macComplete(disabledMac,macAud)).status,503);

assert(!JSON.stringify(db.prepare('SELECT * FROM apple_tokens').all()).includes('fixture-refresh-secret'));
sub='fixture.apple.2';const other=await(await complete(await challenge())).json();assert.notEqual(other.user.id,u.id);
sub='fixture.apple.1';const linked=await challenge('link',other.token);assert.equal((await complete(linked,other.token)).status,409);
assert.equal((await call('/account/delete','POST',{confirm:'no'},token)).status,400);
assert.equal((await call('/account/delete','POST',{confirm:'DELETE MY ACCOUNT'},token,'https://evil.invalid')).status,403);
db.exec('CREATE TABLE membership_inflight(account_id TEXT);CREATE TABLE membership_rate(account_id TEXT);CREATE TABLE membership_purchases(account_id TEXT);');
for(const t of ['membership_inflight','membership_rate','membership_purchases'])db.prepare('INSERT INTO '+t+' VALUES(?)').run(u.canonicalId);
db.exec('CREATE TABLE ink(uid INTEGER, mark TEXT)');
db.prepare('INSERT INTO ink VALUES(?,?)').run(u.id,'mine');db.prepare('INSERT INTO ink VALUES(?,?)').run(other.user.id,'other');
db.prepare('INSERT INTO books VALUES(?,?,?,?,?)').run(u.id,'fixture',500,'My PDF',1);
db.prepare('INSERT INTO books VALUES(?,?,?,?,?)').run(other.user.id,'fixture',500,'Other PDF',1);
db.prepare('INSERT INTO book_objects VALUES(?,?,?,?)').run(u.id,'fixture','users/'+u.id+'/fixture.pdf',1);
db.prepare('INSERT INTO book_objects VALUES(?,?,?,?)').run(other.user.id,'fixture','users/'+other.user.id+'/fixture.pdf',1);
// Every table keyed by account, including ones added later, must end up empty for a deleted account.
const owned=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>t.name).filter(t=>!['account_deletions','books','book_objects','book_uploads','users'].includes(t)&&db.prepare('PRAGMA table_info('+t+')').all().some(c=>c.name==='uid'));
for(const t of owned){const cols=db.prepare('PRAGMA table_info('+t+')').all();
 db.prepare('INSERT OR IGNORE INTO '+t+'('+cols.map(c=>c.name).join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...cols.map(c=>c.name==='uid'?u.id:/INT/i.test(c.type)?1:'seed-'+t));}
for(const t of ['google_drive_grants','course_state','quiz_attempts','notebook_copies'])assert(owned.includes(t)&&db.prepare('SELECT COUNT(*) n FROM '+t+' WHERE uid=?').get(u.id).n>0,t+' seeded');
const deletion=await call('/account/delete','POST',{confirm:'DELETE MY ACCOUNT'},token);assert.equal(deletion.status,202);const receipt=await deletion.json();assert.match(receipt.ticket,/^[A-Za-z0-9_-]{43}$/);assert.equal((await call('/account/me','GET',null,token)).status,401);assert.equal((await (await call('/account/deletion/status','POST',{ticket:receipt.ticket})).json()).status,'queued');
assert.equal((await complete(await challenge())).status,409);
await processAccountDeletions(env,{revokeApple:revokeAppleTokens,now:Date.now()+16*60000});
assert.equal((await (await call('/account/deletion/status','POST',{ticket:receipt.ticket})).json()).status,'queued');
assert.deepEqual(db.prepare('SELECT object_key FROM book_cleanup').all().map(x=>x.object_key),['users/'+u.id+'/fixture.pdf']);
assert.equal(db.prepare('SELECT COUNT(*) n FROM books WHERE uid=?').get(other.user.id).n,1);
assert.equal(db.prepare('SELECT COUNT(*) n FROM ink WHERE uid=?').get(u.id).n,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM ink WHERE uid=?').get(other.user.id).n,1);
db.prepare('DELETE FROM book_cleanup WHERE object_key=?').run('users/'+u.id+'/fixture.pdf'); // durable outbox confirmed by existing storage worker
await processAccountDeletions(env,{revokeApple:revokeAppleTokens,now:Date.now()+32*60000});
assert.equal((await (await call('/account/deletion/status','POST',{ticket:receipt.ticket})).json()).status,'completed');assert.equal(revoked,2); // both verified native app grants
assert(!db.prepare('SELECT * FROM users WHERE id=?').get(u.id));
for(const t of [...owned,'books','book_objects','book_uploads'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+t+' WHERE uid=?').get(u.id).n,0,t+' keeps nothing after deletion');
assert(db.prepare('SELECT * FROM users WHERE id=?').get(other.user.id));assert.equal(db.prepare('SELECT COUNT(*) n FROM membership_inflight').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM membership_purchases').get().n,1);
const again=await(await complete(await challenge())).json();assert.notEqual(again.user.id,u.id);assert.notEqual(again.user.canonicalId,u.canonicalId);
console.log('PASS account Apple JWT, single-use challenge, encrypted refresh, explicit link conflict, cross-origin refusal, deletion receipt and isolated idempotent cleanup, billing record retention, new identity after deletion.');

// Apple Services-ID web and Android proof, using the same signed provider
// subject as native. Neither platform can redeem another platform's proof.
env.SOM_APPLE_WEB_CLIENT_ID='co.societyofmind.account.web';
const make=(path,method='GET',headers={},body)=>worker.fetch(new Request('https://api.societyofmind.co'+path,{method,headers,body}),env,{waitUntil(){}});
const cookieValue=(resp,name)=>resp.headers.getSetCookie().find(s=>s.startsWith(name+'='))?.split(';')[0];
async function webStart(path){const r=await make(path);assert.equal(r.status,302);const u=new URL(r.headers.get('location'));nonce=u.searchParams.get('nonce');return {u,cookie:cookieValue(r,'__Host-som-apple-attempt'),state:u.searchParams.get('state')};}
async function webCallback(a,cookie=a.cookie){return make('/apple/callback','POST',{'Content-Type':'application/x-www-form-urlencoded',...(cookie?{Cookie:cookie}:{})},new URLSearchParams({state:a.state,code:'fixture-web-code',id_token:await jwt(env.SOM_APPLE_WEB_CLIENT_ID)}));}
const w=await webStart('/apple-login?return='+encodeURIComponent('https://learn.societyofmind.co/account/delete/'));
assert.equal((await webCallback(w,'')).status,400);
const cb=await webCallback(w);assert.equal(cb.status,303);const code=new URL(cb.headers.get('location')).hash.split('=')[1],redeem=cookieValue(cb,'__Host-som-apple-redeem');
assert.equal((await webCallback(w)).status,400);
const wr=await make('/apple-web-session','POST',{'Content-Type':'application/json',Origin:'https://learn.societyofmind.co',Cookie:redeem},JSON.stringify({code}));assert.equal(wr.status,200);
assert.equal((await wr.json()).user.canonicalId,again.user.canonicalId);
assert.equal((await make('/apple-web-session','POST',{'Content-Type':'application/json',Origin:'https://learn.societyofmind.co',Cookie:redeem},JSON.stringify({code}))).status,401);
const verifier='A'.repeat(43),nativeNonce='B'.repeat(43),pkce=enc(await crypto.subtle.digest('SHA-256',Buffer.from(verifier)));
const android=await webStart('/notebooks-apple-login?state='+nativeNonce+'&challenge='+pkce),ac=await webCallback(android);
const returned=new URL(ac.headers.get('location'));assert.equal(returned.protocol,'co.societyofmind.notebooks:');assert.equal(returned.hostname,'account');
const proof={code:returned.pathname.split('/').at(-1),nonce:nativeNonce,verifier};
assert.equal((await make('/learn-apple-session','POST',{'Content-Type':'application/json'},JSON.stringify(proof))).status,401);
assert.equal((await make('/notebooks-apple-session','POST',{'Content-Type':'application/json'},JSON.stringify({...proof,verifier:'C'.repeat(43)}))).status,401);
const native=await make('/notebooks-apple-session','POST',{'Content-Type':'application/json'},JSON.stringify(proof));assert.equal(native.status,200);assert.equal((await native.json()).user.canonicalId,again.user.canonicalId);
console.log('PASS Apple Services-ID web browser state/replay/cookie redemption, exact deletion return, native PKCE and cross-platform isolation.');

// A verified Apple revocation clears that linked identity's active sessions,
// not the user's shared account or unrelated Google account. Old events
// cannot clear sessions from a more recent consent.
const nativeToken=(await (async()=>{const a=await webStart('/notebooks-apple-login?state='+nativeNonce+'&challenge='+pkce),c=await webCallback(a),v={code:new URL(c.headers.get('location')).pathname.split('/').at(-1),nonce:nativeNonce,verifier};return (await make('/notebooks-apple-session','POST',{'Content-Type':'application/json'},JSON.stringify(v))).json();})()).token;
const eventTime=Math.floor(Date.now()/1000);
const notify=async(aud=env.SOM_APPLE_WEB_CLIENT_ID,jti='fixture-event-1',time=eventTime)=>make('/account/apple/notification','POST',{'Content-Type':'application/json'},JSON.stringify({payload:await jwt(aud,{jti,events:{type:'consent-revoked',sub,event_time:time}})}));
assert.equal((await notify('evil.app')).status,401);
assert.equal((await notify()).status,200);
assert.equal((await call('/account/me','GET',null,nativeToken)).status,401);
assert.equal((await call('/account/me','GET',null,other.token)).status,200);
assert(db.prepare('SELECT 1 FROM users WHERE id=?').get(again.user.id));
const googleSession='G'.repeat(43);db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await sha256Hex(googleSession),again.user.id,Date.now(),Date.now()+60000);
assert.equal((await notify()).status,200);
assert.equal((await notify(env.SOM_APPLE_WEB_CLIENT_ID,'fixture-event-duplicate')).status,200);
assert.equal((await call('/account/me','GET',null,googleSession)).status,200);
console.log('PASS verified Apple account notification audience, revoke/retain shared data, replay monotonicity and independent accounts.');

// Explicit link proof binds the Apple provider to an existing verified Google
// account on Android/web; another account's Apple subject cannot be attached.
const freshUid=2000000000000000,freshToken='H'.repeat(43);
db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(freshUid,'fixture Google learner','',1,1);
db.prepare('INSERT INTO google_identities VALUES(?,?)').run('fixture-google-identity',freshUid);
db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await sha256Hex(freshToken),freshUid,Date.now(),Date.now()+60000);
const canonical=(await (await call('/account/me','GET',null,freshToken)).json()).user.canonicalId;
const linkEndpoint='/account/link/apple';
assert.equal((await call(linkEndpoint,'POST',{confirm:'LINK GOOGLE'},freshToken)).status,400);
const conflictProof=(await(await call(linkEndpoint,'POST',{confirm:'LINK APPLE'},freshToken)).json()).code;
sub='fixture.apple.2';const conflict=await webStart('/notebooks-apple-login?state='+nativeNonce+'&challenge='+pkce+'&link='+conflictProof);
const conflictResult=await webCallback(conflict);assert.match(conflictResult.headers.get('location'),/cancelled$/);
assert.equal((await make('/notebooks-apple-login?state='+nativeNonce+'&challenge='+pkce+'&link='+conflictProof)).status,400);
const linkCode=(await(await call(linkEndpoint,'POST',{confirm:'LINK APPLE'},freshToken)).json()).code;
sub='fixture.apple.link';const attempt=await webStart('/notebooks-apple-login?state='+nativeNonce+'&challenge='+pkce+'&link='+linkCode),completed=await webCallback(attempt);
const linkRedemption=await make('/notebooks-apple-session','POST',{'Content-Type':'application/json'},JSON.stringify({code:new URL(completed.headers.get('location')).pathname.split('/').at(-1),nonce:nativeNonce,verifier}));
assert.equal(linkRedemption.status,200);const linkedUser=(await linkRedemption.json()).user;
assert.equal(linkedUser.id,freshUid);assert.equal(linkedUser.canonicalId,canonical);assert(linkedUser.appleLinked);assert.equal(linkedUser.provider,'google');
console.log('PASS explicit Apple web/Android linking into verified Google UID, replay and cross-account identity conflict rejected.');
