// node tests/web-study-mode.cjs
// Real Learn day viewer and vendored notebook editor with mock private Drive.
// All private course data and provider traffic are local fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const published = require("../worker/published/course-catalog-v1.json");
const origin = "https://learn.societyofmind.co";
const api = "https://api.societyofmind.co";
const pages = "https://ddlyrabbit.github.io";
const paper = "https://arxiv.org/abs/1011.0686";
const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";

const course = structuredClone(published.courses.find(c => c.id === "python-robotics"));
Object.assign(course, { id: "private-tools", path: "/private-tools/", title: "Tools fixture", progressKey: "som-private-tools-progress-v1" });
course.plan.booklist = [];
for (const day of course.plan.days) {
  for (const c of day.concepts) { delete c.slug; c.read = "https://manipulation.csail.mit.edu/pose.html"; c.readTitle = "Chapter 4"; }
  Object.assign(day, { refs: [], build: "", done: "" });
}
const day1 = course.plan.days[0];
day1.depth = "<p>Papers: " + link(paper, "DAgger") + "</p>";
day1.problems = [link(pages + "/knowledge_fountain/manipulation/exercises/pose-06.html", "4.6 Bunny ICP"),
  link(pages + "/knowledge_fountain/manipulation/exercises/pose-07.html", "4.7 RANSAC")];
day1.slots = { problems: ["pose-6", "pose-7"] };
Object.assign(day1.concepts[0],{watch:"https://www.youtube.com/watch?v=DD8APgTEix4",watchTitle:"Video fixture",watchSteps:[]});

(async () => {
  const { homePage } = await import("../worker/src/home.js");
  const { validateHostedCourse } = await import("../course-catalog.mjs");
  validateHostedCourse(course, { maxBooks: 100 });
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i, '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
    const speechRequests=[];
    await context.addInitScript(()=>{
      window.__meetingMicRequests=0;
      if(navigator.mediaDevices?.getUserMedia)navigator.mediaDevices.getUserMedia=async()=>{window.__meetingMicRequests++;throw Error("Microphone must not be invoked inside Learn");};
    });
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if(url.pathname.includes("/vendor/meeting-asr/")||url.hostname.includes("huggingface")||url.hostname.endsWith(".hf.co"))speechRequests.push(req.url());
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses,{website:true}) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/c++/drive-session.mjs") return route.fulfill({contentType:"text/javascript",body:`
          const files=new Map();let owner=()=>null;let connected=false;let unavailable=false;
          const hash=async data=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
          export const driveSessionStatus=()=>({owner:owner(),workspaceConnected:connected,needsAuthorization:!connected});
          export const connectDrive=async()=>{connected=true;};
          window.fixtureOffline=value=>{unavailable=value;};
          const check=()=>{if(unavailable)throw Error("Network unavailable");};
          const adapter={listConnections:async()=>connected?[{provider:'google',accountId:'test-drive'}]:[],listPrivate:async(_p,prefix)=>{check();return [...files].filter(([path])=>path.startsWith(prefix)).map(([path,v])=>({path,hash:v.hash,size:v.data.length}));},readPrivate:async(_p,path)=>{check();return files.get(path)?.data;},uploadPrivate:async(_p,path,data)=>{check();const h=await hash(data);files.set(path,{data,hash:h});return{path,hash:h}}};
          export function bindStudyDriveHost({owner:o}){owner=o;window.__somStudyDriveHost={adapter,driveSessionStatus,connectDrive};}
        `});
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
      if(url.origin==="https://www.youtube.com")return route.fulfill({contentType:"text/html",body:'<body>Video fixture<script>window.started=Date.now();</script></body>'});
      if (url.origin === pages) return route.fulfill({ contentType: "text/html", path: path.join(ROOT, url.pathname.replace(/^\/knowledge_fountain\//, "")) });
      if (url.origin === "https://arxiv.org") return route.fulfill({ contentType: "text/html", body: "<title>paper</title>" });
      if (url.origin !== api) return route.abort();
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-Learn-Account", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: { id: 42, login: "fixture" } } });
      if (url.pathname === "/private-course-catalog/v1.json") return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [], copies: {} } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/c++/?course=private-tools#/day/1");
    await page.getByRole("heading", { name: "Depth", exact: true }).waitFor();

    // The same resource iframe remains mounted while opening, swapping,
    // maximizing and closing the notebook. A connected editor is real, with
    // only its storage adapter replaced by fixture bytes.
    await page.getByRole("button",{name:"Open 4.6 Bunny ICP here"}).click();
    await page.locator(".p-body iframe").waitFor();
    let resource=await page.locator(".p-body iframe").elementHandle();
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await page.getByRole("button",{name:"Connect Google Drive",exact:true}).click();
    const panel=page.locator(".study-notes-panel"),frame=page.frameLocator(".study-notes-panel iframe");
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    assert.ok(await page.locator(".day").evaluate(node=>node.classList.contains("collapsed")));
    let a=await page.locator(".p-body").boundingBox(),b=await panel.boundingBox();
    assert.ok(a.x+a.width<=b.x+1&&b.width>250,"Desktop panes do not overlap");
    if(process.env.STUDY_SCREENSHOTS)await page.screenshot({path:process.env.STUDY_SCREENSHOTS+"/desktop.png"});
    await panel.getByRole("button",{name:"Swap lesson and notebook"}).click();
    a=await page.locator(".p-body").boundingBox();b=await panel.boundingBox();assert.ok(b.x+b.width<=a.x+1);
    await panel.getByRole("button",{name:"Maximize notebook"}).click();
    assert.ok(await page.locator(".pane").evaluate(node=>node.classList.contains("study-focus")));
    await panel.getByRole("button",{name:"Maximize notebook"}).click();
    const grip=page.getByRole("separator",{name:"Resize notebook"});
    await grip.focus();await grip.press("ArrowRight");assert.ok(Number(await grip.getAttribute("aria-valuenow"))>40);
    await panel.getByRole("button",{name:"Close notebook"}).click();
    await panel.waitFor({state:"hidden"});
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    assert.equal(await page.locator(".day").evaluate(node=>node.classList.contains("collapsed")),false);
    // Same exact course context is restored, not a new notebook.
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    // Source capture defaults to exact course/day/topic and deduplicates an
    // explicitly saved identical source. The real embedded editor stores it.
    const feedback=panel.locator(".study-notes-status");
    await feedback.waitFor({state:"hidden"});
    await frame.locator("#pageFrame[data-page-ready=true]").waitFor();
    const beforeFeedback=await panel.locator("iframe").boundingBox();
    await panel.getByRole("button",{name:"Save source reference"}).click();
    await panel.getByText("Source saved in your notebook.").waitFor();
    const duringFeedback=await panel.locator("iframe").boundingBox();
    assert.equal(duringFeedback.height,beforeFeedback.height,"Passive source feedback must not resize the ready ink surface");
    assert.equal(duringFeedback.width,beforeFeedback.width);
    assert.equal(await feedback.evaluate(n=>getComputedStyle(n).pointerEvents),"none","Passive feedback must not intercept ink");
    await feedback.waitFor({state:"hidden"});
    const afterFeedback=await panel.locator("iframe").boundingBox();
    assert.equal(afterFeedback.height,beforeFeedback.height,"Dismissal must not trigger a second page fit");
    assert.equal(afterFeedback.width,beforeFeedback.width);

    if(!await frame.locator("#studyOpen").isVisible())await frame.locator("#libraryToggle").click();await frame.locator("#studyOpen").click();
    await frame.getByRole("heading",{name:"Study sources"}).waitFor();
    assert.equal(await frame.locator(".study-card").count(),1);
    await frame.locator("#dialogClose").click();
    const canonicalTitle=await frame.locator("#docName").inputValue();
    if(!await frame.locator("#documents").isVisible())await frame.locator("#libraryToggle").click();
    await frame.locator("#newNotebook").click();
    // The name is written at the top of the page, as in the Notebooks app.
    await frame.locator("#docName").and(frame.locator(":not([disabled])")).waitFor();
    for(let i=0;i<100&&await frame.locator("#docName").inputValue()===canonicalTitle;i++)await page.waitForTimeout(50);
    await frame.locator("#docName").fill("Practice scratchpad");await frame.locator("#docName").press("Enter");
    await frame.locator("#documents").getByText("Practice scratchpad",{exact:true}).waitFor({state:"attached"});
    await panel.getByRole("button",{name:"Save source reference"}).click();
    await panel.getByText("Source saved in your notebook.").waitFor();
    if(!await frame.locator("#studyOpen").isVisible())await frame.locator("#libraryToggle").click();await frame.locator("#studyOpen").click();
    await frame.getByRole("heading",{name:"Study sources"}).waitFor();
    await frame.locator(".study-card").first().waitFor();
    assert.equal(await frame.locator(".study-card").count(),1);
    await frame.locator("#dialogClose").click();
    // Shared mixed notebook templates must not grant the embedded Learn
    // context microphone or speech-model capability. Existing authorized
    // private meeting audio and user-created transcript remain accessible.
    assert.equal(await frame.locator("#addMeeting").isVisible(),false);
    if(await frame.locator("#closeLibrary").isVisible())await frame.locator("#closeLibrary").click();
    await frame.locator("[data-show=insert]").click();assert.equal(await frame.locator("#addMeeting").isVisible(),false);
    assert.equal(await frame.locator("#insertText").textContent(),"Text box");
    assert.equal(await frame.getByRole("button",{name:/ink to text/i}).count(),0);
    // Seed an already-authorized historical/synced meeting fixture, never bypass
    // the real embedded creation gate. This exercises access to existing data.
    const fixtureSection=await frame.locator("#editor").evaluate(async()=>{
      const {Library}=await import("./src/library.js"),{sectionsFor}=await import("./src/section-model.js"),model=await import("./src/meeting-model.js"),{audioPath}=await import("./src/meeting-storage.js");
      const lib=await new Library().open();let doc=(await lib.list()).find(d=>d.title==="Practice scratchpad");
      if(sectionsFor(doc).some(s=>s.type==="meeting"))throw Error("Embedded creation unexpectedly mutated the notebook");
      const binding=await lib.cacheState("binding:"+doc.id),auth={binding,lockTokens:doc.lockTokens||[]},recordingId="fixture-meeting";
      if(binding?.accountId!=="test-drive")throw Error("Fixture notebook has wrong owner");
      doc=await lib.createSection(doc.id,{title:"Client follow-up",type:"meeting",afterPageId:doc.pages.at(-1).id},auth);
      const section=sectionsFor(doc).find(s=>s.type==="meeting");if(!section)throw Error("Historical meeting fixture missing");
      const wave=new Uint8Array(44+16000),v=new DataView(wave.buffer);
      const str=(off,x)=>wave.set(new TextEncoder().encode(x),off);
      str(0,"RIFF");v.setUint32(4,wave.length-8,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,16000,true);
      const scope=await model.scopeHash({docId:doc.id,sectionId:section.id,binding}),chunk=model.chunkRecord({recordingId,index:0,startMs:0,durationMs:1000,mime:"audio/wav",size:wave.length,sha256:await model.sha256(wave)});
      await window.parent.__somStudyDriveHost.adapter.uploadPrivate("google",audioPath(scope,recordingId,0),wave);
      await lib.putSectionRecord(doc.id,section.id,model.RECORDINGS,recordingId,{recordingId,state:"stopped",startedAt:Date.now()-1000,elapsedMs:1000,syncAudio:true,engine:"fixture",consent:true},auth);
      await lib.putSectionRecord(doc.id,section.id,model.CHUNKS,model.chunkId(recordingId,0),chunk,auth);
      await lib.putSectionRecord(doc.id,section.id,"meetingText","fixture-text",{id:"fixture-text",recordingId,startMs:0,endMs:1000,text:"The client approved the review."},auth);
      return section.id;
    });
    if(!await frame.locator("#documents").isVisible())await frame.locator("#libraryToggle").click();
    await frame.locator("#documents").getByText("Practice scratchpad",{exact:true}).click();
    assert.ok(fixtureSection);
    const meeting=frame.locator(".meeting-workspace");
    await meeting.locator(".meeting-recording").getByRole("button",{name:/Play/}).click();
    await meeting.locator("audio").evaluate(a=>new Promise((resolve,reject)=>{if(a.readyState>=1&&a.duration>0)resolve();else{a.addEventListener("loadedmetadata",resolve,{once:true});setTimeout(()=>reject(Error("Private audio did not load")),5000);}}));
    await meeting.getByText("Transcript",{exact:true}).click();
    await meeting.getByText("The client approved the review.").waitFor();
    for(const title of [/^● (Record|Resume)/,/online meeting/i,/transcribe/i,/write (up|notes)/i])assert.equal(await meeting.getByRole("button",{name:title}).filter({visible:true}).and(frame.locator("button:enabled")).count(),0,title+" must be unavailable inside Learn");
    assert.equal(await frame.locator("#editor").evaluate(()=>window.__meetingMicRequests),0);
    assert.deepEqual(speechRequests,[]);
    if(!await frame.locator("#documents").isVisible())await frame.locator("#libraryToggle").click();
    await frame.locator("#documents").getByText(canonicalTitle,{exact:true}).click();
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    // Per device, a lesson reopens the notebook chosen there; choosing the
    // lesson's own notebook again goes back to it.
    const reopen=async()=>{await panel.getByRole("button",{name:"Close notebook"}).click();await page.getByRole("button",{name:"My notebook",exact:true}).click();};
    const named=async title=>{for(let i=0;i<150&&await frame.locator("#docName").inputValue()!==title;i++)await page.waitForTimeout(50);assert.equal(await frame.locator("#docName").inputValue(),title);};
    const pick=async title=>{if(!await frame.locator("#documents").isVisible())await frame.locator("#libraryToggle").click();await frame.locator("#documents").getByText(title,{exact:true}).click();await named(title);};
    await pick("Practice scratchpad");await page.reload();
    await page.getByRole("button",{name:"Open 4.6 Bunny ICP here"}).click();await page.locator(".p-body iframe").waitFor();resource=await page.locator(".p-body iframe").elementHandle();await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await Promise.race([frame.locator('#pageFrame[data-page-ready="true"]').waitFor(),page.getByRole("button",{name:"Connect Google Drive",exact:true}).click()]).catch(()=>{});
    await named("Practice scratchpad");await pick(canonicalTitle);await page.waitForTimeout(300);await reopen();await page.waitForTimeout(800);await named(canonicalTitle);
    // Simulated provider offline: existing section and notes remain available,
    // no new account or duplicate template, then later reconnect.
    await page.evaluate(()=>fixtureOffline(true));
    await panel.getByRole("button",{name:"Close notebook"}).click();
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    await page.evaluate(()=>fixtureOffline(false));
    // Same-owner progress writes should not unexpectedly close the notebook.
    await page.evaluate(()=>window.dispatchEvent(new StorageEvent("storage",{key:"cpp-refresh-account-v1",oldValue:JSON.stringify({cookie:true,user:{id:42}}),newValue:JSON.stringify({cookie:true,user:{id:42},synced:2})})));
    await panel.waitFor();
    // Resize to portrait: notes slide up below the reading pane without
    // obscuring the native surface region or remounting the teaching frame.
    await page.setViewportSize({width:390,height:844});
    a=await page.locator(".p-body").boundingBox();b=await panel.boundingBox();
    assert.ok(a.y+a.height<=b.y+1&&b.width>=370,"Portrait panes do not overlap");
    // Real browser touch input (CDP touch contacts, not dispatched JS
    // pointer events): drag divider upward to enlarge notebook area.
    const cdp=await context.newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
    const mobileGrip=page.getByRole("separator",{name:"Resize notebook"});
    const gr=await mobileGrip.boundingBox(),beforePercent=Number(await mobileGrip.getAttribute("aria-valuenow"));
    const touch=(type,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:gr.x+gr.width/2,y,id:1}]});
    const gy=gr.y+gr.height/2;
    await touch("touchStart",gy);
    for(let delta=15;delta<=75;delta+=15)await touch("touchMove",gy-delta);
    await touch("touchEnd",gy-75);
    assert.ok(Number(await mobileGrip.getAttribute("aria-valuenow"))>=beforePercent+5,"Touch drag enlarges notebook");
    a=await page.locator(".p-body").boundingBox();b=await panel.boundingBox();
    assert.ok(a.y+a.height<=b.y+1,"Touch resize maintains separate panes");
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false});await cdp.detach();
    if(process.env.STUDY_SCREENSHOTS)await page.screenshot({path:process.env.STUDY_SCREENSHOTS+"/portrait.png"});
    await panel.getByRole("button",{name:"Expand notebook"}).click();
    assert.ok(await page.locator(".pane").evaluate(node=>node.classList.contains("study-expanded")));
    await panel.getByRole("button",{name:"Expand notebook"}).click();
    await panel.getByRole("button",{name:"Close notebook"}).click();
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    // Tiny phone: focus mode is the default, with a one-tap option to reveal
    // both panes instead of starting with two unusably short workspaces.
    await page.setViewportSize({width:320,height:568});
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    assert.ok(await page.locator(".pane").evaluate(node=>node.classList.contains("study-expanded")));
    assert.equal(await panel.getByRole("button",{name:"Expand notebook"}).getAttribute("aria-expanded"),"true");
    if(process.env.STUDY_SCREENSHOTS)await page.screenshot({path:process.env.STUDY_SCREENSHOTS+"/short-focus.png"});
    await panel.getByRole("button",{name:"Expand notebook"}).click();
    assert.equal(await page.locator(".pane").evaluate(node=>node.classList.contains("study-expanded")),false);
    const host=page.locator(".pane");
    let compactBody=await page.locator(".p-body").boundingBox(),compactPanel=await panel.boundingBox();
    assert.ok(compactBody.y+compactBody.height<=compactPanel.y+1);
    for(const [width,height] of [[360,640],[393,852],[768,1024],[1024,768],[844,390],[1280,800],[1440,900],[320,568]]){
      await page.setViewportSize({width,height});
      const box=await panel.boundingBox(),body=await page.locator(".p-body").boundingBox(),editor=await panel.locator("iframe").boundingBox(),hostbox=await host.boundingBox();
      const horizontal=width>760 && !(height>width&&width<=1024),focus=await host.evaluate(n=>n.classList.contains("study-expanded")||n.classList.contains("study-focus"));
      const overlap=!focus&&(horizontal?!(body.x+body.width<=box.x+1||box.x+box.width<=body.x+1):!(body.y+body.height<=box.y+1||box.y+box.height<=body.y+1));
      const outside=box.x<hostbox.x-1||box.y<hostbox.y-1||box.x+box.width>hostbox.x+hostbox.width+1||box.y+box.height>hostbox.y+hostbox.height+1;
      assert.ok(!overlap&&!outside, "Study panes overflow or overlap at "+width+"x"+height+" "+JSON.stringify({box,body,hostbox,focus,overlap,outside}));
      assert.ok(editor.height>=80,"Notebook area unusably short at "+width+"x"+height);
      assert.equal(await resource.evaluate(node=>node.isConnected),true);
    }
    assert.ok(await host.evaluate(n=>n.classList.contains("study-expanded")));
    assert.ok((await panel.locator("iframe").boundingBox()).height>568*.7);
    await panel.getByRole("button",{name:"Close notebook"}).click();
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    // Returning to desktop does not carry the portrait geometry. Capture a
    // manually entered, explicit timestamp without inspecting a remote player.
    await page.setViewportSize({width:1280,height:900});
    await page.getByRole("button",{name:"Close viewer"}).click();
    await page.locator('[data-source-kind=watch]').first().click();
    const movie=await page.locator(".p-body iframe").elementHandle();
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await frame.locator("#courseContext").getByText(day1.concepts[0].title,{exact:false}).waitFor({state:"attached"});
    await panel.getByRole("button",{name:"Save source reference"}).click();
    await panel.getByRole("textbox",{name:"Video timestamp"}).fill("12:34");
    await panel.getByRole("button",{name:"Save video timestamp"}).click();
    await panel.getByText("Source saved in your notebook.").waitFor();
    if(!await frame.locator("#studyOpen").isVisible())await frame.locator("#libraryToggle").click();await frame.locator("#studyOpen").click();
    await frame.getByText("Video timestamp: 754 seconds",{exact:true}).waitFor();
    const videoSource=frame.locator(".study-card").filter({hasText:"Video timestamp: 754 seconds"});
    const beforePages=new Set(context.pages());
    // The full-height study pane is below the day's header. Chromium's
    // child-frame scrollIntoView cannot scroll the top-level document for an
    // inner modal button; use the user's normal parent page scroll first.
    await panel.scrollIntoViewIfNeeded();
    await videoSource.getByRole("button",{name:"Open source"}).click();
    // A noreferrer/noopener popup from a nested iframe may not emit the
    // opener page's popup event. Inspect the actual new browser page.
    let target;const deadline=Date.now()+10000;
    while(Date.now()<deadline&&!target){target=context.pages().find(p=>!beforePages.has(p));if(!target)await new Promise(r=>setTimeout(r,50));}
    assert.ok(target,"Opening the saved video reference creates a new browser page");
    await target.waitForLoadState("domcontentloaded");assert.equal(await target.evaluate(()=>window.opener===null),true);
    const deepLink=new URL(target.url());assert.equal(deepLink.searchParams.get("noteTime"),"754");
    await target.locator(".p-body iframe").waitFor();assert.match(await target.locator(".p-body iframe").getAttribute("data-video-src"),/start=754/);
    await target.close();await frame.locator("#dialogClose").click();
    assert.equal(await movie.evaluate(n=>n.isConnected),true);
    // Current account changed: private iframe clears/closes immediately.
    await page.evaluate(()=>window.dispatchEvent(new Event("learn-study-owner-change")));
    await panel.waitFor({state:"hidden"});
    await frame.locator("#editor").waitFor({state:"hidden"});
    assert.equal(await movie.evaluate(n=>n.isConnected),true);
    // Actual PDF.js reader and annotation layer, not HTML imitation. Keep PDF
    // page while opening and closing notes and save a reference to page 2.
    await page.getByRole("button",{name:"Close viewer"}).click();
    await page.evaluate(async()=>{
      const {PDFDocument}=await import("/c++/vendor/pdf-lib.mjs");
      const f=await PDFDocument.create();f.addPage([612,792]);f.addPage([612,792]);
      const blob=new Blob([await f.save()],{type:"application/pdf"});
      const pdf=await import("/c++/vendor/pdfjs/pdf.min.mjs");pdf.GlobalWorkerOptions.workerSrc=location.origin+"/c++/vendor/pdfjs/pdf.worker.min.mjs";
      const {openReader}=await import("/c++/annotate.mjs");
      const {openLayer,digest}=await import("/c++/ink-layer.mjs");
      const layer=await openLayer(["fixture","private-tools","book"],await digest(blob),null,{page:2});
      const mod=await import("/c++/study-mode.mjs");
      const ctx={courseId:"private-tools",courseTitle:"Tools fixture",dayId:"1",dayTitle:"Day 1",topicId:"fixture-pdf",topicTitle:"PDF fixture"};
      await openReader(pdf,blob,2,"Fixture PDF",{key:"fixture-study-pdf",layer,study:{context:ctx,sourceProvider:(context,page)=>mod.sourceReference(context,1,{page,label:"Fixture PDF"})}});
    });
    await page.locator('.ink-paper[data-page="2"][data-ready]').waitFor();
    const pdfDialog=page.locator(".ink-reader"),pdfPanel=pdfDialog.locator(".study-notes-panel"),pdfFrame=page.frameLocator(".ink-reader .study-notes-panel iframe");
    await pdfDialog.getByRole("button",{name:"My notebook",exact:true}).click();
    await pdfFrame.locator("#courseContext").getByText("PDF fixture",{exact:false}).waitFor({state:"attached"});
    assert.equal(await pdfDialog.getByLabel("Page number").inputValue(),"2");
    if(!await pdfFrame.locator("#studyOpen").isVisible())await pdfFrame.locator("#libraryToggle").click();await pdfFrame.locator("#studyOpen").click();
    await pdfFrame.getByText("PDF page 2",{exact:true}).waitFor();
    await pdfFrame.locator("#dialogClose").click();
    await pdfPanel.getByRole("button",{name:"Close notebook"}).click();
    assert.equal(await pdfDialog.getByLabel("Page number").inputValue(),"2");
    await pdfDialog.getByRole("button",{name:"Close PDF editor"}).click();
    assert.deepEqual(errors,[]);assert.deepEqual(speechRequests,[]);
    console.log("PASS: embedded authorized meeting audio/transcript and no microphone/speech download/deletion; real Learn viewer + shared editor, contextual section and source dedupe, ordinary notebook, offline reuse, desktop split/swap/resize/focus, portrait slide-up, video timestamp and deep link, account-clear, PDF page and source, no resource remount.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
