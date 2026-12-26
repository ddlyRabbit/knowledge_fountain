// Think Python readings open the course book at their chapter, in the
// annotation reader. Intercepted origins; the book is a blank stand-in unless
// THINK_PYTHON names a local copy of the pinned PDF.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
const published=require("../worker/published/course-catalog-v1.json"),course=published.courses.find(c=>c.id==="python-robotics");
const pin=require("../python-robotics/paper-sources.json")["think-python-2e"];
function blankPdf(pages){
  const kids=Array.from({length:pages},(_,i)=>i+3+" 0 R").join(" ");
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,...Array(pages).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 350] /Resources <<>> >>")];
  let body="%PDF-1.4\n";const at=objects.map((o,i)=>{const n=body.length;body+=`${i+1} 0 obj\n${o}\nendobj\n`;return n;});
  return Buffer.from(body+`xref\n0 ${at.length+1}\n0000000000 65535 f \n${at.map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${at.length+1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
const pdf=process.env.THINK_PYTHON?fs.readFileSync(process.env.THINK_PYTHON):blankPdf(pin.pages);
(async()=>{
 const {default:worker}=await import("../worker/src/index.js");
 const saved=globalThis.fetch;let shell;
 try{globalThis.fetch=async()=>new Response(fs.readFileSync(path.join(ROOT,"index.html"),"utf8"),{headers:{"Content-Type":"text/html"}});
  shell=await (await worker.fetch(new Request(origin+course.path),{})).text();}finally{globalThis.fetch=saved;}
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900}}),errors=[];let downloads=0;
  await context.addInitScript(()=>localStorage.setItem("som-learn-tour-v1",JSON.stringify({status:"done",step:0})));
  await context.route("**/*",route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===origin){
    if(u.pathname===course.path)return route.fulfill({contentType:"text/html",body:shell});
    if(u.pathname==="/course-catalog/v1.json")return route.fulfill({json:published});
    const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,"").replace(/^\//,""));
    if(!f.startsWith(ROOT+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404});
    return route.fulfill({path:f,contentType:{".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".html":"text/html"}[path.extname(f)]||"application/octet-stream"});
   }
   if(u.origin!==api)return route.abort();
   const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account","Access-Control-Allow-Methods":"GET, PUT, OPTIONS"};
   if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
   if(u.pathname==="/web-session")return route.fulfill({headers,json:{enabled:true,authProvider:"github",user:{id:42,login:"fixture-owner"}}});
   const books="/courses/"+course.id+"/books";
   if(u.pathname===books)return route.fulfill({headers,json:{books:[{book:"think-python-2e",size:pdf.length,name:pin.title+".pdf",updated:1}]}});
   if(u.pathname===books+"/think-python-2e"){downloads++;return route.fulfill({headers,contentType:"application/pdf",body:pdf});}
   return route.fulfill({headers,json:u.pathname.endsWith("/state")?{data:null,updated:0,conditional:true}:{books:[],pages:[],more:false,courses:[],schemaVersion:1}});
  });
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  const reader=page.locator(".ink-reader");
  const seen=[];
  for(const day of course.plan.days)for(const concept of day.concepts)for(const option of concept.readOptions||[]){
   if(!option.url.startsWith(pin.source))continue;
   const want=/#page=(\d+)$/.exec(option.url)[1];
   await page.goto(origin+course.path+"#/day/"+day.num);await page.locator("#acct-btn.in").waitFor();
   if(process.env.SHOT&&!seen.length){await page.waitForTimeout(500);await page.screenshot({path:process.env.SHOT+"-day.png",fullPage:true});}
   await page.getByRole("button",{name:"Read "+option.title+" for "+concept.title,exact:true}).first().click();
   await reader.waitFor({timeout:15000});
   await page.waitForFunction(n=>document.querySelector(".ink-reader .ink-nav input")?.value===n,want,{timeout:15000});
   if(process.env.SHOT&&seen.length===1){await page.waitForTimeout(1500);await page.screenshot({path:process.env.SHOT+"-book.png"});}
   seen.push(want);await reader.getByRole("button",{name:"Close PDF editor",exact:true}).click();await reader.waitFor({state:"detached"});
  }
  assert.equal(seen.length,7);assert.equal(downloads,1,"one download serves every chapter");
  await page.goto(origin+course.path+"#/books");await page.getByRole("button",{name:"Read and annotate "+pin.title}).waitFor();
  await page.getByRole("button",{name:"Read and annotate "+pin.title}).click();await reader.waitFor();await reader.getByRole("button",{name:"My notebook",exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS: Think Python opens at pages "+seen.join(", ")+" from one private download, and appears in Books.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
