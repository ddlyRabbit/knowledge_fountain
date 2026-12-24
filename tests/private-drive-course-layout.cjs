// Actual packaged Android shell, held catalog response, and touch at the
// exact pre-refresh button coordinates. A test-only bridge supplies public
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
    const page=await c.newPage();await page.goto(origin+"/");
    const action=page.getByRole("button",{name:"Create a course",exact:true});await action.waitFor();
    // Larger line wrapping / text-scale must not let the optional tour cover a stable action.
    await page.addStyleTag({content:".som-tour{min-height:min(290px,calc(100dvh - 28px))}"});
    assert.equal(await page.locator(".courses > a.course").count(),0);
    await action.scrollIntoViewIfNeeded();
    const original=await action.elementHandle(),before=await action.boundingBox(),x=before.x+before.width/2,y=before.y+before.height/2;
    assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest("button")?.textContent,{x,y}),"Create a course");
    assert.ok(await page.evaluate(({x,y,width,height})=>[.15,.5,.85].every(f=>[.15,.5,.85].every(g=>document.elementFromPoint(x+width*f,y+height*g)?.closest("button")?.textContent==="Create a course")),before),"the complete Create CTA remains clickable, not only its center");
    release();await page.locator(".courses > a.course").first().waitFor();
    const after=await action.boundingBox();
    assert.ok(Math.abs(before.y-after.y)<1&&Math.abs(before.x-after.x)<1,"Catalog must not move the import control under the user's finger");
    assert.ok(await original.evaluate(n=>n.isConnected),"Catalog refresh must preserve the original button node");
    assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest("button")?.textContent,{x,y}),"Create a course");
    assert.ok(await page.evaluate(({x,y,width,height})=>[.15,.5,.85].every(f=>[.15,.5,.85].every(g=>document.elementFromPoint(x+width*f,y+height*g)?.closest("button")?.textContent==="Create a course")),before),"the complete Create CTA remains clickable, not only its center");
    await page.touchscreen.tap(x,y);
    await page.locator(".private-course-dialog[open]").waitFor();
    assert.equal(new URL(page.url()).pathname,"/");assert.equal(await action.count(),1);
    console.log("PASS actual packaged Android "+viewport.width+"×"+viewport.height+": held catalog resolves with zero CTA movement; original touch target opens import dialog, not ordinary course.");
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
