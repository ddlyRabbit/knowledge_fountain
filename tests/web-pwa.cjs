// Exercise actual service worker fetches over loopback. Playwright's request
// routing alone cannot test an offline cold start in a controlled tab.
const assert=require("node:assert/strict");
const http=require("node:http");
function fixture() {
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /CropBox [100 150 500 650] /Rotate 90 /Resources << >> /Annots [5 0 R 6 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>',
    '<< /Type /Annot /Subtype /Ink /Rect [145 245 355 455] /InkList [[150 250 350 450] [200 300 250 350]] /C [0 0 1] /CA 0.5 /BS << /W 3 >> /F 4 >>',
    '<< /Type /Annot /Subtype /Highlight /Rect [150 250 350 265] /QuadPoints [150 265 350 265 150 250 350 250] /C [1 1 0] /CA 0.4 /F 4 >>'
  ];
  let pdf='%PDF-1.4\n', offsets=[0];
  for(let i=0;i<objects.length;i++) {
    offsets.push(pdf.length);
    pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref=pdf.length;
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for(const offset of offsets.slice(1)) pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  pdf+=`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}
module.exports=async function checkPwa(browser,worker){
  let offline=false;
  const server=http.createServer(async (req,res)=>{
    if(offline){res.destroy();return}
    try{
      const response=await worker.fetch(new Request("http://127.0.0.1"+req.url),{SITE_HOST:"127.0.0.1"});
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    }catch(e){res.destroy(e)}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+server.address().port;
  const context=await browser.newContext({viewport:{width:390,height:800}});
  try{
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror",error=>console.error("PWA client error",error));
    await page.goto(origin+"/");
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    // The private notebook content is never a cache request. Its static
    // editor assets are cached lazily after first use and can restart offline.
    const noteAssets=["/c++/notebooks/index.html","/c++/notebooks/src/app.js","/c++/notebooks/style.css"];
    const firstAssets=await page.evaluate(async paths=>Promise.all(paths.map(async path=>{
      const r=await fetch(path);return [r.status,(await r.text()).length];
    })),noteAssets);
    assert.ok(firstAssets.every(([status,length])=>status===200&&length>100));
    await page.waitForFunction(async paths=>Promise.all(paths.map(p=>caches.match(p))).then(hits=>hits.every(Boolean)),noteAssets);

    const manifest=await page.evaluate(async()=>await (await fetch(document.querySelector("link[rel=manifest]").href)).json());
    assert.equal(manifest.display,"standalone");
    assert.equal(manifest.start_url,"/");
    assert.deepEqual(manifest.icons.slice(0,2).map(x=>x.sizes),["192x192","512x512"]);
    await page.getByRole("searchbox").fill("compilation and linking");
    await page.locator(".study-results a").first().waitFor();
    assert.match(await page.locator(".study-results a").first().getAttribute("href"),/^\/c\+\+\/\?item=/);
    await page.waitForFunction(async()=>!!await caches.match("/course-catalog/v1.json?cap=optional-read"));
    // The synthetic origin differs from the canonical lesson host. Exercise
    // the same allowlisted download used by a course pack, then cut the network.
    await context.route("https://learn.societyofmind.co/c++/read/lessons/**",r=>r.fulfill({
      contentType:"text/html",headers:{"Access-Control-Allow-Origin":"*"},body:"<h1>Offline article fixture</h1><p>Saved lesson.</p>"
    }));
    await page.goto(origin+"/c++/");
    await page.locator(".study-downloads summary").click();
    await page.getByLabel("Download scope").selectOption({label:"Day 1"});
    await page.locator(".study-downloads").getByRole("button",{name:"Download",exact:true}).click();
    await page.waitForFunction(()=>/^[1-9]\d* saved/.test(document.querySelector('.study-downloads [role=status]').textContent));
    await context.unroute("https://learn.societyofmind.co/c++/read/lessons/**");
    offline=true;
    await context.setOffline(true);
    const offlineAssets=await page.evaluate(async paths=>Promise.all(paths.map(async path=>{
      const r=await fetch(path);return [r.status,(await r.text()).length];
    })),noteAssets);
    assert.deepEqual(offlineAssets,firstAssets);

    await page.goto(origin+"/c++/#/day/1");
    await page.locator(".day .checklist").waitFor();
    await page.getByRole("button",{name:/^Read GDB and ASan( ·|$)/}).click();
    await page.frameLocator(".hosted-read iframe").getByText("Offline article fixture").waitFor();
    await page.goto(origin+"/python-robotics/");
    await page.locator(".study-downloads").waitFor();
    assert.equal(await page.locator(".lesson").count(),5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+"/");
    await page.getByRole("searchbox").fill("compilation");
    await page.locator(".study-results a").first().waitFor();
    await page.locator(".mind-launch").click();
    await page.getByLabel("Find a concept").fill("EKF");
    await page.getByLabel("Find a concept").press("Enter");
    await page.locator(".cm-drawer h3").getByText("Kalman filters").waitFor();
    await page.getByLabel("Close Concept Mind").click();
    const keys=await page.evaluate(async()=>Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(k=>k.url))));
    assert.ok(keys.flat().every(k=>k.startsWith("https://learn.societyofmind.co/c++/read/lessons/")||(k.startsWith(origin+"/")&&!k.includes("private-course-catalog/")&&!k.includes("web-session?"))));
    await page.goto(origin+"/c++/?course=private-example");
    await page.getByRole("heading",{name:/Private course unavailable|Course unavailable|Course could not open/}).waitFor();
    assert.equal(await page.evaluate(()=>typeof window.PLAN),"undefined");
    await page.goto(origin+"/c++/#/day/1");
    await page.locator(".day .checklist").waitFor();
    async function open(owner){
      await page.evaluate(async ({owner,bytes})=>{
        const {openReader}=await import("/c++/annotate.mjs?v=41");
        const {openLayer,digest}=await import("/c++/ink-layer.mjs?v=2");
        const pdf=await import("/c++/vendor/pdfjs/pdf.min.mjs");
        pdf.GlobalWorkerOptions.workerSrc=location.origin+"/c++/vendor/pdfjs/pdf.worker.min.mjs";
        const blob=new Blob([bytes],{type:"application/pdf"});
        const layer=await openLayer([owner,"cpp","test-book"],await digest(blob),null,{page:1});
        window.pwaInkTest=layer;
        await openReader(pdf,blob,0,"Test.pdf",{key:owner,layer,initialPage:1});
      },{owner,bytes:fixture()});
      await page.locator(".ink-paper[data-ready]").first().waitFor();
    }
    await open("owner-a");
    const number=page.locator('.ink-reader input[type=number]');
    const ready=n=>page.locator('.ink-paper[data-page="'+n+'"][data-ready]').waitFor();
    const view=page.locator(".ink-scroll");
    await page.keyboard.press("ArrowRight");await ready(2);
    assert.equal(await number.inputValue(),"2");
    await page.keyboard.press("ArrowLeft");await ready(1);
    assert.equal(await number.inputValue(),"1");
    await number.focus();await page.keyboard.press("ArrowRight");
    assert.equal(await number.inputValue(),"1");
    // Continuous is the default view.
    assert.equal(await page.locator("#continuous").getAttribute("aria-pressed"),"true");
    await ready(1);await ready(2);
    assert.equal(await page.locator(".ink-paper").count(),2);
    await view.focus();await page.keyboard.press("ArrowDown");
    assert.ok(await view.evaluate(e=>e.scrollTop>0));
    await page.keyboard.press("ArrowUp");
    assert.equal(await view.evaluate(e=>e.scrollTop),0);
    await page.keyboard.press("PageDown");
    assert.equal(await number.inputValue(),"2");
    await page.keyboard.press("PageUp");
    assert.equal(await number.inputValue(),"1");
    await page.keyboard.press("ArrowRight");
    const pen=page.locator('.ink-paper[data-page="2"] canvas').last();
    const bounds=await pen.boundingBox();
    await page.mouse.move(bounds.x+20,bounds.y+30);
    await page.mouse.down();await page.mouse.move(bounds.x+65,bounds.y+60);await page.mouse.up();
    await page.getByText("Saved on this device.",{exact:true}).waitFor();
    assert.equal(await page.evaluate(async()=> (await window.pwaInkTest.allMarks({localOnly:true})).length),1);
    page.on("dialog",dialog=>dialog.accept());
    await page.locator(".ink-reader #close").click();
    await page.reload();
    await page.locator(".day .checklist").waitFor();
    await open("owner-b");
    assert.equal(await page.locator("#continuous").getAttribute("aria-pressed"),"true");
    assert.equal(await page.evaluate(async()=> (await window.pwaInkTest.allMarks({localOnly:true})).length),0);
    await page.locator(".ink-reader #close").click();
    await open("owner-a");
    assert.equal(await page.evaluate(async()=> (await window.pwaInkTest.allMarks({localOnly:true})).length),1);
    await ready(2);
    await page.locator(".ink-reader #continuous").click();
    await ready(2);
    assert.equal(await page.locator(".ink-paper").count(),1);
    assert.equal(await page.locator('.ink-reader input[type=number]').inputValue(),"2");
    const cached=await page.evaluate(async()=>await window.pwaInkTest.allMarks({localOnly:true}));
    assert.equal(cached[0].page,2);
    assert.ok(cached[0].points.length>=2);
    console.log("PASS: actual offline service worker, search, public course reload, gated private access, compressed page ink recovery and profile isolation.");
  }finally{
    await context.close();server.closeAllConnections();server.close();
  }
};
