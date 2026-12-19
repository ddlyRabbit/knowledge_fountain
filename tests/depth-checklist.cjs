const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname,'..');
const tablet=process.argv.includes('--tablet');
const server = http.createServer((req,res)=>{
 const file=path.join(root,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
 const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'};
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  if(tablet) await page.addInitScript(()=>{
    window.tabletOffline={session:async()=> 'guest',info:async(owner,book)=>({owner,book,name:'book.pdf',generation:'test',base:0,state:'local'}),retry:async()=>{}};
    window.tabletReader=async info=>{window.openedChapter={id:info.id,page:info.page,owner:info.stored.owner};};
  });
  const base='http://127.0.0.1:'+server.address().port;
  await page.goto(base+'/#/');
  assert.equal(await page.locator('.plan-hero h1').innerText(),'C++ refresh');
  assert.equal(await page.locator('.plan-hero h1 + p').innerText(),'From modern C++17/20 to robotics and ROS 2.');
  for(const number of [1,2,21]){
    await page.goto(base+'/#/day/'+number);
    assert.match(await page.locator('.day-hero .day-meta').innerText(),new RegExp('Day '+number+'(?:\\s|$)'));
    assert.doesNotMatch(await page.locator('.day-hero .day-meta').innerText(),/12-hour window/i);
  }
  await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/2');
  await page.evaluate(async tablet=>{
    const suffix=':guest';
    localStorage.setItem('cpp-refresh-progress-v1'+suffix,JSON.stringify({checks:{'dw2-depth-0':1,'d1-depth-0':1}}));
    localStorage.setItem('cpp-refresh-books-v1'+suffix,JSON.stringify({tour:{name:'book.pdf',size:82,pages:{'chapter:2':{p:7,ok:true},'chapter:5':{p:19,ok:true}}}}));
    await new Promise((resolve,reject)=>{let req=indexedDB.open('cpp-refresh-books',1);req.onupgradeneeded=()=>req.result.createObjectStore('pdfs');req.onerror=reject;req.onsuccess=()=>{let tx=req.result.transaction('pdfs','readwrite');tx.objectStore('pdfs').put(new Blob(['%PDF-1.4\n%%EOF'],{type:'application/pdf'}),'tour');tx.oncomplete=resolve;tx.onerror=reject;}});
  },tablet);
  await page.reload();
  const rows=page.locator('.sec-depth li[data-k]');
  assert.equal(await rows.count(),2);
  assert.ok(await rows.nth(0).locator('input').isChecked());
  assert.ok(await rows.nth(1).locator('input').isChecked());
  await rows.nth(0).locator('input').uncheck();
  assert.ok(!await rows.nth(0).locator('input').isChecked());
  assert.ok(await rows.nth(1).locator('input').isChecked());
  await page.reload();
  assert.ok(!await rows.nth(0).locator('input').isChecked());
  assert.ok(await rows.nth(1).locator('input').isChecked());
  await rows.nth(0).locator('.txt').click();
  if(tablet) await page.waitForFunction(()=>window.openedChapter?.page===7 && window.openedChapter.id==='tour');
  else await page.waitForFunction(()=>document.querySelector('.p-body iframe')?.src.endsWith('#page=7'));
  await rows.nth(1).locator('.open').click();
  if(tablet) await page.waitForFunction(()=>window.openedChapter?.page===19);
  else {await page.waitForFunction(()=>document.querySelector('.p-body iframe')?.src.endsWith('#page=19')); await page.locator('.p-tools [aria-label="Close viewer"]').click();}
  await rows.nth(0).locator('input').check();
  const checks=await page.evaluate(tablet=>JSON.parse(localStorage.getItem('cpp-refresh-progress-v1'+':guest')).checks,tablet);
  assert.equal(checks['dv2-2-depth-0'],1);
  await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/5');
  await page.locator('.sec-depth li[data-k]').first().locator('.txt').click();
  await page.waitForURL('**/#/books');
  console.log('PASS '+(tablet?'Android bridge simulation':'web')+': legacy depth migration, independent persisted checks, one-tap chapter page navigation, missing PDF routing.');
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
