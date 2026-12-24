// node tests/web-handwriting.cjs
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
        window.show=async(n=1)=>{
          window.layer=await openLayer(["12","cpp",book],hash,request,{page:n});
          await editor.openReader(lib,blob,n,"Sync.pdf",{key:"shared-"+book,layer:window.layer});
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
    await init(first,fixture());await init(second,fixture());await first.evaluate(s=>window.pdfFixture=s,fixture());


    // User's real web reader entry point: original strokes remain unchanged.
    await open(first);await stroke(first);
    await status(first).filter({hasText:"Saved on this device"}).waitFor();
    const original=await first.evaluate(async()=>await layer.loadPage(1));
    assert.equal(original.length,1);
    await first.locator("#clean-ink").click();
    await first.locator(".handwriting-review[open]").waitFor();
    await first.locator("#recognition-status").filter({hasText:"Automatic recognition is unavailable"}).waitFor();
    assert.equal(await first.locator("#recognize").isDisabled(),true);
    assert.equal(await first.locator("#install").isHidden(),true);
    await first.locator(".handwriting-review textarea").fill("A clear handwritten copy");
    await first.locator("#left").fill("12");await first.locator("#top").fill("45");
    assert.ok(await first.locator("#apply").isEnabled());
    await first.locator("#apply").click();
    await first.locator(".handwriting-review").waitFor({state:"detached"});
    await status(first).filter({hasText:"Saved on this device"}).waitFor();
    const copied=await first.evaluate(async()=>await layer.loadPage(1));
    assert.equal(copied.length,2);
    assert.deepEqual(copied.find(m=>m.inkId===original[0].inkId),original[0]);
    const cleanup=copied.find(m=>m.tool==="handwriting-cleanup");
    assert.ok(cleanup&&cleanup.outlines.length>1);
    // A real worker validates and round-trips the new copy as unchanged v2 ink.
    await first.locator("#save").click();
    await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await open(second);
    // Rendered appearance and PDF export both include the exact copy.
    for(const device of [first,second])await device.waitForFunction(()=>{
      const canvas=document.querySelector('canvas[data-ink="finished"]');
      const c=canvas?.getContext("2d");if(!c)return false;
      const rgba=c.getImageData(0,Math.floor(canvas.height*.45),canvas.width,Math.floor(canvas.height*.16)).data;
      return rgba.some((v,i)=>i%4===3&&v>0);
    });
    const received=await second.evaluate(async()=>await layer.loadPage(1));
    assert.deepEqual(received.find(m=>m.tool==="handwriting-cleanup"),cleanup);
    const exported=await first.evaluate(async()=>{
      const marks=await layer.loadPage(1);
      const blob=await fetch("data:application/pdf;base64,"+btoa(window.pdfFixture)).then(r=>r.blob());
      const lib=await import("/vendor/pdfjs/pdf.min.mjs");const editor=await import("/annotate.mjs");
      const output=await editor.writeTabletInk(lib,blob,marks,"out.pdf");
      const doc=await lib.getDocument({data:new Uint8Array(await output.arrayBuffer())}).promise;
      try{return (await (await doc.getPage(1)).getAnnotations()).length;}finally{await doc.destroy();}
    });
    assert.equal(exported,2);
    // Undo the whole generated copy, never the source.
    await first.locator("#undo").click();
    await status(first).filter({hasText:"Saved on this device"}).waitFor();
    assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),original);
    await first.locator("#save").click();
    await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await close(second);await open(second);
    await second.waitForFunction(()=>{const canvas=document.querySelector('canvas[data-ink="finished"]');const c=canvas?.getContext("2d");if(!c)return false;return !c.getImageData(0,Math.floor(canvas.height*.45),canvas.width,Math.floor(canvas.height*.16)).data.some((v,i)=>i%4===3&&v>0);});
    assert.deepEqual(await second.evaluate(async()=>await layer.loadPage(1)),original);
    // Cancel never alters original or emits new ink.
    await first.locator("#clean-ink").click();
    await first.locator(".handwriting-review textarea").fill("Do not insert");
    await first.locator(".handwriting-review #cancel").click();
    assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),original);
    await close(first);await open(first);
    assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),original);
    // Native bridge fixture: no model download until explicit request, and
    // recognized text is reviewed rather than automatically inserted.
    await first.evaluate(()=>{
      let ready=false;window.downloads=0;window.recognitions=0;
      window.Capacitor={Plugins:{HandwritingNative:{
        status:async()=>({available:true,ready,requiresDownload:!ready,engine:"android-digital-ink"}),
        installModel:async()=>{window.downloads++;ready=true;},
        recognizeInk:async args=>{window.recognitions++;if(!args.strokes.length)throw Error("Missing ink");return {candidates:["Robot notes"]};}
      }}};
    });
    await first.locator("#clean-ink").click();
    await first.locator("#install").waitFor({state:"visible"});
    assert.equal(await first.evaluate(()=>window.downloads),0);
    await first.locator("#install").click();
    await first.locator("#recognize").click();
    await first.locator(".handwriting-review textarea").waitFor();
    await first.waitForFunction(()=>document.querySelector(".handwriting-review textarea").value==="Robot notes");
    assert.equal(await first.evaluate(()=>window.downloads),1);
    assert.equal(await first.evaluate(()=>window.recognitions),1);
    // The user can correct the string; cancellation adds no ink at all.
    await first.locator(".handwriting-review textarea").fill("Corrected notes");
    await first.locator(".handwriting-review #cancel").click();
    assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),original);
    // Escape while a confirmed insertion is still persisting must not
    // dismiss the review and falsely report cancellation.
    await first.evaluate(async()=>{
      const {reviewHandwriting}=await import("/handwriting-cleanup.mjs");
      window.reviewResult=null;
      void reviewHandwriting({page:1,aspect:1.4,marks:[],color:[0,0,0],bridge:{},
        commit:()=>new Promise(resolve=>window.releaseReview=resolve)}).then(result=>window.reviewResult=result);
    });
    await first.locator(".handwriting-review textarea").fill("Pending copy");
    await first.locator(".handwriting-review #apply").click();
    await first.waitForFunction(()=>typeof window.releaseReview==="function");
    await first.keyboard.press("Escape");
    assert.ok(await first.locator(".handwriting-review[open]").isVisible());
    assert.equal(await first.evaluate(()=>window.reviewResult),null);
    await first.evaluate(()=>window.releaseReview());
    await first.locator(".handwriting-review").waitFor({state:"detached"});
    assert.equal(await first.evaluate(()=>window.reviewResult),true);
    console.log("PASS: handwriting copy review, real v2 worker sync, export, grouped undo, cancellation; original ink preserved.");
  }finally{
    sqlite?.close();await browser.close();server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
