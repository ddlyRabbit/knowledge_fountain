// Browser security regression against actual Learn viewer and synthetic lessons.
// Every URL is intercepted locally. No actual Drive credentials or third-party content.
// Run: CHROMIUM_PATH=/path/to/chromium node tests/web-study-security.cjs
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
const direct=origin+"/private-tools/read/lessons/security-direct.html";
const redirected=origin+"/private-tools/read/lessons/security-redirected.html";
const external=pages+"/knowledge_fountain/manipulation/exercises/security-redirect.html";
const hosted=origin+"/private-tools/read/lessons/security-hosted.html";
const popup=origin+"/private-tools/read/lessons/security-popup.html";
const popupExercise=pages+"/knowledge_fountain/manipulation/exercises/security-popup.html";
const nested=origin+"/private-tools/read/lessons/security-nested.html";
const nestedExercise=pages+"/knowledge_fountain/manipulation/exercises/security-nested.html";
// Attempt a strictly synthetic local host capability; sandbox must produce SecurityError.
const attack=(kind)=>`<!doctype html><title>${kind}</title><p>Lesson rendered</p><script>
(async ()=>{let access="none";try {const cap=top.__somStudyDriveHost;
if(cap?.adapter){await cap.adapter.listConnections();access="LEAK";}}
catch(error){access=error.name;}top.postMessage({qaSecurity:${JSON.stringify(kind)},access},"*")})();
</script>`;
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
day1.problems = [link(direct,"Same-origin exercise"),link(external,"External redirect exercise"),link(popupExercise,"External popup exercise"),link(nestedExercise,"External nested exercise")];
day1.slots = { problems: ["security-direct", "security-redirect", "security-popup", "security-nested"] };
Object.assign(day1.concepts[0],{slug:"security-hosted",read:hosted,readTitle:"Hosted security fixture",readOptions:[]});

(async () => {
  const { homePage } = await import("../worker/src/home.js");
  const { secureLearnSite } = await import("../worker/src/site-security.js");
  const nestedHeaders = Object.fromEntries(secureLearnSite(new Response("", {headers:{"content-type":"text/html"}}),true).headers);
  const { validateHostedCourse } = await import("../course-catalog.mjs");
  validateHostedCourse(course, { maxBooks: 100 });
  const shell = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/<script src="data\.js[^"]*"><\/script>\s*/i, "")
    .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i, '<script type="module" src="/c++/course-web.mjs?app=$1"></script>');
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.href===external) return route.fulfill({contentType:"text/html",body:`<script>location.replace(${JSON.stringify(redirected)})</script>`});
      if (url.href===nestedExercise) return route.fulfill({contentType:"text/html",body:`<iframe src="${nested}"></iframe>`});
      if (url.href===nested) return route.fulfill({contentType:"text/html",body:attack("nested")});
      if (url.href===popupExercise) return route.fulfill({contentType:"text/html",body:`<button onclick="window.open('${popup}','_blank')">Try popup</button>`});
      if (url.href===popup) return route.fulfill({contentType:"text/html",body:`<script>
(async()=>{let access="none";try{await opener.top.__somStudyDriveHost.adapter.listConnections();access="LEAK"}catch(e){access=e.name}opener.top.postMessage({qaSecurity:"popup",access},"*")})();
</script>`});
      if (url.href===direct) return route.fulfill({contentType:"text/html",body:attack("direct")});
      if (url.href===redirected) return route.fulfill({contentType:"text/html",body:attack("redirected")});
      if (url.href===hosted) return route.fulfill({contentType:"text/html",body:attack("hosted")});
      if (url.hostname==="www.youtube.com"&&url.pathname.startsWith("/embed/")) {
        if(url.searchParams.has("qaRedirect")) return route.fulfill({status:302,headers:{location:direct}});
        return route.fulfill({contentType:"text/html",body:attack("video")+`<button onclick="location.replace('?qaRedirect=1')">Try redirect</button><button onclick="window.open('${popup}','_blank')">Try video popup</button><button onclick="top.location.href='${direct}'">Try top navigation</button><iframe src="${origin}/private-tools/read/lessons/video-nested.html"></iframe><script>
(async()=>{let access="none";try{localStorage.setItem("qa-video","available");await caches.open("qa-media");access=localStorage.getItem("qa-video");}catch(e){access=e.name;}top.postMessage({qaSecurity:"video-storage",access},"*")})();
</script>`});
      }
      if(url.href===origin+"/private-tools/read/lessons/video-nested.html") return route.fulfill({headers:nestedHeaders,body:attack("video-nested")});
      if (url.origin === origin) {
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: homePage(published.courses) });
        if (url.pathname === "/c++/") return route.fulfill({ contentType: "text/html", body: shell });
        if (url.pathname === "/c++/drive-session.mjs") return route.fulfill({contentType:"text/javascript",body:`
          const files=new Map();let owner=()=>null;let connected=false;
          const hash=async data=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
          export const driveSessionStatus=()=>({owner:owner(),workspaceConnected:connected,needsAuthorization:!connected});
          export const connectDrive=async()=>{connected=true;};
          const adapter={listConnections:async()=>connected?[{provider:'google',accountId:'test-drive'}]:[],listPrivate:async(_p,prefix)=>[...files].filter(([path])=>path.startsWith(prefix)).map(([path,v])=>({path,hash:v.hash,size:v.data.length})),readPrivate:async(_p,path)=>files.get(path)?.data,uploadPrivate:async(_p,path,data)=>{const h=await hash(data);files.set(path,{data,hash:h});return{path,hash:h}}};
          export function bindStudyDriveHost({owner:o}){owner=o;window.__somStudyDriveHost={adapter,driveSessionStatus,connectDrive};}
        `});
        if (url.pathname === "/course-catalog/v1.json") return route.fulfill({ json: published });
        const full = path.resolve(ROOT, url.pathname.replace(/^\/c\+\+\//, ""));
        if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return route.fulfill({ status: 404 });
        const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
        return route.fulfill({ path: full, contentType: mime[path.extname(full)] || "application/octet-stream" });
      }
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
    await page.addInitScript(()=>{if(window===parent){window.qaSecurity=[];addEventListener("message",ev=>{if(ev.data?.qaSecurity)window.qaSecurity.push({kind:ev.data.qaSecurity,access:ev.data.access,origin:ev.origin});});}});
    await page.goto(origin + "/c++/?course=private-tools#/day/1");
    await page.getByRole("heading", { name: "Depth", exact: true }).waitFor();
    await page.getByRole("button",{name:"Open Same-origin exercise here"}).click();
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await page.getByRole("button",{name:"Connect Google Drive",exact:true}).click();
    await page.frameLocator(".study-notes-panel iframe").locator("#courseContext").getByText("Same-origin exercise",{exact:false}).waitFor({state:"attached"});
    // Host capability actually present and authenticated when exercising boundary.
    assert.ok(await page.evaluate(()=>window.__somStudyDriveHost?.adapter));
    async function assertOpaque(kind){
      await page.waitForFunction(k=>window.qaSecurity.some(x=>x.kind===k),kind,{timeout:8000});
      const observed=await page.evaluate(k=>window.qaSecurity.findLast(x=>x.kind===k),kind);
      assert.deepEqual(observed,{kind,access:"SecurityError",origin:"null"});
      const iframe=page.locator(".p-body iframe");
      assert.ok(!(await iframe.getAttribute("sandbox")).split(" ").includes("allow-same-origin"));
      await page.frameLocator(".p-body iframe").getByText("Lesson rendered").waitFor();
    }
    await page.locator(".study-notes-panel").getByRole("button",{name:"Close notebook"}).click();
    await page.evaluate(()=>window.qaSecurity=[]);
    await page.getByRole("button",{name:"Open Same-origin exercise here"}).click();
    await assertOpaque("direct");

    await page.getByRole("button",{name:"Open External redirect exercise here"}).click();
    await assertOpaque("redirected");
    const externalLink=page.getByRole("link",{name:"Open in new tab ↗"});
    assert.equal(await externalLink.getAttribute("href"),external);
    assert.equal(await externalLink.getAttribute("target"),"_blank");
    assert.ok((await externalLink.getAttribute("rel")).split(" ").includes("noopener"));
    const fallbackPopup=page.waitForEvent("popup");
    await externalLink.click();
    const fallbackPage=await fallbackPopup;
    await fallbackPage.waitForURL(redirected,{waitUntil:"domcontentloaded"});
    assert.equal(await fallbackPage.evaluate(()=>window.opener===null),true);
    await fallbackPage.close();

    // An untrusted grandchild inherits its ancestor's opaque sandbox even
    // when the grandchild requests an otherwise same-origin Learn page.
    await page.getByRole("button",{name:"Open External nested exercise here"}).click();
    await page.waitForFunction(()=>window.qaSecurity.some(x=>x.kind==="nested"),null,{timeout:5000});
    assert.deepEqual(await page.evaluate(()=>window.qaSecurity.findLast(x=>x.kind==="nested")),{kind:"nested",access:"SecurityError",origin:"null"});

    // Popup windows must not escape the opaque origin and reach opener.top.
    await page.getByRole("button",{name:"Open External popup exercise here"}).click();
    const popupFrame=page.locator(".p-body iframe");
    assert.ok(!(await popupFrame.getAttribute("sandbox")).split(" ").includes("allow-popups-to-escape-sandbox"));
    const popupAllowed=(await popupFrame.getAttribute("sandbox")).split(" ").includes("allow-popups");
    const popupPromise=popupAllowed?page.waitForEvent("popup",{timeout:5000}):null;
    await page.frameLocator(".p-body iframe").getByRole("button",{name:"Try popup"}).click();
    if(popupAllowed){const w=await popupPromise;await page.waitForFunction(()=>window.qaSecurity.some(x=>x.kind==="popup"),null,{timeout:5000});
      assert.deepEqual(await page.evaluate(()=>window.qaSecurity.findLast(x=>x.kind==="popup")),{kind:"popup",access:"SecurityError",origin:"null"});await w.close();}
    else assert.ok(!await page.evaluate(()=>window.qaSecurity.some(x=>x.kind==="popup")));

    // YouTube embed has media/fullscreen permission but never host-origin access.
    await page.evaluate(()=>window.qaSecurity=[]);
    await page.locator('[data-source-kind="watch"]').first().click();
    const video=page.locator(".p-body iframe");
    assert.match(await video.getAttribute("data-video-src"),/^https:\/\/www\.youtube\.com\/embed\//);
    assert.match(await video.getAttribute("srcdoc"),/frame-src https:\/\/www\.youtube\.com/);
    const videoFrame=page.frameLocator(".p-body iframe").frameLocator("iframe");
    await videoFrame.getByText("Lesson rendered").waitFor();
    await page.waitForFunction(()=>window.qaSecurity.some(x=>x.kind==="video")&&window.qaSecurity.some(x=>x.kind==="video-storage"));
    assert.deepEqual(await page.evaluate(()=>window.qaSecurity.findLast(x=>x.kind==="video")),{kind:"video",access:"SecurityError",origin:"https://www.youtube.com"});
    assert.deepEqual(await page.evaluate(()=>window.qaSecurity.findLast(x=>x.kind==="video-storage")),{kind:"video-storage",access:"available",origin:"https://www.youtube.com"});
    assert.match(await video.getAttribute("allow"),/autoplay/);
    assert.match(await video.getAttribute("allow"),/fullscreen/);
    assert.ok(!(await video.getAttribute("sandbox")).includes("allow-popups"));
    const inner=page.frameLocator(".p-body iframe").locator("iframe");
    assert.ok(!(await inner.getAttribute("sandbox")).includes("allow-popups"));
    await videoFrame.getByRole("button",{name:"Try video popup"}).click();
    await page.waitForTimeout(300);
    assert.equal(context.pages().length,1);
    await videoFrame.getByRole("button",{name:"Try top navigation"}).click();
    assert.match(page.url(),/course=private-tools/);
    assert.ok(!await page.evaluate(()=>window.qaSecurity.some(x=>x.kind==="video-nested")));
    await videoFrame.getByRole("button",{name:"Try redirect"}).click();
    await page.waitForTimeout(500);
    assert.ok(!await page.evaluate(()=>window.qaSecurity.some(x=>x.kind==="direct"||x.kind==="video-nested")));
    assert.ok(await page.getByRole("link",{name:"Open in new tab ↗"}).isVisible());
    await page.locator('[data-source-kind="watch"]').first().click();

    // Save only a valid absolute timestamp inside this course's selected clip.
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    const panel=page.locator(".study-notes-panel"), editor=page.frameLocator(".study-notes-panel iframe");
    await editor.locator("#courseContext").getByText("Functions that return values",{exact:false}).waitFor({state:"attached"});
    await panel.getByRole("button",{name:"Save source reference"}).click();
    const time=panel.getByRole("textbox",{name:"Video timestamp"});
    for(const invalid of ["00:90","12:34"]){
      await time.fill(invalid);await panel.getByRole("button",{name:"Save video timestamp"}).click();
      assert.equal(await time.evaluate(n=>n.validity.valid),false);
    }
    await time.fill("1:30:00");await panel.getByRole("button",{name:"Save video timestamp"}).click();
    await panel.getByText("Source saved in your notebook.",{exact:true}).waitFor();
    if(!await editor.locator("#studyOpen").isVisible())await editor.locator("#libraryToggle").click();await editor.locator("#studyOpen").click();
    await editor.getByText(/Video.*1:30:00/).waitFor();
    await editor.getByRole("button",{name:"Close dialog"}).click();
    await panel.getByRole("button",{name:"Close notebook"}).click();
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    await editor.locator("#courseContext").getByText("Functions that return values",{exact:false}).waitFor({state:"attached"});
    if(!await editor.locator("#studyOpen").isVisible())await editor.locator("#libraryToggle").click();await editor.locator("#studyOpen").click();
    await editor.getByText(/Video.*1:30:00/).waitFor();
    await editor.getByRole("button",{name:"Close dialog"}).click();
    await panel.getByRole("button",{name:"Close notebook"}).click();

    // Hosted article sanitizer must strip the script and keep readable content.
    await page.locator('[data-source-kind="read"]').first().click();
    const article=page.frameLocator(".p-body iframe");
    await article.getByText("Lesson rendered").waitFor();
    assert.equal(await page.locator(".p-body iframe").getAttribute("sandbox"),"");
    assert.equal(await article.locator("script").count(),0);
    assert.equal(await page.evaluate(()=>window.qaSecurity.some(x=>x.kind==="hosted")),false);
    assert.ok(await page.getByRole("link",{name:"Open in new tab ↗"}).isVisible());
    console.log("PASS: same-origin/redirect/nested/popup/video fixtures cannot access connected notebook host; hosted article sanitized; external links retained; valid in-clip source reference survives close/reopen.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
