const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
(async()=>{
 const {homePage}=await import("../worker/src/home.js");
 const {privacyPage}=await import("../worker/src/privacy.js");
 const {summaryPage}=await import("../worker/src/discovery.js");
 const published=require("../worker/published/course-catalog-v1.json");
 const home=homePage(published.courses,{website:true,authProvider:"google"});
 assert.match(home,/data-auth-provider="google"/);
 assert.match(home,/aria-label="Sign in with Google"/);
 assert.ok(!home.slice(0,home.indexOf("<script")).includes("Sign in with GitHub"));
 const priv=privacyPage({authProvider:"google"});
 assert.match(priv,/What Google sign-in shares/);
 assert.match(priv,/decline Drive access and still use your Learn account/);
 assert.match(priv,/encrypted one-use handoff/);
 const summary=summaryPage({path:"/courses/fixture/",title:"Fixture",description:"Fixture",id:"fixture"},{authProvider:"google"});
 assert.match(summary,/>Sign in with Google<\/a>/);
 assert.ok(!summary.includes("Sign in with GitHub"));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 const user={id:1000000000000001,login:"Google fixture Learner",avatar:null,provider:"google",googleSub:"111111222222333333444"};
 let signed=false;const ctx=await browser.newContext();
 const errors=[];
 try{
  await ctx.route("**/*",async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin===api){
    const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account, Authorization","Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS","Cache-Control":"no-store"};
    if(r.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/auth-config")return route.fulfill({headers,json:{enabled:true,authProvider:"google"}});
    if(u.pathname==="/web-session"){
      if(r.method()==="DELETE"){assert.equal(r.headers()["x-learn-account"],String(user.id));signed=false;}
      return route.fulfill({headers,json:{enabled:true,authProvider:"google",user:signed?user:null}});
    }
    if(u.pathname.endsWith("/state"))return route.fulfill({headers,json:{data:null,updated:0,conditional:true}});
    return route.fulfill({headers,json:{books:[],schemaVersion:1,courses:[]}});
   }
   if(u.origin!==origin)return route.abort();
   if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:home});
   const source=u.pathname.replace(/^\/c\+\+\//,"")||"index.html",full=path.resolve(ROOT,source);
   if(full.startsWith(ROOT+path.sep)&&fs.existsSync(full)&&fs.statSync(full).isFile()){
    const mime={".mjs":"application/javascript",".js":"application/javascript",".html":"text/html",".css":"text/css",".json":"application/json"};
    return route.fulfill({contentType:mime[path.extname(full)]||"application/octet-stream",path:full});
   }
   return route.fulfill({status:404,body:"fixture unavailable"});
  });
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/");await page.getByRole("link",{name:"Sign in with Google"}).waitFor();
  assert.equal(await page.getByRole("link",{name:"Sign in with GitHub",exact:true}).count(),0);
  await page.goto(origin+"/c++/#/settings");
  const account=page.locator(".card.account"),google=account.getByRole("link",{name:"Sign in with Google",exact:true}),without=account.getByRole("link",{name:"Sign in and connect Drive (optional)"});
  await google.waitFor();await without.waitFor();
  const normal=new URL(await google.getAttribute("href")),optional=new URL(await without.getAttribute("href"));
  assert.equal(normal.origin,api);assert.equal(normal.pathname,"/login");assert.equal(normal.searchParams.get("drive"),"0");
  assert.equal(optional.pathname,"/login");assert.equal(optional.searchParams.has("drive"),false);
  assert.equal(await page.getByRole("link",{name:"Sign in with GitHub",exact:true}).count(),0);
  await page.goto(origin+"/c++/#/day/1");await page.getByRole("button",{name:/^Read Compilation and linking/}).click();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  const guest=page.locator(".study-notes-panel");await guest.getByRole("link",{name:"Sign in with Google"}).waitFor();
  assert.equal(await guest.getByRole("button",{name:"Connect Google Drive"}).count(),0);
  await guest.getByRole("button",{name:"Close notebook"}).click();
  signed=true;await page.goto(origin+"/c++/#/settings");await page.reload();await page.getByText(/Signed in as/).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("cpp-refresh-account-v1")));
  assert.equal(saved.user.googleSub,user.googleSub);assert.equal(saved.user.provider,"google");assert.equal(saved.cookie,true);
  assert.ok(!saved.token&&!saved.driveGrant&&!saved.accessToken);
  await page.getByRole("button",{name:"Sign out"}).click();
  await account.getByRole("link",{name:"Sign in with Google",exact:true}).waitFor();assert.equal(signed,false);
  assert.deepEqual(errors,[]);
  console.log("PASS: Google-only homepage/course/protected summary and guest Study CTA; explicit identity-only path, same-account cookie identity, no token/grant persistence and sign-out.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
