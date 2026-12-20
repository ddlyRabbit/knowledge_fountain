// Exercise actual service worker fetches over loopback. Playwright's request
// routing alone cannot test an offline cold start in a controlled tab.
const assert=require("node:assert/strict");
const http=require("node:http");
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
    const manifest=await page.evaluate(async()=>await (await fetch(document.querySelector("link[rel=manifest]").href)).json());
    assert.equal(manifest.display,"standalone");
    assert.equal(manifest.start_url,"/");
    assert.deepEqual(manifest.icons.slice(0,2).map(x=>x.sizes),["192x192","512x512"]);
    await page.getByRole("searchbox").fill("compilation and linking");
    await page.locator(".study-results a").first().waitFor();
    assert.match(await page.locator(".study-results a").first().getAttribute("href"),/^\/c\+\+\/\?item=/);
    await page.waitForFunction(async()=>!!await caches.match("/course-catalog/v1.json?cap=optional-read"));
    offline=true;
    await context.setOffline(true);
    await page.goto(origin+"/c++/#/day/1");
    await page.locator(".day .checklist").waitFor();
    await page.goto(origin+"/python-robotics/");
    await page.locator(".study-downloads").waitFor();
    assert.equal(await page.locator(".lesson").count(),2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+"/");
    await page.getByRole("searchbox").fill("compilation");
    await page.locator(".study-results a").first().waitFor();
    const keys=await page.evaluate(async()=>Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(k=>k.url))));
    assert.ok(keys.flat().every(k=>k.startsWith(origin+"/")&&!k.includes("private-course-catalog/")&&!k.includes("web-session?")));
    await page.goto(origin+"/c++/?course=private-example");
    await page.getByRole("heading",{name:/Private course unavailable|Course unavailable|Course could not open/}).waitFor();
    assert.equal(await page.evaluate(()=>typeof window.PLAN),"undefined");
    await page.goto(origin+"/c++/#/day/1");
    await page.locator(".day .checklist").waitFor();
    async function open(owner){
      await page.evaluate(async owner=>{
        const {openReader}=await import("/c++/annotate.mjs?v=36");
        const view={transform:[1,0,0,1,0,0],width:400,height:600,convertToPdfPoint:(x,y)=>[x,y],convertToViewportPoint:(x,y)=>[x,y],scale:1};
        const doc={numPages:3,fingerprints:["test-generation"],getPermissions:async()=>null,destroy(){},
          getPage:async()=>({getViewport:()=>view,render:()=>({promise:Promise.resolve(),cancel(){}}),cleanup(){}})};
        await openReader({getDocument:()=>({promise:Promise.resolve(doc)})},new Blob(["test"]),0,"Test",null,
          {key:owner,revision:()=>1});
      },owner);
      await page.waitForFunction(()=>!document.querySelector(".ink-reader #prev").disabled||!document.querySelector(".ink-reader #next").disabled);
    }
    await open("owner-a");
    await page.locator(".ink-reader #next").click();
    await page.waitForFunction(()=>!document.querySelector(".ink-reader #prev").disabled);
    const pen=page.locator(".ink-paper canvas").last();
    const bounds=await pen.boundingBox();
    await page.mouse.move(bounds.x+20,bounds.y+30);
    await page.mouse.down();await page.mouse.move(bounds.x+65,bounds.y+60);await page.mouse.up();
    await page.getByText("Draft saved on this device.").waitFor();
    page.on("dialog",dialog=>dialog.accept());
    await page.locator(".ink-reader #close").click();
    await open("owner-b");
    assert.ok(await page.locator(".ink-reader #undo").isDisabled());
    await page.locator(".ink-reader #close").click();
    await open("owner-a");
    await page.getByText(/Recovered local marks/).waitFor();
    assert.equal(await page.locator('.ink-reader input[type=number]').inputValue(),"2");
    assert.ok(await page.locator(".ink-reader #undo").isEnabled());
    console.log("PASS: actual offline service worker, search, public course reload, gated private access, PDF draft recovery and profile isolation.");
  }finally{
    await context.close();server.closeAllConnections();server.close();
  }
};
