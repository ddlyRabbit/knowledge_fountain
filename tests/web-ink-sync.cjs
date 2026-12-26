// node tests/web-ink-sync.cjs
// Test the real Web PDF editor and v2 sync layer, using production Worker
// routes backed by an in-memory SQLite DB (no production data).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {randomUUID}=require("node:crypto");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,"..");
function fixture(pages=1){
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids ["+Array.from({length:pages},(_,i)=>i+3+" 0 R").join(" ")+"] /Count "+pages+" >>",
    ...Array(pages).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 364 480] /Resources << >> >>")];
  let pdf="%PDF-1.4\n";const offsets=[];
  objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
  const xref=pdf.length;
  pdf+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n"+offsets.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("");
  return pdf+"trailer\n<< /Size "+(objects.length+1)+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
}
const mime={".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".html":"text/html"};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://x");
  if(url.pathname==="/")return res.writeHead(200,{"Content-Type":"text/html"}).end('<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/learn.css"><body></body>');
  const file=path.resolve(ROOT,"."+url.pathname);
  if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file))return res.writeHead(404).end();
  res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream"}).end(fs.readFileSync(file));
});
(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const origin="http://127.0.0.1:"+server.address().port;
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
  let sqlite;
  try{
    const {DatabaseSync}=require("node:sqlite");
    const {default:worker}=await import("../worker/src/index.js");
    const {sha256Hex}=await import("../worker/src/s3.js");
    const {encodeInkChanges}=await import("../ink-wire.mjs");
    sqlite=new DatabaseSync(":memory:");
    const DB={
      prepare(sql){
        function bound(args){
          return {bind(...params){return bound(params)},async first(){return sqlite.prepare(sql).get(...args)||null},
            async all(){return{results:sqlite.prepare(sql).all(...args)}},async run(){return sqlite.prepare(sql).run(...args)}};
        }return bound([]);
      },
      async batch(list){return Promise.all(list.map(s=>s.run()))}
    };
    const token="test_ink_profile_000000000001";
    await worker.fetch(new Request("https://api.societyofmind.co/me"),{DB});
    sqlite.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(12,"learner",0,0);
    sqlite.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(await sha256Hex(token),12,0,Date.now()+3600000);
    const calls=[];
    let heldPut=null, holdNextPut=false, heldRead=null, holdReads=false;
    async function account(url,{method="GET",headers={},body=null}={}){
      const parsed=new URL(url,"https://api.societyofmind.co");
      assert.equal(parsed.searchParams.get("v"),"2");
      const page=Number(parsed.searchParams.get("page"));
      calls.push({url,method,page,body:body?.length});
      if(method==="PUT"&&holdNextPut){
        holdNextPut=false;await new Promise(resolve=>heldPut=resolve);heldPut=null;
      }
      if(method==="GET"&&page===1&&holdReads)await new Promise(resolve=>heldRead=resolve);
      const response=await worker.fetch(new Request(parsed,{method,body:body===null?undefined:Uint8Array.from(body),headers:{...headers,Authorization:"Bearer "+token}}),{DB});
      return{status:response.status,body:Array.from(new Uint8Array(await response.arrayBuffer())),headers:Object.fromEntries(response.headers)};
    }
    async function init(device,bytes,book="emc"){
      await device.goto(origin+"/");
      await device.exposeFunction("account",account);
      await device.evaluate(async({bytes,book})=>{
        const {digest,openLayer}=await import("/ink-layer.mjs?v=2");
        const editor=await import("/annotate.mjs");
        const lib=await import("/vendor/pdfjs/pdf.min.mjs");
        lib.GlobalWorkerOptions.workerSrc=location.origin+"/vendor/pdfjs/pdf.worker.min.mjs";
        const blob=new Blob([bytes],{type:"application/pdf"}),hash=await digest(blob);
        const request=async(url,{method="GET",headers={},body}={})=>{
          if(window.offline)throw Error("Offline");
          let binary=body===undefined?null:Array.from(new Uint8Array(await new Response(body).arrayBuffer()));
          const result=await account(url,{method,headers,body:binary});
          return new Response(Uint8Array.from(result.body),{status:result.status,headers:result.headers});
        };
        window.hash=hash;window.openLayer=(n=1)=>openLayer(["12","cpp",book],hash,request,{page:n});
        window.show=async(n=1,readOnly=false)=>{
          window.layer=await openLayer(["12","cpp",book],hash,request,{page:n});
          await editor.openReader(lib,blob,n,"Sync.pdf",{key:"shared-"+book,layer:window.layer,readOnly});
        };
      },{bytes,book});
    }
    const ready=(p,n=1)=>p.locator('.ink-paper[data-page="'+n+'"][data-ready][data-ink-ready]').waitFor();
    const pixels=(p,n=1)=>p.locator('.ink-paper[data-page="'+n+'"] canvas[data-ink="finished"]').evaluate(c=>c.toDataURL());
    const stroke=async(p,y=0)=>{
      const box=await p.locator('.ink-paper[data-ready] canvas[data-ink="active"]').first().boundingBox();
      await p.mouse.move(box.x+35,box.y+45+y);await p.mouse.down();await p.mouse.move(box.x+105,box.y+70+y,{steps:6});await p.mouse.up();
    };
    const open=async(p,n=1)=>{await p.evaluate(n=>show(n),n);await ready(p,n);};
    const close=async p=>{await p.locator("#close").click();await p.locator(".ink-reader").waitFor({state:"detached"})};
    const status=p=>p.locator(".ink-reader [role=status]");
    const first=await browser.newPage({viewport:{width:1100,height:900}});
    const second=await browser.newPage({viewport:{width:1100,height:900}});
    const confirms=[];first.on("dialog",d=>{confirms.push(d.message());d.accept()});
    await init(first,fixture());await init(second,fixture());

    // The visible PDF, including cached ink, opens without waiting for the
    // first account GET. A held upload must not block a second stroke or close.
    holdReads=true;await open(first);
    for(let i=0;i<40&&!heldRead;i++)await new Promise(r=>setTimeout(r,25));
    assert.ok(heldRead,"initial page opened while a real GET was held");
    holdReads=false;heldRead();heldRead=null;
    holdNextPut=true;
    await stroke(first);
    await status(first).filter({hasText:"Saved on this device"}).waitFor();
    await first.locator("#save").click();
    for(let i=0;i<80&&!heldPut;i++)await new Promise(r=>setTimeout(r,25));
    assert.ok(heldPut,"first upload was still held");
    await first.waitForFunction(()=>document.querySelector(".ink-reader [role=status]").textContent.includes("Syncing"));
    await stroke(first,90);
    assert.ok(await first.locator("#undo").isEnabled());
    const localPixels=await pixels(first);
    await close(first);assert.deepEqual(confirms,[]);
    // A warm cached open must not wait behind the old reader's held upload.
    await open(first);
    assert.equal(await pixels(first),localPixels);
    heldPut?.();
    await first.locator("#save").click();
    await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await open(second);
    await second.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,localPixels);
    const fromWeb=await second.evaluate(async()=>await layer.loadPage(1));
    assert.equal(fromWeb.length,2);assert.ok(fromWeb[0].samples.length>4&&fromWeb[0].outlines.length>1);
    await close(second);

    // An expired membership must not strand existing marks or PDF export.
    // Opening in read-only mode cannot add/erase/clean marks.
    await second.evaluate(()=>show(1,true));await ready(second);
    await second.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,localPixels);
    assert(await second.locator('[data-tool="pen"]').isDisabled());
    assert(await second.locator('[data-tool="erase"]').isDisabled());
    assert(await second.locator('#clean-ink').isDisabled());
    await stroke(second,30);
    assert.equal((await second.evaluate(()=>layer.loadPage(1))).length,2);
    await second.locator('#download').click();await second.getByRole('button',{name:'Save PDF',exact:true}).waitFor();const [download]=await Promise.all([second.waitForEvent('download'),second.getByRole('button',{name:'Save PDF',exact:true}).click()]);
    assert.equal(fs.readFileSync(await download.path()).subarray(0,5).toString(),'%PDF-');
    await close(second);
    // A second device edits while offline and removes one original stroke.
    const native=await second.evaluate(async id=>{
      window.offline=true;const layer=await openLayer(1);
      const mark={inkId:crypto.randomUUID(),created:Date.now(),page:1,brush:"pen",tool:"InputToolType.STYLUS",
        points:[.1,.3,.2,.3],samples:[0,.2,0,1,15,.8,.1,1],width:.015,color:[22,18,206],opacity:1,
        outlines:[[.1,.299,.2,.29,.2,.31,.1,.301]],native:{frame:[0,0,100,100],xy:[10,30,20,30],size:1.5,epsilon:.1,argb:-1,unit:0}};
      await layer.edit([mark],[{id,page:1}]);await layer.sync();
      window.offline=false;await layer.sync();return mark;
    },fromWeb[0].inkId);
    await first.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await first.waitForFunction(()=>{
      const c=document.querySelector('canvas[data-ink="finished"]');
      return c?.getContext("2d").getImageData(Math.round(c.width*.18),Math.round(c.height*.3),1,1).data[3]===255;
    });
    const refreshed=await pixels(first);await close(first);await open(first);await open(second);
    await first.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,refreshed);
    await second.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,refreshed);
    const synced=await second.evaluate(async()=>await layer.loadPage(1));
    assert.deepEqual(synced.find(m=>m.inkId===native.inkId),native);
    assert.equal(synced.some(m=>m.inkId===fromWeb[0].inkId),false);
    assert.equal(synced.length,2);
    // Erase an existing native mark (not one created by this web reader) via
    // the actual eraser control, then verify both devices observe the
    // tombstone. Undo recreates the exact geometry using a fresh UUID.
    await second.locator('[data-tool="erase"]').click();
    const target=await second.locator('canvas[data-ink="active"]').boundingBox();
    await second.mouse.click(target.x+target.width*.18,target.y+target.height*.3);
    await status(second).filter({hasText:"Saved on this device"}).waitFor();
    await second.locator("#save").click();
    await status(second).filter({hasText:"Synced to your account"}).waitFor();
    await first.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await first.waitForFunction(()=>{
      const c=document.querySelector('canvas[data-ink="finished"]');
      return c?.getContext("2d").getImageData(Math.round(c.width*.18),Math.round(c.height*.3),1,1).data[3]===0;
    });
    assert.equal(await second.evaluate(async id=> (await layer.loadPage(1)).some(m=>m.inkId===id),native.inkId),false);
    await second.locator("#undo").click();
    await status(second).filter({hasText:"Saved on this device"}).waitFor();
    await second.locator("#save").click();
    await status(second).filter({hasText:"Synced to your account"}).waitFor();
    const restored=await second.evaluate(async id=>(await layer.loadPage(1)).find(m=>m.native&&m.inkId!==id),native.inkId);
    assert.ok(restored&&restored.inkId!==native.inkId);
    assert.deepEqual({...restored,inkId:native.inkId},native);
    await first.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await first.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,refreshed);

    // Undo remains usable after prior local marks have reached the server.
    await stroke(first,180);
    await status(first).filter({hasText:"Saved on this device"}).waitFor();
    await first.locator("#save").click();
    await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await first.locator("#undo").click();
    assert.equal(await pixels(first),refreshed);
    await close(first);await close(second);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM books").get().n,0);

    // Seed 300 actual annotated PDF pages (6,000 strokes). Each page has
    // distinct ink. No whole-document download on an ordinary page jump.
    const heavy=await browser.newPage({viewport:{width:1100,height:900}});
    await init(heavy,fixture(300),"emc");
    const hash=await heavy.evaluate(()=>window.hash);
    for(let n=1;n<=300;n++){
      const marks=Array.from({length:20},(_,i)=>{
        const y=.08+i*.04,x=.07+(n%10)*.004,points=[],samples=[],top=[],bottom=[];
        // Pressure/timing samples and a nontrivial polygon approximate a
        // real stylus contour rather than a two-point line.
        for(let j=0;j<32;j++){
          const u=x+j*.001,v=y+Math.sin(j*.21)*.0002;
          points.push(u,v);samples.push(j*4,.3+j*.01,j*.003,1.2+j*.007);
          top.push(u,v-.001);bottom.unshift(u,v+.001);
        }
        const mark={inkId:randomUUID(),page:n,created:n*100+i,brush:"pen",tool:"InputToolType.STYLUS",
          points,samples,width:.003,color:[12,20,210],opacity:1,outlines:[[...top,...bottom]],
          native:{frame:[0,0,100,100],xy:points.map(v=>v*100),size:.3,epsilon:.1,argb:-1,unit:0}};
        return{id:mark.inkId,mark};
      });
      const response=await worker.fetch(new Request("https://api.societyofmind.co/books/emc/ink?doc="+hash+"&v=2&page="+n,
        {method:"PUT",headers:{"Content-Type":"application/octet-stream",Authorization:"Bearer "+token},body:encodeInkChanges(marks)}),{DB});
      assert.equal(response.status,200,await response.text());
    }
    const beforeCalls=calls.length;
    await heavy.evaluate(()=>localStorage.removeItem("learn-pdf-layout"));
    await open(heavy,250);
    // PDFs scroll continuously by default, and still ask for the open page first.
    assert.equal(await heavy.locator("#continuous").getAttribute("aria-pressed"),"true");
    assert.ok(await heavy.locator(".ink-paper canvas[data-ink=finished]").count()<=8);
    // The rest of this case measures one page at a time.
    await heavy.locator("#continuous").click();await ready(heavy,250);
    await heavy.waitForFunction(()=>{const c=document.querySelector('canvas[data-ink="finished"]');return c?.getContext("2d").getImageData(Math.floor(c.width*.085),Math.floor(c.height*.08),1,1).data[3]>0});
    assert.equal(await heavy.evaluate(async()=> (await layer.loadPage(250)).length),20);
    const fetched=calls.slice(beforeCalls).filter(c=>c.method==="GET"&&c.page).map(c=>c.page);
    assert.ok(fetched.includes(250));assert.equal(fetched[0],250,"visible page was not fetched first");
    assert.ok(fetched.slice(0,3).every(n=>Math.abs(n-250)<=2),"foreground fetched unrelated annotation pages");
    const page250=await pixels(heavy,250);
    await heavy.locator("#next").click();await ready(heavy,251);
    await heavy.waitForFunction(()=>{const c=document.querySelector('canvas[data-ink="finished"]');return c?.getContext("2d").getImageData(Math.floor(c.width*.09),Math.floor(c.height*.08),1,1).data[3]>0});
    await heavy.locator("#prev").click();await ready(heavy,250);assert.equal(await pixels(heavy,250),page250);
    // Direct page-number navigation and resize are independent of previously
    // visible annotations, and must not materialize the intervening pages.
    const input=heavy.locator('input[aria-label="Page number"]');
    await input.fill("299");await input.press("Enter");await ready(heavy,299);
    await heavy.waitForFunction(()=>{const c=document.querySelector('canvas[data-ink="finished"]');return c?.getContext("2d").getImageData(Math.floor(c.width*.12),Math.floor(c.height*.08),1,1).data[3]>0});
    await input.fill("250");await input.press("Enter");await ready(heavy,250);
    assert.equal(await pixels(heavy,250),page250);
    await heavy.setViewportSize({width:390,height:844});
    await heavy.waitForFunction(()=>{const c=document.querySelector('canvas[data-ink="finished"]');return c&&c.getBoundingClientRect().width<390&&c.getContext("2d").getImageData(Math.floor(c.width*.085),Math.floor(c.height*.08),1,1).data[3]>0});
    await heavy.setViewportSize({width:1100,height:900});await ready(heavy,250);
    await heavy.waitForFunction(expected=>document.querySelector('canvas[data-ink="finished"]').toDataURL()===expected,page250);
    // Cached page geometry is available offline and only the visible canvases
    // belong to the renderer; activating continuous layout does not decode
    // annotation geometry for hundreds of neighboring pages.
    await close(heavy);await heavy.evaluate(()=>window.offline=true);await open(heavy,250);
    assert.equal(await pixels(heavy,250),page250);
    await heavy.locator("#continuous").click();await ready(heavy,250);
    assert.equal(await heavy.locator(".ink-paper").count(),300);
    assert.ok(await heavy.locator(".ink-paper canvas[data-ink=finished]").count()<=8);
    await close(heavy);
    console.log("PASS: incremental Web ink sync, offline/cross-device native geometry & deletion parity, held-upload responsiveness, 300-page/6,000-stroke page jump, cached offline reopen and bounded continuous rendering.");
  }finally{await browser.close();sqlite?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
