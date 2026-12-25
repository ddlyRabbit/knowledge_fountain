// Browser + actual Worker integration with a local synthetic RSA Google IdP.
// Never goes to Google or a live database. Browser cookie semantics remain real.
// Playwright only routes the first request in a redirect chain; fake 302s are
// followed by an equivalent top-level scripted navigation so every request
// is intercepted. The actual Worker Location is retained and checked separately.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),origin='https://learn.societyofmind.co',api='https://api.societyofmind.co',fileScope='https://www.googleapis.com/auth/drive.file';
(async()=>{
 const {default:worker}=await import('../worker/src/index.js');
 const sqlite=new DatabaseSync(':memory:');
 const DB={prepare(sql){const b=args=>({bind:(...next)=>b(next),first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args),runSync:()=>sqlite.prepare(sql).run(...args)});return b([]);},async batch(ss){sqlite.exec('BEGIN');try{const r=ss.map(s=>({meta:{changes:s.runSync().changes}}));sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={DB,LEARN_GOOGLE_AUTH:'1',LEARN_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',LEARN_GOOGLE_CLIENT_SECRET:'fixture-only',LEARN_WEB_COOKIE:'1'};
 const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk={...(await crypto.subtle.exportKey('jwk',key.publicKey)),kid:'browser-fixture',alg:'RS256',use:'sig'};
 const subject='123456789012345678901',access='browser-fixture-drive-token';let nonce,challenge,requestDrive=true;
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 globalThis.fetch=async(url,opts)=>{
  if(url==='https://oauth2.googleapis.com/token'){
   const pkce=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(opts.body.get('code_verifier')))).toString('base64url');assert.equal(pkce,challenge);
   const head=enc({alg:'RS256',kid:jwk.kid}),payload=enc({iss:'https://accounts.google.com',aud:env.LEARN_GOOGLE_CLIENT_ID,sub:subject,nonce,exp:Math.floor(Date.now()/1000)+3000,iat:Math.floor(Date.now()/1000),name:'Fixture'});
   const sig=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(head+'.'+payload))).toString('base64url');
   return Response.json({id_token:head+'.'+payload+'.'+sig,scope:'openid profile'+(requestDrive?' '+fileScope:''),access_token:access,expires_in:3600,token_type:'Bearer'});
  }
  if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[jwk]});
  if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({sub:subject});
  throw Error('Unexpected server request');
 };
 const harness=`<!doctype html><div id=status>pending</div><script src="/c++/learn-web-session.js"></script><script type=module>
 import {bindStudyDriveHost,driveSessionStatus,getDriveAccess} from '/c++/drive-session.mjs';
 let acct=null;bindStudyDriveHost({owner:()=>acct?String(acct.user.id):'guest',googleSub:()=>acct?.user.googleSub||null});
 try{const code=/^#login=([A-Za-z0-9_-]{32})$/.exec(location.hash)?.[1];const result=code?await learnWebSession.signIn(code):await learnWebSession.probe();history.replaceState(null,'',location.pathname);acct=learnWebSession.account(result);localStorage.setItem('test-account',JSON.stringify(acct));await learnWebSession.adoptDriveGrant(result);window.result={user:result.user,drive:driveSessionStatus(),cookie:acct.cookie};document.querySelector('#status').textContent='ready';}catch(e){document.querySelector('#status').textContent=e.message;}
 </script>`;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{for(const drive of [true,false]){
  const context=await browser.newContext();requestDrive=drive;
  await context.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin===origin){if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:harness});const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,''));if(f.startsWith(ROOT+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({contentType:'text/javascript',path:f});return route.fulfill({status:404});}
   if(u.origin==='https://accounts.google.com'&&u.pathname==='/o/oauth2/v2/auth'){nonce=u.searchParams.get('nonce');challenge=u.searchParams.get('code_challenge');assert.equal(u.searchParams.get('scope').includes(fileScope),drive);return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(api+'/google/callback?state='+u.searchParams.get('state')+'&code=browser-code')+')</script>'});}
   if(u.origin===api){const method=request.method(),h=await request.allHeaders();const r=await worker.fetch(new Request(request.url(),{method,headers:h,body:method==='POST'?request.postData():undefined}),env,{waitUntil(){}});const responseHeaders=Object.fromEntries(r.headers);const cookies=r.headers.getSetCookie();if(cookies.length)responseHeaders['set-cookie']=cookies.join('\n');if(r.status===302){const location=responseHeaders.location;assert(['https://accounts.google.com',origin].includes(new URL(location).origin));delete responseHeaders.location;responseHeaders['content-type']='text/html';return route.fulfill({status:200,headers:responseHeaders,body:'<script>location.replace('+JSON.stringify(location)+')</script>'});}return route.fulfill({status:r.status,headers:responseHeaders,body:await r.text()});}
   if(u.origin==='https://openidconnect.googleapis.com'||u.origin==='https://www.googleapis.com'){const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET,OPTIONS'};if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});assert.equal((await request.allHeaders()).authorization,'Bearer '+access);return route.fulfill({headers,json:u.origin.includes('openidconnect')?{sub:subject}:{user:{permissionId:'browser-fixture-permission',displayName:'Fixture'}}});}
   return route.abort();
  });
  const page=await context.newPage();await page.goto(api+'/login?'+(drive?'':'drive=0&')+'return='+encodeURIComponent(origin+'/'));await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='ready',null,{timeout:10000});
  const result=await page.evaluate(()=>window.result);assert.equal(result.user.googleSub,subject);assert.equal(result.cookie,true);assert.equal(result.drive.connected,drive);
  const cookies=await context.cookies(api);const session=cookies.find(c=>c.name==='__Host-learn-session');assert(session&&session.httpOnly&&session.secure&&session.path==='/'&&session.domain==='api.societyofmind.co');assert(!cookies.some(c=>c.name==='__Host-learn-google-code'&&c.value));
  assert.equal(await page.evaluate(()=>Object.values(localStorage).some(v=>v.includes('browser-fixture-drive-token'))),false);assert(!page.url().includes('login='));
  await page.reload();await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='ready');assert.equal((await page.evaluate(()=>window.result)).user.googleSub,subject);
  await context.close();
 }
 console.log('PASS real Chromium Google redirect/state cookie, encrypted one-time exchange, exact host HttpOnly session, same-sub Drive adoption, decline, reload and no browser token persistence.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
