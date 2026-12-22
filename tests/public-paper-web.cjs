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
  const savedFetch=globalThis.fetch;
  let shell;
  try {
    globalThis.fetch=async url=>{
      assert.match(String(url),/^https:\/\/ddlyrabbit\.github\.io\/knowledge_fountain\//);
      return new Response(fs.readFileSync(path.join(ROOT,"index.html"),"utf8"),{headers:{"Content-Type":"text/html"}});
    };
    const publicShell=await worker.fetch(new Request(origin+course.path),{});
    assert.equal(publicShell.status,200);
    shell=await publicShell.text();
    assert.match(shell,/src="\/c\+\+\/learn-web-session\.js/);
  } finally {globalThis.fetch=savedFetch;}
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
  try {
    for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
      const context=await browser.newContext({viewport});let who=null;let downloads=0;
      await context.route("**/*",async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin===origin){
          if(url.pathname===course.path)return route.fulfill({contentType:"text/html",body:shell});
          if(url.pathname==="/course-catalog/v1.json")return route.fulfill({json:published});
          const full=path.resolve(ROOT,url.pathname.replace(/^\/c\+\+\//,""));
          if(!full.startsWith(ROOT+path.sep)||!fs.existsSync(full)||!fs.statSync(full).isFile())return route.fulfill({status:404});
          return route.fulfill({path:full,contentType:({".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"})[path.extname(full)]||"application/octet-stream"});
        }
        if(url.origin!==api)return route.abort();
        const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account","Access-Control-Allow-Methods":"GET, PUT, OPTIONS"};
        if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
        if(url.pathname==="/web-session")return route.fulfill({headers,json:{enabled:true,user:who}});
        if(!who||String(who.id)!==req.headers()["x-learn-account"])return route.fulfill({status:401,headers,json:{}});
        if(url.pathname==="/private-course-catalog/v1.json")return route.fulfill({headers,json:{schemaVersion:1,courses:[]}});
        if(url.pathname==="/courses/"+course.id+"/books")return route.fulfill({headers,json:{books:course.plan.booklist.map(b=>({book:b.id,size:pdf.length,name:b.title+".pdf",updated:1}))}});
        if(url.pathname==="/courses/"+course.id+"/books/instructgpt"){downloads++;return route.fulfill({headers,contentType:"application/pdf",body:pdf});}
        if(url.pathname.endsWith("/ink"))return route.fulfill({headers,json:{changes:[],seq:0}});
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
      await page.getByRole("link",{name:"Books",exact:true}).click();await page.getByRole("heading",{name:"Course PDFs",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:/^Read and annotate /}).count(),7);
      await context.close();
    }
    console.log("PASS: public course paper opens directly in annotation reader; guests sign in, seven books appear, cached reopening avoids repeated downloads, desktop and phone.");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
