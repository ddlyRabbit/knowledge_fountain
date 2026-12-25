// Actual Learn browser course shell and synthetic signed policy. No production settings.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),{webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
(async()=>{
 const key=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await webcrypto.subtle.exportKey('jwk',key.publicKey),build=2026122501;
 async function sign(seq,min){const now=Date.now(),p={schema:1,sequence:seq,issuedAt:now-100,expiresAt:now+86400000,entries:[{app:'learn',platform:'web',channel:'web',minBuild:min,availableBuild:min,releaseId:'signed-fixture-release',verifiedAt:now-200}]},raw=Buffer.from(JSON.stringify(p));return {payload:raw.toString('base64url'),signature:Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,raw)).toString('base64url')};}
 const {homePage}=await import('../worker/src/home.js'),{publishedRuntimeCourses}=await import('../worker/src/course-catalog.js');
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');if(u.pathname==='/')return res.writeHead(200,{'content-type':'text/html'}).end(homePage(publishedRuntimeCourses,{website:true}));if(!u.pathname.startsWith('/c++/'))return res.writeHead(404).end();const file=path.resolve(root,u.pathname.slice(5)||'index.html');if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']});
 try{
 for(const width of [1100,390]){
 const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block',acceptDownloads:true});
 await context.addInitScript(()=>localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0})));
 let current=await sign(1,build),fail=false,requests=0;
 await context.route('**/notebooks/src/release-policy-config.js',r=>r.fulfill({contentType:'text/javascript',body:'export const releasePolicyPublicKey='+JSON.stringify(jwk)+'; export const notebooksWebBuild='+build+';'}));
 await context.route(/^https:\/\//,r=>{if(r.request().url()!=='https://learn.societyofmind.co/release-policy.json')return r.abort();requests++;assert(!r.request().headers()['authorization']&&!r.request().headers()['cookie']);return fail?r.abort():r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(current)});});
 const page=await context.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));
 await page.goto(base+'/c++/#/day/1');await page.waitForFunction(()=>window.learnReleasePolicy?.state.confirmed===true);
 const tick=page.locator('.items input[type=checkbox]').first();await tick.waitFor();await tick.check();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('cpp-refresh-progress-v1:guest')||'{}')?.checks&&Object.values(JSON.parse(localStorage.getItem('cpp-refresh-progress-v1:guest')).checks).includes(1));
 const prior=await page.evaluate(()=>JSON.parse(localStorage.getItem('cpp-refresh-progress-v1:guest')));
 current=await sign(2,build+1);await page.evaluate(()=>dispatchEvent(new Event('online')));
 await page.getByText('Recovery · existing work',{exact:true}).waitFor();assert.equal(await page.locator('.items input[type=checkbox]').count(),0);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export progress',exact:true}).click()]);
 const got=JSON.parse(fs.readFileSync(await download.path()));assert.deepEqual(got,prior);
 fail=true;await page.reload();await page.getByText('Recovery · existing work',{exact:true}).waitFor();assert.match(await page.locator('.release-policy-banner').innerText(),/Last verified/);
 await page.goto(base+'/');await page.locator('.release-policy-banner:visible').waitFor();assert.match(await page.locator('.release-policy-banner').innerText(),/Update required/);assert(requests>=2);assert.deepEqual(errs,[]);
 console.log('PASS Learn actual '+width+'px course recovery, local progress export, cached unavailable policy and home update banner');await context.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
