// Isolated D1-like transactions and fake GitHub endpoint; no credentials or
// external requests. Exercises complete native proof flow + legacy isolation.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { iosS256 } from "../src/ios-auth.js";
import { sha256Hex } from "../src/s3.js";
const sqlite=new DatabaseSync(":memory:");
const DB={
  prepare(sql){
    const bound=args=>({bind:(...next)=>bound(next),first:async()=>sqlite.prepare(sql).get(...args)??null,
      run:async()=>sqlite.prepare(sql).run(...args),runSync:()=>sqlite.prepare(sql).run(...args)});
    return bound([]);
  },
  async batch(statements){
    sqlite.exec("BEGIN");
    try{const out=statements.map(s=>{const r=s.runSync();return{...r,meta:{changes:r.changes}}});sqlite.exec("COMMIT");return out;}
    catch(e){sqlite.exec("ROLLBACK");throw e;}
  }
};
const env={DB,LEARN_WEB_COOKIE:"1",LEARN_IOS_AUTH:"1",GITHUB_CLIENT_ID:"test-public-id",GITHUB_CLIENT_SECRET:"fixture-not-secret",
  GITHUB_BASE:"https://github.invalid",GITHUB_API:"https://api.github.invalid"};
const browser="https://learn.societyofmind.co";
globalThis.fetch=async(url,opts)=>{
  if(url==="https://github.invalid/login/oauth/access_token"){assert.equal(opts.method,"POST");return Response.json({access_token:"fixture-github-token"});}
  if(url==="https://api.github.invalid/user"){assert.equal(opts.headers.Authorization,"Bearer fixture-github-token");return Response.json({id:42,login:"fixture",avatar_url:""});}
  throw Error("Unexpected network fixture: "+url);
};
const req=(path,method="GET",opts={})=>{
  const headers=new Headers();
  if(opts.origin)headers.set("Origin",opts.origin);
  if(opts.cookie)headers.set("Cookie",opts.cookie);
  if(opts.id)headers.set("X-Learn-Account",opts.id);
  if(opts.authorization)headers.set("Authorization",opts.authorization);
  if(opts.data!==undefined)headers.set("Content-Type","application/json");
  return worker.fetch(new Request("https://api.societyofmind.co"+path,{method,headers,body:opts.data===undefined?undefined:JSON.stringify(opts.data)}),opts.env||env,{waitUntil(){}});
};
const verifier="A".repeat(43), nonce="N".repeat(43), challenge=await iosS256(verifier);
const loginPath="/ios-login?challenge="+challenge+"&state="+nonce;
const count=table=>sqlite.prepare("SELECT COUNT(*) AS n FROM "+table).get().n;
async function start(path=loginPath){
  const response=await req(path);assert.equal(response.status,302);
  const url=new URL(response.headers.get("Location"));assert.equal(url.origin,"https://github.invalid");
  const cookie=response.headers.get("Set-Cookie").split(";")[0],state=url.searchParams.get("state");
  assert.match(cookie,/^__Host-learn-oauth-[A-Za-z0-9_-]{32}=[A-Za-z0-9_-]{32}$/);
  return {cookie,state};
}
async function complete(attempt,withCode=true){
  return req("/callback?state="+attempt.state+(withCode?"&code=fixture-code":""),"GET",{cookie:attempt.cookie});
}
async function issue(){
  const attempt=await start();const result=await complete(attempt);assert.equal(result.status,302);
  const u=new URL(result.headers.get("Location"));assert.equal(u.protocol,"co.societyofmind.learn.ios:");assert.equal(u.hostname,"signin");
  const [received,code]=u.pathname.split("/").slice(1);assert.equal(received,nonce);assert.match(code,/^[A-Za-z0-9_-]{32}$/);
  return{attempt,code};
}
assert.equal((await req(loginPath,"GET",{env:{...env,LEARN_IOS_AUTH:"0"}})).status,400);
assert.equal((await req("/ios-web-session","POST",{env:{...env,LEARN_IOS_AUTH:"0"},data:{}})).status,503);
assert.equal((await req(loginPath+"&state="+nonce)).status,400);
assert.equal((await req(loginPath+"&return=https://example.invalid")).status,400);
assert.equal((await req("/login?return=internal-ios-proof-v1")).status,400);
const a=await start();
assert.equal((await req("/callback?state="+a.state+"&code=wrong-cookie")).status,400);
assert.equal(count("ios_oauth_attempts"),1);
const completed=await complete(a);assert.equal(completed.status,302);
const callback=new URL(completed.headers.get("Location")), code=callback.pathname.split("/").at(-1);
assert.equal(callback.protocol,"co.societyofmind.learn.ios:");assert.equal(callback.host,"signin");
assert.equal(callback.pathname,"/"+nonce+"/"+code);assert.equal(count("ios_oauth_attempts"),0);
assert.equal(count("ios_login_codes"),1);assert.equal(count("login_codes"),0);
const row=sqlite.prepare("SELECT * FROM ios_login_codes").get();
assert.equal(row.challenge,challenge);assert.equal(row.native_nonce,nonce);assert.equal(row.code_hash,await sha256Hex(code));
assert.ok(!JSON.stringify(row).includes(verifier));assert.ok(!JSON.stringify(row).includes(code));
assert.equal((await complete(a)).status,400,"browser-bound callback consumed only once");
// Native code cannot be redeemed by Android or browser exchange.
assert.equal((await req("/session","POST",{data:{code}})).status,400);
assert.equal((await req("/web-session","POST",{origin:browser,data:{code}})).status,401);
assert.equal(count("ios_login_codes"),1);
const exchange=(data,extra={})=>req("/ios-web-session","POST",{data,...extra});
assert.equal((await exchange({code,verifier:"B".repeat(43),nonce})).status,401);
assert.equal((await exchange({code,verifier,nonce:"M".repeat(43)})).status,401);
assert.equal((await exchange({code,verifier,nonce},{origin:browser})).status,403);
assert.equal((await exchange({code,verifier,nonce},{cookie:"foo=bar"})).status,400);
assert.equal((await exchange({code,verifier,nonce,extra:true})).status,400);
assert.equal(count("ios_login_codes"),1,"wrong proof cannot consume valid credential");
const results=await Promise.all([exchange({code,verifier,nonce}),exchange({code,verifier,nonce})]);
assert.deepEqual(results.map(x=>x.status).sort(),[200,401]);
const success=results.find(x=>x.ok),set=success.headers.get("Set-Cookie");
assert.match(set,/^__Host-learn-session=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
assert.doesNotMatch(set,/Domain=/i);const response=await success.json();
assert.deepEqual(response,{enabled:true,user:{id:42,login:"fixture",avatar:""}});
assert.equal(count("ios_login_codes"),0);assert.equal(count("web_sessions"),1);
assert.equal((await exchange({code,verifier,nonce})).status,401);
const cookie=set.split(";")[0];
assert.deepEqual(await (await req("/web-session","GET",{origin:browser,cookie})).json(),response);
assert.deepEqual(await (await req("/me","GET",{origin:browser,cookie,id:"42"})).json(),{user:response.user});
assert.equal((await req("/web-session","DELETE",{origin:browser,cookie,id:"42"})).status,200);
assert.equal(count("web_sessions"),0);
// Expired proof is rejected without minting a new session.
const expired=await issue();
sqlite.prepare("UPDATE ios_login_codes SET created=?").run(Date.now()-121000);
assert.equal((await exchange({code:expired.code,verifier,nonce})).status,401);
assert.equal(count("web_sessions"),0);
// Cancellation and missing proof fail closed.
const cancelled=await start();const cancel=await complete(cancelled,false);
assert.equal(cancel.headers.get("Location"),"co.societyofmind.learn.ios://signin-error/"+nonce+"/cancelled");
assert.equal(count("ios_login_codes"),0);
const missing=await start();sqlite.prepare("DELETE FROM ios_oauth_attempts").run();
assert.equal((await complete(missing)).status,400);assert.equal(count("login_codes"),0);
// Legacy browser/Android path still works and cannot be redeemed as iOS.
const legacy=await start("/login?return="+encodeURIComponent(browser+"/c++/"));
const legacyResult=await complete(legacy);assert.equal(legacyResult.status,302);
const legacyCode=new URL(legacyResult.headers.get("Location")).hash.split("=")[1];
assert.match(legacyCode,/^[A-Za-z0-9_-]{32}$/);assert.equal(count("login_codes"),1);
assert.equal((await exchange({code:legacyCode,verifier,nonce})).status,401);
assert.equal((await req("/session","POST",{data:{code:legacyCode}})).status,200);
console.log("PASS: iOS separate proof codes, exact callback, browser-bound state, race/replay/expiry, cross-platform redemption isolation, existing HttpOnly cookie/account/logout contract.");
