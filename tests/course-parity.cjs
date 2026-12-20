const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..');
const ORIGIN='https://learn.societyofmind.co',API='https://api.societyofmind.co';
const PAGES='https://ddlyrabbit.github.io/knowledge_fountain/';
const user={id:42,login:'parity-fixture'};
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.csv':'text/csv','.webp':'image/webp'};
const fromDisk=(file)=>{const f=path.resolve(ROOT,file||'index.html');return f.startsWith(ROOT+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?new Response(fs.readFileSync(f),{headers:{'Content-Type':mime[path.extname(f)]||'application/octet-stream'}}):new Response('Not found',{status:404});};

(async()=>{
 const {default:worker}=await import('../worker/src/index.js');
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
   const states=new Map(), writes=[];
   await context.addInitScript(()=>{
    if(location.origin!=='https://learn.societyofmind.co'||localStorage.getItem('parity-qa-seed'))return;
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
    if(url.pathname==='/web-session')return route.fulfill({status:200,headers,json:{enabled:true,user}});
    assert.equal(req.headers()['x-learn-account'],'42');
    if(url.pathname==='/private-course-catalog/v1.json'){
     assert.equal(req.method(),'GET');
     return route.fulfill({status:200,headers,json:{schemaVersion:1,courses:[]}});
    }
    if(url.pathname.endsWith('/books'))return route.fulfill({status:200,headers,json:{books:[]}});
    assert.ok(['/state','/courses/python-robotics/state'].includes(url.pathname));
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
   page.on('pageerror',error=>errors.push(String(error)));
   await page.goto(ORIGIN+'/');
   await page.getByRole('link',{name:'Privacy',exact:true}).click();
   await page.getByRole('heading',{name:'Learn privacy notice',exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('link',{name:'Back to Learn',exact:true}).click();
   await page.getByRole('link',{name:/Python for robotics/}).click();
   await page.getByRole('heading',{name:'Python for robotics',exact:true}).waitFor();
   assert.equal(await page.locator('.lesson').count(),2);
   assert.equal(await page.locator('.top-left .brand').getAttribute('data-course-mark'),'Py');
   assert.doesNotMatch(await page.locator('.plan-hero').innerText(),/C\+\+|Waypoint|12.hour/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.goto(ORIGIN+'/python-robotics/#/settings');
   await page.getByText(/Signed in as/).waitFor();
   await page.waitForFunction(()=>!!localStorage.getItem('som-course-v1:python-robotics:sync:42'));
   const start=page.locator('input[type=date]').first();
   await start.fill('2026-12-21');
   await start.dispatchEvent('change');
   await page.goto(ORIGIN+'/python-robotics/#/day/1');
   await page.locator('.day-hero').waitFor();
   assert.doesNotMatch(await page.locator('.day-meta').innerText(),/12.hour/);
   assert.equal(await page.getByRole('textbox',{name:'Notes and gaps'}).inputValue(),'Imported Python note only');
   const problem=page.locator('.sec-problems input').first();
   await problem.check();
   await page.getByRole('button',{name:'Read Functions that return values'}).click();
   await page.locator('.p-body iframe').waitFor();
   assert.match(await page.locator('.p-body iframe').getAttribute('srcdoc'),/return/);
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   await page.reload();
   assert.equal(await problem.isChecked(),true);
   await page.goto(ORIGIN+'/python-robotics/#/day/2');
   await page.getByRole('heading',{name:/CSV/}).first().waitFor();
   assert.equal(await page.locator('.sec-problems input').count(),1);
   assert.equal(await page.locator('.sec-problems input').isChecked(),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(await page.locator('.sec-build a[href*="/read/build/"]').count(),0);
   await page.goto(ORIGIN+'/');
   await page.locator('.course[data-key="cpp-refresh-progress-v1"]').click();
   await page.getByRole('heading',{name:'C++ refresh',exact:true}).waitFor();
   assert.equal(await page.locator('.plan-hero h1 + p').innerText(),'Modern C++ with Robotics Problems');
   assert.equal(await page.locator('.lesson').count(),21);
   if(width!==800)await require('./build-briefs.cjs')(page,ORIGIN+'/c++/read/build/','42');
   await page.goto(ORIGIN+'/c++/#/books');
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
   assert.deepEqual(errors,[]);
   await context.close();
  }
  console.log('PASS: real catalog and Worker web shell, 2-day Python and 21-day C++, Python lesson, dates, legacy local migration, per-course cloud routes and notes, responsive layouts.');
 }finally{global.fetch=oldFetch;await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
