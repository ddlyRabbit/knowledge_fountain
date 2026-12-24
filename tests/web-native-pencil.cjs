// Actual Chromium PDF reader + the iOS host adapter with an artificial native
// bridge. Synthetic samples verify geometry and event routing; real hardware
// Pencil pressure/latency are NOT measured here.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,"..");
function pdf(){
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",...Array(2).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 364 480] /Resources << >> >>")];
 let result="%PDF-1.4\n";const offsets=[];objects.forEach((o,i)=>{offsets.push(result.length);result+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
 const xref=result.length;return result+"xref\n0 5\n0000000000 65535 f \n"+offsets.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
}
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,"http://localhost");if(u.pathname==="/")return res.writeHead(200,{"Content-Type":"text/html"}).end('<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/learn.css"><body></body>');
 const file=path.resolve(ROOT,"."+u.pathname);
 if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.writeHead(200,{"Content-Type":{".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"}[path.extname(file)]||"application/octet-stream"}).end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{window.registrations=[];window.webkit={messageHandlers:{learnPencil:{postMessage:async data=>{registrations.push(data);return {ok:true,generation:data.generation};}}}};});
  await page.goto("http://localhost:"+server.address().port+"/");
  await page.addScriptTag({path:path.join(ROOT,"ios/Resources/native-pencil.js")});
  await page.evaluate(()=>learnPencilHost.activate("12345678-1234-4321-abcd-123456789012"));
  await page.evaluate(async source=>{
   const lib=await import("/vendor/pdfjs/pdf.min.mjs");
   lib.GlobalWorkerOptions.workerSrc="/vendor/pdfjs/pdf.worker.min.mjs";
   const {openReader}=await import("/annotate.mjs"),{digest,openLayer}=await import("/ink-layer.mjs?v=2");
   const blob=new Blob([source],{type:"application/pdf"}),hash=await digest(blob);
   window.layer=await openLayer(["fixture","cpp","native-pencil"],hash,undefined,{page:1});
   await openReader(lib,blob,1,"Pencil fixture.pdf",{key:"native-pencil",layer});
  },pdf());
  await page.locator('.ink-paper[data-page="1"][data-ink-ready]').waitFor();
  await page.waitForFunction(()=>learnPencilHost.isCaptureEnabled(document.querySelector('canvas[data-ink="active"]')),{},{timeout:5000}).catch(async e=>{console.log(await page.evaluate(()=>({registrations,rect:document.querySelector('canvas[data-ink="active"]')?.getBoundingClientRect().toJSON(),width:innerWidth,height:innerHeight,body:document.body.innerText.slice(-300)})),errors);throw e;});
  const region=await page.evaluate(()=>registrations.at(-1).regions[0]);
  assert.ok(region.width>100&&region.clipWidth>100);
  const emit=(phase,reg,samples,pointerId=-56)=>page.evaluate(({phase,reg,samples,pointerId})=>learnPencilHost.receive({phase,regionId:reg.id,epoch:reg.epoch,token:"12345678-1234-4321-abcd-123456789012",pointerId,samples}),{phase,reg,samples,pointerId});
  const sample=(x,y,p,t)=>({x,y,pressure:p,time:t,altitude:1.2,azimuth:.37});
  const act=(reg,action,token="12345678-1234-4321-abcd-123456789012")=>page.evaluate(({reg,action,token})=>learnPencilHost.receive({phase:"action",regionId:reg.id,epoch:reg.epoch,token,action}),{reg,action,token});
  assert.equal(await act(region,"switchEraser","00000000-0000-0000-0000-000000000000"),false);
  assert.equal(await act({...region,epoch:region.epoch+1},"switchEraser"),false);
  assert.equal(await act(region,"runSystemShortcut"),false);
  assert.equal(await act(region,"switchEraser"),true);
  assert.equal(await page.locator('[data-tool="erase"]').getAttribute("aria-pressed"),"true");
  assert.equal(await act(region,"switchEraser"),true);
  assert.equal(await page.locator('[data-tool="pen"]').getAttribute("aria-pressed"),"true");
  await page.locator('[data-tool="highlight"]').click();
  assert.equal(await act(region,"switchPrevious"),true);
  assert.equal(await page.locator('[data-tool="pen"]').getAttribute("aria-pressed"),"true");
  assert.equal(await act(region,"showContextualPalette"),true);
  await page.getByRole("dialog",{name:"Pencil tools"}).getByRole("button",{name:"Red",exact:true}).click();
  assert.equal(await page.locator('input[type="color"]').inputValue(),"#bb2929");
  await page.waitForFunction(()=>learnPencilHost.isCaptureEnabled(document.querySelector('canvas[data-ink="active"]')));
  const currentRegion=await page.evaluate(()=>registrations.at(-1).regions[0]);

  // A duplicate WebKit Pencil pointer is ignored while native capture is acknowledged.
  await page.evaluate(()=>document.querySelector('canvas[data-ink="active"]').dispatchEvent(new PointerEvent("pointerdown",{pointerType:"pen",pointerId:3,button:0,clientX:100,clientY:100,bubbles:true})));
  assert.equal(await page.evaluate(({region})=>learnPencilHost.receive({phase:"begin",regionId:region.id,epoch:region.epoch,token:"00000000-0000-0000-0000-000000000000",pointerId:-56,samples:[]}),{region}),false);
  assert.equal(await emit("begin",currentRegion,[sample(.12,.16,.2,100)]),true);
  assert.equal(await act(currentRegion,"switchEraser"),false,"do not change tools while a native stroke is active");
  assert.equal(await emit("move",currentRegion,[sample(.15,.17,.4,103),sample(.20,.19,.8,107)]),true);
  assert.equal(await emit("end",currentRegion,[sample(.25,.20,.6,111)]),true);
  await page.waitForFunction(async()=> (await layer.loadPage(1)).length===1);
  const first=await page.evaluate(async()=> (await layer.loadPage(1))[0]);
  assert.equal(first.points.length,8);
  for(let i=0;i<8;i++)assert.ok(Math.abs(first.points[i]-[.12,.16,.15,.17,.20,.19,.25,.20][i])<1e-8);
  assert.deepEqual([first.samples[1],first.samples[5],first.samples[9],first.samples[13]],[.2,.4,.8,.6]);
  await page.locator("#undo").click();await page.waitForFunction(async()=> (await layer.loadPage(1)).length===0);
  await page.locator("#next").click();await page.locator('.ink-paper[data-page="2"][data-ink-ready]').waitFor();
  await page.waitForFunction(()=>learnPencilHost.isCaptureEnabled(document.querySelector('canvas[data-ink="active"]')));
  assert.equal(await emit("begin",region,[sample(.1,.1,.5,300)]),false,"stale region rejected");
  assert.equal(await act(currentRegion,"switchEraser"),false,"stale action rejected");
  const next=await page.evaluate(()=>registrations.at(-1).regions[0]);
  assert.notEqual(next.id,region.id);assert.equal(await emit("begin",next,[sample(.2,.2,.3,400)]),true);
  assert.equal(await emit("move",next,[sample(.3,.3,.7,410)]),true);
  assert.equal(await emit("cancel",next,[]),true);
  await page.waitForFunction(async()=> (await layer.loadPage(2)).length===1);
  assert.equal(await page.evaluate(async()=> (await layer.loadPage(1)).length),0);
  // Disable the native registration, but ordinary mouse/finger paths remain.
  await page.locator('[data-tool="move"]').click();
  await page.waitForFunction(()=>!learnPencilHost.isCaptureEnabled(document.querySelector('canvas[data-ink="active"]')));
  await page.locator('[data-tool="pen"]').click();
  const box=await page.locator('canvas[data-ink="active"]').boundingBox();
  await page.mouse.move(box.x+30,box.y+30);await page.mouse.down();await page.mouse.move(box.x+90,box.y+65,{steps:8});await page.mouse.up();
  await page.waitForFunction(async()=> (await layer.loadPage(2)).length===2);
  await page.locator("#download").click();
  const options=page.getByRole("region",{name:"PDF export options"});
  await options.getByLabel("Pages").selectOption("range");
  await options.getByRole("textbox",{name:"Page range"}).fill("3");
  await options.getByRole("button",{name:"Save PDF"}).click();
  assert.match(await options.getByRole("status").innerText(),/within 1–2/);
  await options.getByLabel("Pages").selectOption("current");
  const downloading=page.waitForEvent("download");
  await options.getByRole("button",{name:"Save PDF"}).click();
  const received=await downloading;
  assert.match(received.suggestedFilename(),/-selected-pages\.pdf$/);
  const {PDFDocument}=await import(ROOT+"/vendor/pdf-lib.mjs");
  const selected=await PDFDocument.load(fs.readFileSync(await received.path()));
  assert.equal(selected.getPageCount(),1);
  const {PDFName,PDFArray}=await import(ROOT+"/vendor/pdf-lib.mjs");
  assert.equal(selected.getPage(0).node.lookupMaybe(PDFName.of("Annots"),PDFArray).size(),2);
  // Native/share capability is represented by the actual browser Share API
  // fixture, not a third-party delivery. Full PDF retains its two pages.
  await page.evaluate(()=>{
    Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>true});
    Object.defineProperty(navigator,"share",{configurable:true,value:async data=>{window.__sharedPdf=data.files[0];}});
  });
  await page.locator("#download").click();await options.getByLabel("Pages").selectOption("all");await options.getByRole("button",{name:"Share PDF"}).click();
  await page.waitForFunction(()=>window.__sharedPdf instanceof File);
  const shared=await page.evaluate(async()=>{const {PDFDocument,PDFName,PDFArray}=await import("/vendor/pdf-lib.mjs");const d=await PDFDocument.load(await window.__sharedPdf.arrayBuffer());return {type:window.__sharedPdf.type,pages:d.getPageCount(),marks:d.getPages().map(p=>p.node.lookupMaybe(PDFName.of("Annots"),PDFArray)?.size()||0)};});
  assert.deepEqual(shared,{type:"application/pdf",pages:2,marks:[0,2]});
  assert.equal(await page.evaluate(async()=> (await layer.loadPage(2)).length),2,"export does not alter journal");
  await page.locator("#close").click();await page.locator(".ink-reader").waitFor({state:"detached"});
  await page.waitForFunction(()=>registrations.at(-1).regions.length===0);
  assert.deepEqual(errors,[]);
  console.log("PASS: native Pencil settings action routing, palette, wrong-token/stale/active-stroke rejection, coalesced samples, normalized v2 geometry and pressure, no duplicate DOM stroke, undo/page isolation, stale registration rejected, fallback mouse path and disposal.");
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
