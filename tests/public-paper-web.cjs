// CHROMIUM_PATH=/path/to/chromium node tests/private-course-web.cjs
// The canonical origins are intercepted locally. No account or server is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const owner = { id: 42, login: "fixture-owner" };
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const course = published.courses.find(c=>c.id === "deep-learning-foundations");
function blankPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    ...Array(2).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 350] /Resources <<>> >>")
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((obj, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    return at;
  });
  return Buffer.from(body + `xref\n0 5\n0000000000 65535 f \n${offsets.map(i => String(i).padStart(10,"0") + " 00000 n \n").join("")}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
const pdf = blankPdf();
(async()=>{
  // Use the actual public Worker route, including its asset-prefix rewrites.
  // The private fixture's /c++/ shell would otherwise mask missing scripts.
  const {default:worker}=await import("../worker/src/index.js");
  const {homePage}=await import("../worker/src/home.js");
  const {encodeInkPage,decodeInkChanges}=await import("../ink-wire.mjs");
  const savedFetch=globalThis.fetch;
  let shell,genericShell;
  try {
    globalThis.fetch=async url=>{
      assert.match(String(url),/^https:\/\/ddlyrabbit\.github\.io\/knowledge_fountain\//);
      return new Response(fs.readFileSync(path.join(ROOT,"index.html"),"utf8"),{headers:{"Content-Type":"text/html"}});
    };
    const publicShell=await worker.fetch(new Request(origin+course.path),{});
    assert.equal(publicShell.status,200);
    shell=await publicShell.text();
    assert.match(shell,/src="\/c\+\+\/learn-web-session\.js/);
    const generic=await worker.fetch(new Request(origin+"/c++/?course="+course.id),{});assert.equal(generic.status,200);genericShell=await generic.text();
  } finally {globalThis.fetch=savedFetch;}
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
  try {
    for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
      const context=await browser.newContext({viewport});let who=null;let downloads=0;const uploads=[];
      await context.route("**/*",async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin===origin){
          if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:homePage(published.courses)});
          if(url.pathname===course.path)return route.fulfill({contentType:"text/html",body:shell});
          if(url.pathname==="/c++/")return route.fulfill({contentType:"text/html",body:genericShell});
          if(url.pathname==="/course-catalog/v1.json")return route.fulfill({json:published});
          const full=path.resolve(ROOT,url.pathname.replace(/^\/c\+\+\//,""));
          if(!full.startsWith(ROOT+path.sep)||!fs.existsSync(full)||!fs.statSync(full).isFile())return route.fulfill({status:404});
          return route.fulfill({path:full,contentType:({".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"})[path.extname(full)]||"application/octet-stream"});
        }
        if(url.origin!==api)return route.abort();
        const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account","Access-Control-Allow-Methods":"GET, PUT, OPTIONS"};
        if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
        if(url.pathname==="/web-session")return route.fulfill({headers,json:{enabled:true,authProvider:"github",user:who}});
        if(!who||String(who.id)!==req.headers()["x-learn-account"])return route.fulfill({status:401,headers,json:{}});
        if(url.pathname==="/private-course-catalog/v1.json")return route.fulfill({headers,json:{schemaVersion:1,courses:[]}});
        if(url.pathname==="/courses/"+course.id+"/books")return route.fulfill({headers,json:{books:course.plan.booklist.map(b=>({book:b.id,size:pdf.length,name:b.title+".pdf",updated:1}))}});
        if(url.pathname==="/courses/"+course.id+"/books/instructgpt"){downloads++;return route.fulfill({headers,contentType:"application/pdf",body:pdf});}
        if(url.pathname.endsWith("/ink")){
          assert.equal(url.searchParams.get("v"),"2");
          if(req.method()==="PUT"){
            const changes=decodeInkChanges(req.postDataBuffer());
            uploads.push({path:url.pathname,doc:url.searchParams.get("doc"),account:req.headers()["x-learn-account"],ids:changes.map(c=>c.id)});
            return route.fulfill({headers,json:{saved:changes.length}});
          }
          return url.searchParams.has("index")?route.fulfill({headers,json:{pages:[],more:false}}):route.fulfill({headers,contentType:"application/octet-stream",body:Buffer.from(encodeInkPage([],false))});
        }
        return route.fulfill({headers,json:url.pathname.endsWith("/state")?{data:null,updated:0,conditional:true}:{books:[]}});
      });
      const page=await context.newPage();
      page.on("pageerror",e=>console.error("PAGE ERROR",e.stack||e.message));
      page.on("dialog",async d=>{console.error("UNEXPECTED DIALOG",d.type(),d.message());await d.dismiss();});
      const closeReader=async reader=>{
        const close=reader.getByRole("button",{name:"Close PDF editor",exact:true});
        const instance=await reader.elementHandle();
        await page.evaluate(()=>{
          window.paperCloseTrace=[];
          const record=e=>window.paperCloseTrace.push([e.type,e.target?.tagName,e.target?.id,e.clientX,e.clientY]);
          for(const type of ["pointerdown","pointerup","click","close","cancel"]) document.addEventListener(type,record,true);
        });
        console.log("Header geometry",viewport,await page.evaluate(()=>{
  const header=document.querySelector(".ink-reader header"), cs=getComputedStyle(header);
  const info=e=>({tag:e.tagName,id:e.id,text:e.textContent?.slice(0,60),rect:e.getBoundingClientRect().toJSON(),position:getComputedStyle(e).position,transform:getComputedStyle(e).transform,z:getComputedStyle(e).zIndex});
  const close=header.querySelector("#close"),r=close.getBoundingClientRect();
  return {header:info(header),display:cs.display,grid:cs.gridTemplateColumns,children:[...header.children].map(info),hits:document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).slice(0,5).map(info)};
}));
        await close.click();
        try {await reader.waitFor({state:"detached",timeout:6000});}
        catch(e){
          console.error("Original reader connected",await instance.evaluate(e=>e.isConnected).catch(()=>false));
          console.error("Reader remained open",viewport,await page.evaluate(()=>({trace:window.paperCloseTrace,
            dialogs:[...document.querySelectorAll(".ink-reader")].map(d=>({open:d.open,closeDisabled:d.querySelector("#close")?.disabled,text:d.innerText.slice(0,600)})),
            active:document.activeElement?.outerHTML.slice(0,200),view:document.querySelector("#view")?.dataset.route,
          })));
          throw e;
        }
      };
      const day=origin+course.path+"#/day/1";
      await page.goto(day);const read=page.getByRole("button",{name:/Read An end-to-end view.*InstructGPT/});await read.waitFor();assert.equal(await page.evaluate(()=>window.learnWebSession?.canonical()),true);await read.click();
      await page.getByText(/Sign in with GitHub to download and annotate your copy/).waitFor();assert.equal(downloads,0);
      who=owner;await page.reload();await page.locator("#acct-btn.in").waitFor();assert.match(await page.locator("#acct-btn").textContent(),/fixture-owner/i);
      const reader=page.getByRole("dialog",{name:"Annotate PDF"});await read.click();await reader.waitFor();
      await page.waitForFunction(()=>!document.querySelector(".day.open")&&document.querySelector(".ink-reader input[type=number]")?.value==="1");
      assert.equal(await reader.getByRole("button",{name:"Pen",exact:true}).isEnabled(),true);assert.equal(downloads,1);
      await closeReader(reader);
      await read.click();await reader.waitFor();assert.equal(downloads,1);await closeReader(reader);
      // A saved Study Mode PDF link navigates the actual hosted course,
      // resolves the source by validated stable ID/index, and opens page 2.
      const pdfConcept=course.plan.days[0].concepts.find(c=>c.readTitle?.includes("InstructGPT"));
      assert.ok(pdfConcept);
      const sources=[...new Set([pdfConcept.read,...(pdfConcept.readOptions||[]).map(x=>x.url)].filter(Boolean))];
      const source=sources.findIndex(x=>x===pdfConcept.read);
      const savedLink=origin+"/c++/?"+new URLSearchParams({course:course.id,item:pdfConcept.id,source:String(source),notePage:"2"})+"#/day/1";
      await page.goto(savedLink);
      try{await reader.waitFor({timeout:10000});}catch(error){console.error("Saved PDF route state",await page.evaluate(()=>({url:location.href,body:document.body.innerText.slice(0,3000),pane:document.querySelector(".p-body")?.innerText,plan:window.hostedCourse?.id,study:!!window.learnStudy,session:window.learnWebSession?.canonical()})));throw error;}
      await page.waitForFunction(()=>document.querySelector(".ink-reader input[type=number]")?.value==="2");
      assert.equal(downloads,1,"saved page link reopened cached original");
      await reader.getByRole("button",{name:"My notebook",exact:true}).waitFor();
      const geometry=await reader.locator("header").evaluate(h=>[h.querySelector("#close").getBoundingClientRect().top,h.querySelector("#download").getBoundingClientRect().top]);
      assert.ok(Math.abs(geometry[0]-geometry[1])<8,"reader close remains on original header row");
      await closeReader(reader);
      await page.getByRole("link",{name:"Books",exact:true}).click();await page.getByRole("heading",{name:"Course PDFs",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:/^Read and annotate /}).count(),7);
      if(viewport.width===1280){
        // Simulate two durable outboxes left by a terminated reader on
        // different courses and a different account's pending mark. Reload
        // without opening any PDF: only the signed-in account is recovered.
        const staged=await page.evaluate(async()=>{
          const {openLayer}=await import("/c++/ink-layer.mjs?v=2");
          const result=[];
          for(const [owner,course,book,doc] of [
            ["42","cpp","emc","a".repeat(64)],["42","python-robotics","intro","b".repeat(64)],
            ["43","cpp","emc","c".repeat(64)]
          ]){
            const layer=await openLayer([owner,course,book],doc,null,{page:1});
            const mark={inkId:crypto.randomUUID(),page:1,created:Date.now(),brush:"pen",tool:"InputToolType.STYLUS",
              points:[.1,.1,.2,.1],samples:[0,.2,0,1,20,.7,0,1],width:.01,color:[10,20,30],opacity:1,
              outlines:[[.1,.099,.2,.099,.2,.101,.1,.101]],native:{frame:[0,0,100,100],xy:[10,10,20,10],size:1,epsilon:.1,argb:-1,unit:0}};
            await layer.edit([mark]);result.push({owner,course,book,doc,id:mark.inkId});
          }
          return result;
        });
        await page.reload();await page.locator("#acct-btn.in").waitFor();
        for(let i=0;i<200&&uploads.length<2;i++)await new Promise(r=>setTimeout(r,25));
        assert.equal(uploads.length,2,"startup did not recover both document outboxes");
        for(const pending of staged.filter(p=>p.owner==="42")){
          const recovered=uploads.find(u=>u.doc===pending.doc);
          assert.deepEqual(recovered,{path:"/courses/"+pending.course+"/books/"+pending.book+"/ink",doc:pending.doc,account:"42",ids:[pending.id]});
        }
        assert.equal(uploads.some(u=>u.doc===staged[2].doc),false,"different account's pending geometry uploaded");
        assert.equal(downloads,1,"startup recovery reopened a PDF");
        const homeMark=await page.evaluate(async()=>{
          const {openLayer,extendOutline}=await import("/c++/ink-layer.mjs?v=2");
          const layer=await openLayer(["42","cpp","emc"],"d".repeat(64),null,{page:2});
          const mark={inkId:crypto.randomUUID(),page:2,created:Date.now(),brush:"pen",tool:"pen",
            points:[.1,.1,.2,.1],samples:[0,.2,0,1,20,.7,0,1],width:.01,color:[10,20,30],opacity:1,
            outlines:[]};
          extendOutline(mark,1);
          await layer.edit([mark]);return mark.inkId;
        });
        await page.goto(origin+"/");
        await page.locator("#acct.in").waitFor();
        for(let i=0;i<200&&uploads.length<3;i++)await new Promise(r=>setTimeout(r,25));
        assert.equal(uploads.length,3,"launcher did not resume pending ink");
        assert.deepEqual(uploads[2],{path:"/courses/cpp/books/emc/ink",doc:"d".repeat(64),account:"42",ids:[homeMark]});
        assert.equal(downloads,1,"launcher recovery reopened a PDF");
      }
      await context.close();
    }
    console.log("PASS: public course paper opens directly in annotation reader; guests sign in, seven books appear, cached reopening avoids repeated downloads, startup recovers account-scoped pending ink across courses without reopening PDFs, desktop and phone.");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
