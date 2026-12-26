const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {fixtures,assertGrid,accountKey}=require('./enrolled-course-fixture.cjs');
const ROOT=path.resolve(__dirname,'..');
const ORIGIN='https://learn.societyofmind.co',API='https://api.societyofmind.co';
const PAGES='https://ddlyrabbit.github.io/knowledge_fountain/';
const user={id:42,login:'parity-fixture'};
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.csv':'text/csv','.webp':'image/webp'};
async function contrast(input) {
 let ratio=null;
 for(let attempt=0;attempt<10&&ratio===null;attempt++){
  await input.waitFor({state:'visible'});
  ratio=await input.evaluate(el=>{
   const colors=[getComputedStyle(el,'::placeholder').color,getComputedStyle(el).backgroundColor];
   // The signed-in home can replace the search input as the catalog loads.
   if(!el.isConnected||colors.some(c=>!c.match(/[0-9.]+/g)))return null;
   const rgb=s=>s.match(/[0-9.]+/g).slice(0,3).map(Number);
   const lum=c=>rgb(c).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
     .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
   const values=colors.map(lum).sort((a,b)=>b-a);
   return (values[0]+.05)/(values[1]+.05);
  });
  if(ratio===null)await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.ok(ratio>=4.5,'Placeholder contrast '+ratio);
 assert.ok(await input.getAttribute('aria-label'));
}
const fromDisk=(file)=>{const f=path.resolve(ROOT,file||'index.html');return f.startsWith(ROOT+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?new Response(fs.readFileSync(f),{headers:{'Content-Type':mime[path.extname(f)]||'application/octet-stream'}}):new Response('Not found',{status:404});};

(async()=>{
 const {default:worker}=await import('../worker/src/index.js');
 const {buildHostedCourseCatalog}=await import('../course-catalog-build.mjs');
 const {courses}=await buildHostedCourseCatalog(file=>fs.readFileSync(path.join(ROOT,file),'utf8'));
 const admitted=fixtures(courses.find(c=>c.id==='python-robotics'));
 const quizPacks=new Map(await Promise.all([...courses,...admitted].map(async c=>[c.id,await require("./quiz-fixture.cjs").fixturePack(c)])));
 const oldFetch=global.fetch;
 global.fetch=async(input,options)=>{
  const url=new URL(input instanceof Request?input.url:input);
  assert.ok(url.href.startsWith(PAGES),'worker only accesses the source site');
  const response=fromDisk(decodeURIComponent(url.pathname.slice(new URL(PAGES).pathname.length)));
  return options?.method==='HEAD'?new Response(null,{status:response.status,headers:response.headers}):response;
 };
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [360,800,1440]){
   const context=await browser.newContext({viewport:{width,height:850},colorScheme:width===360?"dark":"light"});
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
   const states=new Map(), writes=[];
   let loggedIn=user, pauseOwnerRequest;
   await context.addInitScript(()=>{
    if(window.top!==window||location.origin!=='https://learn.societyofmind.co'||localStorage.getItem('parity-qa-seed'))return;
    localStorage.setItem('parity-qa-seed','1');
    localStorage.setItem('cpp-refresh-account-v1',JSON.stringify({cookie:true,user:{id:42,login:'parity-fixture'},synced:17,at:1}));
    localStorage.setItem('cpp-refresh-progress-v1:42',JSON.stringify({notes:{'v2-1':'C++ note only'}}));
    localStorage.setItem('som-course-v1:python-robotics:progress:42',JSON.stringify({notes:{'py-telemetry-day-1':'Imported Python note only'}}));
   });
   await context.route(ORIGIN+'/**',async route=>{
    const response=await worker.fetch(new Request(route.request().url()),{});
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   await context.route(API+'/**',async route=>{
    const req=route.request(), url=new URL(req.url()), headers={
     'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Credentials':'true',
     'Access-Control-Allow-Headers':'Content-Type,X-Learn-Account,Authorization','Access-Control-Allow-Methods':'GET,PUT,OPTIONS'
    };
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname==='/auth-config'){
     assert.equal(req.method(),'GET');assert.equal(req.headers()['x-learn-account'],undefined);
     return route.fulfill({status:200,headers,json:{enabled:true,authProvider:'google',appleWebEnabled:true}});
    }
    if(url.pathname==='/web-session')return route.fulfill({status:200,headers,json:{enabled:true,user:loggedIn,authProvider:'google'}});
    if(url.pathname==='/membership/v1/status'){
     assert.equal(req.method(),'GET');const account=req.headers()['x-learn-account'];
     if(account&&account!==String(loggedIn?.id))return route.fulfill({status:409,headers,json:{error:'account changed'}});
     return route.fulfill({status:200,headers,json:{enabled:false}});
    }
    if(url.pathname==='/account/me'){
     assert.equal(req.method(),'GET');
     if(req.headers()['x-learn-account']!==String(loggedIn?.id))return route.fulfill({status:401,headers,json:{error:'account changed'}});
     return route.fulfill({status:200,headers,json:{user:{...loggedIn,canonicalId:'00000000-0000-4000-8000-'+String(loggedIn.id).padStart(12,'0')}}});
    }
    if(url.pathname==='/private-course-catalog/v1.json'){
     assert.equal(req.method(),'GET');
     const owner=req.headers()['x-learn-account'];
     assert.equal(owner,String(loggedIn.id));
     const courses=owner==='42'?admitted:admitted.slice(0,1);
     if(owner==='42'&&pauseOwnerRequest){const pause=pauseOwnerRequest;pauseOwnerRequest=null;pause.start();await pause.wait;}
     return route.fulfill({status:200,headers,json:{schemaVersion:1,courses}}).catch(()=>{});
    }
    if(url.pathname.startsWith("/quiz-packs/v1/")){
     const pack=quizPacks.get(url.pathname.split("/").pop().replace(/\.json$/,""));
     return route.fulfill({status:pack?200:404,headers,json:pack||{}});
    }
    if(url.pathname.endsWith("/quiz-attempts"))return route.fulfill({status:200,headers,json:{attempts:[],nextCursor:null}});
    assert.equal(req.headers()['x-learn-account'],'42');
    if(url.pathname.endsWith('/books'))return route.fulfill({status:200,headers,json:{books:[]}});
    if (url.pathname === '/courses/python-robotics/notebooks') {
     assert.equal(req.method(), 'GET');
     return route.fulfill({status:200,headers,json:{copies:{
      'ddlyRabbit/knowledge_fountain:python-robotics/notebooks/03-environment-loops.ipynb':'fixture_py_day3_drive'
     }}});
    }
    assert.ok(["/state","/courses/python-robotics/state"].includes(url.pathname));
    const current=states.get(url.pathname)||{updated:0,data:null,conditional:true};
    if(req.method()==='PUT'){
     assert.equal(Number(url.searchParams.get('base')),current.updated);
     current.updated++;current.data=req.postDataJSON().data;
     states.set(url.pathname,current);writes.push(url.pathname);
     return route.fulfill({status:200,headers,json:{updated:current.updated,conditional:true}});
    }
    await route.fulfill({status:200,headers,json:current});
   });
   const page=await context.newPage(), errors=[];
   await page.goto(ORIGIN+"/");
   page.on('pageerror',error=>errors.push(String(error)));
   await page.goto(ORIGIN+'/');
   await contrast(page.getByRole("searchbox",{name:"Search all courses"}));
   await page.locator(".mind-launch").click();
   const mind=page.locator("#concept-mind");
   await mind.locator(".cm-graph canvas").first().waitFor();
   assert.equal(await mind.getByRole("button",{name:"Study path"}).count(),0);
   if(width<=880)await mind.locator(".cm-toggle").click();
   await mind.getByText("Clear all",{exact:true}).click();
   await mind.locator(".cm-empty").waitFor();
   await mind.getByLabel("C++ refresh",{exact:true}).check();
   await mind.getByLabel("Python for robotics",{exact:true}).check();
   await mind.getByLabel("Hide courses").click();
   const search=mind.getByLabel("Find a concept");
   await contrast(search);
   await require("./python-lab-links.cjs")(mind,false);
   await search.fill("Telemetry");
   await search.press("Enter");
   await mind.locator('.cm-source[href^="/python-robotics/"]').first().waitFor();
   assert.ok(await mind.locator('.cm-source[href^="/c++/"]').count());
   assert.equal(await mind.locator('.cm-source[href*="private-"]').count(),0);
   await search.fill("EKF");
   await search.press("Enter");
   assert.ok(await mind.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.querySelector(".cm-drawer").scrollWidth<=d.querySelector(".cm-drawer").clientWidth));
   await mind.getByLabel("Zoom in").evaluate(b=>b.click());
   const resource=mind.locator(".cm-source").filter({hasText:"Reading"}).filter({hasText:"EKF and UKF compare"}).first();
   assert.match(await resource.getAttribute("href"),/item=concept-16-1.*source=0#\/day\/16/);
   await resource.click();
   await page.locator(".day.open .current").first().waitFor();
   assert.equal(new URL(page.url()).hash,"#/day/16");
   await page.goBack();
   await mind.locator(".cm-drawer h3").getByText("Kalman filters").waitFor();
   await mind.getByRole("button",{name:"Close Concept Mind"}).click();
   await page.getByRole('link',{name:'Privacy',exact:true}).click();
   await page.getByRole('heading',{name:'Learn privacy notice',exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('link',{name:'Back to Learn',exact:true}).click();
   await page.getByRole('link',{name:/Python for robotics/}).click();
   await page.getByRole('heading',{name:'Python for robotics',exact:true}).waitFor();
   await page.locator('.lesson').first().waitFor();
   assert.equal(await page.locator('.lesson').count(),5);
   await page.locator('.study-downloads summary').click();
   await page.locator('.study-downloads p:not([role])').filter({hasText:/9 hosted articles · 1 PDF/}).waitFor();
   await page.getByLabel('Download scope').selectOption({label:'Day 1'});
   await page.locator('.study-downloads p:not([role])').filter({hasText:/3 hosted articles · 1 PDF/}).waitFor();
   await page.locator('.study-downloads summary').click();
   assert.equal(await page.locator('.lesson .resources h4').getByText('Build',{exact:true}).count(),0);
   assert.equal(await page.getByRole('button',{name:/Lab overview/}).count(),1);
   assert.equal(await page.locator('.top-left .brand').getAttribute('data-course-mark'),'Py');
   assert.doesNotMatch(await page.locator('.plan-hero').innerText(),/C\+\+|Waypoint|12.hour/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.goto(ORIGIN+'/python-robotics/#/settings');
   await page.getByText(/Signed in as/).waitFor();
   await page.waitForFunction(()=>!!localStorage.getItem('som-course-v1:python-robotics:sync:42'));
   // The one start date is on the course's home page, not in settings.
   assert.equal(await page.locator('input[type=date]').count(),0);
   for(const gone of ['Export progress','Import progress','Reset all progress'])assert.equal(await page.getByRole('button',{name:gone}).count(),0);
   await page.goto(ORIGIN+'/python-robotics/#/');
   const start=page.getByLabel('Start date');
   await start.fill('2026-12-21');
   await start.dispatchEvent('change');
   await page.goto(ORIGIN+'/python-robotics/#/day/1');
   await page.locator('.day-hero').waitFor();
   assert.doesNotMatch(await page.locator('.day-meta').innerText(),/12.hour/);
   assert.equal(await page.getByRole('textbox',{name:'Notes and gaps'}).inputValue(),'Imported Python note only');
   await contrast(page.getByRole('textbox',{name:'Notes and gaps'}));
   const problem=page.locator('.sec-problems input').first();
   await problem.check();
   await page.getByRole('button',{name:'Read Functions that return values'}).click();
   await page.locator('.p-body iframe').waitFor();
   assert.match(await page.locator('.p-body iframe').getAttribute('srcdoc'),/return/);
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   await page.reload();
   assert.equal(await problem.isChecked(),true);
   await page.goto(ORIGIN+'/python-robotics/#/day/2');
   await page.getByRole('heading',{name:/Shape and debug NumPy arrays/}).first().waitFor();
   assert.equal(await page.locator('.sec-problems input').count(),2);
   assert.equal(await page.locator('.sec-problems input').first().isChecked(),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(await page.locator('.sec-build').count(),0);
   for (const day of courses.find(c=>c.id==='python-robotics').plan.days) {
    await page.goto(ORIGIN+'/python-robotics/#/day/'+day.num);
    await require('./python-problems.cjs')(page,day);
   }
   await page.goto(ORIGIN+'/python-robotics/?item=py-telemetry-numpy-arrays&source=0&mind=1#/day/2');
   await page.locator('.hosted-read iframe').waitFor();
   assert.equal(await page.locator('.sec-problems .current').count(),1);
   await page.goto(ORIGIN+'/python-robotics/?item=dpy-telemetry-day-2-build-0#/day/2');
   await page.locator('.p-card.lab-problem').waitFor();
   assert.doesNotMatch(await page.locator('.p-card').innerText(),/Links above|notebook under Problems/);
   await page.goto(ORIGIN+'/python-robotics/?item=dpy-telemetry-day-2-problems-colab-lab-2&mind=1#/day/2');
   await page.getByRole('button',{name:'Read lab guide',exact:true}).click();
   await page.locator('.hosted-read iframe').waitFor();
   assert.equal(await page.locator('.sec-problems .current').count(),1);
   await page.goto(ORIGIN+'/python-robotics/#/day/3');
   const myNotebook = page.getByRole('link',{name:/Open my notebook in Colab/});
   await myNotebook.waitFor();
   assert.equal(await myNotebook.getAttribute('href'),'https://colab.research.google.com/drive/fixture_py_day3_drive');
   await page.goto(ORIGIN+'/');
   await page.locator('.course[data-key="cpp-refresh-progress-v1"]').click();
   await page.getByRole('heading',{name:'C++ refresh',exact:true}).waitFor();
   assert.equal(await page.locator('.plan-hero h1 + p').innerText(),'Modern C++ with Robotics Problems');
   assert.equal(await page.locator('.lesson').count(),21);
   if(width!==800)await require('./build-briefs.cjs')(page,ORIGIN+'/c++/read/build/','42');
   await page.goto(ORIGIN+'/c++/#/books');
   await page.locator('.book-guide summary').click();
   const bookGuide=await page.locator('.book-guide').innerText();
   assert.match(bookGuide,/Save marks keeps your annotations separate/);
   assert.match(bookGuide,/Export PDF lets you save or share a separate complete or selected-page copy/);
   assert.doesNotMatch(bookGuide,/Save PDF replaces/);
   const privacy=page.getByRole('link',{name:'Learn privacy notice',exact:true});
   await privacy.waitFor();
   assert.equal(await privacy.getAttribute('href'),'/privacy/');
   assert.equal(await page.locator('[data-book-privacy] + section.book').count(),1);
   await page.goto(ORIGIN+'/c++/#/day/1');
   await page.locator('.day-meta').waitFor();
   assert.equal(await page.getByRole('textbox',{name:'Notes and gaps'}).inputValue(),'C++ note only');
   assert.equal(await page.locator('.sec-problems input:checked').count(),0);
   assert.ok(writes.includes('/courses/python-robotics/state'));
   assert.equal(states.get('/courses/python-robotics/state').data.progress.notes['v2-1'],undefined);
   // Owners see both admissions as ordinary cards; a different signed-in account sees only its admission.
   await page.goto(ORIGIN+'/');
   await page.locator('.courses h2').getByText('CS330 fixture',{exact:true}).waitFor();
   await assertGrid(page,admitted);
   const other=await context.newPage();
   await other.goto(ORIGIN+'/privacy/');
   await page.bringToFront();
   let startPaused,releasePaused;
   const started=new Promise(r=>{startPaused=r;});
   pauseOwnerRequest={start:startPaused,wait:new Promise(r=>{releasePaused=r;})};
   await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   await started;
   loggedIn={id:7,login:'ordinary-fixture'};
   await other.evaluate(({accountKey,loggedIn})=>localStorage.setItem(accountKey,JSON.stringify({cookie:true,user:loggedIn})),{accountKey,loggedIn});
   await page.waitForFunction(count=>document.querySelectorAll('.courses>.course').length===count &&
     document.querySelector('.courses h2:last-of-type'),courses.length+1);
   await assertGrid(page,admitted.slice(0,1));
   releasePaused(); // A delayed old-account response must not reinsert the restricted card.
   loggedIn=null;
   await other.evaluate(k=>localStorage.removeItem(k),accountKey);
   await page.waitForFunction(count=>document.querySelectorAll('.courses>.course').length===count,courses.length);
   await assertGrid(page,[]);
   assert.match(await page.locator('#acct').innerText(),/Sign in|Continue with Google/);
   await page.reload();
   await assertGrid(page,[]);
   assert.deepEqual(errors,[]);
   await context.close();
  }
  await require("./web-pwa.cjs")(browser,worker);
  console.log('PASS: real catalog and Worker web shell, 5-day Python and 21-day C++, Python lesson, dates, legacy local migration, per-course cloud routes and notes, responsive layouts.');
 }finally{global.fetch=oldFetch;await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
