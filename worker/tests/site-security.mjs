import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import { secureLearnSite } from "../src/site-security.js";

const learn = "https://learn.societyofmind.co";
const req = (path, init) => new Request(learn + path, init);
const context = {};
let fetched = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (address, options) => {
  const { pathname } = new URL(address);
  fetched.push([pathname, options.method]);
  if (pathname.endsWith(".js")) {
    return new Response("const test = 42;", {
      headers: { "Content-Type": "application/javascript", "Cache-Control": "max-age=50" }
    });
  }
  if (pathname.endsWith("/go")) {
    return new Response(null, { status: 302, headers: { Location: "https://ddlyrabbit.github.io/knowledge_fountain/read/" } });
  }
  const shell = '<html><head><link rel="stylesheet" href="style.css?v=34"></head><body><footer class="wrap foot">Progress</footer><script src="data.js?v=37"></script><script src="app.js?v=51"></script></body></html>';
  const page = pathname === "/knowledge_fountain/" ? shell : "<h1>Fixture</h1>";
  return new Response(options.method === "HEAD" ? null : page, {
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Content-Security-Policy": "object-src 'none'",
      "Strict-Transport-Security": "max-age=63072000",
      "Cache-Control": "max-age=90",
    },
  });
};
test.after(() => { globalThis.fetch = realFetch; });

test("Learn home has HSTS, origin-only cross-site referrer and frame protection", async () => {
  const r = await worker.fetch(req("/"), context);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Society of Mind/);
  assert.equal(r.headers.get("Strict-Transport-Security"), "max-age=31536000");
  assert.equal(r.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(r.headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(r.headers.get("Content-Security-Policy"), "frame-ancestors 'self'");
  assert.match(r.headers.get("Content-Security-Policy-Report-Only"), /frame-src 'self' blob: https:\/\/www.youtube.com/);
  assert.match(r.headers.get("Content-Security-Policy-Report-Only"), /worker-src 'self' blob:/);
});
test("proxied HTML and HEAD preserve bytes/cache/stronger upstream headers", async () => {
  const r = await worker.fetch(req("/c++/read/index.html"), context);
  assert.equal(await r.text(), "<h1>Fixture</h1>");
  assert.equal(r.headers.get("Cache-Control"), "max-age=90");
  assert.equal(r.headers.get("Strict-Transport-Security"), "max-age=63072000");
  assert.equal(r.headers.get("Content-Security-Policy"), "object-src 'none', frame-ancestors 'self'");
  const h = await worker.fetch(req("/c++/", { method: "HEAD" }), context);
  assert.equal(await h.text(), "");
  assert.match(h.headers.get("Content-Security-Policy"), /frame-ancestors/);
  assert.deepEqual(fetched.at(-1), ["/knowledge_fountain/", "HEAD"]);
});
test("proxy redirects and asset content types still work; API is unaffected", async () => {
  const redirect = await worker.fetch(req("/c++/go"), context);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), "/c++/read/");
  const asset = await worker.fetch(req("/c++/app.js?v=44"), context);
  assert.equal(asset.headers.get("Content-Type"), "application/javascript");
  assert.equal(asset.headers.get("Content-Security-Policy"), null);
  assert.equal(await asset.text(), "const test = 42;");
  const api = await worker.fetch(new Request("https://api.societyofmind.co/"), context);
  assert.equal(api.headers.get("Content-Security-Policy"), null);
  assert.equal((await api.json()).ok, true);
});
test("HSTS is not added to an HTTP response", () => {
  assert.equal(secureLearnSite(new Response(null, { status: 204 }), false).headers.get("Strict-Transport-Security"), null);
});


test("canonical course entry bootstraps the common catalog and keeps old redirects", async () => {
  const entry = await worker.fetch(req("/c++/"), context);
  assert.equal(entry.status, 200);
  const html = await entry.text();
  assert.match(html, /href="\/c\+\+\/style\.css\?v=34"/);
  assert.match(html, /type="module" src="\/c\+\+\/course-web\.mjs\?v=5&amp;app=51"/);
  assert.doesNotMatch(html, /<script src="(?:data|app)\.js/);
  assert.equal((await worker.fetch(req("/cpp/?a=b"), context)).headers.get("Location"), "/c++/?a=b");
});


test("Learn privacy notice is public, linked from sign-in, and does not contact the upstream", async () => {
  const before = fetched.length;
  const home = await worker.fetch(req("/"), context);
  assert.match(await home.text(), /id="acct"[\s\S]*?href="\/privacy\/"[^>]*>Privacy<\/a>/);
  const redirect = await worker.fetch(req("/privacy?from=learn"), context);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("Location"), "/privacy/?from=learn");
  const resp = await worker.fetch(req("/privacy/"), context);
  assert.equal(resp.status, 200);
  assert.match(resp.headers.get("Content-Type"), /text\/html/);
  assert.equal(resp.headers.get("Content-Security-Policy"), "frame-ancestors 'self'");
  const html = await resp.text();
  for (const text of ["Learn privacy notice", "GitHub account ID", "Cloudflare", "Backblaze B2"]) assert.ok(html.includes(text));
  const head = await worker.fetch(req("/privacy/", { method: "HEAD" }), context);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal(fetched.length, before);
});

test("public discovery covers both course plans and all hosted lessons",async()=>{
  const {readFile} = await import("node:fs/promises");
  const {publishedRuntimeCourses} = await import("../src/course-catalog.js");
  const {publicCourseHTML} = await import("../src/discovery.js");
  const shell = await readFile(new URL("../../index.html",import.meta.url),"utf8");
  const robots = await (await worker.fetch(req("/robots.txt"),{})).text();
  assert.ok(robots.includes("Sitemap: "+learn+"/sitemap.xml"));
  const xml = await (await worker.fetch(req("/sitemap.xml"),{})).text();
  const links = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  assert.equal(links.length,new Set(links).size);
  assert.ok(links.length>=49);
  for (const url of links) {
    assert.ok(url.startsWith(learn+"/") && !url.includes("?") && !url.includes("#"));
    if(url.endsWith(".html")){
      const path = new URL(url).pathname.replace(/^\/c\+\+\//,"/").slice(1);
      assert.ok((await readFile(new URL("../../"+path,import.meta.url),"utf8")).includes("<title>"));
    }
  }
  for(const c of publishedRuntimeCourses.filter(x=>x.status==="available")) {
    const html = publicCourseHTML(shell,c);
    assert.ok(html.includes('rel="canonical" href="'+learn+c.path+'"'));
    assert.ok(html.includes('<h1>'+c.title+'</h1>'));
    assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]).name,c.title);
    assert.equal(html.match(/<li>/g).length,c.plan.days.length);
  }
  const privateShell=await worker.fetch(req("/c++/?course=private-example"),{});
  assert.equal(privateShell.headers.get("X-Robots-Tag"),"noindex, nofollow");
});

test("Concept Mind publishes a reachable, linked page and a worked example for every registry entry",async()=>{
  const {registry}=await import("../../concept-graph.mjs");
  const {examples}=await import("../src/concept-examples.js");
  assert.deepEqual(Object.keys(examples).sort(),[...registry.keys()].sort());
  const index=await (await worker.fetch(req("/concepts/"),{})).text();
  const xml=await (await worker.fetch(req("/sitemap.xml"),{})).text();
  for (const [id,c] of registry) {
    const path="/concepts/"+id+"/";
    assert.ok(xml.includes("<loc>"+learn+path+"</loc>"));
    assert.ok(index.includes('href="'+path+'"'));
    const result=await worker.fetch(req(path),{});
    assert.equal(result.status,200,path);
    const html=await result.text();
    assert.ok(html.includes('rel="canonical" href="'+learn+path+'"'));
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(data.name,c.name);
    assert.equal(data.description,c.definition);
    assert.ok(examples[id].length>80 && html.includes("Worked example"));
    assert.doesNotMatch(html,/\/books\/|private-course-catalog|progressKey/);
    for(const [,target] of html.matchAll(/href="\/concepts\/([\w-]+)\/"/g)) assert.ok(registry.has(target));
    for(const before of c.requires) assert.ok(html.includes('href="/concepts/'+before+'/"'));
    if(id==="vectorisation")assert.match(html,/python-robotics\/\?item=py-telemetry-numpy-arrays&amp;mind=1#\/day\/2/);
  }
  assert.equal((await worker.fetch(req("/concepts/unknown/"),{})).status,404);
});

test("legal footer links and copyright section are consistent across the web", async () => {
  const { homePage } = await import("../src/home.js");
  const { summaryPage } = await import("../src/discovery.js");
  // The Android build calls homePage([]) and retains its original offline footer.
  assert.doesNotMatch(homePage([]), /class="som-legal"/);
  const pages = [
    await (await worker.fetch(req("/"), context)).text(),
    await (await worker.fetch(req("/c++/"), context)).text(),
    await (await worker.fetch(req("/concepts/"), context)).text(),
    await (await worker.fetch(req("/privacy/"), context)).text(),
    summaryPage({ path:"/courses/example/", title:"Example", description:"Example course" }),
    homePage([], { website:true }),
  ];
  for (const html of pages) {
    assert.match(html, /© \d{4} Society of Mind/);
    assert.match(html, /href="\/privacy\/">Privacy<\/a>/);
    assert.match(html, /href="\/privacy\/#copyright">Copyright<\/a>/);
    assert.equal(html.match(/class="som-legal"/g)?.length, 1);
  }
  assert.match(pages[3], /id="copyright">Copyright &amp; course materials/);
  assert.match(pages[3], /Third-party readings/);
});

test("handwriting workers are served network-isolated with only WASM allowed", async () => {
  const { secureLearnSite: secure } = await import("../src/site-security.js");
  for (const path of ["/c++/trocr-worker.mjs", "/c%2B%2B/trocr-worker.mjs", "/c++/local-ocr-worker.mjs"]) {
    const csp = secure(new Response("", { headers: { "Content-Type": "text/javascript" } }), true, path).headers.get("Content-Security-Policy") || "";
    assert.ok(csp.includes("connect-src 'none'") && csp.includes("'wasm-unsafe-eval'"), path);
  }
  assert.equal(secure(new Response("", { headers: { "Content-Type": "text/javascript" } }), true, "/c++/trocr.mjs").headers.get("Content-Security-Policy"), null);
});
{
  // Sitemap dates come from each file's own history, and are left out when unknown.
  const {newestDates,publicDates}=await import("../scripts/sitemap-dates.mjs"),{sitemap}=await import("../src/discovery.js");
  const files=newestDates("@2026-12-20\n\nread/lessons/a.html\npython-robotics/data.js\n@2026-12-01\n\nread/lessons/a.html\nread/lessons/b.html\nworker/published/course-catalog-v1.json\n../x\n");
  const dates=publicDates(files);
  assert.deepEqual(dates,{"/":"2026-12-01","/c++/":"2026-12-01","/c++/read/lessons/a.html":"2026-12-20","/c++/read/lessons/b.html":"2026-12-01","/python-robotics/":"2026-12-20"});
  const xml=sitemap([],[],["/concepts/"],dates);
  assert.ok(xml.includes("<loc>https://learn.societyofmind.co/</loc><lastmod>2026-12-01</lastmod>"));assert.ok(xml.includes("<loc>https://learn.societyofmind.co/concepts/</loc></url>"));
}
