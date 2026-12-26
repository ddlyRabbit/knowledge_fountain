// Actual Concept Mind UI, contextual notebook dialog and a guest course reader.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),published=require("../worker/published/course-catalog-v1.json");
const origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
(async()=>{
 const {homePage}=await import("../worker/src/home.js");
 const shell=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").replace(/<script src="data\.js[^"]*"><\/script>\s*/i,"").replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,'<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  let user={id:42,login:"fixture"};
  await context.route("**/*",async r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin===origin){
    if(u.pathname==="/")return r.fulfill({contentType:"text/html",body:homePage(published.courses,{website:true})});
    if(u.pathname==="/c++/"||u.pathname==="/c++/index.html")return r.fulfill({contentType:"text/html",body:shell});
    if(u.pathname==="/course-catalog/v1.json")return r.fulfill({json:published});
    if(u.pathname==="/c++/drive-session.mjs")return r.fulfill({contentType:"text/javascript",body:`
      let owner=()=>null,connected=false;const files=new Map();
      export const driveSessionStatus=()=>({owner:owner(),workspaceConnected:connected,displayName:'Test Drive'});
      export const connectDrive=async()=>{if(!owner()||owner()==='guest')throw Error('Must sign in');connected=true;};
      export const disconnectDrive=()=>{connected=false;};
      const adapter={listConnections:async()=>connected?[{provider:'google',accountId:'fixture-drive'}]:[],listPrivate:async(_p,prefix)=>[...files].filter(([p])=>p.startsWith(prefix)).map(([path,x])=>({path,hash:x.hash,size:x.data.length})),readPrivate:async(_p,path)=>files.get(path)?.data,uploadPrivate:async(_p,path,data)=>{const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');files.set(path,{data,hash});return{path,hash}}};
      export function bindStudyDriveHost({owner:o}){owner=()=>{const result=o();return result==='guest'?null:result};window.__somStudyDriveHost={adapter,driveSessionStatus,connectDrive,disconnectDrive};}
    `});
    const name=u.pathname.replace(/^\/c\+\+\//,"").replace(/^\//,""),file=path.resolve(ROOT,name);
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
    return r.fulfill({path:file,contentType:{".html":"text/html",".css":"text/css",".js":"text/javascript",".mjs":"text/javascript"}[path.extname(file)]||"application/octet-stream"});
   }
   if(u.origin!==api)return r.abort();
   const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type,X-Learn-Account","Access-Control-Allow-Methods":"GET,PUT,OPTIONS"};
   if(req.method()==="OPTIONS")return r.fulfill({status:204,headers});
   if(u.pathname==="/web-session")return r.fulfill({headers,json:{enabled:true,authProvider:"github",user}});
   if(u.pathname==="/private-course-catalog/v1.json")return r.fulfill({headers,json:{schemaVersion:1,courses:[]}});
   if(u.pathname.endsWith("/state"))return r.fulfill({headers,json:{data:null,updated:0}});
   return r.fulfill({headers,json:{books:[],copies:{}}});
  });
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/");
  await page.locator(".mind-launch").click();
  const mind=page.locator("#concept-mind");await mind.locator(".cm-graph canvas").first().waitFor();
  const search=mind.getByLabel("Find a concept");
  await search.fill("Telemetry");await search.press("Enter");
  const notes=mind.locator(".cm-notes-list");await notes.locator("summary").waitFor();
  await notes.locator("summary").click();
  const labels=await notes.locator("button").allTextContents();
  assert.ok(labels.some(x=>/C\+\+ refresh/.test(x))&&labels.some(x=>/Python for robotics/.test(x)),"all relevant course note sections listed");
  assert.equal(new Set(labels).size,labels.length,"no duplicate Read/Watch actions");
  const selected=notes.locator("button").filter({hasText:"Python for robotics"}).first();
  await selected.click();
  const modal=page.locator("dialog.study-notebook-dialog");
  await modal.getByRole("button",{name:"Connect Google Drive"}).click();
  const editor=page.frameLocator("dialog.study-notebook-dialog iframe");
  await editor.locator("#courseContext strong").waitFor({state:"attached"});
  assert.match(await editor.locator("#docName").textContent(),/Python for robotics/);
  await modal.getByRole("button",{name:"Close notebook"}).click();
  await modal.waitFor({state:"detached"});
  assert.ok(await mind.isVisible());
  assert.match(await mind.locator(".cm-drawer h3").textContent(),/Telemetry/i);
  await mind.getByRole("button",{name:"Close Concept Mind"}).click();
  assert.deepEqual(errors,[]);
  // Fresh guest cannot begin Drive consent; only the existing Learn sign-in
  // path is offered. A separate context has no other learner's local content.
  user=null;
  await page.evaluate(()=>localStorage.removeItem("cpp-refresh-account-v1"));
  await page.goto(origin+"/c++/#/day/1");
  await page.getByRole("button",{name:/^Read Compilation and linking/}).click();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  const guest=page.locator(".study-notes-panel");
  await guest.getByRole("link",{name:"Sign in with GitHub"}).waitFor();
  assert.equal(await guest.getByRole("button",{name:"Connect Google Drive"}).count(),0);
  await guest.getByRole("button",{name:"Close notebook"}).click();
  console.log("PASS: Concept Mind all relevant sections with no duplicate Read/Watch, exact private notebook dialog and return to graph; guest can sign in but never connect Drive anonymously.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
