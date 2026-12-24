// Actual shared Notebooks editor mounted inside Learn with the native host
// geometry adapter. Only the native Pencil samples and Drive provider are
// synthetic. No production account or course material is accessed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),port=18766,origin="http://localhost:"+port,token="12345678-1234-4321-abcd-123456789012";
(async()=>{
 const server=spawn(process.execPath,["ios/scripts/fixture-server.mjs"],{cwd:ROOT,env:{...process.env,LEARN_FIXTURE_PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let log="";server.stdout.on("data",b=>log+=b);server.stderr.on("data",b=>log+=b);
 let browser;
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin+"/__test/reset")).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.ok((await fetch(origin+"/__test/reset")).ok,log);
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:1180,height:820}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript({content:
   "window.registrations=[];window.webkit={messageHandlers:{learnPencil:{postMessage:async data=>{registrations.push(data);return {ok:true,generation:data.generation};}}}};\n"+
   fs.readFileSync(path.join(ROOT,"ios/Resources/native-pencil.js"),"utf8")+
   "\nif(window.top===window)window.learnPencilHost?.activate("+JSON.stringify(token)+");"
  });
  await page.goto(origin+"/c++/?course=cpp#/day/1");
  await page.getByRole("button",{name:"Watch Compilation and linking · Compiler",exact:true}).click();
  const source=await page.locator(".p-body iframe").elementHandle();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  const iframe=page.frameLocator(".study-notes-panel iframe");
  await iframe.locator("#pageFrame").waitFor({state:"attached"});
  // Hold the real IDB-backed library read *after* openDoc establishes its
  // contextual page but before the editor raster can become writable.
  await iframe.locator("body").evaluate(async()=>{
   const {Library}=await import("/c++/notebooks/src/library.js");
   const original=Library.prototype.list;window.__holdReady=true;
   window.__readyWait=new Promise(r=>window.__releaseReady=r);
   Library.prototype.list=async function(...args){
    if(window.__holdReady&&document.querySelector("#docName")?.textContent.includes("C++"))await window.__readyWait;
    return original.apply(this,args);
   };
  });
  await page.getByRole("button",{name:"Connect Google Drive",exact:true}).click();
  await iframe.locator("#courseContext").getByText("Compilation and linking",{exact:false}).waitFor();
  await iframe.locator("#pageLoading").waitFor({state:"visible"});
  assert.equal(await iframe.locator("#pageFrame").getAttribute("data-page-ready"),"false");
  assert.equal(await iframe.locator("#pageArea").getAttribute("aria-busy"),"true");
  const rawCount=()=>iframe.locator("body").evaluate(async()=>{
   const {Library}=await import("/c++/notebooks/src/library.js"),{InkStore}=await import("/c++/notebooks/src/ink.js"),{inkDocumentId}=await import("/c++/notebooks/src/sync.js");
   const lib=await new Library().open(),ink=await InkStore.open();
   try{
    const tx=lib.db.transaction("docs"),docs=await new Promise((resolve,reject)=>{const req=tx.objectStore("docs").getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    const doc=docs.find(x=>x.title===document.querySelector("#docName").textContent);
    const index=Number(document.querySelector("#pageLabel").textContent.split("/")[0])-1;
    if(!doc||!doc.pages[index])throw Error("Missing contextual page in actual journal");
    return (await ink.getPage(inkDocumentId(doc),doc.pages[index].id)).length;
   }finally{lib.db.close();ink.close();}
  });
  assert.equal(await rawCount(),0);
  await page.setViewportSize({width:390,height:844});
  // Force the real ResizeObserver/reflow while only Library.list is held.
  // It must not publish a ready raster independently of pending openDoc.
  await page.waitForTimeout(350);
  assert.equal(await iframe.locator("#pageFrame").getAttribute("data-page-ready"),"false","Pending document open must remain non-writable across responsive reflow");
  const held=await iframe.locator("#pageLoading").evaluate(el=>{
   const r=el.getBoundingClientRect(),x=r.x+r.width*.5,y=r.y+r.height*.5;
   return {w:r.width,h:r.height,hit:document.elementFromPoint(x,y)?.id};
  });
  assert.ok(held.w>20&&held.h>20);assert.equal(held.hit,"pageLoading");
  assert.equal(await page.evaluate(()=>{
   const c=document.querySelector(".study-notes-panel iframe")?.contentDocument?.querySelector("#inkCanvas");return learnPencilHost.isCaptureEnabled(c);
  }),false);
  const overlay=await iframe.locator("#pageLoading").boundingBox();
  await page.mouse.move(overlay.x+overlay.width*.3,overlay.y+overlay.height*.3);await page.mouse.down();await page.mouse.move(overlay.x+overlay.width*.4,overlay.y+overlay.height*.4,{steps:5});await page.mouse.up();
  assert.equal(await iframe.locator("#pageFrame").getAttribute("data-page-ready"),"false");
  // Even synthetic direct pointer events at the stale canvas are rejected.
  await iframe.locator("#inkCanvas").evaluate(c=>{
   const r=c.getBoundingClientRect();for(const type of ["pointerdown","pointermove","pointerup"])
    c.dispatchEvent(new PointerEvent(type,{pointerId:77,pointerType:"mouse",button:0,buttons:type==="pointerup"?0:1,clientX:r.x+10,clientY:r.y+10,bubbles:true}));
  });
  assert.equal(await rawCount(),0);
  assert.equal(await source.evaluate(n=>n.isConnected),true);
  await page.setViewportSize({width:1180,height:820});
  await iframe.locator("body").evaluate(()=>{window.__holdReady=false;window.__releaseReady();});
  await iframe.locator("#pageFrame[data-page-ready=true]").waitFor();
  // A deferred sync/resize can briefly invalidate an acknowledged region.
  // Wait for the actual ready canvas and its acknowledged native geometry
  // to remain unchanged across the resize debounce, without accepting stale IDs.
  const visible=await page.evaluate(async()=>{
   let stableSince=0,last="",current=null;
   const deadline=performance.now()+3000;
   while(performance.now()<deadline){
    const frame=document.querySelector(".study-notes-panel iframe"),doc=frame?.contentDocument,canvas=doc?.querySelector("#inkCanvas");
    const region=registrations.at(-1)?.regions?.[0],snapshot=learnPencilHost.fixtureSnapshot();
    const good=canvas&&region&&doc.querySelector("#pageFrame").dataset.pageReady==="true"&&doc.querySelector("#pageArea").getAttribute("aria-busy")==="false"&&doc.querySelector("#pageLoading").hidden&&learnPencilHost.isCaptureEnabled(canvas)&&snapshot.some(s=>s.id===region.id&&s.epoch===region.epoch);
    const key=good?JSON.stringify(region):"";
    if(!key||key!==last){stableSince=performance.now();last=key;}
    if(key&&performance.now()-stableSince>=250){
     current={bounds:frame.getBoundingClientRect().toJSON(),region};break;
    }
    await new Promise(r=>requestAnimationFrame(r));
   }
   if(!current)throw Error("Native capture did not settle to acknowledged ready geometry within 3 seconds");
   return current;
  });
  const r=visible.region;assert.ok(r.clipWidth>100&&r.clipHeight>100);
  assert.ok(r.clipLeft>=visible.bounds.left-1&&r.clipTop>=visible.bounds.top-1&&r.clipLeft+r.clipWidth<=visible.bounds.right+1&&r.clipTop+r.clipHeight<=visible.bounds.bottom+1);
  const sample=(x,y,pressure,time)=>({x,y,pressure,time,altitude:1.2,azimuth:.3});
  const send=(phase,samples)=>page.evaluate(({phase,samples,r,token})=>learnPencilHost.receive({phase,regionId:r.id,epoch:r.epoch,token,pointerId:-5678,samples}),{phase,samples,r,token});
  assert.equal(await send("begin",[sample(.12,.12,.22,100)]),true);
  assert.equal(await send("move",[sample(.18,.14,.4,104),sample(.23,.17,.78,108)]),true);
  assert.equal(await send("end",[sample(.28,.20,.5,111)]),true);
  const painted=async()=>await iframe.locator("#baseInkCanvas").evaluate(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3&&x>0));
  for(let i=0;i<100&&!await painted();i++)await page.waitForTimeout(60);
  assert.equal(await painted(),true);
  for(let i=0;i<50&&await rawCount()!==1;i++)await page.waitForTimeout(60);
  assert.equal(await rawCount(),1);
  assert.equal(await source.evaluate(n=>n.isConnected),true);
  // Reopen the same canonical note: the stroke exists in the real journal.
  await page.getByRole("button",{name:"Close notebook",exact:true}).click();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  await iframe.locator("#courseContext").getByText("Compilation and linking",{exact:false}).waitFor();
  await iframe.locator("#pageFrame[data-page-ready=true]").waitFor();
  for(let i=0;i<100&&!await painted();i++)await page.waitForTimeout(60);
  assert.equal(await painted(),true);
  assert.equal(await rawCount(),1);
  assert.equal(await source.evaluate(n=>n.isConnected),true);
  const files=await fetch(origin+"/__test/drive/list",{method:"POST",headers:{"Content-Type":"application/json"},body:'{"prefix":""}'}).then(r=>r.json());
  assert.ok(files.some(f=>/\.bin$/.test(f.path)),"private fixture Drive contains synced ink bytes");
  assert.deepEqual(errors,[]);
  console.log("PASS: delayed embedded page load blocks stale mouse and native Pencil on compact viewport, then exact single durable native stroke, preserves source, close/reopen and fixture Drive sync.");
 }finally{if(browser)await browser.close();server.kill("SIGTERM");}
})().catch(error=>{console.error(error);process.exitCode=1});
