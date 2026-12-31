// The page gets the space: one bar when there is room and never more than two,
// in the PDF reader and the notebook; no status bar; recognition switched off.
// Fixture account and Drive only.
const assert=require("node:assert/strict"),fs=require("fs"),path=require("path");const {chromium}=require("playwright");const ROOT=path.resolve(__dirname,".."),O="https://learn.societyofmind.co",A="https://api.societyofmind.co";
function pdf(n){const o=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids ["+Array.from({length:n},(_,i)=>i+3+" 0 R").join(" ")+"] /Count "+n+" >>",...Array(n).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>")];let p="%PDF-1.4\n";const f=[];o.forEach((x,i)=>{f.push(p.length);p+=(i+1)+" 0 obj\n"+x+"\nendobj\n"});const x=p.length;return p+"xref\n0 "+(o.length+1)+"\n0000000000 65535 f \n"+f.map(v=>String(v).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+(o.length+1)+" /Root 1 0 R >>\nstartxref\n"+x+"\n%%EOF\n";}
(async()=>{const b=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
await Promise.all([[1200,800,"tablet-land"],[800,1200,"tablet-port"],[390,844,"phone"]].map(async([w,h,name])=>{
 const user={id:1000000000000001,login:"Learner",avatar:null,provider:"google",googleSub:"111111222222333333444"};let root=null;
 const c=await b.newContext({viewport:{width:w,height:h},hasTouch:true});await c.addInitScript(()=>localStorage.setItem("som-learn-tour-v1",JSON.stringify({status:"done",step:0})));
 await c.route("**/*",async r=>{const q=r.request(),u=new URL(q.url());const H={"Access-Control-Allow-Origin":O,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-Learn-Account, Authorization","Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS"};
  if(u.hostname.endsWith("googleapis.com")){const G={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"*"};if(q.method()==="OPTIONS")return r.fulfill({status:204,headers:G});if(u.hostname.startsWith("openid"))return r.fulfill({headers:G,json:{sub:user.googleSub}});if(u.pathname.endsWith("/about"))return r.fulfill({headers:G,json:{user:{permissionId:"p1",displayName:"F"}}});if(u.pathname==="/drive/v3/files"&&q.method()==="POST"){root={id:"root1",name:"W",ownedByMe:true,shared:false};return r.fulfill({headers:G,json:root});}if(u.pathname==="/drive/v3/files")return r.fulfill({headers:G,json:{files:u.searchParams.get("q").includes("soMWorkspacePrivateV1")&&root?[root]:[]}});return r.fulfill({status:503,headers:G,json:{}});}
  if(u.origin===A){if(q.method()==="OPTIONS")return r.fulfill({status:204,headers:H});if(u.pathname==="/auth-config")return r.fulfill({headers:H,json:{enabled:true,authProvider:"google"}});if(u.pathname==="/web-session")return r.fulfill({headers:H,json:{enabled:true,authProvider:"google",user}});if(u.pathname==="/drive/token")return r.fulfill({headers:H,json:{accessToken:"t",expiresIn:3600,grantedScopes:["openid","https://www.googleapis.com/auth/drive.file"],googleSub:user.googleSub}});if(u.pathname.endsWith("/state"))return r.fulfill({headers:H,json:{data:null,updated:0,conditional:true}});return r.fulfill({headers:H,json:{books:[],schemaVersion:1,courses:[]}});}
  if(u.origin!==O)return r.abort();const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,"")||"index.html");if(fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({contentType:{".mjs":"application/javascript",".js":"application/javascript",".html":"text/html",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"}[path.extname(f)]||"application/octet-stream",path:f});return r.fulfill({status:404,body:""});});
 const p=await c.newPage();const errors=[];p.on("pageerror",e=>{if(!/localStorage/.test(e.message))errors.push(e.message)});
 await p.goto(O+"/c++/#/settings");await p.getByText(/Signed in as/).waitFor();
 for(const gone of ["Your dates","Back up or move progress","Reset progress"])assert.equal(await p.getByRole("heading",{name:gone}).count(),0,gone);
 assert.equal(await p.locator("input[type=date]").count(),0);
 await p.goto(O+"/c++/#/");await p.getByLabel("Start date").fill("2027-01-04");await p.getByText(/Ends .*24/).waitFor();
 assert.match(await p.locator(".lesson").first().innerText(),/4/);assert.equal(await p.locator("input[type=date]").count(),1);
 await p.evaluate(async s=>{const ed=await import("/c++/annotate.mjs"),lib=await import("/c++/vendor/pdfjs/pdf.min.mjs");lib.GlobalWorkerOptions.workerSrc="/c++/vendor/pdfjs/pdf.worker.min.mjs";const {openLayer,digest}=await import("/c++/ink-layer.mjs?v=2");const blob=new Blob([s],{type:"application/pdf"});const h=await digest(blob);window.L=await openLayer(["9","cpp","x"],h,undefined,{page:1});const btn=document.createElement("button");window.R=ed.openReader(lib,blob,1,"A Tour of C++.pdf",{key:"k",layer:window.L,study:{context:{courseId:"cpp",courseTitle:"C++ refresh",dayId:"d1",dayTitle:"Day 1",topicId:"t"},loginHref:()=>"#"}});},pdf(5));
 await p.locator(".ink-paper[data-ready]").first().waitFor();await p.waitForTimeout(700);
 assert.equal(await p.locator(".ink-reader #continuous").getAttribute("aria-pressed"),"true","PDFs open in continuous view");
 const box=q=>p.locator(q).boundingBox(),bar=await box(".ink-reader>header"),page=await box(".ink-scroll");
 assert.ok(bar.height<=(w>=1000?52:96),name+" reader bars "+bar.height);
 assert.ok(Math.abs(page.y-bar.height)<2&&Math.abs(page.y+page.height-h)<2,name+" page fills the rest "+JSON.stringify(page));
 // Signed-in readers also have Save; with a three-digit page count it must
 // still fit, on the narrowest phone too.
 await p.evaluate(()=>{const s=document.querySelector(".ink-reader #save");s.dataset.was=s.disabled;s.disabled=false;const c=document.querySelector(".ink-reader .ink-nav span");c.dataset.was=c.textContent;c.textContent="/ 300";});
 for(const width of w<500?[w,360,320]:[w]){
   await p.setViewportSize({width,height:h});await p.waitForTimeout(100);
   // A layout change refreshes the simulated guest controls. Hold the signed-in
   // state for the measurement, including the three-digit page count.
   const metrics=await p.locator(".ink-reader>header").evaluate(header=>{
     header.querySelector("#save").disabled=false;
     header.querySelector(".ink-nav span").textContent="/ 300";
     const tools=header.querySelector(".ink-tools").getBoundingClientRect();
     return {height:header.offsetHeight,overflow:header.scrollWidth-header.clientWidth,
       visible:[".ink-finger","#continuous","#lock-x"].every(selector=>{
         const b=header.querySelector(selector).getBoundingClientRect();
         return b.width>0&&b.left>=tools.left&&b.right<=tools.right;
       })};
   });
   assert.ok(metrics.height<=(w>=1000?52:96),width+" px keeps its bars with Save shown");
   assert.equal(metrics.overflow,0,width+" px has no horizontal header overflow");
   assert.ok(metrics.visible,width+" px exposes finger, continuous and lock without a toolbar swipe");
 }
 await p.setViewportSize({width:w,height:h});await p.evaluate(()=>{const s=document.querySelector(".ink-reader #save");s.disabled=s.dataset.was==="true";const c=document.querySelector(".ink-reader .ink-nav span");c.textContent=c.dataset.was;});
 const status=p.locator(".ink-reader>[role=status]"),shown=()=>status.evaluate(e=>Number(getComputedStyle(e).opacity)>0.5);
 assert.match(await status.textContent(),/Saved on this device/);assert.equal(await shown(),false,"routine saving stays quiet");
 await status.evaluate(e=>{e.textContent="Preparing download…";});await p.waitForTimeout(900);assert.equal(await shown(),true,"slow work shows over the page");
 assert.equal((await box(".ink-scroll")).height,page.height,"the message takes no space");
 await status.evaluate(e=>{e.textContent="Saved on this device.";});await p.waitForTimeout(400);assert.equal(await shown(),false);
 for(const tool of ["Pen","Highlight","Eraser","Move","Undo","Export PDF","Previous page","Next page","Fit"])assert.ok(await p.locator(".ink-reader").getByRole("button",{name:tool,exact:true}).isVisible(),name+" "+tool);
 assert.equal(await p.getByRole("button",{name:/clean/i}).count(),0);
 await p.locator(".ink-finger input").check();assert.equal(await p.locator(".ink-finger input").isChecked(),true);
 await p.goto(O+"/c++/?x=1#/day/1");await p.getByRole("button",{name:/^Read Compilation and linking/}).click();await p.getByRole("button",{name:"My notebook",exact:true}).click();
 {const v=await p.locator(".p-body").boundingBox();assert.ok(await p.evaluate(()=>document.querySelector(".p-bar").scrollWidth<=document.querySelector(".p-bar").clientWidth),name+" lesson bar fits");assert.ok(v.y<=47,name+" lesson content starts under one bar");}
 const fr=p.frameLocator(".study-notes-panel iframe");await fr.locator('#pageFrame[data-page-ready="true"]').waitFor({timeout:20000});await p.waitForTimeout(400);
 const panel=await box(".study-notes-panel"),area=await fr.locator("#pageArea").boundingBox(),sheet=await fr.locator("#pageFrame").boundingBox();
 assert.ok(area.y-panel.y<=98,name+" notebook bars "+(area.y-panel.y));assert.ok(panel.y+panel.height-(area.y+area.height)<=4,name+" nothing under the page");
 assert.ok(sheet.width>=panel.width-40,name+" page uses the width");
 const undo=await fr.locator("#redo").boundingBox(),host=await box(".study-notes-bar");assert.ok(undo.x+undo.width<=host.x+1,name+" bars do not overlap");
 for(const tool of ["Pen","Marker","Eraser","Undo","Black"])assert.ok(await fr.getByRole("button",{name:tool,exact:true}).isVisible(),name+" "+tool);
 assert.ok(await fr.locator("#pageArea.continuous-mode").count(),name+" notebook scrolls continuously");
 for(const tab of ["insert","page"]){await fr.locator(`[data-show=${tab}]`).click();await p.waitForTimeout(150);assert.ok((await fr.locator("#pageArea").boundingBox()).y-panel.y<=98,name+" "+tab+" tools keep to two bars");}
 await fr.locator("[data-show=insert]").click();assert.ok(await fr.getByRole("button",{name:"Text box",exact:true}).isVisible());
 assert.equal(await fr.getByRole("button",{name:/clean|ink to text|add meeting/i}).count(),0);
 // A text box goes where the page is tapped, and keeps what is typed.
 await fr.locator("#insertText").click();const spot=await fr.locator("#pageArea").boundingBox();await p.mouse.click(spot.x+90,spot.y+120);
 await fr.locator(".text-box .text-lines").waitFor();await p.keyboard.type("Linker notes");assert.match(await fr.locator(".text-box").innerText(),/Linker notes/);await p.keyboard.press("Escape");
 // Watching: the same one bar, the video fills the rest, and the notebook is there.
 await p.getByRole("button",{name:"Close viewer"}).click();await p.locator("[data-source-kind=watch]").first().click();await p.locator(".p-body.video").waitFor();const film=await p.locator(".p-body.video").boundingBox();
 assert.ok(film.y<=47&&film.width===w&&Math.abs(film.y+film.height-h)<=1,name+" video fills the screen "+JSON.stringify(film));
 await p.getByRole("button",{name:"My notebook",exact:true}).click();await fr.locator('#pageFrame[data-page-ready="true"]').waitFor({timeout:20000});
 assert.deepEqual(errors,[]);await c.close();})).finally(()=>b.close());console.log("PASS: reader and notebook use at most two bars, no status bar, slow work floats, recognition off, one start date on the course page.");})().catch(e=>{console.error(e);process.exitCode=1;});
