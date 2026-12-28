// Actual Learn HTML/browser entrypoint plus deterministic browser install
// capability fixtures. No sign-in, provider, deployment, or real OS install.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
let home,withoutLink,invalidLink,catalogResponse;
const server=http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname==='/course-catalog/v1.json'){
   const response=catalogResponse(new Request('http://127.0.0.1'+u.pathname+u.search));res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(['/','/no-link','/invalid-link'].includes(u.pathname)){
   res.writeHead(200,{'Content-Type':'text/html'}).end(u.pathname==='/'?home:u.pathname==='/no-link'?withoutLink:invalidLink);return;
 }
 if(u.pathname==='/privacy/'){res.writeHead(200,{'Content-Type':'text/html'}).end('<h1>Privacy fixture</h1>');return}
 if(u.pathname.startsWith('/c++/')){
   const suffix=u.pathname.slice(5)||'index.html',target=path.resolve(root,suffix);
   if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404).end();return}
   const headers={'Content-Type':types[path.extname(target)]||'application/octet-stream'};
   if(suffix==='learn-sw.js')headers['Service-Worker-Allowed']='/';
   res.writeHead(200,headers);fs.createReadStream(target).pipe(res);return;
 }
 res.writeHead(404).end();
 }catch(e){res.writeHead(500).end(String(e))}
});
(async()=>{
 const {publishedRuntimeCourses,hostedCourseCatalogResponse}=await import('../worker/src/course-catalog.js');
 catalogResponse=hostedCourseCatalogResponse;
 const {homePage}=await import('../worker/src/home.js'),fixture='https://test-notebooks.societyofmind.co/';
 home=homePage(publishedRuntimeCourses,{website:true,notebooksWebUrl:fixture});
 withoutLink=homePage(publishedRuntimeCourses,{website:true});invalidLink=homePage(publishedRuntimeCourses,{website:true,notebooksWebUrl:'https://test-notebooks.societyofmind.co@evil.example/'});
 assert.doesNotMatch(withoutLink,/<a class="home-notebooks"/);assert.doesNotMatch(invalidLink,/<a class="home-notebooks"/);
 assert.doesNotMatch(homePage(publishedRuntimeCourses,{preview:true,notebooksWebUrl:fixture}),/<a class="home-notebooks"/);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const prepare=async(kind='fallback',ua)=>{
  const context=await browser.newContext({viewport:{width:390,height:850},...(ua?{userAgent:ua}:{})});
  await context.addInitScript(kind=>{
   localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0}));
   window.promptCalls=0;window.addEventListener('beforeinstallprompt',e=>{if(e.isTrusted)e.stopImmediatePropagation()},true);
   Object.defineProperty(navigator,'install',{configurable:true,value:kind==='api'?function(){if(!navigator.userActivation.isActive)throw Error('No genuine click');window.promptCalls++;return Promise.resolve({})}:undefined});
   if(kind==='ios-native')window.__somIOSNative=true;
   if(kind==='android-native')window.tabletOffline={};
   if(kind==='standalone'){const real=matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{matches:true,addEventListener(){}}:real(q);}
  },kind);
  await context.route(/https:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  return context;
 };
 try{
  const c=await prepare(),page=await c.newPage();await page.goto(base+'/');
  const install=page.locator('header .home-install');await install.waitFor({state:'visible'});
  // The site's own font may be missing: the widest common fallback must fit too.
  for(const font of ['','"DejaVu Sans",Verdana'])for(const width of [320,360,390,800,1440]){
   await page.setViewportSize({width,height:850});
   await page.evaluate(font=>document.body.style.setProperty('font-family',font),font);await page.evaluate(font=>document.documentElement.style.setProperty('--sans',font||null),font);
   assert.ok(await page.locator('.home-nav').evaluate(e=>e.scrollWidth<=e.clientWidth),'header fits at '+width+' '+font);
   assert.equal(await page.getByRole('link',{name:'Notebooks',exact:true}).getAttribute('href'),fixture);
   assert.equal(await page.locator('.home-blog').count(),0);
   assert.ok(await page.locator('.home-nav').evaluate(e=>{const r=[...e.children].filter(x=>x.offsetParent).map(x=>x.getBoundingClientRect());return Math.max(...r.map(x=>x.top))<Math.min(...r.map(x=>x.bottom))&&e.offsetHeight<90;}),'header is one line at '+width);
  }
  await install.click();assert.match(await page.locator('dialog.pwa-install-help').innerText(),/Chrome menu/);
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await page.evaluate(async()=>!!await caches.match('/c++/pwa-install.mjs')),true);
  const protocol=await c.newCDPSession(page),errors=await protocol.send('Page.getInstallabilityErrors');assert.deepEqual(errors.installabilityErrors,[]);
  for(const outcome of ['dismissed','accepted']){
   await page.evaluate(outcome=>{
    const e=new Event('beforeinstallprompt',{cancelable:true});
    Object.defineProperty(e,'prompt',{value:async()=>{if(!navigator.userActivation.isActive)throw Error('No genuine click');window.promptCalls++;return {outcome}}});
    window.dispatchEvent(e);if(!e.defaultPrevented)throw Error('Install prompt was not retained');
   },outcome);
   await install.click();await page.waitForFunction(n=>promptCalls===n,outcome==='dismissed'?1:2);
   await install.waitFor({state:outcome==='dismissed'?'visible':'hidden'});
  }
  await page.goto(base+'/no-link');assert.equal(await page.locator('.home-notebooks').count(),0);assert.equal(await page.getByRole('link',{name:'Society of Mind | Blogs',exact:true}).getAttribute('href'),'https://societyofmind.co/');
  await page.goto(base+'/invalid-link');assert.equal(await page.locator('.home-notebooks').count(),0);
  await page.goto(base+'/c++/');assert.equal(await page.locator('.home-notebooks').count(),0);
  await c.close();
  for(const kind of ['api','standalone','ios-native','android-native','installed-event','safari']){
   const x=await prepare(kind,kind==='safari'?'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15':undefined),p=await x.newPage();
   await p.goto(base+'/');const b=p.locator('header .home-install');
   if(kind==='android-native'){assert.equal(await b.count(),0)}
   else if(kind==='standalone'||kind==='ios-native'){await b.waitFor({state:'attached'});assert.equal(await b.isVisible(),false)}
   else{await b.waitFor({state:'visible'});if(kind==='api'){await b.click();await b.waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>promptCalls),1)}
    else if(kind==='installed-event'){await p.evaluate(()=>dispatchEvent(new Event('appinstalled')));await b.waitFor({state:'hidden'})}
    else{await b.click();assert.match(await p.locator('dialog.pwa-install-help').innerText(),/Add to Dock/)}
   }await x.close();
  }
  console.log('PASS Learn Chromium homepage four widths, config-gated reciprocal link, unchanged Blog, no course link, real installability and shell module cache, prompt/API fixture click/accept/dismiss, native/standalone/appinstalled suppression, Safari instructions.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
