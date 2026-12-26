// Actual packaged Android shell: Create a course on the account page, by touch.
// A test-only bridge supplies public
// catalog bytes; no private account or live Google grant is used.
const {chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,"../android/app/build/site/public"),origin="https://learn.societyofmind.co",catalog=fs.readFileSync(path.resolve(root,"../../catalog-test/course-catalog-fixture.json"),"utf8");
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{
  for(const viewport of [{width:412,height:867},{width:1200,height:900}]){
   const c=await browser.newContext({viewport,hasTouch:true});let release;
   const held=new Promise(r=>release=r);await c.exposeBinding("waitCatalog",()=>held);
   await c.addInitScript(body=>{
    const handles=new Map();let next=0;
    window.Capacitor={Plugins:{Tablet:{fetchCourseCatalog:async()=>{
      await waitCatalog();const bytes=new TextEncoder().encode(body),id=String(++next);handles.set(id,bytes);return{id,size:bytes.length};
    },courseCatalogPart:async({id,offset})=>{const all=handles.get(id),end=Math.min(all.length,offset+32768),data=btoa(String.fromCharCode(...all.slice(offset,end)));if(end===all.length)handles.delete(id);return{offset,data};},
    cancelCourseCatalog:async({id})=>handles.delete(id),offlineSession:async()=>{},setBarSurfaces:async()=>{},versionInfo:async()=>({versionCode:1,versionName:"debug"}),offlineInfo:async()=>({entry:null})}}};
   },catalog);
   await c.route("**/*",async route=>{
     const u=new URL(route.request().url());if(u.origin===origin){const f=path.resolve(root,"."+(u.pathname==="/"?"/index.html":u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404});return route.fulfill({path:f,contentType:{".js":"text/javascript",".mjs":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(f)]||"application/octet-stream"});}
     if(u.hostname==="api.societyofmind.co")return route.fulfill({headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"Authorization","Access-Control-Allow-Methods":"GET,OPTIONS"},json:{authProvider:"google",enabled:true,schemaVersion:1,courses:[]}});
     return route.abort();
   });
   try{
    release();
    const page=await c.newPage();await page.goto(origin+"/");await page.locator(".courses > a.course").first().waitFor();
    assert.equal(await page.getByRole("button",{name:"Create a course",exact:true}).count(),0,"Import controls live on the account page");
    await page.goto(origin+"/c++/index.html#/settings");
    const card=page.locator("section.card.create-course"),action=card.getByRole("button",{name:"Create a course",exact:true});await action.waitFor();
    assert.equal(await page.getByRole("heading",{name:"Your account",exact:true}).count(),1);
    await page.evaluate(()=>document.querySelector(".som-tour")?.remove());
    await action.tap();
    await page.locator(".private-course-dialog[open]").waitFor();
    assert.equal(new URL(page.url()).hash,"#/settings");
    console.log("PASS actual packaged Android "+viewport.width+"×"+viewport.height+": Create a course sits beside Your account and opens the import dialog.");
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
