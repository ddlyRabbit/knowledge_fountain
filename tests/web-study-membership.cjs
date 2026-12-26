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
    const context = await browser.newContext({ viewport: { width: 320, height: 568 },acceptDownloads:true });
    let paid=true,delayStatus=false,hold=null;const uuid="12fb5d79-f571-4720-865e-17bdaf2bfe58";
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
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
      if(url.pathname==="/account/me")return route.fulfill({headers,json:{user:{id:42,canonicalId:uuid}}});
      if(url.pathname==="/membership/v1/status"){if(delayStatus)await new Promise(resolve=>hold=resolve);return route.fulfill({headers,json:{enabled:true,signedIn:true,accountToken:uuid,premium:paid,entitlement:paid?"monthly":"none",trialEligible:false,purchaseAvailable:!paid,lease:null}});}
      if (url.pathname === "/web-session") return route.fulfill({ headers, json: { enabled: true, user: { id: 42, login: "fixture" } } });
      if (url.pathname === "/private-course-catalog/v1.json") return route.fulfill({ headers, json: { schemaVersion: 1, courses: [course] } });
      return route.fulfill({ headers, json: url.pathname.endsWith("/state") ? { data: null, updated: 0 } : { books: [], copies: {} } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/c++/?course=private-tools#/day/1");
    await page.getByRole("heading", { name: "Depth", exact: true }).waitFor();

    await page.getByRole("button",{name:"Open 4.6 Bunny ICP here"}).click();
    await page.locator(".p-body iframe").waitFor();
    const resource=await page.locator(".p-body iframe").elementHandle();
    await page.evaluate(async()=>{const m=await import("/c++/membership-learn.mjs");await m.learnMembership().refresh(true);});
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    assert(await page.locator(".pane").evaluate(n=>n.classList.contains("study-expanded")));
    await page.getByRole("button",{name:"Connect Google Drive",exact:true}).click();
    const panel=page.locator(".study-notes-panel"),frame=page.frameLocator(".study-notes-panel iframe");
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    await frame.locator("#pageFrame[data-page-ready=true]").waitFor();
    assert.equal(await frame.locator("#insertText").isEnabled(),true);
    await panel.getByRole("button",{name:"Close notebook"}).click();
    paid=false;
    await page.evaluate(async()=>{const m=await import("/c++/membership-learn.mjs");await m.learnMembership().refresh(true);});
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    assert(await page.locator(".pane").evaluate(n=>n.classList.contains("study-expanded")));
    await frame.locator("#courseContext").getByText("4.6 Bunny ICP",{exact:false}).waitFor({state:"attached"});
    await frame.locator("#pageFrame[data-page-ready=true]").waitFor();
    assert.equal(await frame.locator("#insertText").isDisabled(),true);
    assert.equal(await panel.getByRole("button",{name:"Save source reference"}).isDisabled(),true);
    assert.equal(await frame.locator("#exportPDF").isEnabled(),true);
    assert.equal(await resource.evaluate(node=>node.isConnected),true);
    await panel.getByRole("button",{name:"Close notebook"}).click();
    // A delayed refresh is invalidated on account change. No old-account grant
    // can authorize a new scope; closing the notebook remains immediate.
    delayStatus=true;const refresh=page.evaluate(async()=>{const m=await import("/c++/membership-learn.mjs");return m.learnMembership().refresh(true).catch(()=>null);});
    for(let i=0;i<50&&!hold;i++)await new Promise(r=>setTimeout(r,20));assert(hold);
    await page.getByRole("button",{name:"My notebook",exact:true}).click();
    assert(await page.locator(".pane").evaluate(n=>n.classList.contains("study-expanded")));
    await panel.getByRole("button",{name:"Close notebook"}).click();
    await page.evaluate(()=>localStorage.setItem("cpp-refresh-account-v1",JSON.stringify({cookie:true,user:{id:99}})));
    hold();delayStatus=false;await refresh;await panel.waitFor({state:"hidden"});
    assert.deepEqual(errors,[]);
    console.log("PASS Learn actual compact study UI: immediate layout with entitlement wait, premium edit, expiry read-only, source disabled, export retained, delayed account scope switch and clean close.");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
