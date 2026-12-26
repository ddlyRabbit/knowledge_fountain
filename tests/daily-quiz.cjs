// End-to-end quiz UI checks against a controlled, versioned question pack.
// Exercises the same app.js as the web and packaged Android course shell.
// No live accounts, server writes or real coursework are needed.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),{chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const catalog=require("../worker/published/course-catalog-v1.json");
const cpp=catalog.courses.find(c=>c.id==="cpp");
const python=catalog.courses.find(c=>c.id==="python-robotics");
const {fixturePack}=require("./quiz-fixture.cjs");
const MIME={".html":"text/html",".css":"text/css",".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".webp":"image/webp",".svg":"image/svg+xml"};
let pack,packUnavailable=false,privateDenied=false,privateFixture=null;const submissions=new Map();let gradeQuizAttempt;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/quiz-packs/v1/"+pack.courseId+".json"){
  res.writeHead(packUnavailable?503:200,{"Content-Type":"application/json"}).end(JSON.stringify(packUnavailable?{}:pack));return;
 }
 if(url.pathname==="/account-change"){res.writeHead(200,{"Content-Type":"text/html"}).end("<!doctype html><title>Account switch fixture</title>");return;}
 const android=url.pathname.startsWith("/app/");
 const originRoot=android?path.join(root,"android/app/build/site/public"):root;
 const rest=android?url.pathname.slice("/app".length):url.pathname;
 const file=path.resolve(originRoot,"."+(rest==="/"?"/index.html":rest));
 if(!file.startsWith(originRoot+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 res.writeHead(200,{"Content-Type":MIME[path.extname(file)]||"application/octet-stream"}).end(fs.readFileSync(file));
});
const androidRoot=path.join(root,"android/app/build/site/public");
const nativeServer=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 const file=path.resolve(androidRoot,"."+(url.pathname==="/"?"/index.html":url.pathname));
 if(!file.startsWith(androidRoot+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.writeHead(200,{"Content-Type":MIME[path.extname(file)]||"application/octet-stream"}).end(fs.readFileSync(file));
});
async function nativeContext(browser,origin,{owner=false}={}){
 const context=await browser.newContext({viewport:{width:412,height:867},colorScheme:"dark"});
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
 if(owner)await seedAccount(context);
 await context.addInitScript(raw=>{
  const handles=new Map();let sequence=0;
  window.Capacitor={Plugins:{Tablet:{
   fetchCourseCatalog:async()=>{const bytes=new TextEncoder().encode(raw),id=String(++sequence);handles.set(id,bytes);return {id,size:bytes.length};},
   courseCatalogPart:async({id,offset})=>{const bytes=handles.get(id),end=Math.min(bytes.length,offset+32768),data=btoa(String.fromCharCode(...bytes.slice(offset,end)));if(end===bytes.length)handles.delete(id);return {offset,data};},
   cancelCourseCatalog:async({id})=>{handles.delete(id);},
   offlineSession:async()=>{}, offlineRetry:async()=>{}, offlineProgress:async()=>{},offlineProgressAck:async()=>{},offlineProgressInfo:async()=>({}),
   offlineInfo:async()=>({entry:null}),setBarSurfaces:async()=>{},versionInfo:async()=>({versionCode:1,versionName:"debug"}),
   fetchReadLesson:async()=>({html:"<!doctype html><h1>Offline article fixture</h1>"})
  }}};
 },JSON.stringify(catalog));
 await apiFixture(context,origin);return context;
}
function assertLayout(page){
 return page.evaluate(()=>{
  const body=document.querySelector(".quiz-pane"),foot=document.querySelector(".quiz-foot");
  return document.documentElement.scrollWidth<=document.documentElement.clientWidth&&
    (!body||body.scrollWidth<=body.clientWidth)&&(!foot||foot.scrollWidth<=foot.clientWidth);
 });
}
function radio(page,answer){return page.getByRole("radio",{name:answer,exact:true});}
async function choose(page,answer){await radio(page,answer).check();}
async function untilQuestion(page,n){
 await page.getByRole("heading",{name:new RegExp("^Question "+n+" of 2$","i")}).waitFor();
 assert.equal(await page.locator(".quiz-question").count(),1);
}
async function localRows(page){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("som-daily-quiz-v1",1);
  req.onerror=reject;req.onsuccess=()=>{
   const db=req.result,tx=db.transaction("records","readonly"),get=tx.objectStore("records").getAll();
   get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=reject;
  };
 }));
}
async function apiFixture(context,origin){
 await context.route("https://api.societyofmind.co/**",async route=>{
  const req=route.request(),url=new URL(req.url()),headers={
   "Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"Authorization,Content-Type,X-Learn-Account",
   "Access-Control-Allow-Methods":"GET,POST,PUT,OPTIONS","Access-Control-Allow-Credentials":"true"
  };
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  const auth=req.headers().authorization||"";
  const owner=auth==="Bearer "+"A".repeat(43)?"42":auth==="Bearer "+"B".repeat(43)?"53":
   origin==="https://learn.societyofmind.co"&&req.headers()["x-learn-account"]==="42"?"42":null;
  if(url.pathname==="/web-session"&&origin==="https://learn.societyofmind.co")return route.fulfill({headers,json:{enabled:true,user:{id:42,login:"fixture-42"}}});
  if(url.pathname==="/private-course-catalog/v1.json")return route.fulfill({headers,json:{schemaVersion:1,courses:owner==="42"&&privateFixture?[privateFixture]:[]}});
  if(url.pathname==="/quiz-packs/v1/"+pack.courseId+".json"){
   if(pack.courseId.startsWith("private-")&&(owner!=="42"||privateDenied))return route.fulfill({status:403,headers,json:{error:"Denied"}});
   return route.fulfill({headers,json:pack});
  }
  if(url.pathname==="/courses/"+pack.courseId+"/quiz-attempts"){
   if(!owner)return route.fulfill({status:401,headers,json:{error:"Unauthorized"}});
   const key=pack.courseId==="cpp"?owner:owner+":"+pack.courseId;
   const list=submissions.get(key)||new Map();submissions.set(key,list);
   if(req.method()==="POST"){
    const input=req.postDataJSON(),d=pack.days.find(day=>day.day===input.day);
    const record=gradeQuizAttempt(d,input);
    const existing=list.get(record.id);
    if(existing&&JSON.stringify(existing)!==JSON.stringify(record))return route.fulfill({status:409,headers,json:{error:"Conflict"}});
    list.set(record.id,record);return route.fulfill({headers,json:{attempt:record}});
   }
   return route.fulfill({headers,json:{attempts:Array.from(list.values()),nextCursor:null}});
  }
  if(url.pathname.endsWith("/state")){
   return route.fulfill({headers,json:{data:null,updated:req.method()==="PUT"?1:0,conditional:true}});
  }
  if(url.pathname.endsWith("/books"))return route.fulfill({headers,json:{books:
   privateFixture&&owner==="42"&&url.pathname.includes(privateFixture.id)?[{book:"review-book",name:"Review material.pdf",size:1024,updated:7}]:[]}});
  return route.fulfill({status:404,headers,json:{}});
 });
}
async function seedAccount(context,who=42){
 await context.addInitScript(who=>{
  if(!localStorage.getItem("quiz-seeded")){
   localStorage.setItem("quiz-seeded","1");
   localStorage.setItem("cpp-refresh-account-v1",JSON.stringify({token:(who===42?"A":"B").repeat(43),user:{id:who,login:"fixture-"+who}}));
  }
 },who);
}
(async()=>{
 pack=await fixturePack(cpp);
 ({gradeQuizAttempt}=await import("../quiz.mjs"));
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 await new Promise(resolve=>nativeServer.listen(0,"127.0.0.1",resolve));
 const nativeOrigin="http://127.0.0.1:"+nativeServer.address().port;
 const origin="http://127.0.0.1:"+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  // Normal day card opens directly into quiz; question navigation and timer
  // survive reload, result shows worked numerical explanation.
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/#/day/1");
  await page.locator(".quiz-card-details").getByText("2 questions · 15 min · 2 marks",{exact:true}).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Done when",exact:true}).count(),0);
  await page.getByRole("button",{name:"Start quiz",exact:true}).click();
  await untilQuestion(page,1);assert.equal(await page.getByRole("radio").count(),4);
  assert.equal(await page.locator(".quiz-explanation").count(),0);
  const options=await page.locator(".quiz-option span").allTextContents();
  await choose(page,"Bravo");await page.getByRole("button",{name:"Next →",exact:true}).click();
  await untilQuestion(page,2);
  await page.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await page.getByText("1 unanswered question. Submit anyway?",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Keep working",exact:true}).click();
  await page.getByLabel("Your answer (m)",{exact:true}).fill("−1E-2");
  assert.equal(await page.getByLabel("Your answer (m)",{exact:true}).inputValue(),"-1E-2");
  await page.getByLabel("Your answer (m)",{exact:true}).fill("9.995");
  await page.waitForFunction(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open("som-daily-quiz-v1",1);r.onsuccess=()=>resolve(r.result)});const rows=await new Promise(resolve=>{const r=db.transaction("records").objectStore("records").getAll();r.onsuccess=()=>resolve(r.result)});db.close();return rows.some(r=>r.kind==="draft"&&r.value.answers["fixture-q1b"]==="9.995");});
  let draft=(await localRows(page)).find(r=>r.kind==="draft").value;
  await page.reload();
  await untilQuestion(page,2);
  assert.equal(await page.getByLabel("Your answer (m)",{exact:true}).inputValue(),"9.995");
  assert.equal((await localRows(page)).find(r=>r.kind==="draft").value.startedAt,draft.startedAt);
  await page.getByRole("button",{name:"← Previous",exact:true}).click();
  await untilQuestion(page,1);assert.deepEqual(await page.locator(".quiz-option span").allTextContents(),options);
  assert.equal(await radio(page,"Bravo").isChecked(),true);
  await page.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await page.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  await page.getByText("Fixture explanation: Bravo is correct.",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Next →",exact:true}).click();
  await page.getByText("2.5 × 4 = 10 m.",{exact:true}).waitFor();
  assert.equal(await page.getByText("Your answer: 9.995 m",{exact:true}).count(),1);
  assert.ok(await assertLayout(page));
  for(const [width,height,colorScheme] of [[320,700,"dark"],[390,844,"light"],[1024,768,"dark"]]){
   await page.setViewportSize({width,height});await page.emulateMedia({colorScheme});assert.ok(await assertLayout(page),width+" quiz fits");
  }
  await page.getByRole("button",{name:"Close viewer",exact:true}).click();
  assert.match(page.url(),/#\/day\/1$/);
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),"View results");
  await page.getByRole("link",{name:"Concept Quiz",exact:true}).click();
  await page.locator(".quiz-stat").nth(0).getByText("100%",{exact:true}).waitFor();
  assert.equal(await page.locator(".quiz-stat").nth(1).locator("strong").textContent(),"1 / 21");
  assert.ok(await assertLayout(page));

  // Retakes don't overwrite the first score. Unanswered questions are zero,
  // not a pass/fail gate. Coverage counts attempted days, not all marks.
  await page.locator(".quiz-summary-row").first().getByRole("link",{name:"Review / retake"}).click();
  await page.getByRole("button",{name:"Retake quiz",exact:true}).click();
  await untilQuestion(page,1);await choose(page,"Alpha");
  await page.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await page.getByRole("button",{name:"Submit now",exact:true}).click();
  await page.locator(".quiz-result-score").getByText("0/2",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Close viewer",exact:true}).click();
  await page.getByRole("link",{name:"Concept Quiz",exact:true}).click();
  await page.locator(".quiz-stat").nth(0).getByText("0%",{exact:true}).waitFor();
  assert.equal(await page.locator(".quiz-stat").nth(2).locator("strong").textContent(),"100%");
  assert.match(await page.locator(".quiz-summary-row").first().innerText(),/Best: 100%/);

  // Simulate a suspended/closed browser whose original deadline has passed.
  await page.locator(".quiz-summary-row").nth(1).getByRole("link",{name:"Start quiz"}).click();
  await untilQuestion(page,1);await choose(page,"Bravo");
  await page.waitForTimeout(100); // let the local transaction commit
  await page.evaluate(()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open("som-daily-quiz-v1",1);req.onsuccess=()=>{
    const db=req.result,tx=db.transaction("records","readwrite"),st=tx.objectStore("records"),get=st.getAll();
    get.onsuccess=()=>{const row=get.result.find(r=>r.kind==="draft"&&r.value.day===2);row.value.startedAt=Date.now()-920000;st.put(row);};
    tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;
   };
  }));
  await page.reload();await page.locator(".quiz-result-score").getByText("1/2",{exact:true}).waitFor();
  const timed=(await localRows(page)).find(r=>r.kind==="attempt"&&r.value.attempt.day===2).value.attempt;
  assert.equal(timed.submittedAt-timed.startedAt,900000);assert.equal(timed.timeTakenSeconds,900);
  await page.getByRole("button",{name:"Close viewer",exact:true}).click();

  // New attempt using a cached question pack while network requests fail.
  packUnavailable=true;await context.setOffline(true);
  await page.getByRole("link",{name:"Concept Quiz",exact:true}).click();
  await page.locator(".quiz-summary-row").nth(2).getByRole("link",{name:"Start quiz"}).click();
  await untilQuestion(page,1);
  await choose(page,"Bravo");await page.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await page.getByRole("button",{name:"Submit now",exact:true}).click();
  await page.locator(".quiz-result-score").getByText("1/2",{exact:true}).waitFor();
  packUnavailable=false;await context.setOffline(false);await page.getByRole("button",{name:"Close viewer",exact:true}).click();

  // Two tabs resume the same UUID. Edits to different questions merge;
  // clearing/updating the same answer follows durable transaction ordering.
  // The first committed submission remains immutable in both tabs.
  await page.getByRole("link",{name:"Concept Quiz",exact:true}).click();
  await page.locator(".quiz-summary-row").nth(3).getByRole("link",{name:"Start quiz"}).click();
  await untilQuestion(page,1);
  const second=await context.newPage();
  await second.goto(origin+"/#/day/4/quiz");await untilQuestion(second,1);
  await second.getByRole("button",{name:"Next →",exact:true}).click();await untilQuestion(second,2);
  // Deliberately issue disjoint edits without waiting for either broadcast.
  await Promise.all([choose(page,"Bravo"),second.getByLabel("Your answer (m)",{exact:true}).fill("10")]);
  await page.getByText("2/2 answered",{exact:true}).waitFor();
  await second.getByText("2/2 answered",{exact:true}).waitFor();
  let merged=(await localRows(page)).find(r=>r.kind==="draft"&&r.value.day===4).value;
  assert.deepEqual(merged.answers,{"fixture-q4a":"o1","fixture-q4b":"10"});
  // Remote navigation cannot move the other tab's active question.
  await untilQuestion(page,1);await untilQuestion(second,2);
  await second.getByRole("button",{name:"Clear answer",exact:true}).click();
  await page.getByText("1/2 answered",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Next →",exact:true}).click();await untilQuestion(page,2);
  assert.equal(await page.getByLabel("Your answer (m)",{exact:true}).inputValue(),"");
  await page.getByLabel("Your answer (m)",{exact:true}).fill("9.995");
  await second.waitForFunction(()=>document.querySelector(".quiz-numeric input").value==="9.995");
  merged=(await localRows(page)).find(r=>r.kind==="draft"&&r.value.day===4).value;
  assert.deepEqual(merged.answers,{"fixture-q4a":"o1","fixture-q4b":"9.995"});
  // Race a clear with an update on the *same* field, then verify both tabs
  // converge to whatever transaction won. Disjoint Q1 stays intact.
  await Promise.all([page.getByRole("button",{name:"Clear answer",exact:true}).click(),
    second.getByLabel("Your answer (m)",{exact:true}).fill("10")]);
  const converged=async()=>{const rows=await localRows(page),stored=rows.find(r=>r.kind==="draft"&&r.value.day===4)?.value.answers;
    if(!stored||stored["fixture-q4a"]!=="o1"||!["","10"].includes(stored["fixture-q4b"]??""))return false;
    return await page.getByLabel("Your answer (m)",{exact:true}).inputValue()===(stored["fixture-q4b"]??"")&&
      await second.getByLabel("Your answer (m)",{exact:true}).inputValue()===(stored["fixture-q4b"]??"");};
  for(let i=0;i<30&&!(await converged());i++)await page.waitForTimeout(100);
  assert.ok(await converged());
  await page.getByLabel("Your answer (m)",{exact:true}).fill("9.995");
  await second.waitForFunction(()=>document.querySelector(".quiz-numeric input").value==="9.995");
  // Both attempt to finish the same draft. Exactly one immutable result.
  const submitIfOpen=tab=>tab.evaluate(()=>Array.from(document.querySelectorAll(".quiz-foot button")).find(b=>b.textContent==="Submit quiz"&&!b.disabled)?.click());
  await Promise.all([submitIfOpen(page),submitIfOpen(second)]);
  await page.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  await second.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  const sameDay=(await localRows(page)).filter(r=>r.kind==="attempt"&&r.value.attempt.day===4);
  assert.equal(sameDay.length,1);assert.equal(sameDay[0].value.attempt.score,100);
  assert.deepEqual(sameDay[0].value.attempt.answers,{"fixture-q4a":"o1","fixture-q4b":"9.995"});
  assert.equal((await localRows(page)).some(r=>r.kind==="draft"&&r.value.day===4),false);
  // Submission must grade durable merged answers even if a tab misses
  // BroadcastChannel notifications (e.g. suspended page/unsupported bridge).
  await page.getByRole("button",{name:"Close viewer",exact:true}).click();
  const quiet=await context.newPage();
  await quiet.addInitScript(()=>{window.BroadcastChannel=class{postMessage(){}close(){}};});
  await quiet.goto(origin+"/#/day/5/quiz");await untilQuestion(quiet,1);
  await second.goto(origin+"/#/day/5/quiz");await untilQuestion(second,1);
  await choose(quiet,"Bravo");
  await second.getByRole("button",{name:"Next →",exact:true}).click();
  await second.getByLabel("Your answer (m)",{exact:true}).fill("10");
  await second.waitForFunction(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open("som-daily-quiz-v1",1);r.onsuccess=()=>resolve(r.result)});const rows=await new Promise(resolve=>{const r=db.transaction("records").objectStore("records").getAll();r.onsuccess=()=>resolve(r.result)});db.close();return rows.some(r=>r.kind==="draft"&&r.value.day===5&&r.value.answers["fixture-q5a"]==="o1"&&r.value.answers["fixture-q5b"]==="10");});
  // Quiet tab still displays its locally known answer count, but submit
  // uses durable merged answers before deciding whether a warning is needed.
  await quiet.getByText("1/2 answered",{exact:true}).waitFor();
  await quiet.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await quiet.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  assert.equal(await quiet.getByRole("button",{name:"Submit now",exact:true}).count(),0);
  // Quiet tab could not notify the still-open second tab. A late attempted
  // patch must detect the immutable result in IDB, never revive the draft.
  await second.getByLabel("Your answer (m)",{exact:true}).fill("5");
  await second.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  let finalRows=(await localRows(second)).filter(r=>r.kind==="draft"&&r.value.day===5||r.kind==="attempt"&&r.value.attempt.day===5);
  assert.equal(finalRows.length,1);
  assert.equal(finalRows[0].kind,"attempt");
  assert.equal(finalRows[0].value.attempt.answers["fixture-q5b"],"10");
  await second.reload();await second.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);await context.close();

  // Signed-in guest-independent history: failed POST keeps pending record;
  // another device receives the canonical server score after reconnect.
  const signed=await browser.newContext({viewport:{width:1000,height:760}});
  await signed.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});await seedAccount(signed);await apiFixture(signed,origin);
  const p=await signed.newPage();await p.goto(origin+"/#/day/1");
  await p.locator(".quiz-card-details").getByText("2 questions · 15 min · 2 marks",{exact:true}).waitFor();
  await p.getByRole("button",{name:"Start quiz",exact:true}).click();await untilQuestion(p,1);
  await choose(p,"Bravo");await p.getByRole("button",{name:"Next →",exact:true}).click();
  await untilQuestion(p,2);await p.getByLabel("Your answer (m)",{exact:true}).fill("10");
  await signed.setOffline(true);
  await p.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await p.locator(".quiz-result-score").getByText("2/2",{exact:true}).waitFor();
  assert.equal(submissions.get("42")?.size||0,0);
  await signed.setOffline(false);
  await p.evaluate(()=>window.dispatchEvent(new Event("online")));
  await p.waitForFunction(async()=>{
   const db=await new Promise(resolve=>{const r=indexedDB.open("som-daily-quiz-v1",1);r.onsuccess=()=>resolve(r.result)});
   const rows=await new Promise(resolve=>{const r=db.transaction("records").objectStore("records").getAll();r.onsuccess=()=>resolve(r.result)});db.close();
   return rows.some(r=>r.kind==="attempt"&&r.scope[0]==="42"&&r.value.pending===false);
  });
  assert.equal(submissions.get("42").size,1);
  const newDevice=await browser.newContext();
  await newDevice.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});await seedAccount(newDevice);await apiFixture(newDevice,origin);
  const remote=await newDevice.newPage();await remote.goto(origin+"/#/bank");
  await remote.locator(".quiz-stat").nth(0).getByText("100%",{exact:true}).waitFor();
  await remote.locator(".quiz-summary-row").first().getByRole("link",{name:"Review / retake"}).click();
  await remote.getByText("Fixture explanation: Bravo is correct.",{exact:true}).waitFor();
  // A different signed-in account cannot see the former account's result.
  const change=await newDevice.newPage();await change.goto(origin+"/account-change");
  await change.evaluate(()=>localStorage.setItem("cpp-refresh-account-v1",JSON.stringify({token:"B".repeat(43),user:{id:53,login:"fixture2"}})));
  await remote.getByRole("button",{name:"Start quiz",exact:true}).waitFor({timeout:10000});
  assert.equal(await remote.getByText("Fixture explanation: Bravo is correct.",{exact:true}).count(),0);
  await remote.goto(origin+"/#/bank");
  await remote.locator(".quiz-stat").nth(1).getByText("0 / 21",{exact:true}).waitFor();
  await signed.close();await newDevice.close();

  console.log("daily quiz web: timing, numeric scoring, resume, review, retake, offline, multi-tab, sync and account isolation ok");

  // The release artifact must contain real course packs. During authoring a
  // local smoke may explicitly use the same validator/stamper on source packs;
  // CI never uses that escape hatch and exercises the reviewed artifact.
  const {publicQuizPacks}=await import("../worker/published/quiz-packs.mjs");
  const {prepareQuizPack}=await import("../quiz.mjs");
  async function realPack(course){
   if(publicQuizPacks[course.id])return publicQuizPacks[course.id];
   assert.equal(process.env.QUIZ_AUTHORING_SMOKE,"1","Published quiz artifact is missing "+course.id);
   const {addQuizDayIds}=await import("../scripts/publish-quiz.mjs");
   return prepareQuizPack(addQuizDayIds(require("../quizzes/"+course.id+".json"),course),
    {courseId:course.id,expectedDays:course.plan.days});
  }
  pack=await realPack(cpp);
  const actual=await browser.newPage({viewport:{width:1280,height:850}});
  await actual.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
  await actual.goto(origin+"/#/day/1/quiz");
  await actual.getByRole("heading",{name:"Question 1 of "+pack.days[0].questions.length,exact:true}).waitFor();
  const first=pack.days[0].questions[0];
  assert.equal(await actual.locator(".quiz-prompt").textContent(),first.prompt);
  if(process.env.QUIZ_SCREENSHOTS)await actual.screenshot({path:process.env.QUIZ_SCREENSHOTS+"/desktop-question.png"});
  if(first.type==="mcq")await choose(actual,first.options.find(o=>o.id===first.correctOption).text);
  else await actual.locator(".quiz-numeric input").fill(String(first.answer));
  await actual.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await actual.getByRole("button",{name:"Submit now",exact:true}).click();
  await actual.locator(".quiz-result-score").getByText("1/"+pack.days[0].questions.length,{exact:true}).waitFor();
  await actual.close();

  // Real Python course through the exact packaged Android shell and native
  // bridge fixture. The APK receives its questions from the API, not assets.
  pack=await realPack(python);
  const native=await nativeContext(browser,nativeOrigin);
  const tablet=await native.newPage(),nativeErrors=[];
  tablet.on("pageerror",e=>nativeErrors.push(e.message));
  await tablet.goto(nativeOrigin+"/c++/index.html?course=python-robotics#/");
  await tablet.locator(".study-downloads summary").click();
  await tablet.locator(".study-downloads").getByRole("button",{name:"Download",exact:true}).click();
  await tablet.getByText("Quiz pack saved on device.",{exact:true}).waitFor();
  assert.match(await tablet.locator(".study-downloads").innerText(),/9 hosted articles · 1 PDF/);
  await native.setOffline(true);
  await tablet.evaluate(()=>location.hash="#/day/1");
  await tablet.getByRole("button",{name:"Start quiz",exact:true}).waitFor();
  await tablet.getByRole("button",{name:"Start quiz",exact:true}).click();
  await tablet.getByRole("heading",{name:"Question 1 of "+pack.days[0].questions.length,exact:true}).waitFor();
  const py=pack.days[0].questions[0];
  assert.equal(await tablet.locator(".quiz-prompt").textContent(),py.prompt);
  assert.ok(await assertLayout(tablet));
  if(process.env.QUIZ_SCREENSHOTS)await tablet.screenshot({path:process.env.QUIZ_SCREENSHOTS+"/android-question.png"});
  if(py.type==="mcq")await choose(tablet,py.options.find(o=>o.id===py.correctOption).text);
  else await tablet.locator(".quiz-numeric input").fill(String(py.answer));
  // Native Back closes the viewer, leaves the draft and returns to day card.
  assert.equal(await tablet.evaluate(()=>window.tabletBack()),true);
  await tablet.getByRole("button",{name:"Resume quiz",exact:true}).waitFor();
  await tablet.getByRole("button",{name:"Resume quiz",exact:true}).click();
  await tablet.getByRole("heading",{name:"Question 1 of "+pack.days[0].questions.length,exact:true}).waitFor();
  await tablet.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await tablet.getByRole("button",{name:"Submit now",exact:true}).click();
  await tablet.locator(".quiz-result-score").getByText("1/"+pack.days[0].questions.length,{exact:true}).waitFor();
  if(process.env.QUIZ_SCREENSHOTS)await tablet.screenshot({path:process.env.QUIZ_SCREENSHOTS+"/android-result.png"});
  assert.deepEqual(nativeErrors,[]);
  await native.setOffline(false);
  // Removing a day selection preserves the course-wide downloaded pack;
  // removing the entire course removes only the compact pack snapshot.
  await tablet.evaluate(()=>location.hash="#/");
  await tablet.locator(".study-downloads summary").click();
  await tablet.locator(".study-downloads select").selectOption({label:python.plan.days[0].label});
  await tablet.getByText(/Quiz packs are course-wide and are removed only with Entire course/).waitFor();
  tablet.once("dialog",dialog=>dialog.accept());
  await tablet.locator(".study-downloads").getByRole("button",{name:"Remove downloads",exact:true}).click();
  await tablet.waitForFunction(()=>!document.querySelector(".study-downloads select").disabled);
  assert.ok((await localRows(tablet)).some(r=>r.kind==="pack"));
  await tablet.locator(".study-downloads select").selectOption({label:"Entire course"});
  await tablet.getByText("Quiz pack saved on device.",{exact:true}).waitFor();
  tablet.once("dialog",dialog=>dialog.accept());
  await tablet.locator(".study-downloads").getByRole("button",{name:"Remove downloads",exact:true}).click();
  await tablet.getByText("Quiz pack is not saved on this device.",{exact:true}).waitFor();
  let afterRemove=await localRows(tablet);
  assert.equal(afterRemove.some(r=>r.kind==="pack"),false);
  assert.equal(afterRemove.filter(r=>r.kind==="attempt").length,1);
  // On an online day view, the pack can still be fetched for use, but the
  // user's explicit download removal persists across a complete reload.
  await tablet.reload();
  await tablet.evaluate(()=>location.hash="#/day/2");
  await tablet.locator(".quiz-card-details").getByText(pack.days[1].questions.length+" questions · 15 min · "+pack.days[1].questions.length+" marks",{exact:true}).waitFor();
  afterRemove=await localRows(tablet);assert.equal(afterRemove.some(r=>r.kind==="pack"),false);
  assert.equal(afterRemove.filter(r=>r.kind==="attempt").length,1);
  await tablet.evaluate(()=>location.hash="#/");
  await tablet.locator(".study-downloads summary").click();
  await tablet.locator(".study-downloads").getByRole("button",{name:"Download",exact:true}).click();
  await tablet.getByText("Quiz pack saved on device.",{exact:true}).waitFor();
  assert.ok((await localRows(tablet)).some(r=>r.kind==="pack"));
  await native.close();

  // Private course: previously cached pack is not used after a current
  // authenticated denial. The general course remains usable.
  privateFixture=structuredClone(python);
  Object.assign(privateFixture,{id:"private-quiz-fixture",path:"/private-quiz-fixture/",title:"Private quiz fixture",progressKey:"som-private-quiz-fixture-progress-v1"});
  for(const day of privateFixture.plan.days)for(const c of day.concepts)if(c.slug)c.read=c.read.replace("/python-robotics/","/private-quiz-fixture/");
  privateFixture.plan.booklist=[{id:"review-book",title:"Review material",unit:"lecture slides"}];
  privateFixture.plan.days[0].refs.push({b:"review-book",k:"chapter",x:"1",l:"Chapter 1",t:""});
  privateFixture.plan.days[0].build="Fixture build instructions: assemble a small module.";
  pack=await fixturePack(privateFixture);
  const plainPack={...pack,days:pack.days.map(({revision,...day})=>day)};
  plainPack.days[0].questions[0].source={label:"Exact page",url:"https://api.societyofmind.co/courses/"+privateFixture.id+"/books/review-book#page=212"};
  plainPack.days[0].questions[1].source={label:"Exact Build brief",url:"https://learn.societyofmind.co/c++/index.html?course="+privateFixture.id+"&item=d"+privateFixture.plan.days[0].n+"-build-0#/day/1"};
  pack=await prepareQuizPack(plainPack,{courseId:privateFixture.id,expectedDays:privateFixture.plan.days});
  const priv=await nativeContext(browser,nativeOrigin,{owner:true});
  const privatePage=await priv.newPage();

  await privatePage.goto(nativeOrigin+"/c++/index.html?course=private-quiz-fixture#/day/1");
  await privatePage.locator(".quiz-card-details").getByText("2 questions · 15 min · 2 marks",{exact:true}).waitFor();
  await privatePage.getByRole("button",{name:"Start quiz",exact:true}).click();
  await untilQuestion(privatePage,1);await choose(privatePage,"Bravo");
  await privatePage.getByRole("button",{name:"Submit quiz",exact:true}).click();
  await privatePage.getByRole("button",{name:"Submit now",exact:true}).click();
  await privatePage.locator(".quiz-result-score").getByText("1/2",{exact:true}).waitFor();
  // Mock the authorized already-cached PDF and capture the actual native
  // reader request. No production access or physical PDF is needed here.
  await privatePage.evaluate(()=>{
   const original=window.tabletOffline.info;
   window.tabletOffline.info=async(owner,id)=>id==="review-book"?{owner,id,name:"Review material.pdf",base:7,state:"clean",size:1024}:original(owner,id);
   window.tabletReader=async opts=>{window.quizReviewPage=opts.page;window.quizReviewBook=opts.id;};
  });
  await privatePage.getByRole("button",{name:"Review material: Exact page",exact:true}).click();
  await privatePage.waitForFunction(()=>window.quizReviewPage===212&&window.quizReviewBook==="review-book");
  // Same-day Build source opens the existing protected item in the shared
  // app viewer, not the external browser or another GitHub sign-in.
  await privatePage.getByRole("button",{name:"View results",exact:true}).click();
  await privatePage.getByRole("button",{name:"Next →",exact:true}).click();
  await privatePage.getByRole("button",{name:"Review material: Exact Build brief",exact:true}).click();
  await privatePage.locator(".p-body").getByText("Fixture build instructions: assemble a small module.",{exact:true}).waitFor();
  assert.equal(priv.pages().length,1);
  assert.equal(await privatePage.evaluate(()=>location.hash),"#/day/1");
  // Repeat via the canonical signed-in web course loader and cookie probe.
  // All network calls are mocked; no actual account/site is accessed.
  const web=await browser.newContext({viewport:{width:1280,height:900}});
  await web.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
  const webOrigin="https://learn.societyofmind.co";
  const shell=fs.readFileSync(path.join(root,"index.html"),"utf8")
   .replace(/<script src="data\.js[^"]*"><\/script>\s*/i,"")
   .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,'<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  await web.route("**/*",route=>route.abort());
  await web.route(webOrigin+"/**",async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==="/c++/"||url.pathname==="/c++/index.html")return route.fulfill({contentType:"text/html",body:shell});
   if(url.pathname==="/course-catalog/v1.json")return route.fulfill({json:catalog});
   const file=path.resolve(root,url.pathname.replace(/^\/c\+\+\//,""));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   return route.fulfill({path:file,contentType:MIME[path.extname(file)]||"application/octet-stream"});
  });
  await apiFixture(web,webOrigin);
  const webPage=await web.newPage();
  await webPage.goto(webOrigin+"/c++/?course="+privateFixture.id+"#/day/1/quiz");
  // Existing result synced from the native fixture should be retrieved;
  // if timing varies, wait for the concrete canonical score.
  await webPage.locator(".quiz-result-score").getByText("1/2",{exact:true}).waitFor();
  await webPage.getByRole("button",{name:"Next →",exact:true}).click();
  await webPage.getByRole("button",{name:"Review material: Exact Build brief",exact:true}).click();
  await webPage.locator(".p-body").getByText("Fixture build instructions: assemble a small module.",{exact:true}).waitFor();
  assert.equal(web.pages().length,1);
  assert.equal(await webPage.evaluate(()=>location.hash),"#/day/1");
  await web.close();
  privateDenied=true;
  await privatePage.reload();
  await privatePage.getByText("Quiz unavailable",{exact:true}).waitFor();
  await privatePage.getByRole("button",{name:"Start quiz",exact:true}).click();
  await privatePage.getByText("This course quiz is not available to this account.",{exact:true}).waitFor();
  assert.equal(await privatePage.locator(".quiz-prompt").count(),0);
  assert.ok(await privatePage.getByRole("heading",{name:"Learn concepts",exact:true}).count());
  await priv.close();
  console.log("daily quiz real public pack smoke and packaged Android shell (including private denial) ok");
 }finally{await browser.close();server.close();nativeServer.close();}
})().catch(error=>{console.error(error);server.close();nativeServer.close();process.exitCode=1;});
