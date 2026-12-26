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
      await device.exposeFunction("account",async(...args)=>{try{return await account(...args);}catch(e){console.error("ACCOUNT ERROR",e);throw e;}});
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
    await init(first,fixture(2));await init(second,fixture(2));await first.evaluate(s=>window.pdfFixture=s,fixture(2));


    // Run the actual PDF reader and annotation storage. OCR response alone
    // is mocked here; the separate local-model test exercises genuine inference.
    await first.evaluate(async()=>{
      const {extendOutline}=await import("/ink-layer.mjs?v=2");
      const make=(x,y,page,extra={})=>{
        const m={inkId:crypto.randomUUID(),created:Date.now(),page,brush:"pen",tool:"pen",width:.004,color:[20,30,40],opacity:1,
          points:[x,y,x+.012,y+.035,x+.023,y+.001],outlines:[],...extra};
        m.samples=Array.from({length:m.points.length/2},(_,i)=>[i*10,.5,-1,-1]).flat();
        extendOutline(m,480/364);return m;
      };
      const l=await openLayer(1);window.originals=[];
      for(let i=0;i<10;i++)window.originals.push(make(.1+i*.04,.23,1));
      window.originals.push(make(.08,.5,1,{brush:"highlight",tool:"highlight",opacity:.36,points:[.08,.5,.6,.51]}));
      window.originals.push(make(.08,.56,1,{points:[.08,.56,.6,.56]}));
      window.page2=make(.12,.2,2);
      await l.edit([...window.originals,window.page2]);
      window.seedSync=await l.sync();l.releasePage(1);
      window.learnHandwritingCleanup=true;window.mode="good";window.recognitions=0;
      window.learnIOSHandwritingBridge={
        status:async()=>({available:true,ready:true,requiresDownload:false,engine:"ios-vision"}),
        recognizeImage:async args=>{window.recognitions++;
          if(window.mode==="fail")throw Error("Model failed");
          if(window.mode==="late")await new Promise(resolve=>window.releaseOCR=resolve);
          return {candidates:["robot notes","robot votes"],confidence:window.mode==="uncertain"?.4:.99};
        }};
    });
    assert.match(await first.evaluate(()=>seedSync),/Synced to your account/);
    await open(first);
    const original=await first.evaluate(async()=>await layer.loadPage(1));
    assert.equal(original.length,12);
    assert.equal(await first.evaluate(ms=>layer.hasMarks(ms.map(m=>({id:m.inkId,page:m.page}))),original),true);
    await first.locator("#clean-ink").click();
    await status(first).filter({hasText:"Cleaned 1 text group"}).waitFor();
    assert.equal(await first.locator(".handwriting-review").count(),0);
    const cleaned=await first.evaluate(async()=>await layer.loadPage(1));
    assert.equal(cleaned.length,3);
    assert.equal(await first.evaluate(ms=>layer.hasMarks(ms.map(m=>({id:m.inkId,page:m.page}))),original),false);
    const copy=cleaned.find(m=>m.tool==="handwriting-cleanup");assert.ok(copy&&copy.outlines.length>1);
    for(const m of original.filter(m=>m.brush==="highlight"||m.points[0]===.08))assert.deepEqual(cleaned.find(x=>x.inkId===m.inkId),m);
    assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(2)),[await first.evaluate(()=>window.page2)]);
    await first.locator("#save").click();await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await open(second);
    await second.waitForFunction(async expected=>{await layer.sync();const marks=await layer.loadPage(1);return marks.length===expected.length&&expected.every(m=>marks.some(v=>v.inkId===m.inkId));},cleaned,{timeout:15000});
    assert.deepEqual(await second.evaluate(async()=>await layer.loadPage(1)),cleaned);
    const exported=await first.evaluate(async()=>{
      const marks=await layer.loadPage(1);
      const blob=await fetch("data:application/pdf;base64,"+btoa(window.pdfFixture)).then(r=>r.blob());
      const lib=await import("/vendor/pdfjs/pdf.min.mjs"),editor=await import("/annotate.mjs");
      const output=await editor.writeTabletInk(lib,blob,marks,"out.pdf");
      const doc=await lib.getDocument({data:new Uint8Array(await output.arrayBuffer())}).promise;
      try{return (await (await doc.getPage(1)).getAnnotations()).length;}finally{await doc.destroy();}
    });assert.equal(exported,3);
    // Each recognized group is one text box whose text syncs; earlier builds
    // (no text=1) receive the same mark without the text field.
    assert.equal(copy.text,"robot notes");
    assert.equal((await second.evaluate(async()=>await layer.loadPage(1))).find(m=>m.inkId===copy.inkId).text,"robot notes");
    const {decodeInkPage}=await import("../ink-wire.mjs");
    const raw=async query=>decodeInkPage(Uint8Array.from((await account("/books/emc/ink?doc="+(await first.evaluate(()=>hash))+"&v=2&page=1"+query)).body)).changes.map(r=>r.mark).find(m=>m?.inkId===copy.inkId);
    assert.equal((await raw("&text=1")).text,"robot notes");
    const legacy=await raw("");assert.equal("text" in legacy,false);assert.deepEqual(legacy.outlines,copy.outlines);
    // Move + tap edits a text box in place; Undo brings back the previous text.
    await first.locator('[data-tool="move"]').click();
    const tap=await first.evaluate(({copy})=>{let l=1,t=1,r=0,b=0;for(const ring of copy.outlines)for(let i=0;i<ring.length;i+=2){l=Math.min(l,ring[i]);r=Math.max(r,ring[i]);t=Math.min(t,ring[i+1]);b=Math.max(b,ring[i+1]);}
      const box=document.querySelector('.ink-paper[data-page="1"] canvas[data-ink="active"]').getBoundingClientRect();return {x:box.left+(l+r)/2*box.width,y:box.top+(t+b)/2*box.height};},{copy});
    await first.mouse.click(tap.x,tap.y);
    const field=first.locator(".text-box-edit input");await field.waitFor();assert.equal(await field.inputValue(),"robot notes");
    await field.fill("robot nodes, fixed");await first.locator(".text-box-edit #save-text").click();
    await status(first).filter({hasText:"Text box updated"}).waitFor();
    const edited=(await first.evaluate(async()=>await layer.loadPage(1))).filter(m=>m.tool==="handwriting-cleanup");
    assert.equal(edited.length,1);assert.equal(edited[0].text,"robot nodes, fixed");assert.notEqual(edited[0].inkId,copy.inkId);
    await first.locator("#save").click();await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await second.waitForFunction(async()=>{await layer.sync();return (await layer.loadPage(1)).some(m=>m.text==="robot nodes, fixed");},null,{timeout:15000});
    await first.locator("#undo").click();await status(first).filter({hasText:"Previous text restored"}).waitFor();
    const back=(await first.evaluate(async()=>await layer.loadPage(1))).filter(m=>m.tool==="handwriting-cleanup");
    assert.equal(back.length,1);assert.equal(back[0].text,"robot notes");assert.deepEqual(back[0].outlines,copy.outlines);
    await first.locator('[data-tool="pen"]').click();
    await first.locator("#undo").click();await status(first).filter({hasText:"Original handwriting restored"}).waitFor();
    const restored=await first.evaluate(async()=>await layer.loadPage(1));
    const geometry=ms=>ms.map(({inkId,...m})=>JSON.stringify(m)).sort();
    assert.deepEqual(geometry(restored),geometry(original));
    assert.equal(restored.some(m=>m.inkId===copy.inkId),false);
    assert.equal(restored.filter(m=>original.some(o=>o.inkId===m.inkId)).length,2);
    await first.locator("#save").click();await status(first).filter({hasText:"Synced to your account"}).waitFor();
    await close(second);await open(second);
    await second.waitForFunction(async expected=>{await layer.sync();const marks=await layer.loadPage(1);return marks.length===expected.length&&expected.every(m=>marks.some(v=>v.inkId===m.inkId));},restored,{timeout:15000});
    assert.deepEqual(geometry(await second.evaluate(async()=>await layer.loadPage(1))),geometry(original));
    // Uncertain native Vision must not trigger a second model download.
    first.removeAllListeners("dialog");first.on("dialog",d=>{confirms.push(d.message());d.dismiss()});
    await first.evaluate(()=>window.mode="uncertain");await first.locator("#clean-ink").click();
    await status(first).filter({hasText:"Original ink is unchanged"}).waitFor();assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),restored);
    await first.evaluate(()=>window.mode="late");await first.locator("#clean-ink").click();await first.waitForFunction(()=>typeof window.releaseOCR==="function");
    await first.locator("#cancel-cleanup").click();await first.evaluate(()=>releaseOCR());
    await status(first).filter({hasText:"Cleanup cancelled"}).waitFor();assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),restored);
    await first.evaluate(()=>window.mode="fail");await first.locator("#clean-ink").click();
    await status(first).filter({hasText:"Couldn’t clean handwriting"}).waitFor();assert.deepEqual(await first.evaluate(async()=>await layer.loadPage(1)),restored);
    await close(first);await open(first);assert.deepEqual(geometry(await first.evaluate(async()=>await layer.loadPage(1))),geometry(original));
    console.log("PASS: automatic in-place cleanup into editable text boxes (edit, sync, legacy-client fallback, undo), current page only, exact original geometry recovery, v2 sync/export, uncertainty, late cancellation, model failure.");
  }finally{
    sqlite?.close();await browser.close();server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
