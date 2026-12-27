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
 assert.match(home,/aria-label="Sign in"/);
 assert.ok(!home.slice(0,home.indexOf("<script")).includes("Sign in with GitHub"));
 const priv=privacyPage({authProvider:"google"});
 assert.match(priv,/What Google sign-in shares/);
 assert.match(priv,/decline Drive access and still use your Learn account/);
 assert.match(priv,/encrypted one-use handoff/);
 const summary=summaryPage({path:"/courses/fixture/",title:"Fixture",description:"Fixture",id:"fixture"},{authProvider:"google"});
 assert.match(summary,/>Sign in<\/a>/);
 assert.ok(!summary.includes("Sign in with GitHub"));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 const user={id:1000000000000001,login:"Google fixture Learner",avatar:null,provider:"google",googleSub:"111111222222333333444"};
 let signed=false,granted=true,tokens=0,root=null,googlePages=0;const drive="https://www.googleapis.com",ctx=await browser.newContext();
 const errors=[];
 try{
  await ctx.route("**/*",async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.hostname==="accounts.google.com"||u.origin===api&&u.pathname==="/login"){googlePages++;return route.abort();}
   if(u.origin==="https://openidconnect.googleapis.com"){assert.equal(r.headers().authorization,"Bearer drive-"+tokens);return route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{sub:user.googleSub}});}
   if(u.origin===drive){
    const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"*"};
    if(r.method()==="OPTIONS")return route.fulfill({status:204,headers:{...headers,"Access-Control-Allow-Headers":"authorization, content-type"}});
    if(u.pathname==="/drive/v3/about")return route.fulfill({headers,json:{user:{permissionId:"p1",displayName:"Fixture"}}});
    if(u.pathname==="/drive/v3/files"&&r.method()==="POST"){const meta=r.postDataJSON();if(meta.appProperties?.somFolder){assert(meta.parents[0]==="root1"||meta.parents[0].startsWith("folder-"));return route.fulfill({headers,json:{id:"folder-"+meta.appProperties.somKey,name:meta.name}});}assert.equal(root,null);root={id:"root1",name:"Workspace",ownedByMe:true,shared:false};return route.fulfill({headers,json:root});}
    if(u.pathname==="/drive/v3/files")return route.fulfill({headers,json:{files:u.searchParams.get("q").includes("soMWorkspacePrivateV1")&&root?[root]:[]}});
    return route.fulfill({status:503,headers,json:{}});
   }
   if(u.origin===api){
    const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account, Authorization","Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS","Cache-Control":"no-store"};
    if(r.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/auth-config")return route.fulfill({headers,json:{enabled:true,authProvider:"google"}});
    if(u.pathname==="/drive/token"){
      assert.equal(r.method(),"POST");assert.equal(r.headers()["x-learn-account"],String(user.id));
      if(!granted||user.provider!=="google")return route.fulfill({status:404,headers,json:{error:"Not connected"}});
      return route.fulfill({headers,json:{accessToken:"drive-"+(++tokens),expiresIn:3600,grantedScopes:["openid","https://www.googleapis.com/auth/drive.file"],googleSub:user.googleSub}});
    }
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
  await page.goto(origin+"/");await page.getByRole("link",{name:"Sign in",exact:true}).waitFor();
  assert.equal(await page.getByRole("link",{name:"Sign in with GitHub",exact:true}).count(),0);
  await page.goto(origin+"/c++/#/settings");
  const account=page.locator(".card.account"),google=page.getByRole("link",{name:"Sign in",exact:true});
  await google.waitFor();await account.waitFor();
  // One button on the page, which first explains what Google will ask for.
  assert.equal(await page.getByRole("link",{name:/sign in/i}).count(),1);assert.equal(await page.getByRole("button",{name:/google|sign in/i}).count(),0);
  const dialog=page.getByRole("dialog",{name:"Sign in"});
  await google.click();await dialog.getByText("Keeps notebooks in your Google Drive").waitFor();assert.equal(googlePages,0);
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
  await dialog.getByRole("button",{name:"Cancel"}).click();assert.equal(await dialog.count(),0);assert.equal(new URL(page.url()).origin,origin);
  await google.click();await dialog.getByRole("button",{name:"Continue with Google"}).click();
  for(let i=0;i<50&&!googlePages;i++)await page.waitForTimeout(50);
  assert.equal(googlePages,1);googlePages=0;await page.goto(origin+"/c++/#/settings");await google.waitFor();
  // One sign-in for Learn and its notebooks.
  const normal=new URL(await google.getAttribute("href"));
  assert.equal(normal.origin,api);assert.equal(normal.pathname,"/login");assert.equal(normal.searchParams.has("drive"),false);
  assert.equal(await account.getByText(/connect Drive/i).count(),0);
  assert.equal(await page.getByRole("link",{name:"Sign in with GitHub",exact:true}).count(),0);
  await page.goto(origin+"/c++/#/day/1");await page.getByRole("button",{name:/^Read Compilation and linking/}).click();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  const guest=page.locator(".study-notes-panel");await guest.getByRole("button",{name:"Sign in"}).waitFor();
  assert.equal(await guest.getByRole("button",{name:"Connect Google Drive"}).count(),0);
  await guest.getByRole("button",{name:"Close notebook"}).click();
  signed=true;await page.goto(origin+"/c++/#/settings");await page.reload();await page.getByText(/Signed in as/).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("cpp-refresh-account-v1")));
  assert.equal(saved.user.googleSub,user.googleSub);assert.equal(saved.user.provider,"google");assert.equal(saved.cookie,true);
  assert.ok(!saved.token&&!saved.driveGrant&&!saved.accessToken);
  // The same sign-in opens the notebook: no connect step, Google page or popup,
  // also after a reload has dropped the short-lived token.
  const popups=[];page.on("popup",p=>popups.push(p));
  const openNotebook=async()=>{
   await page.goto(origin+"/c++/#/day/1");await page.reload();await page.getByRole("button",{name:/^Read Compilation and linking/}).click();
   await page.getByRole("button",{name:"My notebook",exact:true}).click();
  };
  const panel=page.locator(".study-notes-panel"),editor=page.frameLocator(".study-notes-panel iframe");
  for(let i=0;i<2;i++){
   await openNotebook();await editor.locator('#pageFrame[data-page-ready="true"]').waitFor({timeout:20000});
   assert.equal(await panel.getByRole("button",{name:/Google/}).count(),0);
  }
  // After a reload the saved page can show before Drive reconnects behind it.
  for(let i=0;i<100&&tokens<2;i++)await page.waitForTimeout(100);
  assert.ok(tokens>=2);assert.ok(root);assert.equal(googlePages,0);assert.equal(popups.length,0);
  assert.ok(!await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes("drive-1")));
  // Access removed in the Google account: one button, back to Learn's own sign-in.
  granted=false;await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith("som-learn-drive-v1:"))localStorage.removeItem(k);});
  await openNotebook();await panel.getByRole("button",{name:"Continue with Google"}).waitFor();assert.equal(googlePages,0);granted=true;
  await page.goto(origin+"/c++/#/settings");await page.getByRole("button",{name:"Sign out"}).click();
  await google.waitFor();assert.equal(signed,false);
  assert.deepEqual(errors,[]);
  console.log("PASS: Google-only homepage/course/protected summary and guest Study CTA; one sign-in opens notebooks with no second Google step, same-account cookie identity, no token/grant persistence and sign-out.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
