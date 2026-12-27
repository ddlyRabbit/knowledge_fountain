// Starting a course sets up its one notebook in the Learn folder. Nothing is
// created for a guest, or for a learner who has only looked at a course.
// Intercepted origins and an in-memory Drive; no account is contacted.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
const published=require("../worker/published/course-catalog-v1.json");
const files=new Map(),sha=b=>crypto.createHash("sha256").update(Buffer.from(b)).digest("hex");
const driveMock=`
let owner=()=>null;const status=()=>({owner:owner(),workspaceConnected:!!owner()&&window.fixtureConnected===true,connected:!!owner(),accountId:owner()?"drive-"+owner():null,folderId:"root",needsAuthorization:false,google:!!owner()});
export const driveSessionStatus=status;export const connectDrive=async()=>{window.fixtureConnected=true;};export const autoConnectDrive=async()=>{if(!owner())return false;window.fixtureConnected=true;return true;};
export const studyDriveAdapter={listConnections:async()=>status().workspaceConnected?[{provider:"google",accountId:status().accountId,folderId:"root",mode:"selected"}]:[],listPrivate:(_p,x)=>fixtureDrive("list",owner(),x),readPrivate:async(_p,x)=>{const v=await fixtureDrive("read",owner(),x);return v?Uint8Array.from(v):null;},uploadPrivate:(_p,x,d)=>fixtureDrive("put",owner(),x,Array.from(d)),connect:async()=>{},disconnect:async()=>{}};
export function bindStudyDriveHost({owner:o}){owner=o;window.__somStudyDriveHost={adapter:studyDriveAdapter,driveSessionStatus,connectDrive,disconnectDrive:()=>{},loadGoogle:async()=>{}};}
export const disconnectDrive=()=>{};export const signInWithGoogle=()=>{};export const loadGoogle=async()=>{};export const getDriveAccess=async()=>"x";export const assertDriveAccess=()=>{};export const invalidateDriveAccess=()=>{};export const driveRequest=async()=>new Response("{}");export const seedGoogleDriveGrant=async()=>{};`;
(async()=>{
 const {default:worker}=await import("../worker/src/index.js");const real=globalThis.fetch;const shells={};
 try{globalThis.fetch=async()=>new Response(fs.readFileSync(path.join(ROOT,"index.html"),"utf8"),{headers:{"Content-Type":"text/html"}});
  for(const c of published.courses)shells[c.path]=await (await worker.fetch(new Request(origin+c.path),{})).text();}finally{globalThis.fetch=real;}
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:850}}),errors=[];let user=null;
  await context.exposeFunction("fixtureDrive",(op,owner,p,data)=>{const at=owner+"/"+p;
   if(op==="put"){files.set(at,data);return {path:p,hash:sha(data),size:data.length};}
   if(op==="read")return files.get(at)||null;
   return [...files].filter(([k])=>k.startsWith(at)).map(([k,v])=>({path:k.slice(owner.length+1),hash:sha(v),size:v.length}));});
  await context.addInitScript(()=>localStorage.setItem("som-learn-tour-v1",JSON.stringify({status:"done",step:0})));
  await context.route("**/*",route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin===api){const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS"};
    if(r.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/auth-config")return route.fulfill({headers,json:{enabled:true,authProvider:"google"}});
    if(u.pathname==="/web-session")return route.fulfill({headers,json:{enabled:true,authProvider:"google",user}});
    if(u.pathname==="/membership/v1/status")return route.fulfill({headers,json:{enabled:false}});
    return route.fulfill({headers,json:u.pathname.endsWith("/state")?{data:null,updated:0,conditional:true}:{courses:[],schemaVersion:1,books:[]}});}
   if(u.origin!==origin)return route.abort();
   if(shells[u.pathname])return route.fulfill({contentType:"text/html",body:shells[u.pathname]});
   if(u.pathname==="/course-catalog/v1.json")return route.fulfill({json:published});
   if(u.pathname==="/c++/drive-session.mjs")return route.fulfill({contentType:"text/javascript",body:driveMock});
   const f=path.resolve(ROOT,decodeURIComponent(u.pathname).replace(/^\/c\+\+\//,"").replace(/^\//,""));
   if(!f.startsWith(ROOT+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404});
   return route.fulfill({path:f,contentType:{".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".html":"text/html"}[path.extname(f)]||"application/octet-stream"});
  });
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  const library=()=>page.evaluate(async()=>{const {Library}=await import("/c++/notebooks/src/library.js"),{reduceFolders}=await import("/c++/notebooks/src/folder-model.js");const l=new Library();await l.open();const b={provider:"google",accountId:"drive-42"};return {docs:(await l.list()).map(d=>({title:d.title,folder:d.folderId,pages:d.pages.length})),folders:reduceFolders(await l.folderEvents(b)).map(f=>[f.id,f.name])};});
  const tick=async course=>{await page.goto(origin+course.path+"#/day/1");const box=page.locator(".sec-topics li input[type=checkbox]").first();await box.waitFor();if(await box.isChecked())await box.uncheck();await box.check();};
  const wait=async n=>{for(let i=0;i<60;i++){const l=await library();if(l.docs.length===n&&l.docs.every(d=>d.folder))return l;await page.waitForTimeout(200);}return library();};
  const [cpp,python]=["cpp","python-robotics"].map(id=>published.courses.find(c=>c.id===id));
  await tick(cpp);await page.waitForTimeout(3200);
  assert.deepEqual(await library(),{docs:[],folders:[]},"a guest gets no notebook and no folder");
  user={id:42,login:"Fixture",provider:"google",googleSub:"111111222222333333444"};
  await page.goto(origin+python.path+"#/");await page.reload();await page.locator("#acct-btn.in").waitFor();await page.waitForTimeout(3200);
  assert.deepEqual(await library(),{docs:[],folders:[]},"looking at a course does not start it");
  await tick(python);let found=await wait(1);
  assert.deepEqual(found.docs.map(d=>[d.title,d.folder]),[[python.title,"folder-learn"]]);assert.deepEqual(found.folders,[["folder-learn","Learn"]]);assert.equal(found.docs[0].pages,python.plan.days.length,"one page per day");
  assert.ok([...files.keys()].some(k=>k.startsWith("42/f/v1/folder-learn/")),"the folder reaches the learner's other devices");
  await page.goto(origin+cpp.path+"#/day/1");await page.getByRole("button",{name:/^Read Compilation and linking/}).click();found=await wait(2);
  assert.deepEqual(found.docs.map(d=>d.title).sort(),[cpp.title,python.title].sort());assert.ok(found.docs.every(d=>d.folder==="folder-learn"));assert.equal(found.folders.length,1);
  await tick(python);await page.waitForTimeout(3500);assert.equal((await library()).docs.length,2,"one notebook per course");
  await page.goto(origin+cpp.path+"?x=1#/day/1");await page.getByRole("button",{name:/^Read Compilation and linking/}).click();await page.getByRole("button",{name:"My notebook",exact:true}).click();
  const frame=page.frameLocator(".study-notes-panel iframe");await frame.locator('#pageFrame[data-page-ready="true"]').waitFor({timeout:20000});
  await frame.locator("#libraryToggle").click();await frame.locator("#folderColumn").getByText("Learn",{exact:true}).click();
  await frame.locator("#documents").getByText(python.title,{exact:true}).waitFor();if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
  await frame.locator("#documents").getByText(cpp.title,{exact:true}).click();
  // Opening from a lesson lands on that lesson's heading; days are in Contents.
  const doc=()=>page.evaluate(async()=>{const {Library}=await import("/c++/notebooks/src/library.js");const l=new Library();await l.open();return (await l.list()).find(d=>d.title==="C++ refresh");});
  const near=async(text,label)=>{let gap=null;for(let i=0;i<80;i++){const d=await doc(),o=d.objects.find(o=>o.text.endsWith(text));gap=o?await frame.locator("#pageFrame").evaluate((f,y)=>f.getBoundingClientRect().top+y*f.offsetHeight-document.getElementById("pageArea").getBoundingClientRect().top,o.y).catch(()=>null):null;if(gap!==null&&Math.abs(gap-10)<4)return;await page.waitForTimeout(100);}assert.fail(label+" is not at the top: "+gap);};
  let visit=0;const read=async(day,title)=>{await page.goto(origin+cpp.path+"?n="+(++visit)+"#/day/"+day);await page.getByRole("button",{name:new RegExp("^Read "+title.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"))}).first().click();await page.getByRole("button",{name:"My notebook",exact:true}).click();await frame.locator('#pageFrame[data-page-ready="true"]').waitFor({timeout:20000});};
  const third=cpp.plan.days[2].concepts[0].title,second=cpp.plan.days[1].concepts[1].title;
  await read(3,third);await near(third,"Day 3 lesson");await read(2,second);await near(second,"Day 2 lesson");
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT.replace(".png","-heading.png")});
  for(const d of cpp.plan.days)assert.equal(await frame.locator(".contents button.level-1",{hasText:d.theme}).count(),1,"Day "+d.n);assert.match(await frame.locator(".lesson-info").textContent(),/21 days/);
  // Headings are ordinary text boxes on squared paper, five lines apart, one page per day.
  {const d=await doc(),p=d.pages.find(p=>p.id===d.objects.find(o=>o.text.endsWith(second)).pageId),own=d.objects.filter(o=>o.pageId===p.id).sort((a,b)=>a.y-b.y),rows=v=>v*p.paper.height/p.paper.spacing;
   assert.equal(new Set(d.pages.map(p=>p.context.dayId)).size,d.pages.length);assert.ok(d.pages.every(p=>p.template==="grid"&&Math.abs(p.paper.spacing-11.38)<.01));assert.ok(own.length>4&&own.every(o=>o.kind==="text"&&Math.abs(o.fontSize*595.28-12)<.01));
   for(const [n,o] of own.slice(1).entries()){const gap=rows(o.y-own[n].y-own[n].h);assert.ok(gap>=5&&gap<6,"lines after a heading: "+gap);}
   const ids=d.objects.map(o=>o.id);
   // Edited, moved and deleted headings stay that way, and the lesson still opens there.
   await frame.locator("[data-show=insert]").click();await frame.locator("#insertText").click();const o=own.find(o=>o.text.endsWith(second)),f=await frame.locator("#pageFrame").boundingBox();await page.mouse.click(f.x+(o.x+.05)*f.width,f.y+(o.y+o.h/2)*f.height);
   await frame.locator(".text-box .text-lines").waitFor();await page.keyboard.press("End");await page.keyboard.type(" mine");await page.keyboard.press("Escape");await page.waitForTimeout(500);
   assert.ok((await doc()).objects.find(x=>x.id===o.id).text.endsWith(second+" mine"),"a heading can be edited");
   await page.evaluate(async([id,gone,mine])=>{const {Library}=await import("/c++/notebooks/src/library.js");const l=new Library();await l.open();await l.removeObject(id,gone);const o=(await l.get(id)).objects.find(o=>o.id===mine);await l.updateObject(id,mine,{x:o.x,w:o.w,h:o.h,y:.5});},[d.id,own.at(-1).id,o.id]);
   await read(2,second);await near(second+" mine","a moved heading");const again=(await doc()).objects.map(o=>o.id);assert.ok(!again.includes(own.at(-1).id));assert.equal(new Set(again).size,again.length);assert.ok(ids.filter(i=>i!==own.at(-1).id).every(i=>again.includes(i)));}
  // Space: write two lines, pull the second down, undo, redo.
  const marks=()=>frame.locator("body").evaluate(async()=>{const {InkStore}=await import("./src/ink.js"),{Library}=await import("./src/library.js");const l=new Library();await l.open();const ink=await InkStore.open(),out=[];for(const d of await l.list())for(const [i,p] of d.pages.entries())for(const s of await ink.getPage(d.id,p.id))out.push({page:i,top:Math.min(...s.points.map(q=>q.y))*(p.paper?.height||841.89),bottom:Math.max(...s.points.map(q=>q.y))*(p.paper?.height||841.89)});return out.sort((a,b)=>a.page-b.page||a.top-b.top);});
  const area=await frame.locator("#pageArea").boundingBox(),pages=()=>page.evaluate(async()=>{const {Library}=await import("/c++/notebooks/src/library.js");const l=new Library();await l.open();return (await l.list()).find(d=>d.title==="C++ refresh").pages.length;});
  await frame.locator("[data-show=draw]").click();await frame.locator("#pen").click();
  const draw=async(y,h=0)=>{await page.mouse.move(area.x+120,y);await page.mouse.down();for(let i=1;i<=12;i++)await page.mouse.move(area.x+120+i*12,y+h*i/12+(i%2?6:0));await page.mouse.up();await page.waitForTimeout(250);};
  const one=area.y+60,two=area.y+200;await draw(one);await draw(two);const before=await marks(),count=await pages(),boxes=async()=>{const d=await doc();return d.objects.map(o=>{const p=d.pages.find(p=>p.id===o.pageId);return {id:o.id,page:p.id,y:o.y*p.paper.height,h:o.h*p.paper.height};});},headings=await boxes();assert.equal(before.length,2);
  const pull=async(from,by)=>{await frame.locator("[data-show=insert]").click();await frame.locator("#insertSpace").click();await page.mouse.move(area.x+200,from);await page.mouse.down();for(let i=1;i<=10;i++)await page.mouse.move(area.x+200,from+by*i/10);if(process.env.SHOT&&by<200)await page.screenshot({path:process.env.SHOT.replace(".png","-space.png")});await page.mouse.up();await frame.locator(".space-layer").waitFor({state:"detached"});await page.waitForTimeout(500);};
  await pull((one+two)/2,130);let after=await marks();
  {const now=await boxes(),moved=now.map(o=>{const was=headings.find(h=>h.id===o.id);return was.page===o.page?Math.round((o.y-was.y)*10)/10:NaN;}),down=after[1].top-before[1].top;assert.equal(now.length,headings.length);assert.ok(moved.every(v=>Math.abs(v)<.1||Math.abs(v-down)<.2),JSON.stringify([down,moved]));assert.ok(moved.some(v=>v>50)&&moved.some(v=>Math.abs(v)<.1),'headings below move, those above stay');assert.ok(now.every(o=>Math.abs(o.h-headings.find(h=>h.id===o.id).h)<.1));}
  assert.ok(Math.abs(after[0].top-before[0].top)<.05,"what is above stays");assert.ok(after[1].top>before[1].top+60,"what is below moves down");assert.equal(await pages(),count);assert.ok(Math.abs((after[1].bottom-after[1].top)-(before[1].bottom-before[1].top))<.05);
  const near2=(a,b)=>a.length===b.length&&a.every((m,i)=>m.page===b[i].page&&Math.abs(m.top-b[i].top)<.05);
  const settles=async want=>{for(let i=0;i<50;i++){if(near2(await marks(),want))return true;await page.waitForTimeout(100);}return false;};
  await frame.locator("#undo").click();assert.ok(await settles(before),"one Undo closes the space");
  await frame.locator("#redo").click();assert.ok(await settles(after),"Redo opens it again "+JSON.stringify([await marks(),after]));
  await frame.locator("#undo").click();assert.ok(await settles(before));
  // More than fits on the page: the rest goes to a new page, still in order.
  await frame.locator("#pageArea").evaluate(()=>{});await frame.locator("[data-show=insert]").click();await frame.locator("#insertSpace").click();await page.mouse.click(area.x+200,(one+two)/2);
  await frame.locator(".space-handle").focus();for(let i=0;i<1;i++)await page.keyboard.press("Enter");await frame.locator(".space-layer").waitFor({state:"detached"});await page.waitForTimeout(500);after=await marks();assert.ok(after[1].top>before[1].top+50);
  await pull((one+two)/2,area.height*1.6);const far=await marks();assert.equal(far.length,2);assert.ok(far[1].page>far[0].page,JSON.stringify(far));assert.equal(await pages()-count,far[1].page-far[0].page);
  await frame.locator("#undo").click();assert.ok(await settles(after));assert.equal(await pages(),count,"an empty added page goes again");
  assert.deepEqual(errors.filter(e=>!/localStorage/.test(e)),[]);
  console.log("PASS: starting a course sets up its one notebook in the Learn folder; none for guests or unstarted courses. Lessons open at their heading; pulled space moves ink and undoes in one step.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
