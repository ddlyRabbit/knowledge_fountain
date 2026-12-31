const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),origin="https://learn.societyofmind.co",api="https://api.societyofmind.co";
const published=require("../worker/published/course-catalog-v1.json");
(async()=>{
 const {homePage}=await import("../worker/src/home.js"),{fixtureArchive,zip}=await import("./private-drive-course.mjs"),{inspectCourseZip,sha256}=await import("../private-course-format.mjs");
 const archive=await fixtureArchive(),manifest=(await inspectCourseZip(archive.zip)).manifest;
 const shell=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").replace(/<script src="data\.js[^"]*"><\/script>\s*/i,"").replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,'<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
 const mobile=process.env.MOBILE==="1";
 const ctx=await browser.newContext({viewport:process.env.VIEWPORT?Object.fromEntries(process.env.VIEWPORT.split("x").map((v,i)=>[i?"height":"width",Number(v)])):mobile?{width:393,height:852}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});let user={id:42,login:"Test",provider:"google",googleSub:"subject-a",canonicalId:"12fb5d79-f571-4720-865e-17bdaf2bfe58"},paid=false,map=new Map(),writes=[],apiCourseRequests=[],errors=[],selectedDownloads=0;
 await ctx.addInitScript(()=>{try{localStorage.setItem("som-learn-tour-v1",JSON.stringify({status:"done",step:0}));}catch{}});
 await ctx.exposeBinding("fixtureDrive",async(_,op,owner,...args)=>{
  if(String(user?.id)!==owner)throw Error("Account mismatch");
  if(!map.has(owner))map.set(owner,new Map());const files=map.get(owner);
  if(op==="list")return [...files].filter(([p])=>p.startsWith(args[0])).map(([path,v])=>({path,hash:v.hash,size:v.data.length,id:path}));
  if(op==="read")return files.get(args[0])?.data;
  if(op==="put"){const [path,data]=args,hash=await sha256(Uint8Array.from(data));const old=files.get(path);if(old&&old.hash!==hash)throw Error("Immutable conflict");files.set(path,{hash,data});writes.push(path);return {path,hash,size:data.length,id:path};}
  throw Error("Unexpected fixture operation");
 });
 const driveMock=`
 let owner=()=>null;
 const key=()=> "fixture-drive:"+owner();
 const connected=()=>localStorage.getItem(key())==="true";
 export const driveSessionStatus=()=>({owner:owner(),workspaceConnected:connected(),connected:connected(),accountId:connected()?"drive-"+owner():null,folderId:connected()?"root-"+owner():null,needsAuthorization:!connected()});
 export const connectDrive=async()=>{localStorage.setItem(key(),"true");};
 export const studyDriveAdapter={listConnections:async()=>connected()?[{provider:"google",accountId:"drive-"+owner(),folderId:"root-"+owner(),mode:"selected"}]:[],listPrivate:(_p,prefix)=>fixtureDrive("list",owner(),prefix),readPrivate:async(_p,path)=>{const v=await fixtureDrive("read",owner(),path);return v?Uint8Array.from(v):null;},uploadPrivate:(_p,path,data)=>fixtureDrive("put",owner(),path,Array.from(data)),connect:async()=>connectDrive(),disconnect:async()=>localStorage.removeItem(key())};
 export function bindStudyDriveHost({owner:o}){owner=o;window.__somStudyDriveHost={adapter:studyDriveAdapter,driveSessionStatus,connectDrive,disconnectDrive:()=>localStorage.removeItem(key()),loadGoogle:async()=>{}};}
 export const getDriveAccess=async()=>"synthetic";export const assertDriveAccess=()=>{};export const invalidateDriveAccess=()=>{};export const driveRequest=async()=>new Response(JSON.stringify({id:"fixturezip",name:"course.zip",size:${archive.zip.length},mimeType:"application/zip",trashed:false,ownedByMe:true,shared:window.fixturePickerShared===true,capabilities:{canDownload:true}}));export const seedGoogleDriveGrant=async()=>{};`;
 await ctx.route("**/*",async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin===api){const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/account/me")return route.fulfill({headers,json:{user}});
    if(u.pathname==="/membership/v1/status")return route.fulfill({headers,json:{enabled:true,signedIn:!!user,accountToken:user?.canonicalId,premium:paid,entitlement:paid?"monthly":"none",purchaseAvailable:false,trialEligible:false,lease:null}});
    if(u.pathname==="/web-session")return route.fulfill({headers,json:{enabled:true,authProvider:"google",user}});
    if(u.pathname==="/auth-config")return route.fulfill({headers,json:{enabled:true,authProvider:"google",drivePicker:{apiKey:"AIza"+"f".repeat(35),projectNumber:"1029426721779"}}});
    if(u.pathname.startsWith("/courses/drive-")||u.pathname.includes("/quiz-packs/v1/drive-"))apiCourseRequests.push(u.pathname);
    return route.fulfill({headers,json:u.pathname.endsWith("/state")?{data:null,updated:0,conditional:true}:{courses:[],schemaVersion:1,books:[],copies:{}}});}
  if(u.origin==="https://apis.google.com"&&u.pathname==="/js/api.js")return route.fulfill({contentType:"text/javascript",body:`
    window.google={picker:{ViewId:{DOCS:"docs"},DocsViewMode:{LIST:"list"},Action:{PICKED:"picked",CANCEL:"cancel"},Response:{DOCUMENTS:"docs"},Document:{ID:"id"},DocsView:class{setMode(){return this}setMimeTypes(){return this}},PickerBuilder:class{setDeveloperKey(){return this}setAppId(){return this}setOAuthToken(t){if(t!=="synthetic")throw Error("wrong fixture token");return this}setOrigin(){return this}setMaxItems(){return this}addView(){return this}setCallback(cb){this.cb=cb;return this}build(){return {setVisible:()=>this.cb({action:"picked",docs:[{id:"fixturezip"}]})}}}}};window.gapi={load:(name,opts)=>opts.callback()};`});
  if(u.origin==="https://www.googleapis.com"&&u.pathname==="/drive/v3/files/fixturezip"&&u.searchParams.get("alt")==="media"){assert.equal(req.headers().authorization,"Bearer synthetic");selectedDownloads++;return route.fulfill({headers:{"Access-Control-Allow-Origin":origin,"Content-Type":"application/zip"},body:archive.zip});}
  if(u.origin==="https://www.googleapis.com"&&req.method()==="OPTIONS")return route.fulfill({status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"Authorization","Access-Control-Allow-Methods":"GET"}});
  if(u.origin!==origin)return route.abort();
  if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:homePage(published.courses,{website:true,authProvider:"google"})});
  if(u.pathname==="/c++/")return route.fulfill({contentType:"text/html",body:shell});
  if(u.pathname==="/c++/drive-session.mjs")return route.fulfill({contentType:"text/javascript",body:driveMock});
  if(u.pathname==="/course-catalog/v1.json")return route.fulfill({json:published});
  const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,""));if(!f.startsWith(ROOT+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404});
  return route.fulfill({path:f,contentType:{".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".html":"text/html",".json":"application/json",".svg":"image/svg+xml"}[path.extname(f)]||"application/octet-stream"});
 });
 try{
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/");
  const refreshMembership=()=>page.evaluate(async()=>{const m=await import("/c++/membership-learn.mjs");await m.learnMembership().refresh(true);});await refreshMembership();
  const shelf=page.getByRole("region",{name:"Your imported courses",includeHidden:true});
  // Create a course lives on the account page, beside Your account; the home
  // page keeps only the imported cards and has no import controls.
  assert.equal(await page.getByRole("button",{name:"Create a course"}).count(),0);
  assert.equal(await page.getByText("Sign in with Google to import and sync your courses.").count(),0);
  await page.goto(origin+"/c++/#/settings");await refreshMembership();
  const account=page.locator("section.card.create-course");await account.getByRole("heading",{name:"Create a course",exact:true}).waitFor();
  const section=account.getByRole("region",{name:"Create and manage your courses"});
  await section.getByRole("button",{name:"Connect Google Drive"}).click();
  await section.getByRole("button",{name:"Create a course"}).click();
  const dialog=page.locator(".private-course-dialog");
  await dialog.getByRole("button",{name:"Choose ZIP",exact:true}).waitFor();
  // Two steps and nothing to download: the copied prompt is complete.
  await dialog.getByRole("button",{name:"From Google Drive"}).waitFor();
  assert.equal(await dialog.getByRole("button").count(),4);
  const example=JSON.parse(await dialog.locator("textarea").inputValue().then(v=>v.slice(v.indexOf("JSON schema for manifest.json:")+31)));
  assert.equal(example.properties.schemaVersion.const,1);assert.match(await dialog.locator("textarea").inputValue(),/Introduction to Python|manifest\.json/);
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
  await dialog.locator('input[type="file"]').setInputFiles({name:"bad.zip",mimeType:"application/zip",buffer:zip([["../manifest.json","{}"]])});
  await dialog.getByText("Invalid course ZIP",{exact:false}).waitFor();assert.equal(writes.length,0);
  await dialog.locator('input[type="file"]').setInputFiles({name:"course.zip",mimeType:"application/zip",buffer:archive.zip});
  await dialog.getByText("Nothing is saved until you add it.",{exact:false}).waitFor();
  assert.equal(writes.length,0);
  await dialog.getByRole("button",{name:"Add course"}).click();
  await dialog.getByText("Membership is required", {exact:false}).waitFor();assert.equal(writes.length,0);
  await page.locator(".membership-dialog").getByRole("button",{name:"Close",exact:true}).click();paid=true;await refreshMembership();
  await dialog.getByRole("button",{name:"Add course"}).click();await dialog.waitFor({state:"hidden"});
  assert.equal(writes.at(-1),"courses/v1/"+manifest.courseHash+"/manifest.json");
  const beforeDuplicate=writes.length;paid=false;await refreshMembership();
  await section.getByRole("button",{name:"Create a course"}).click();
  await page.evaluate(()=>window.fixturePickerShared=true);
  await dialog.getByRole("button",{name:"From Google Drive"}).click();
  await dialog.getByText("Choose a private, owned ZIP",{exact:false}).waitFor();assert.equal(selectedDownloads,0);assert.equal(writes.length,beforeDuplicate);
  await page.evaluate(()=>window.fixturePickerShared=false);
  await dialog.getByRole("button",{name:"From Google Drive"}).click();
  await dialog.getByText("Nothing is saved until you add it.",{exact:false}).waitFor().catch(async e=>{console.log("Import panel:",await dialog.innerText());throw e;});
  await dialog.getByRole("button",{name:"Add course"}).click();await dialog.waitFor({state:"hidden"});
  assert.equal(writes.length,beforeDuplicate,"duplicate selected Drive ZIP publishes no new files");
  await page.goto(origin+"/");
  const search=page.getByRole("searchbox",{name:"Search all courses"});await search.fill("AI fixture course");await page.locator(".study-results a").first().waitFor();assert.ok((await page.locator(".study-results a").first().getAttribute("href")).includes(manifest.courseId));
  const card=shelf.getByRole("link",{name:/AI fixture course/});await card.waitFor();await card.click();
  await page.getByRole("heading",{name:"AI fixture course",exact:true}).waitFor();
  paid=true;await page.goto(origin+"/c++/?course="+manifest.courseId+"#/day/1");await refreshMembership();
  await page.getByRole("heading",{name:"Learn concepts",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Depth",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Build",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Problems",exact:true}).waitFor();
  await page.getByRole("button",{name:/^Read PDF reading/}).click();
  const pdf=page.locator(".private-drive-pdf");
  const editor=page.frameLocator(".private-drive-pdf iframe");
  await editor.locator('#pageFrame[data-page-ready="true"]').waitFor();
  assert.equal(await editor.locator("#docName").inputValue(),"A short PDF");
  assert.equal(await editor.locator("#pageLabel").textContent(),"2 / 2");
  // The loading status must overlay the final reader row, not expand the
  // iframe after its first ready signal. Draw inside the visible intersection,
  // even when a portrait PDF extends below the landscape viewport.
  const full=await editor.locator("#inkCanvas").boundingBox(),clip=await editor.locator("#pageArea").boundingBox();assert.ok(full&&clip&&full.height>100);
  const left=Math.max(full.x,clip.x,0),top=Math.max(full.y,clip.y,0),right=Math.min(full.x+full.width,clip.x+clip.width,page.viewportSize().width),bottom=Math.min(full.y+full.height,clip.y+clip.height,page.viewportSize().height);
  const box={x:left,y:top,width:right-left,height:bottom-top};assert.ok(box.width>80&&box.height>60,"visible writable canvas intersection");
  const frame=page.frames().find(f=>f.url().includes('/notebooks/index.html'));assert.ok(frame);
  assert.ok(await pdf.locator("header").evaluate(h=>h.scrollWidth<=h.clientWidth&&h.clientHeight<70),"private controls stay on one row");
  const finger=pdf.getByRole("button",{name:"Finger drawing"});
  const lock=pdf.getByRole("button",{name:"Lock horizontal scrolling"});
  const mode=pdf.getByRole("button",{name:"Continuous scrolling"});
  assert.equal(await finger.getAttribute("aria-pressed"),"false");
  assert.equal(await mode.getAttribute("aria-pressed"),"true");
  await lock.click();
  await pdf.locator('[aria-label="Lock horizontal scrolling"][aria-pressed=true]').waitFor();
  assert.equal(await editor.locator("#pageArea").evaluate(a=>getComputedStyle(a).overflowX),"hidden");
  if(mobile){
   await finger.click();
   await pdf.locator('[aria-label="Finger drawing"][aria-pressed=true]').waitFor();
  }
  const geometry=await editor.locator("#inkCanvas").boundingBox();
  await frame.evaluate(()=>{window.fixtureInkDown=null;window.fixtureReadyTransitions=[];const pageFrame=document.querySelector("#pageFrame");
   new MutationObserver(records=>{for(const r of records)if(r.oldValue!==pageFrame.dataset.pageReady)window.fixtureReadyTransitions.push(pageFrame.dataset.pageReady)}).observe(pageFrame,{attributes:true,attributeFilter:["data-page-ready"],attributeOldValue:true});
   document.addEventListener("pointerdown",e=>{window.fixtureInkDown={target:e.target.id,ready:pageFrame.dataset.pageReady,disabled:document.querySelector("#inkCanvas").getAttribute("aria-disabled"),trusted:e.isTrusted,pointer:e.pointerType};},{capture:true,once:true});
  });
  const touch=mobile&&process.env.POINTER!=="mouse";
  if(touch){const c=await ctx.newCDPSession(page);await c.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:box.x+box.width*.3,y:box.y+box.height*.3}]});for(let i=1;i<=8;i++)await c.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:box.x+box.width*(.3+.2*i/8),y:box.y+box.height*(.3+.2*i/8)}]});await c.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
  else{await page.mouse.move(box.x+box.width*.3,box.y+box.height*.3);await page.mouse.down();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5,{steps:8});await page.mouse.up();}
  for(let i=0;i<30&&!writes.some(x=>x.startsWith("i/pdf-"));i++)await page.waitForTimeout(300);
  assert.ok(writes.some(x=>x.startsWith("i/pdf-")),"real PDF ink synced privately");
  const inkProof=await frame.evaluate(async()=>{const {Library}=await import("./src/library.js"),{InkStore}=await import("./src/ink.js"),{inkDocumentId}=await import("./src/sync.js"),l=await new Library().open(),i=await InkStore.open(),d=(await l.list()).find(x=>x.type==="pdf");return {down:window.fixtureInkDown,transitions:window.fixtureReadyTransitions,strokes:await i.getPage(inkDocumentId(d),d.pages[1].id)};});
  assert.deepEqual(inkProof.down,{target:"inkCanvas",ready:"true",disabled:"false",trusted:true,pointer:touch?"touch":"mouse"});assert.deepEqual(inkProof.transitions,[],"no ready flicker through first stroke sync");assert.equal(inkProof.strokes.length,1,"exact single persisted stroke");assert.ok(inkProof.strokes[0].points.length>=2);
  const finalGeometry=await editor.locator("#inkCanvas").boundingBox();for(const k of ["x","y","width","height"])assert.ok(Math.abs(geometry[k]-finalGeometry[k])<.5,"final canvas geometry must not shift "+k);
  await pdf.getByRole("button",{name:"Close PDF"}).click();await pdf.waitFor({state:"hidden"});
  paid=false;await refreshMembership();
  const inkWrites=writes.filter(x=>x.startsWith("i/pdf-")).length;
  await page.getByRole("button",{name:/^Read PDF reading/}).click();
  await editor.locator('#pageFrame[data-page-ready="true"]').waitFor();
  assert(await editor.locator("#penKind").isDisabled());
  assert.ok(await finger.isDisabled(),"read-only cannot opt into finger ink");
  await mode.click();
  await pdf.locator('[aria-label="Continuous scrolling"][aria-pressed=false]').waitFor();
  await editor.locator('#pageFrame[data-page-ready="true"]').waitFor();
  if(mobile){
   const area=await editor.locator("#pageArea").boundingBox();
   const bounds=await editor.locator("#inkCanvas").boundingBox();
   const c=await ctx.newCDPSession(page);
   const y=Math.max(area.y,bounds.y)+Math.min(area.height,bounds.height)*.4;
   const touch=(type,...touchPoints)=>c.send("Input.dispatchTouchEvent",{type,touchPoints});
   for(const direction of [1,-1]){
    const x=area.x+area.width*(direction===1?.3:.7);
    await touch("touchStart",{x,y});
    for(let i=1;i<=8;i++)await touch("touchMove",{x:x+direction*area.width*.05*i,y});
    await touch("touchEnd");
    await editor.locator("#pageLabel").filter({hasText:direction===1?"1 / 2":"2 / 2"}).waitFor({state:"attached",timeout:6000});
    await editor.locator('#pageFrame[data-page-ready="true"]').waitFor();
   }
  }
  await editor.locator("[data-show=page]").click();await editor.locator("#exportPDF").click();await editor.getByRole("button",{name:"Prepare PDF",exact:true}).click();await editor.getByRole("button",{name:"Save PDF",exact:true}).waitFor();const exported=page.waitForEvent("download");await editor.getByRole("button",{name:"Save PDF",exact:true}).click();assert.equal(fs.readFileSync(await (await exported).path()).subarray(0,5).toString(),"%PDF-");
  assert.equal(writes.filter(x=>x.startsWith("i/pdf-")).length,inkWrites);
  await pdf.getByRole("button",{name:"Close PDF"}).click();await pdf.waitFor({state:"hidden"});
  const checkbox=page.locator(".checklist input[type=checkbox]").first();await checkbox.check();await page.waitForTimeout(1800);
  assert.ok(writes.some(x=>x.includes("/progress/")),"checklist sync uses private Drive");
  const countProgress=()=>writes.filter(x=>x.includes("/progress/")).length,beforeTyping=countProgress();
  const note=page.getByRole("textbox",{name:"Notes and gaps"});await note.pressSequentially("x".repeat(120),{delay:3});
  assert.equal(await note.inputValue(),"x".repeat(120));
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("som-drive-progress:")&&k.includes(":draft:")).length),1);
  for(let i=0;i<30&&countProgress()===beforeTyping;i++)await page.waitForTimeout(150);
  assert.equal(countProgress(),beforeTyping+1,"120 keystrokes produce one Drive change after debounce");
  await page.getByRole("heading",{name:"Daily Quiz",exact:true}).waitFor();
  await page.getByRole("button",{name:"Start quiz",exact:true}).click();
  await page.getByText("What does def introduce in Python?",{exact:true}).waitFor();
  await page.getByText("A function definition",{exact:true}).click();
  await page.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await page.getByText("Explanation",{exact:true}).waitFor();
  // The answer is shown at once; its copy reaches Drive just after.
  for(let i=0;i<30&&!writes.some(x=>x.includes("/quiz/"));i++)await page.waitForTimeout(150);
  assert.ok(writes.some(x=>x.includes("/quiz/")),"quiz result persisted in private Drive");
  await page.getByRole("button",{name:"Close viewer",exact:true}).click();
  await page.getByRole("link",{name:"Concept Quiz",exact:true}).click();
  await page.getByText("Latest accuracy",{exact:true}).waitFor();
  assert.deepEqual(apiCourseRequests,[]);
  await page.goto(origin+"/");
  await shelf.getByRole("link",{name:/AI fixture course/}).waitFor();
  user={id:43,login:"Other",provider:"google",googleSub:"subject-b",canonicalId:"76bf5ce2-fbce-44dc-8be2-97e8ed5a8a45"};
  await page.goto(origin+"/c++/#/settings");
  await section.getByRole("button",{name:"Connect Google Drive"}).waitFor();
  await page.goto(origin+"/");await page.waitForTimeout(500);
  assert.equal(await shelf.getByRole("link",{name:/AI fixture course/}).count(),0);
  await search.fill("AI fixture course");assert.equal(await page.locator(".study-results a").count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS actual "+(mobile?"mobile":"desktop")+" Chromium account-page Create a course, ZIP import preview (zero writes), private enrollment card/shared day sections, checklist Drive-only sync, PDF page 2 rendered and real ink synced, timed quiz result/explanation/dashboard, account isolation.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
