const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {fixtures,assertGrid,accountKey}=require("./enrolled-course-fixture.cjs");
const {readFileSync}=require("node:fs");
const {createServer}=require("node:http");
const {resolve,extname}=require("node:path");
const root=resolve(__dirname,"../android/app/build/site/public");
const base=JSON.parse(readFileSync(resolve(root,"../../catalog-test/course-catalog-fixture.json"),"utf8"));
function make(title,extra=false){
  const b=structuredClone(base),c=b.courses.find(x=>x.id==="cpp");
  c.plan.days[0].concepts[0].title=title;
  if(extra){
    const n=structuredClone(c);
    Object.assign(n,{id:"fixture-course",path:"/fixture-course/",title:"Fixture course",progressKey:"fixture-course-progress-v1"});
    n.plan.days=n.plan.days.slice(0,1);
    n.plan.days[0].week=4;
    n.plan.showcase.rows=[];
    n.plan.days[0].concepts[0].title="Centroidal dynamics";
    // A course published without a concept map: Concept Mind falls back to its titles.
    for(const day of n.plan.days)day.topics=day.topics.filter(t=>!t.startsWith("cm2|"));
    for(const day of n.plan.days)for(const concept of day.concepts)if(concept.slug)concept.read=concept.read.replace("/c++/","/fixture-course/");
    b.courses.push(n);
  }
  return b;
}
let fixture=null,release,started,releaseFirst,startedFirst;
const startedRequest=new Promise(resolve=>{started=resolve;});
const staleRequest=new Promise(resolve=>{release=resolve;});
const firstRequested=new Promise(resolve=>{startedFirst=resolve;});
const firstResponse=new Promise(resolve=>{releaseFirst=resolve;});
const mime={".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".html":"text/html",".css":"text/css"};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,"http://localhost");
    if(url.pathname==="/test")return res.writeHead(200,{"Content-Type":"text/html"}).end("<!doctype html><title>Course cache test</title>");
    if(url.pathname==="/fixture"){
      let response=fixture;
      if(url.searchParams.get("hold")==="yes"){startedFirst();await firstResponse;response=make("Deferred lesson");}
      if(url.searchParams.get("stale")==="yes"){started();await staleRequest;response=make("Stale response");}
      if(!response)return res.writeHead(503).end();
      return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(response));
    }
    const file=resolve(root,"."+(url.pathname==="/"?"/index.html":url.pathname));
    assert(file.startsWith(root+"/"));
    const bytes=readFileSync(file);
    res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream"}).end(bytes);
  }catch(_){if(!res.headersSent)res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const url="http://127.0.0.1:"+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  async function appContext(){
   const context=await browser.newContext({viewport:{width:412,height:867}});
   await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
   await context.route("https://api.societyofmind.co/auth-config",async route=>{
     assert.equal(route.request().headers().authorization,undefined);
     assert.equal(route.request().headers()["x-learn-account"],undefined);
     return route.fulfill({headers:{"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"},json:{enabled:true,authProvider:"google"}});
   });
   await context.addInitScript(()=>{if(location.search.includes("cache-delay")){const open=indexedDB.open.bind(indexedDB);let delayed=false;indexedDB.open=(...args)=>{if(!delayed){delayed=true;return {};}return open(...args);};}const handles=new Map();let next=0;window.Capacitor={Plugins:{Tablet:{
    fetchCourseCatalog:async()=>{const r=await fetch("/fixture"+(location.search.includes("stale")?"?stale=yes":location.search.includes("hold")?"?hold=yes":""));if(!r.ok)throw Error("Offline");const bytes=new TextEncoder().encode(await r.text());const id=String(++next);handles.set(id,bytes);return {id,size:bytes.length};},
    courseCatalogPart:async({id,offset})=>{const all=handles.get(id);const end=Math.min(all.length,offset+32768);const data=btoa(String.fromCharCode(...all.slice(offset,end)));if(end===all.length)handles.delete(id);return {offset:location.search.includes("chunkfail")?offset+1:offset,data};},
    cancelCourseCatalog:async({id})=>{handles.delete(id);},
    offlineSession:async()=>{},versionInfo:async()=>({versionCode:1,versionName:"debug"}),offlineInfo:async()=>({entry:null})
   }}};});
   return context;
  }
  const context=await appContext();
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(url+"/");
  await page.getByRole("link",{name:"Sign in",exact:true}).waitFor();
  assert.equal(await page.locator("#acct svg").getAttribute("viewBox"),"0 0 48 48");
  assert.equal(await page.getByRole("link",{name:"Sign in with GitHub",exact:true}).count(),0);
  await page.waitForFunction(()=>document.querySelector(".catalog-update-status").textContent.includes("Couldn't download courses"));
  assert.equal(await page.locator(".course[data-key]").count(),0);
  assert.equal(await page.locator(".catalog-refresh-button").count(),0);
  await page.goto(url+"/c++/index.html#/day/1");
  await page.getByRole("heading",{name:"Connection needed"}).waitFor();
  assert.equal(await page.evaluate(()=>typeof window.PLAN),"undefined");
  await page.evaluate(()=>localStorage.setItem("cpp-refresh-progress-v1:guest",JSON.stringify({checks:{preserved:1}})));
  await page.reload();
  await page.getByRole("heading",{name:"Connection needed"}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("cpp-refresh-progress-v1:guest")).checks.preserved),1);
  fixture=base;
  await page.getByRole("button",{name:"Retry"}).click();
  await page.waitForSelector(".day .checklist");
  await page.goto(url+"/c++/index.html?hold=1#/day/1");
  await firstRequested;
  await page.waitForSelector(".day .checklist");
  assert.equal(await page.evaluate(()=>window.PLAN?.days[0].concepts[0].title),base.courses[0].plan.days[0].concepts[0].title);
  releaseFirst();
  await page.waitForFunction(async()=>{const m=await import("/course-cache.mjs");return (await m.cachedCatalog()).courses[0].plan.days[0].concepts[0].title==="Deferred lesson";});
  assert.notEqual(await page.evaluate(()=>window.PLAN?.days[0].concepts[0].title),"Deferred lesson");
  fixture=make("Updated A");
  await page.goto(url+"/c++/index.html?fixture=1#/day/1");
  await page.getByRole("button",{name:"View update"}).waitFor();
  assert.equal(await page.evaluate(()=>window.PLAN.days[0].concepts[0].title),"Deferred lesson");
  await page.getByRole("button",{name:"View update"}).click();
  await page.waitForFunction(()=>window.PLAN?.days[0].concepts[0].title==="Updated A");
  await page.locator(".checklist input").first().check();
  fixture=make("Updated B",true);await page.goto(url+"/");
  await page.goto(url+"/");
  await page.locator(".course[href*=python-robotics]").click();
  await page.getByRole("heading",{name:"Python for robotics",exact:true}).waitFor();
  await page.exposeFunction("readPythonLesson",slug=>{
    assert.match(slug,/^[a-z0-9-]+$/);
    return {html:readFileSync(resolve(__dirname,"../python-robotics/read/lessons/"+slug+".html"),"utf8")};
  });
  await page.evaluate(()=>{
    window.Capacitor.Plugins.Tablet.fetchReadLesson=({slug})=>window.readPythonLesson(slug);
  });
  const pythonDays = base.courses.find(c=>c.id==="python-robotics").plan.days;
  assert.equal(await page.locator(".lesson").count(),pythonDays.length);
  for (const day of pythonDays) {
    await page.evaluate(n=>location.hash="#/day/"+n,day.num);
    await require("./python-problems.cjs")(page,day);
  }
  await page.evaluate(()=>location.hash="#/day/2");
  await page.getByRole("button",{name:/Read Shape and debug NumPy arrays/}).waitFor();
  assert.doesNotMatch(await page.locator(".day-meta").textContent(),/12.hour/);
  const pythonProblem=page.locator(".sec-problems input").first();
  await pythonProblem.check();
  await page.reload();
  await page.locator(".day-hero").waitFor();
  assert.ok(await pythonProblem.isChecked());
  await page.goto(url+"/");
  await page.waitForSelector(".course[href*=fixture-course]");
  await page.locator(".mind-launch").click();
  await require("./python-lab-links.cjs")(page.locator("#concept-mind"),true);
  await page.getByLabel("Find a concept").fill("Centroidal dynamics");
  await page.getByLabel("Find a concept").press("Enter");
  assert.match(await page.locator(".cm-source").first().getAttribute("href"),/course=fixture-course&item=concept-1-1/);
  const clip=page.locator('.cm-source').filter({hasText:"Video"}).last();
  await clip.click();
  await page.locator('.day.open .current [data-source-kind="watch"][aria-pressed="true"]').waitFor({state:"attached"});
  assert.equal(new URL(page.url()).hash,"#/day/1");
  await page.goBack();
  await page.locator(".cm-drawer h3").getByText("Centroidal dynamics").waitFor();
  assert.equal(await page.evaluate(()=>window.tabletBack()),true);
  assert.equal(await page.evaluate(()=>window.tabletBack()),true);
  await page.click(".course[href*=fixture-course]");
  await page.waitForFunction(()=>window.hostedCourse?.id==="fixture-course");
  await page.getByRole("heading",{name:/Week 5/}).waitFor();
  assert.match(await page.locator(".plan-hero h1").textContent(),/Fixture course/);
  await page.evaluate(()=>location.hash="#/day/1");
  await page.waitForSelector(".day .checklist");
  assert.equal(await page.locator(".checklist input").first().isChecked(),false);
  await page.goBack();await page.waitForSelector(".plan-action");
  fixture={schemaVersion:1,courses:[]};await page.goto(url+"/");
  await page.waitForSelector(".course[href*=fixture-course]");
  await page.waitForFunction(()=>document.querySelector(".catalog-update-status").textContent.includes("Showing saved courses"));
  fixture=make("Updated B",true);
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await page.waitForFunction(()=>document.querySelector(".catalog-update-status").textContent==="");
  assert.equal(await page.locator(".catalog-refresh-button").count(),0);
  await page.locator(".mind-launch").click();
  await page.getByLabel("Find a concept").fill("Tactile sensing");
  await page.getByText(/No matching concepts/).waitFor();
  const later=make("Updated B",true);
  // A republished map reaches an open map on refresh.
  const topics=later.courses[0].plan.days[0].topics;
  const tag=topics.findIndex(t=>t.startsWith("cm2|concept-1-1|"));
  assert.ok(tag>=0);
  topics[tag]="cm2|concept-1-1|tactile";
  later.courses[0].title="Refreshed in foreground";
  fixture=later;
  await page.evaluate(()=>window.dispatchEvent(new Event("som-catalog-resume")));
  await page.locator(".cm-results").getByText("Tactile sensing and soft robots").waitFor();
  await page.getByLabel("Find a concept").press("Enter");
  await page.locator(".cm-drawer h3").getByText("Tactile sensing and soft robots").waitFor();
  await page.getByLabel("Close Concept Mind").click();
  await page.getByRole("heading",{name:"Refreshed in foreground",exact:true}).waitFor();
  fixture=make("Updated B",true);
  const older=await context.newPage(),newer=await context.newPage();
  await older.goto(url+"/test?stale");await newer.goto(url+"/test");
  const lag=older.evaluate(async()=>{const m=await import("/course-cache.mjs");return (await m.refreshCatalog()).courses[0].plan.days[0].concepts[0].title;});
  await startedRequest;
  await newer.evaluate(async()=>await (await import("/course-cache.mjs")).refreshCatalog());
  release();
  assert.equal(await lag,"Updated B");
  await newer.goto(url+"/test?chunkfail=1");
  assert.equal(await newer.evaluate(async()=>{const m=await import("/course-cache.mjs");try{await m.refreshCatalog();return false;}catch(e){return e.message.includes("transfer order");}}),true);
  fixture=null;
  await page.goto(url+"/c++/index.html?course=fixture-course&cache-delay=1#/day/1");
  await page.waitForFunction(()=>window.PLAN?.days[0].concepts[0].title==="Centroidal dynamics");
  await page.goto(url+"/c++/index.html#/day/1");
  await page.waitForFunction(()=>window.PLAN?.days[0].concepts[0].title==="Updated B");
  assert.equal(await page.locator(".checklist input").first().isChecked(),true);
  await page.setViewportSize({width:1973,height:1210});await page.goto(url+"/");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  const {promoteCourses}=await import("../course-catalog-build.mjs");
  const warmContext=await appContext(), warm=await warmContext.newPage();
  fixture=structuredClone(base);
  fixture.courses[0].plan.days[0].build="<p>Previous inline Build</p>";
  await warm.goto(url+"/c++/index.html#/day/1");
  await warm.waitForSelector(".day .checklist");
  assert.equal(await warm.evaluate(()=>window.PLAN.days[0].concepts[0].title),base.courses[0].plan.days[0].concepts[0].title);
  await warm.locator(".checklist input").first().check();
  await warm.locator(".sec-build input").check();
  const change=await promoteCourses(base,["python-robotics","cpp"],file=>{
    const plan=structuredClone(base.courses[file==="data.js"?0:1].plan);
    if (file==="data.js") plan.days[0].concepts[0].title="C++ updated despite rejected Python draft";
    else plan.days[0].unexpectedDraftField=true;
    return "window.PLAN = "+JSON.stringify(plan)+";";
  });
  assert.deepEqual(change.published,["cpp"]);
  assert.deepEqual(change.catalog.courses[1],base.courses[1]);
  fixture=change.catalog;
  await warm.reload();
  await warm.getByRole("button",{name:"View update"}).waitFor();
  assert.equal(await warm.evaluate(()=>window.PLAN.days[0].concepts[0].title),base.courses[0].plan.days[0].concepts[0].title);
  await warm.reload();
  await warm.waitForFunction(()=>window.PLAN?.days[0].concepts[0].title==="C++ updated despite rejected Python draft");
  assert.equal(await warm.locator(".checklist input").first().isChecked(),true);
  assert.equal(await warm.locator(".sec-build input").isChecked(),true);
  assert.match(await warm.locator(".sec-build a").getAttribute("href"),/read\/build\/01\.html$/);
  const freshContext=await appContext(), fresh=await freshContext.newPage();
  await fresh.goto(url+"/");
  await fresh.getByRole("link",{name:/Python for robotics/}).waitFor();
  await fresh.getByRole("link",{name:/C\+\+ refresh/}).click();
  await fresh.waitForSelector(".plan-action");
  assert.equal(await fresh.evaluate(()=>window.PLAN.days[0].concepts[0].title),"C++ updated despite rejected Python draft");
  fixture=base;
  const pages="https://ddlyrabbit.github.io/knowledge_fountain/read/";
  await fresh.route(pages+"**",route=>{
    const file=route.request().url().slice(pages.length);
    if(!/^(?:lesson\.css|build\/(?:brief\.css|\d{2}\.html))$/.test(file))return route.abort();
    return route.fulfill({path:resolve(__dirname,"../read",file)});
  });
  for(const width of [360,1440]){
    await fresh.setViewportSize({width,height:800});
    await fresh.goto(url+"/");
    await fresh.locator('.course[data-key="cpp-refresh-progress-v1"]').click();
    await require("./build-briefs.cjs")(fresh,pages+"build/","guest");
  }
  await fresh.goto(url+"/");
  await fresh.getByRole("link",{name:/Python for robotics/}).click();
  await fresh.waitForSelector(".plan-action");
  assert.equal(await fresh.evaluate(()=>window.PLAN.days[0].theme),base.courses[1].plan.days[0].theme);
  console.log("PASS: fresh and cached clients receive new C++ and last-good Python after rejected Python authoring.");
  const admitted=fixtures(base.courses.find(c=>c.id==="python-robotics"));
  fixture=base;
  const enrolledContext=await appContext();
  await enrolledContext.route("https://api.societyofmind.co/private-course-catalog/v1.json", async route=>{
    const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization","Access-Control-Allow-Methods":"GET,OPTIONS"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    const bearer=route.request().headers().authorization;
    assert.ok(bearer==="Bearer "+"A".repeat(43)||bearer==="Bearer "+"B".repeat(43));
    await route.fulfill({headers,json:{schemaVersion:1,courses:bearer.endsWith("A")?admitted:admitted.slice(0,1)}});
  });
  const enrolledPage=await enrolledContext.newPage();
  await enrolledPage.goto(url+"/");
  await enrolledPage.waitForFunction(count=>document.querySelectorAll(".courses>.course").length===count,base.courses.length);
  await assertGrid(enrolledPage,[],true);
  const setter=await enrolledContext.newPage();
  await setter.goto(url+"/test");
  for(const [owner,letter,count] of [[42,"A",2],[7,"B",1]]){
    await setter.evaluate(({accountKey,owner,letter})=>localStorage.setItem(accountKey,JSON.stringify({token:letter.repeat(43),user:{id:owner}})),{accountKey,owner,letter});
    await enrolledPage.waitForFunction(count=>document.querySelectorAll(".courses>.course").length===count,base.courses.length+count);
    await assertGrid(enrolledPage,admitted.slice(0,count),true);
  }
  await setter.evaluate(key=>localStorage.removeItem(key),accountKey);
  await enrolledPage.waitForFunction(count=>document.querySelectorAll(".courses>.course").length===count,base.courses.length);
  await assertGrid(enrolledPage,[],true);
  await enrolledContext.close();
  // Real packaged login click and native one-use handoff consumption, using a
  // synthetic native bridge. No live Google account or token is requested.
  const googleContext=await appContext(),googleUser={id:1000000000000001,login:"Android Google fixture",provider:"google",googleSub:"123456789012345678901"};
  await googleContext.addInitScript(user=>{
    const bridge=window.studyDriveAuthBridge={onmessage:null,postMessage(raw){
      const request=JSON.parse(raw);if(request.method!=="consumeGoogle")return;
      const message=sessionStorage.getItem("native-proof-used")?{id:request.id,error:"Sign-in expired"}:{id:request.id,result:{token:"N".repeat(43),user}};
      sessionStorage.setItem("native-proof-used","1");queueMicrotask(()=>bridge.onmessage?.({data:JSON.stringify(message)}));
    }};
    document.addEventListener("DOMContentLoaded",()=>{
      window.Capacitor.Plugins.Tablet.login=async options=>sessionStorage.setItem("native-login-options",JSON.stringify(options));
    });
  },googleUser);
  await googleContext.route("https://api.societyofmind.co/**",route=>{
    const r=route.request(),name=new URL(r.url()).pathname,headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization,Content-Type","Access-Control-Allow-Methods":"GET,PUT,POST,OPTIONS"};
    if(r.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(name==="/auth-config"){assert.equal(r.headers().authorization,undefined);return route.fulfill({headers,json:{enabled:true,authProvider:"google"}});}
    if(name.endsWith("/state"))return route.fulfill({headers,json:{data:null,updated:0,conditional:true}});
    return route.fulfill({headers,json:{schemaVersion:1,courses:[],books:[]}});
  });
  const googlePage=await googleContext.newPage();googlePage.setDefaultTimeout(10000);
  await googlePage.goto(url+"/c++/index.html#/settings");
  const card=googlePage.locator(".card.account");
  await card.waitFor();await googlePage.getByRole("link",{name:"Sign in",exact:true}).first().waitFor();
  await googlePage.getByRole("link",{name:"Sign in",exact:true}).first().click();
  await googlePage.getByRole("dialog",{name:"Sign in"}).getByRole("button",{name:"Continue with Google"}).click();
  await googlePage.waitForFunction(()=>sessionStorage.getItem("native-login-options"));
  assert.deepEqual(await googlePage.evaluate(()=>JSON.parse(sessionStorage.getItem("native-login-options"))),{course:"cpp",google:true,requestDrive:true});
  await googlePage.goto(url+"/c++/index.html?native-test=1#native-google-login");
  await googlePage.getByText(/Signed in as/).waitFor();
  const nativeAccount=await googlePage.evaluate(()=>JSON.parse(localStorage.getItem("cpp-refresh-account-v1")));
  assert.equal(nativeAccount.user.googleSub,googleUser.googleSub);assert.equal(nativeAccount.user.provider,"google");
  assert.equal(nativeAccount.token,"N".repeat(43));assert.ok(!nativeAccount.driveGrant&&!nativeAccount.accessToken);
  assert.equal(new URL(googlePage.url()).hash,"#/settings");
  await googleContext.close();
  console.log("PASS: native packaged Google only, one sign-in including limited Drive, secure one-use bridge result adopts exact account, no Drive token persisted.");
  console.log("PASS: enrolled courses use the existing Android grid and refresh without exposing another account's cards.");
  console.log("PASS: bundled course A→B, second course, automatic reconnect and foreground refresh, racing stale response, offline snapshots, isolated progress and tablet width.");
 }finally{releaseFirst();release();await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
