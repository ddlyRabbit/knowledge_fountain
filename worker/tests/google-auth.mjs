import fs from 'node:fs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/index.js';
import {iosS256} from '../src/ios-auth.js';
import {verifyGoogleID} from '../src/google-auth.js';
const sqlite=new DatabaseSync(':memory:');
const DB={prepare(sql){const b=args=>({bind:(...n)=>b(n),first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args),runSync:()=>sqlite.prepare(sql).run(...args)});return b([]);},async batch(ss){sqlite.exec('BEGIN');try{const r=ss.map(s=>{const x=s.runSync();return {meta:{changes:x.changes}}});sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const env={DB,LEARN_GOOGLE_AUTH:'1',LEARN_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',LEARN_GOOGLE_CLIENT_SECRET:'fixture-secret',LEARN_WEB_COOKIE:'1',LEARN_IOS_AUTH:'1'};
const base='https://api.societyofmind.co',origin='https://learn.societyofmind.co',scope='https://www.googleapis.com/auth/drive.file';
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey={...(await crypto.subtle.exportKey('jwk',key.publicKey)),kid:'fixture',alg:'RS256',use:'sig'};
const b64=x=>Buffer.from(x).toString('base64url');
let subject='123456789012345678901',nonce,pkce,drive=true,wrongSub=false,wrongClaim={},issued=0;
async function jwt(claim){const h=b64(JSON.stringify({alg:'RS256',kid:'fixture'})),p=b64(JSON.stringify(claim));return h+'.'+p+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(h+'.'+p)));}
// Cloudflare Workers throw on redirect:'manual', which once broke every sign-in.
for(const f of fs.readdirSync(new URL('../src/',import.meta.url)))if(f.endsWith('.js'))assert.doesNotMatch(fs.readFileSync(new URL('../src/'+f,import.meta.url),'utf8'),/redirect\s*:\s*['"`]error/,f);
globalThis.fetch=async(url,options)=>{
 if(options?.redirect&&!['follow','manual'].includes(options.redirect))throw TypeError('Invalid redirect value');
 if(url==='https://oauth2.googleapis.com/token'){assert.equal(await iosS256(options.body.get('code_verifier')),pkce);assert.equal(options.body.get('redirect_uri'),base+'/google/callback');assert.equal(options.redirect,'manual');issued++;return Response.json({id_token:await jwt({iss:'https://accounts.google.com',aud:env.LEARN_GOOGLE_CLIENT_ID,sub:subject,nonce,exp:Math.floor(Date.now()/1000)+1000,iat:Math.floor(Date.now()/1000),name:'Fixture learner',email:'never-store@example.test',...wrongClaim}),scope:'openid profile email'+(drive?' '+scope:''),access_token:'fixture-secret-drive-token',refresh_token:'never-store-refresh',expires_in:3600,token_type:'Bearer'});}
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[publicKey]});
 if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({sub:wrongSub?'99999':subject});
 throw Error('unexpected fetch');
};
const call=(path,method='GET',opts={})=>worker.fetch(new Request(base+path,{method,headers:{...(opts.cookie?{Cookie:opts.cookie}:{}),...(opts.origin?{Origin:origin}:{}),...(opts.id?{'X-Learn-Account':String(opts.id)}:{}),...(opts.data?{'Content-Type':'application/json'}:{})},body:opts.data?JSON.stringify(opts.data):undefined}),env,{waitUntil(){}});
const cookie=(res,name)=>res.headers.getSetCookie().find(c=>c.startsWith(name)).split(';')[0];
async function start(path='/login?return='+encodeURIComponent(origin+'/')){const r=await call(path);assert.equal(r.status,302);const url=new URL(r.headers.get('Location'));assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('include_granted_scopes'),'false');assert(!url.searchParams.get('scope').split(' ').includes('email'));nonce=url.searchParams.get('nonce');pkce=url.searchParams.get('code_challenge');return {state:url.searchParams.get('state'),cookie:cookie(r,'__Host-learn-oauth-'),url};}
async function callback(a,browserCookie=a.cookie){return call('/google/callback?code=fixture&state='+a.state,'GET',{cookie:browserCookie});}
const exchange=(code,c)=>call('/web-session','POST',{origin:true,cookie:c,data:{code}});
const auth=await (await call('/auth-config')).json();assert.deepEqual(auth,{authProvider:'google',enabled:true,appleEnabled:false,appleWebEnabled:false,accountDeletion:false});
const a=await start();assert(a.url.searchParams.get('scope').includes(scope));assert.equal((await callback(a,'')).status,400);assert.equal(issued,0);
sqlite.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(42,'legacy','',1,1);
const callbackResponse=await callback(a);assert.equal(callbackResponse.status,302);const code=new URL(callbackResponse.headers.get('Location')).hash.split('=')[1];assert.match(code,/^[A-Za-z0-9_-]{32}$/);
const grantCookie=cookie(callbackResponse,'__Host-learn-google-code=');const row=sqlite.prepare('SELECT * FROM google_login_codes').get();assert(!JSON.stringify(row).includes('fixture-secret-drive-token'));assert(!JSON.stringify(row).includes('never-store-refresh'));assert.equal((await exchange(code,'')).status,401);
const races=await Promise.all(Array.from({length:12},()=>exchange(code,grantCookie)));assert.equal(races.filter(r=>r.ok).length,1);
const winner=races.find(r=>r.ok), sessionCookie=cookie(winner,'__Host-learn-session='),result=await winner.json();assert.equal(result.user.googleSub,subject);assert.equal(result.user.provider,'google');assert(result.user.id>=1e15);assert.equal(result.driveGrant.accessToken,'fixture-secret-drive-token');assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM google_login_codes').get().n,0);
const probe=await (await call('/web-session','GET',{origin:true,cookie:sessionCookie})).json();assert.equal(probe.user.id,result.user.id);assert(!probe.driveGrant);assert.equal((await call('/callback?code=x')).status,404);assert.equal((await call('/session','POST',{data:{code}})).status,404);
// Same subject gets exact stable UID; Drive decline still creates identity session.
drive=false;const next=await start('/login?drive=0&return='+encodeURIComponent(origin+'/'));assert(!next.url.searchParams.get('scope').includes(scope));const nextCb=await callback(next);const second=await exchange(new URL(nextCb.headers.get('Location')).hash.split('=')[1],cookie(nextCb,'__Host-learn-google-code='));const secondResult=await second.json();assert.equal(secondResult.user.id,result.user.id);assert(!secondResult.driveGrant);
// Wrong scope/access token subject never grants Drive. Distinct Google subject gets new UID.
subject='223456789012345678901';drive=true;wrongSub=true;const other=await start(),otherCb=await callback(other);const otherResult=await (await exchange(new URL(otherCb.headers.get('Location')).hash.split('=')[1],cookie(otherCb,'__Host-learn-google-code='))).json();assert.notEqual(otherResult.user.id,result.user.id);assert(!otherResult.driveGrant);wrongSub=false;
// Native proof cannot cross platform or be redeemed without correct verifier.
const verifier='A'.repeat(43),nativeNonce='B'.repeat(43),challenge=await iosS256(verifier);
for(const platform of ['ios','android']){const n=await start('/'+platform+'-login?state='+nativeNonce+'&challenge='+challenge);const cb=await callback(n);const location=cb.headers.get('Location');const c=platform==='ios'?location.split('/').at(-1):new URL(location).hash.split('=')[1];assert.match(c,/^[A-Za-z0-9_-]{32}$/);const endpoint=platform==='ios'?'/ios-web-session':'/android-session';const otherEndpoint=platform==='ios'?'/android-session':'/ios-web-session';const data={code:c,nonce:nativeNonce,verifier};assert.equal((await call(otherEndpoint,'POST',{data})).status,401);assert.equal((await call(endpoint,'POST',{data:{...data,verifier:'C'.repeat(43)}})).status,401);const results=await Promise.all(Array.from({length:8},()=>call(endpoint,'POST',{data})));assert.equal(results.filter(r=>r.ok).length,1);const native=await results.find(r=>r.ok).json();assert.equal(native.user.googleSub,subject);assert.equal(native.driveGrant.accessToken,'fixture-secret-drive-token');assert.equal(Boolean(native.token),platform==='android');}
// The Google Play app and the direct APK each get their own sign-in back.
for(const [extra,app] of [['',null],['&app=play','play']]){
 const n=await start('/android-login?state='+nativeNonce+'&challenge='+challenge+extra),location=new URL((await callback(n)).headers.get('Location'));
 assert.equal(location.pathname,'/c++/android-return.html');assert.equal(location.searchParams.get('app'),app);assert.equal(location.searchParams.get('state'),nativeNonce);
 assert.equal((await call('/android-session','POST',{data:{code:location.hash.split('=')[1],nonce:nativeNonce,verifier}})).status,200);
}
for(const bad of ['/android-login','/ios-login'].flatMap(p=>[p+'?app=other',...(p==='/ios-login'?[p+'?app=play']:[p+'?app=play&app=play'])]))assert.notEqual((await call(bad+'&state='+nativeNonce+'&challenge='+challenge)).status,302);
// Mac platform starts disabled, uses identity-only scope, exact scheme and one-time proof.
const macPath='/notebooks-macos-login?state='+nativeNonce+'&challenge='+challenge;
assert.equal((await call(macPath)).status,503);
assert.equal((await call('/notebooks-macos-session','POST',{data:{code:'A'.repeat(32),nonce:nativeNonce,verifier}})).status,503);
env.SOM_MAC_ACCOUNT_AUTH='1';
const ma=await start(macPath);assert(!ma.url.searchParams.get('scope').includes(scope));
const mc=await callback(ma);const ml=mc.headers.get('Location');
assert.match(ml,/^co\.societyofmind\.notebooks\.mac:\/\/account\/[A-Za-z0-9_-]{43}\/[A-Za-z0-9_-]{32}$/);
const md={code:ml.split('/').at(-1),nonce:nativeNonce,verifier};
assert.equal((await call('/notebooks-ios-session','POST',{data:md})).status,401);
assert.equal((await call('/notebooks-macos-session','POST',{data:{...md,verifier:'C'.repeat(43)}})).status,401);
const mres=await Promise.all(Array.from({length:6},()=>call('/notebooks-macos-session','POST',{data:md})));
assert.equal(mres.filter(r=>r.ok).length,1);
const mr=await mres.find(r=>r.ok).json();assert.equal(mr.user.id,otherResult.user.id);assert(mr.token&&mr.user.canonicalId&&!mr.driveGrant);
const ma2=await start(macPath);delete env.SOM_MAC_ACCOUNT_AUTH;const beforeMac=issued;assert.equal((await callback(ma2)).status,503);assert.equal(issued,beforeMac);
for(const claim of [{nonce:'wrong'},{aud:'wrong'},{iss:'https://evil.invalid'},{exp:1},{iat:9999999999}]){wrongClaim=claim;const bad=await start(),r=await callback(bad);assert.match(r.headers.get('Location'),/#login-error=google$/);}
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM google_identities').get().n,2);assert.equal(sqlite.prepare('SELECT login FROM users WHERE id=42').get().login,'legacy');assert(!JSON.stringify(sqlite.prepare('SELECT * FROM users').all()).includes('never-store'));

// ---- One sign-in covers Drive: encrypted refresh token, short-lived access ----
wrongClaim={};wrongSub=false;drive=true;subject='323456789012345678901';
const signIn=async(path)=>{const at=await start(path),cb=await callback(at),loc=new URL(cb.headers.get('Location'));if(!loc.hash.startsWith('#login='))return {hash:loc.hash};const r=await exchange(loc.hash.split('=')[1],cookie(cb,'__Host-learn-google-code='));return {at,user:(await r.json()).user,session:cookie(r,'__Host-learn-session=')};};
const one=await signIn();assert.equal(one.at.url.searchParams.get('access_type'),'offline');assert.match(one.at.url.searchParams.get('prompt'),/consent/);
const stored=sqlite.prepare('SELECT * FROM google_drive_grants WHERE uid=?').get(one.user.id);assert(stored&&!JSON.stringify(stored).includes('never-store-refresh'));
const identityFetch=globalThis.fetch;let refreshReply=()=>Response.json({access_token:'short-lived',expires_in:3599,scope:'openid '+scope,token_type:'Bearer'}),refreshes=0;
globalThis.fetch=async(url,options)=>{
 if(url==='https://oauth2.googleapis.com/token'&&options.body.get('grant_type')==='refresh_token'){refreshes++;assert.equal(options.body.get('refresh_token'),'never-store-refresh');return refreshReply();}
 if(url==='https://github.com/login/oauth/access_token')return Response.json({access_token:'gh'});
 if(url==='https://api.github.com/user')return Response.json({id:githubId,login:'octo'});
 return identityFetch(url,options);
};
let githubId=42;
const drivePost=(who,extra={})=>call('/drive/token','POST',{origin:true,cookie:who.session,id:who.user.id,...extra});
const got=await (await drivePost(one)).json();assert.equal(got.accessToken,'short-lived');assert.equal(got.googleSub,subject);assert(!JSON.stringify(got).includes('never-store'));
assert.equal((await call('/drive/token','POST',{origin:true,cookie:one.session})).status,401);
assert.equal((await call('/drive/token','POST',{cookie:one.session,id:one.user.id})).status,401);
assert.equal((await call('/drive/token','GET',{origin:true,cookie:one.session,id:one.user.id})).status,405);
// A row copied to another account cannot be opened there.
subject='423456789012345678901';drive=false;const two=await signIn('/login?drive=0&return='+encodeURIComponent(origin+'/'));
drive=true;assert.equal(two.at.url.searchParams.get('access_type'),'online');assert.equal((await drivePost(two)).status,404);
sqlite.prepare('INSERT INTO google_drive_grants VALUES(?,?,?,1)').run(two.user.id,subject,stored.refresh_cipher);const before2=refreshes;
assert.equal((await drivePost(two)).status,404);assert.equal(refreshes,before2);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM google_drive_grants WHERE uid=?').get(two.user.id).n,0);
// Temporary Google trouble keeps access; removal in the Google account forgets it.
refreshReply=()=>Response.json({error:'internal'},{status:500});assert.equal((await drivePost(one)).status,502);
refreshReply=()=>Response.json({access_token:'broad',expires_in:10,scope:'https://www.googleapis.com/auth/drive'});
const keep=sqlite.prepare('SELECT * FROM google_drive_grants WHERE uid=?').get(one.user.id);assert(keep);assert.equal((await drivePost(one)).status,404);
sqlite.prepare('INSERT OR REPLACE INTO google_drive_grants VALUES(?,?,?,?)').run(...Object.values(keep));
refreshReply=()=>Response.json({error:'invalid_grant'},{status:400});assert.equal((await drivePost(one)).status,404);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM google_drive_grants WHERE uid=?').get(one.user.id).n,0);
console.log('PASS Google OIDC signed JWT, issuer/audience/expiry/nonce, PKCE, browser state/cookie, encrypted one-time grants, 28 concurrent claims, decline, two-account isolation, native proof, legacy protected; one sign-in keeps encrypted Drive access.');
