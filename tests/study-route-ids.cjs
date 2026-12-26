// Canonical note links resolve all course IDs through the correct catalog.
// CI clones a safe fixture for private IDs; an operator may opt into a local
// authorized manifest snapshot without putting protected material in the repo.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),publicCatalog=require("../worker/published/course-catalog-v1.json");
const origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
const privateIds=["private-berkeley-deep-rl","private-cs224r-sp25","private-cs330","private-manipulation","private-multi-robot-planning"];
(async()=>{
 const {sectionContext,sourceReference}=await import("../study-mode.mjs");
 const {validateHostedCourse}=await import("../course-catalog.mjs");
 const actual=process.env.SOM_PRIVATE_MANIFEST_DIR;
 const protectedCourses=privateIds.map(id=>{
   if(actual){const c=JSON.parse(fs.readFileSync(path.join(actual,id+".current.json"),"utf8"));assert.equal(c.id,id);return validateHostedCourse(c,{maxBooks:100});}
   const c=structuredClone(publicCatalog.courses.find(c=>c.id==="python-robotics"));
   Object.assign(c,{id,path:"/"+id+"/",title:"Fixture "+id,progressKey:"som-"+id+"-progress-v1"});
   for(const day of c.plan.days)for(const x of day.concepts){
     delete x.slug;x.read="https://example.test/read";x.readTitle="Fixture reading";x.readOptions=[];
     x.watch="https://www.youtube.com/watch?v=DD8APgTEix4";x.watchTitle="Fixture video";x.watchSteps=[];
   }
   return validateHostedCourse(c,{maxBooks:100});
 });
 const publicCourses=publicCatalog.courses.filter(c=>c.status==="available"&&c.plan);
 const all=[...publicCourses,...protectedCourses];assert.equal(all.length,8);
 const shell=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").replace(/<script src="data\.js[^"]*"><\/script>\s*/i,"").replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,'<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 let account={id:42,login:"route-fixture"},privateCalls=0,pdfCalls=0;
 try{
  const context=await browser.newContext({viewport:{width:1100,height:850}});
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
  await context.route("**/*",async r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin===origin){
    if(u.pathname==="/c++/"||u.pathname==="/c++/index.html")return r.fulfill({contentType:"text/html",body:shell});
    if(u.pathname==="/course-catalog/v1.json")return r.fulfill({json:publicCatalog});
    const name=u.pathname.replace(/^\/c\+\+\//,"").replace(/^\//,""),file=path.resolve(ROOT,name);
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
    return r.fulfill({path:file,contentType:{".html":"text/html",".css":"text/css",".js":"text/javascript",".mjs":"text/javascript"}[path.extname(file)]||"application/octet-stream"});
   }
   if(u.origin!==api){if(req.resourceType()==="document")return r.fulfill({contentType:"text/html",body:"<h1>External resource fixture</h1>"});return r.abort();}
   const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type,X-Learn-Account","Access-Control-Allow-Methods":"GET,PUT,OPTIONS"};
   if(req.method()==="OPTIONS")return r.fulfill({status:204,headers});
   if(u.pathname==="/web-session")return r.fulfill({headers,json:{enabled:true,user:account}});
   if(u.pathname==="/private-course-catalog/v1.json"){privateCalls++;assert.equal(req.headers()["x-learn-account"],"42");assert.ok(account);return r.fulfill({headers,json:{schemaVersion:1,courses:protectedCourses}});}
   if(/\/books\/[^/]+$/.test(u.pathname))pdfCalls++;
   if(u.pathname.endsWith("/state"))return r.fulfill({headers,json:{data:null,updated:0}});
   return r.fulfill({headers,json:{books:[],copies:{}}});
  });
  const page=await context.newPage();const failures=[];page.on("pageerror",e=>failures.push(e.message));
  const links=[];
  for(const c of all){
   const day=c.plan.days.find(d=>d.concepts?.some(x=>x.watch||x.watchSteps?.length));
   assert.ok(day,c.id+" has a watch source");
   const item=day.concepts.find(x=>x.watch||x.watchSteps?.length);
   const readCount=new Set([item.read,...(item.readOptions||[]).map(x=>x.url)].filter(Boolean)).size;
   const ctx=sectionContext(c,c.plan,day,{id:item.id,concept:item});
   const ref=sourceReference(ctx,day.num,{index:readCount,label:"Watch",video:true});links.push(ref.sourceUrl);
   await page.goto(ref.sourceUrl);
   await page.waitForFunction(expected=>window.hostedCourse?.id===expected.id&&window.learnStudy?.saved("42",expected.id)?.id===expected.item,{id:c.id,item:item.id});
   await page.locator(".day.open .p-body.video iframe").waitFor();
   await page.getByRole("button",{name:"Close viewer",exact:true}).click();
   assert.equal(await page.evaluate(()=>window.hostedCourse.id),c.id);
   assert.equal(await page.evaluate(()=>document.querySelector(".day.open")),null);
  }
  assert.deepEqual(failures,[]);
  assert.equal(pdfCalls,0);assert.ok(privateCalls>=5);
  // Logged-out fresh device cannot receive protected plans on canonical URLs.
  account=null;const beforeCalls=privateCalls;
  await page.evaluate(()=>localStorage.removeItem("cpp-refresh-account-v1"));
  for(const link of links.slice(publicCourses.length)){
   await page.goto(link);await page.getByRole("heading",{name:"Course unavailable",exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>typeof window.PLAN),"undefined");
  }
  assert.equal(privateCalls,beforeCalls,"guest requested private catalog");
  assert.equal(pdfCalls,0);
  console.log("PASS: all 8 canonical course IDs, exact stable item/source, close stays on course; guest denied all 5 protected course IDs without catalog/PDF access"+(actual?" (authorized local manifest snapshot).":" (safe CI fixtures)."));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
