// Actual current public home/day/quiz/PDF-reader on local server. No real account.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'.'),catalog=require(path.join(root,'worker/published/course-catalog-v1.json')),{fixturePack}=require(path.join(root,'tests/quiz-fixture.cjs'));
const palettes={light:{ink:'#1C1E2A',ink2:'#45474F',mute:'#58585F',card:'#FFF2E4',bg:'#F1E7DE','on-color':'#FFF2E4',accent:'#4D418D',btn:'#4E418E'},dark:{ink:'#E4D9CF',ink2:'#C6BEB8',mute:'#A8A4A2',card:'#1C1E26',bg:'#131419','on-color':'#F4E7D8',accent:'#B29FC8',btn:'#514491'}};
const rgb=h=>'rgb('+[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(', ')+')',mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
let home,pack;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),p=u.pathname;if(p==='/home/')return res.writeHead(200,{'Content-Type':'text/html'}).end(home);if(p==='/course-catalog/v1.json')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(catalog));if(p==='/quiz-packs/v1/cpp.json')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(pack));const rel=(p.startsWith('/c++/')?p.slice(5):p.slice(1))||'index.html',f=path.resolve(root,rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();return res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'}).end(fs.readFileSync(f));});
(async()=>{
 const {homePage}=await import(pathToFileURL(path.join(root,'worker/src/home.js')));home=homePage(catalog.courses,{website:true,provider:'github'});pack=await fixturePack(catalog.courses.find(c=>c.id==='cpp'));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const theme of ['light','dark'])for(const mobile of [false,true]){
  const expected=palettes[theme],ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,colorScheme:theme});
  await ctx.addInitScript(()=>localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0})));
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===base)return r.continue();if(u.hostname==='api.societyofmind.co'){const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'authorization,content-type,x-learn-account'};if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});if(u.pathname==='/quiz-packs/v1/cpp.json')return r.fulfill({headers,json:pack});return r.fulfill({status:401,headers,json:{}});}return r.abort();});
  const page=await ctx.newPage(),actual=(sel)=>page.locator(sel).first().evaluate(e=>{const c=getComputedStyle(e);return {color:c.color,bg:c.backgroundColor};});
  const match=async(sel,role,css='color')=>{const x=page.locator(sel).first();await x.waitFor({state:'visible'});assert.equal((await actual(sel))[css],rgb(expected[role]),JSON.stringify({theme,mobile,sel,role}));};
  await page.goto(base+'/home/');await page.locator('.course').first().waitFor();
  await match('.library h1','ink');await match('.library .go','on-color');assert.match(await page.locator('.library .go').first().evaluate(e=>getComputedStyle(e).backgroundImage),new RegExp(rgb(expected.btn).replace(/[()]/g,'\\$&')));await match('.library footer','mute');
  const homeTokens=await page.locator('.library').evaluate((e,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(e).getPropertyValue('--'+k).trim().toUpperCase()])),Object.keys(expected).filter(k=>k!=='btn').concat('action'));
  assert.deepEqual(homeTokens,{...Object.fromEntries(Object.entries(expected).filter(([k])=>k!=='btn')),action:expected.btn});
  await page.goto(base+'/c++/#/day/1');await page.locator('.quiz-card-details').waitFor();
  await match('.day-page .sec-h h2','ink');
  const tokens=await page.evaluate((keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue('--'+k).trim().toUpperCase()])),Object.keys(expected));assert.deepEqual(tokens,expected);
  await page.getByRole('button',{name:'Start quiz',exact:true}).click();await page.getByRole('heading',{name:'Question 1 of 2',exact:true}).waitFor();await match('.quiz-question','ink');await page.getByRole('button',{name:'Close viewer',exact:true}).click();
  await page.evaluate(async()=>{const {PDFDocument}=await import('/c++/vendor/pdf-lib.mjs'),pdf=await PDFDocument.create();pdf.addPage([612,792]);const editor=await import('/c++/annotate.mjs'),lib=await import('/c++/vendor/pdfjs/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/c++/vendor/pdfjs/pdf.worker.min.mjs';await editor.openReader(lib,new Blob([await pdf.save()],{type:'application/pdf'}),1,'Palette fixture',{key:'theme-palette-fixture'});});
  await page.locator('.ink-paper[data-ready]').first().waitFor();await match('.ink-reader','ink');assert.equal((await actual('.ink-paper')).bg,'rgb(255, 255, 255)');
  if(await page.locator('.ink-reader #save').isVisible())await match('.ink-reader #save','on-color');
  console.log('PASS actual Learn '+theme+' '+(mobile?'touch mobile':'desktop')+' home and day shared text/action/background role tokens, quiz and PDF reader, white writing paper');await ctx.close();
 }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
