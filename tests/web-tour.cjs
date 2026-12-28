const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
(async()=>{
 const {homePage}=await import("../worker/src/home.js"),published=require("../worker/published/course-catalog-v1.json"),home=homePage(published.courses,{website:true,authProvider:"google"});
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{for(const [width,height,dark] of [[1280,900,false],[390,844,true],[320,568,false],[568,320,true]]){
  const ctx=await browser.newContext({viewport:{width,height},colorScheme:dark?"dark":"light"}),errors=[],writes=[];
  await ctx.route("**/*",async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin===api){if(r.method()!=="GET"&&r.method()!=="OPTIONS")writes.push(r.method()+" "+u.pathname);return route.fulfill({headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account, Authorization"},json:u.pathname==="/auth-config"?{enabled:true,authProvider:"google"}:u.pathname==="/web-session"?{enabled:true,user:null,authProvider:"google"}:{schemaVersion:1,courses:[],books:[]}});}
   if(u.origin!==origin)return route.abort();if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:home});
   const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,"")||"index.html");
   if(f.startsWith(ROOT+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({contentType:({".js":"application/javascript",".mjs":"application/javascript",".css":"text/css",".html":"text/html",".json":"application/json"})[path.extname(f)]||"application/octet-stream",path:f});
   return route.fulfill({status:404,body:"fixture"});
  });
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/");const tour=page.getByRole("dialog",{name:"Find your next course"});await tour.waitFor();
  const panel=page.locator(".som-tour"),heading=panel.locator("h2"),storage=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>!k.includes("-tour-v")).map(k=>[k,localStorage.getItem(k)])));
  assert.equal(await tour.getAttribute("aria-modal"),"false");assert.equal(await panel.getByText("Quick tour · 1 of 5").count(),1);
  const before=await storage();assert.equal(await panel.getByRole("button",{name:"Skip tour"}).isEnabled(),true);
  for(let i=1;i<=5;i++){
   const b=await panel.boundingBox();assert(b&&b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<=height+1,JSON.stringify({b,width,height,i}));
   assert.equal(await panel.getByText("Quick tour · "+i+" of 5").count(),1);
   await panel.getByRole("button",{name:i===5?"Finish":"Next"}).click();
  }
  await panel.waitFor({state:"hidden"});assert.equal(await page.locator(".som-tour-highlight").count(),0);
  assert.deepEqual(await storage(),before);assert.deepEqual(writes,[]);
  await page.reload();await panel.waitFor({state:"hidden"});
  await page.locator("footer [data-som-tour-replay]").click();await heading.waitFor();assert.equal(await heading.evaluate(e=>e===document.activeElement),true);
  await page.keyboard.press("Escape");await panel.waitFor({state:"hidden"});assert.equal(await page.locator("footer [data-som-tour-replay]").evaluate(e=>e===document.activeElement),true);
  await page.locator("footer [data-som-tour-replay]").click();await panel.getByRole("button",{name:"Next"}).click();
  await page.goto(origin+"/c++/#/day/1");await panel.getByText("Quick tour · 2 of 5").waitFor();
  await panel.getByRole("button",{name:"Later"}).click();await panel.waitFor({state:"hidden"});
  await page.goto(origin+"/c++/#/settings");const replay=page.locator("#view [data-som-tour-replay]");await replay.waitFor();
  // The tour names its button a frame after Settings draws it.
  await replay.filter({hasText:/^Resume tour$/}).waitFor({timeout:5000});
  // Create a course loads beside Your account; it must not close the tour.
  await page.getByRole("button",{name:"Create a course",exact:true}).waitFor();
  await replay.click();await panel.getByText("Quick tour · 2 of 5").waitFor();await page.getByRole("button",{name:"Create a course",exact:true}).evaluate(n=>n.scrollIntoView({block:"center"}));await page.waitForTimeout(150);assert.equal(await panel.isVisible(),true,"Tour stays open next to Create a course");await panel.getByRole("button",{name:"Skip tour"}).click();
  await page.reload();await panel.waitFor({state:"hidden"});assert.deepEqual(errors,[]);
  await ctx.close();
 }
 }finally{await browser.close();}
 console.log("PASS Learn actual homepage/course, five-step responsive tour, keyboard and skip/persist/replay across routes, no account or data mutation.");
})().catch(e=>{console.error(e);process.exitCode=1});
