// Test-only synthetic Worker D1 and mock GitHub. Actual old signed Android
// client URI/fragment/exchange contract; no production OAuth or account.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]||'.');
const {default:worker}=await import(pathToFileURL(path.join(root,'worker/src/index.js')));
const {sha256Hex}=await import(pathToFileURL(path.join(root,'worker/src/s3.js')));
const sqlite=new DatabaseSync(':memory:');
const DB={prepare(sql){const b=args=>({bind:(...n)=>b(n),first:async()=>sqlite.prepare(sql).get(...args)??null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:{changes:sqlite.prepare(sql).run(...args).changes}}),runSync:()=>({meta:{changes:sqlite.prepare(sql).run(...args).changes}})});return b([]);},async batch(ss){sqlite.exec('BEGIN');try{const out=ss.map(s=>s.runSync());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const origin='https://learn.societyofmind.co',api='https://api.societyofmind.co',github='https://provider.example.test';
const env={DB,LEARN_GOOGLE_AUTH:'1',LEARN_WEB_COOKIE:'1',LEARN_IOS_AUTH:'1',LEARN_ANDROID_LEGACY_COMPAT:'1',LEARN_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',LEARN_GOOGLE_CLIENT_SECRET:'fixture-secret',GITHUB_CLIENT_ID:'fixture-github-id',GITHUB_CLIENT_SECRET:'fixture-github-secret',GITHUB_BASE:github,GITHUB_API:github};
const nonce='0123456789abcdef'.repeat(2),target=origin+'/c++/android-return.html?state='+nonce;
const codeHash=async code=>await sha256Hex(code),nativeBody=(code)=>({code,nonce:'A'.repeat(43),verifier:'B'.repeat(43)});
let ghId=18,ghLogin='fixture-old-android',upstream=0,clock=Date.now();
const realNow=Date.now,realFetch=globalThis.fetch;
Date.now=()=>clock;
globalThis.fetch=async(url,options)=>{
 assert(String(url).startsWith(github+'/'),'Only synthetic GitHub provider requests allowed');upstream++;
 if(url===github+'/login/oauth/access_token'){assert.equal(options.method,'POST');assert.equal(JSON.parse(options.body).redirect_uri,api+'/callback');return Response.json({access_token:'synthetic-only'});}
 assert.equal(url,github+'/user');assert.equal(options.headers.Authorization,'Bearer synthetic-only');return Response.json({id:ghId,login:ghLogin,avatar_url:''});
};
const req=(p,method='GET',{cookie,originHeader,body,token,flags=env}={})=>worker.fetch(new Request(api+p,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(originHeader?{Origin:originHeader}:{}),...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined}),flags,{waitUntil(){}});
const start=ret=>req('/login?'+new URLSearchParams({return:ret}));
const finish=(state,cookie,flags=env)=>req('/callback?'+new URLSearchParams({state,code:'fixture'}),'GET',{cookie,flags});
const redeem=(code,originHeader=origin,flags=env)=>req('/session','POST',{body:{code},originHeader,flags});
const tableCount=table=>sqlite.prepare('SELECT COUNT(*) n FROM '+table).get().n;
function parseAttempt(r){assert.equal(r.status,302);const u=new URL(r.headers.get('Location'));assert.equal(u.origin,github);assert.equal(u.searchParams.get('redirect_uri'),api+'/callback');const state=u.searchParams.get('state'),cookie=r.headers.getSetCookie().find(x=>x.startsWith('__Host-learn-oauth-')).split(';')[0];assert.match(state,/^[A-Za-z0-9_-]{32}$/);return {state,cookie};}
async function validFinish(a){const r=await finish(a.state,a.cookie);assert.equal(r.status,302);const u=new URL(r.headers.get('Location'));assert.equal(u.href.split('#')[0],target);assert.match(u.hash,/^#login=[A-Za-z0-9_-]{32}$/);assert.match(r.headers.get('Cache-Control'),/no-store/);return u.hash.slice(7);}
try{
 const cfg=await(await req('/auth-config')).json();assert.equal(cfg.authProvider,'google');assert.equal(cfg.enabled,true);
 const web=await start(origin+'/c++/');assert.equal(new URL(web.headers.get('Location')).origin,'https://accounts.google.com');
 for(const bad of [target+'&extra=x',target+'&state='+nonce,target.replace(nonce,'ABC'),target.replace(nonce,'a'.repeat(31)),target.replace('learn.societyofmind.co','evil.invalid'),target+'#x']){
  const r=await start(bad);assert(r.status!==302||new URL(r.headers.get('Location')).origin!==github,bad);
 }
 const dup=await req('/login?'+new URLSearchParams([['return',target],['return',target]]));assert.notEqual(dup.status,302);
 // Exact old route under Google-primary mode. Wrong/missing cookie must not
 // contact provider or consume the legitimate browser attempt.
 const first=parseAttempt(await start(target));assert.notEqual((await finish(first.state,'')).status,302);assert.notEqual((await finish(first.state,'__Host-learn-oauth-'+first.state+'=A'.repeat(32))).status,302);assert.equal(upstream,0);
 const code=await validFinish(first);assert.equal(upstream,2);assert.equal(tableCount('legacy_android_login_codes'),1);assert.equal(tableCount('login_codes'),0);const row=sqlite.prepare('SELECT * FROM legacy_android_login_codes').get();assert.equal(row.code_hash,await codeHash(code));assert(!JSON.stringify(row).includes(code));
 assert.notEqual((await finish(first.state,first.cookie)).status,302);assert.equal(upstream,2);
 // Cross-origin, malformed inputs, web and new native proof endpoints never
 // consume the valid old code or produce a bearer token.
 assert.equal((await redeem(code,'https://evil.invalid')).status,403);
 assert.notEqual((await req('/session','POST',{originHeader:origin,body:{code,extra:true}})).status,200);
 for(const p of ['/web-session','/android-session','/ios-web-session','/notebooks-android-session']){
  const r=await req(p,'POST',{originHeader:origin,body:p==='/web-session'?{code}:nativeBody(code)});assert.notEqual(r.status,200,p);
 }
 assert.equal(tableCount('legacy_android_login_codes'),1);
 const races=await Promise.all(Array.from({length:10},()=>redeem(code)));assert.equal(races.filter(r=>r.status===200).length,1);const winner=await races.find(r=>r.ok).json();assert(winner.token);assert.equal(winner.user.id,18);assert.equal(winner.user.login,ghLogin);assert.equal(tableCount('legacy_android_login_codes'),0);
 const me=await req('/me','GET',{token:winner.token});assert.equal(me.status,200);assert.equal((await me.json()).user.id,18);
 // Previously minted ordinary legacy browser codes cannot be redeemed as the
 // new old-Android-only code; preserve old user state and existing session.
 const ordinary='X'.repeat(32);sqlite.prepare('INSERT INTO login_codes VALUES(?,?,?)').run(await codeHash(ordinary),18,clock);assert.equal((await redeem(ordinary)).status,404);assert.equal(tableCount('login_codes'),1);
 ghId=19;ghLogin='fixture-second';const other=await validFinish(parseAttempt(await start(target)));const otherResult=await(await redeem(other,undefined)).json();assert.equal(otherResult.user.id,19);assert.notEqual(otherResult.token,winner.token);
 assert.equal((await(await req('/me','GET',{token:winner.token})).json()).user.id,18);
 // Expiry and explicit off switch are fail closed. Disable before callback
 // and before redeem; no upstream request on disabled route.
 const exp=await validFinish(parseAttempt(await start(target)));clock+=121000;assert.equal((await redeem(exp)).status,400);
 const off={...env,LEARN_ANDROID_LEGACY_COMPAT:'0'};const pending=parseAttempt(await start(target)),beforeOff=upstream;
 assert.equal((await req('/login?'+new URLSearchParams({return:target}),'GET',{flags:off})).status,503);
 assert.equal((await finish(pending.state,pending.cookie,off)).status,404);assert.equal(upstream,beforeOff);
 assert.equal((await redeem(other,origin,off)).status,404);
 const missing={...env,GITHUB_CLIENT_SECRET:''};assert.equal((await req('/login?'+new URLSearchParams({return:target}),'GET',{flags:missing})).status,503);
 console.log('PASS actual Worker Google-primary plus exact legacy Android GitHub route: nonce/return, cookie/state, hashed dedicated code, one-time race, origin and cross-channel denial, two-account /me, expiry and explicit disabled/missing config; no real OAuth');
}finally{Date.now=realNow;globalThis.fetch=realFetch;}
