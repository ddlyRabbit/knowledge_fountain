const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
let home, quizPack;
const server=http.createServer((req,res)=>{
 if(req.url.startsWith("/quiz-packs/v1/cpp.json")){res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify(quizPack));return;}
 if(req.url==="/home"){res.writeHead(200,{"content-type":"text/html"});res.end(home);return;}
 if(req.url.startsWith("/c++/learn.css")){res.writeHead(200,{"content-type":"text/css"});fs.createReadStream(path.join(root,"learn.css")).pipe(res);return;}
 const file=path.join(root,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
 const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'};
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
(async()=>{
 const courses=(await import('../worker/src/course-catalog.js')).publishedRuntimeCourses;
 home=(await import('../worker/src/home.js')).homePage(courses);
 quizPack=await require('./quiz-fixture.cjs').fixturePack(courses.find(c=>c.id==='cpp'));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const hostile=`<html><body><h1>Hosted article</h1><pre><code>int x = 1;</code></pre><script>window.parent.compromised=true</script><img src="https://invalid.example/test" onerror="window.parent.compromised=true"><a href="javascript:alert(1)" onclick="window.parent.compromised=true">bad</a><a href="https://example.com/reference">ref</a><a href="https://sourceware.org/gdb/current/onlinedocs/gdb.html/Sample-Session.html">GDB duplicate</a><a href="https://clang.llvm.org/docs/AddressSanitizer.html">ASan duplicate</a><p>${'Reading material. '.repeat(800)}</p></body></html>`;
 try{
  // Exercise the bundled Android shell with a sandboxed third-party article.
  const phone=await browser.newPage({viewport:{width:320,height:700},colorScheme:'dark'});
  await phone.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
  await phone.addInitScript(()=>{
    window.barColors=[];
    window.Capacitor={Plugins:{Tablet:{offlineSession:async()=>{},offlineRetry:async()=>{},setBarSurfaces:async colors=>window.barColors.push(colors)}}};
  });
  await phone.route('http://127.0.0.1:'+server.address().port+'/',route=>route.fulfill({
    contentType:'text/html',body:fs.readFileSync(path.join(root,'index.html'),'utf8').replace('</head>',
      '<link rel="stylesheet" href="/android/tablet.css"><script src="/android/tablet.js"></script></head>')
  }));
  await phone.route('https://www.learncpp.com/**',route=>route.fulfill({contentType:'text/html',body:'<p>Reading</p>'}));
  await phone.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
  await phone.getByRole('button',{name:'Read Compilation and linking',exact:true}).first().click();
  await phone.waitForFunction(()=>barColors.at(-1)?.top===0x131419);
  for(const viewport of [{width:320,height:700},{width:780,height:360}]){
    await phone.setViewportSize(viewport);
    const header=phone.locator('.p-head');
    assert.ok(await header.evaluate(el=>el.offsetHeight<=60 && el.scrollWidth<=el.clientWidth));
    const article=phone.locator('.p-body iframe');
    await article.evaluate(el=>{window.originalFrame=el;window.tabletArticleSwipe(.5,.5,true)});
    await header.waitFor({state:'hidden'});
    await phone.evaluate(()=>window.tabletArticleSwipe(.5,.5,false));
    await header.waitFor({state:'visible'});
    assert.ok(await article.evaluate(el=>el===window.originalFrame));
  }
  await phone.emulateMedia({colorScheme:'light'});
  await phone.waitForFunction(()=>barColors.at(-1)?.top===0xf1e7de);
  await phone.getByRole('button',{name:'Close viewer',exact:true}).click();
  await phone.waitForFunction(()=>barColors.at(-1)?.top===0xfff2e4);
  await phone.evaluate(async()=>{
    const {study}=await import('/android/study.mjs');
    window.learnStudy=study;
  });
  await phone.getByRole('button',{name:'Read Compilation and linking',exact:true}).first().click();
  await phone.getByRole('button',{name:'Close viewer',exact:true}).click();
  await phone.evaluate(async()=>{
    const {libraryTools}=await import('/android/study.mjs');
    libraryTools(document.querySelector("main"),[{id:"cpp",title:"C++",status:"available",plan:window.PLAN}],"guest");
  });
  assert.match(await phone.locator('.study-resume').innerText(),/Compilation and linking/);
  await phone.getByRole('searchbox').fill("Compilation and linking");
  assert.match(await phone.locator('.study-results a').first().getAttribute('href'),/course=cpp&item=concept-1-1#\/day\/1/);
  assert.equal(await phone.locator('.study-count[role=status]').textContent(),'1 match');
  await phone.getByRole('searchbox').fill('zzzzz non-existent');
  assert.equal(await phone.locator('.study-count[role=status]').textContent(),'0 matches');
  await phone.evaluate(()=>{location.hash="#/"});
  await phone.locator(".study-downloads summary").click();
  assert.equal(await phone.locator(".study-downloads option").nth(1).textContent(),"Week 1");
  await phone.close();
  for(const [mode,width] of [['desktop',1440],['small phone',320],['phone',390],['wide phone',414],['tablet',1100]]){
   const page=await browser.newPage({viewport:{width,height:width===320?568:width===390?844:900}});
  await page.addInitScript(()=>{try{if(!localStorage.getItem("learn-viewer-list"))localStorage.setItem("learn-viewer-list","shown");}catch{}});
   if(mode==='tablet')await page.addInitScript(html=>{
      window.tabletOffline={session:async()=>'guest',retry:async()=>{}};
      window.tabletReader=async()=>{};
      window.Capacitor={Plugins:{Tablet:{fetchReadLesson:async({slug})=>{window.readSlug=slug;return {html};}}}};
   },hostile);
   else await page.route('https://learn.societyofmind.co/c++/read/lessons/01-debugging-and-sanitizers.html',route=>route.fulfill({status:200,contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:hostile}));
   await page.goto('http://127.0.0.1:'+server.address().port+'/home');
   assert.equal(await page.locator('header').getByRole('link',{name:'Society of Mind | Blogs',exact:true}).getAttribute('href'),'https://societyofmind.co/');
   assert.equal(await page.locator('footer').getByRole('link',{name:'Privacy',exact:true}).getAttribute('href'),'/privacy/');
   assert.equal(await page.locator('header a.brand').getAttribute('href'),'/');
   const wordmark = await page.locator('header a.brand').evaluate(el=>{
     const style=getComputedStyle(el);
     return {weight:style.fontWeight,size:style.fontSize,spacing:style.letterSpacing,family:style.fontFamily};
   });
   const wordmarkSize=width<=390?15.5:width<=700?17:19;
   assert.equal(wordmark.weight,'750');
   assert.equal(wordmark.size,wordmarkSize+'px');
   assert.match(wordmark.family,/^Inter, system-ui,/);
   assert.ok(Math.abs(parseFloat(wordmark.spacing)+wordmarkSize*.035)<.001);
   assert.ok(await page.locator('.home-nav').evaluate(el=>el.scrollWidth<=el.clientWidth));
   if(width>850){
    const divider=await page.locator('header a.brand span').evaluate(el=>{
      const style=getComputedStyle(el);
      return [parseFloat(getComputedStyle(el.parentElement).columnGap)+parseFloat(style.marginLeft),parseFloat(style.paddingLeft)];
    });
    assert.deepEqual(divider,[15,15]);
   }
   assert.equal(await page.locator('a.course[href="/c++/"] .eyebrow').textContent(),'21-day course · live');
   assert.equal(await page.locator('a.course[href="/python-robotics/"] .eyebrow').textContent(),'5-day course · live');
   for(const code of await page.locator('.course .code').all()){
    assert.ok(await code.evaluate(el=>el.scrollWidth<=el.clientWidth),`Code fits at ${width}px`);
   }
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/');
   assert.equal(await page.locator('.plan-page .home-link b').evaluate(el=>getComputedStyle(el).fontWeight),'750');
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
   const quiz = page.getByRole('link',{name:'Concept Quiz',exact:true});
   assert.equal(await quiz.first().getAttribute('href'),'#/bank');
   await quiz.first().click();
   await page.getByRole('heading',{name:'Concept Quiz',exact:true}).waitFor();
   assert.equal(await page.title(),'Concept Quiz | C++ refresh');
   await page.locator(".quiz-summary-row").first().waitFor();
   assert.equal(await page.locator(".quiz-summary-row").count(),21);
   assert.equal(await page.locator(".quiz-stat").nth(1).locator("strong").textContent(),"0 / 21");
   // Old search/Concept Mind links still reveal that individual archived question.
   await page.goto('http://127.0.0.1:'+server.address().port+'/?question=0#/bank');
   const answer = page.locator('details.ans').first();
   await answer.locator('summary').click();
   assert.equal(await answer.evaluate(el=>el.open),true);
   await page.getByRole('button',{name:'Back to performance'}).click();
   await page.locator('.quiz-summary-row').first().waitFor();
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
   assert.equal(await page.locator('.sec-videos').count(),0);
   const rows=page.locator('.sec-topics li[data-k]');assert.equal(await rows.count(),3);
   assert.ok(await page.getByRole('checkbox',{name:'CMake/CTest',exact:true}).isVisible());
   assert.ok(await page.getByRole('checkbox',{name:'1 Two Sum',exact:true}).isVisible());
   await rows.nth(1).getByRole('button',{name:'Read CMake/CTest',exact:true}).click();
   assert.equal(await page.locator('.p-body iframe').count(),0);
   assert.equal(await page.locator('.p-tools a').getAttribute('href'),'https://cmake.org/cmake/help/latest/guide/tutorial/Testing%20and%20CTest.html');
   assert.match(await page.locator('.p-body').innerText(),/opens in a new tab/);
   await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   for (const host of ['www.learncpp.com','en.cppreference.com','isocpp.github.io']) {
    await page.route('https://'+host+'/**', r=>r.fulfill({status:200,contentType:'text/html',body:'<h1>External article fixture</h1><p>'+('More reading. '.repeat(400))+'</p>'}));
   }
   const firstRead=rows.first().getByRole('button',{name:'Read Compilation and linking',exact:true});
   await firstRead.click();
   const readPane=page.locator('.pane');
   const external=page.locator('.p-body.read-frame');
   assert.equal(await external.locator('.p-note, summary').count(),0);
   assert.ok(await external.evaluate(el=>Math.abs(el.clientHeight-el.querySelector('iframe').offsetHeight)<=2),`External reading fills the body at ${width}px`);
   const fullscreen = () => readPane.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.top)<=2&&Math.abs(r.width-innerWidth)<=2&&Math.abs(r.height-innerHeight)<=2;});
   // The lesson fills the screen, with the checklist one tap away.
   if(width>900){
    assert.ok(await readPane.evaluate(el=>el.offsetWidth<innerWidth));
    await page.getByRole('button',{name:'Hide checklist',exact:true}).click();
    assert.ok(await fullscreen());
    await page.getByRole('button',{name:'Show checklist',exact:true}).click();
    assert.ok(await readPane.evaluate(el=>el.offsetWidth<innerWidth));
   } else assert.ok(await fullscreen());
   await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/2');
   const raii=page.locator('.sec-topics li[data-k]').filter({hasText:'RAII and Rule of Zero'});
   await raii.locator('[data-source-kind=read][data-source-index="0"]').click();
   assert.equal(await page.locator('.p-body.read-frame').locator('summary, button, .p-note').count(),0);
   assert.equal(await raii.locator('[data-source-kind=read]').count(),2);
   await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await raii.locator('[data-source-kind=read][data-source-index="1"]').click();
   assert.match(await page.locator('.p-tools a').getAttribute('href'),/#Rc-zero$/);
   await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
   const last=rows.nth(2);assert.equal(await last.locator('input').count(),1);
   assert.match(await last.innerText(),/Watch covers part of this topic/);
   assert.doesNotMatch(await last.innerText(),/transcript extends|actual player/);
   assert.equal(await last.getByRole('button',{name:'Watch GDB and ASan'}).getAttribute('title'),null);
   await last.getByRole('button',{name:'Read GDB and ASan'}).click();
   const frame=page.locator('.p-body iframe');
   await frame.waitFor();assert.equal(await frame.getAttribute('sandbox'),'');
   const content=await frame.getAttribute('srcdoc');assert.match(content,/Hosted article/);assert.match(content,/int x = 1/);
   assert.doesNotMatch(content,/<script|<img|onclick|javascript:|onerror/);
   assert.equal(await page.evaluate(()=>window.compromised),undefined);
   const readGeometry=await page.locator('.p-body.hosted-read').evaluate(el=>({
    body:el.clientHeight,frame:el.querySelector('iframe').offsetHeight
   }));
   assert.ok(readGeometry.frame>(width===320?300:350));
   assert.ok(Math.abs(readGeometry.body-readGeometry.frame)<=2);
   assert.equal(await page.locator('.p-body').locator('summary,button,.p-note').count(),0);
   const references=last.locator('.concept-citations');
   assert.equal(await references.locator('summary').textContent(),'Article references (1)');
   assert.deepEqual(await references.locator('a').evaluateAll(links=>links.map(a=>a.href)),['https://example.com/reference']);
   if(mode==='tablet')assert.equal(await page.evaluate(()=>window.readSlug),'01-debugging-and-sanitizers');
   assert.equal(await last.locator('input').isChecked(),false);
   await page.locator('.p-foot button').nth(1).click();
   assert.equal(await last.locator('input').isChecked(),true);
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   await page.reload();
   assert.equal(await rows.nth(2).locator('input').isChecked(),true);
   await rows.nth(2).locator('input').uncheck();
   if(mode==='tablet')await page.evaluate(()=>{window.Capacitor.Plugins.Tablet.fetchReadLesson=async()=>{throw Error("offline");};});
   else{await page.unroute('https://learn.societyofmind.co/c++/read/lessons/01-debugging-and-sanitizers.html');await page.route('https://learn.societyofmind.co/c++/read/lessons/01-debugging-and-sanitizers.html',r=>r.abort());}
   await rows.nth(2).getByRole('button',{name:'Read GDB and ASan'}).click();
   await page.getByText('Hosted article unavailable.',{exact:false}).waitFor();
   assert.equal(await rows.nth(2).locator('input').isChecked(),false);
   assert.ok(await page.getByRole('button',{name:'Retry'}).isVisible());
   await page.route('https://www.youtube.com/embed/**', r => r.fulfill({status:200,contentType:'text/html',body:'<p>Video embed fixture</p>'}));
   const local='http://127.0.0.1:'+server.address().port;
   for(const [day,num,slug] of [
    [13,622,'design-circular-queue'],[15,295,'find-median-from-data-stream'],
    [16,1232,'check-if-it-is-a-straight-line'],[20,138,'copy-list-with-random-pointer'],
    [21,165,'compare-version-numbers']
   ]){
    await page.goto(local+'/#/day/'+day);
    const problem=page.locator('.sec-problems li[data-k]');
    await problem.first().waitFor();
    assert.equal(await problem.count(),1);
    assert.match(await problem.locator('a').innerText(),new RegExp('^'+num+' '));
    assert.equal(await problem.locator('a').getAttribute('href'),'https://leetcode.com/problems/'+slug+'/');
   }
   const exercise=page.locator('.sec-problems li[data-k]').getByRole('checkbox');
   await exercise.check();
   await page.reload();
   assert.ok(await exercise.isChecked());
   await exercise.uncheck();
   await page.getByRole('button',{name:'Open 165 Compare Version Numbers here'}).click();
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/come back and tick|can't be shown/);
   assert.equal(await page.locator('.p-tools a').getAttribute('href'),'https://leetcode.com/problems/compare-version-numbers/');
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   const clip=async (day,title,id,start,end,parts=0)=>{
     const close=page.locator('.day.open .p-tools [aria-label="Close viewer"]');
     if(await close.isVisible())await close.click();
     await page.goto(local+'/#/day/'+day);
     const button=page.locator('.concept-routes [data-source-kind=watch][data-source-index="0"]').and(page.getByRole('button',{name:'Watch '+title}));
     const row=button.locator('xpath=ancestor::li');
     assert.equal(await row.getByRole('checkbox').count(),1);
     await button.click();
     const url=new URL(await page.locator('.p-body iframe').getAttribute('data-video-src'));
     assert.equal(url.pathname,'/embed/'+id);
     assert.equal(url.searchParams.get('start'),start===null?null:String(start));
     assert.equal(url.searchParams.get('end'),end===null?null:String(end));
     assert.equal(await row.locator('[data-source-kind=watch]').count(),Math.max(1,parts));
     assert.equal(await page.locator('.p-body').locator('button,.p-note,.watch-sequence').count(),0);
     assert.ok(await page.locator('.p-body.video').evaluate(el=>Math.abs(el.clientHeight-el.querySelector('iframe').offsetHeight)<=2));
     return row;
   };
   const classRow=await clip(2,'Class design and initialization','DIZkD_-9_J8',0,2061,2);
   assert.equal(await classRow.locator('[data-source-kind=watch][aria-pressed=true]').count(),1);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/Watch covers part of this topic/);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/initializer-list syntax and declaration order/);
   assert.equal(await classRow.getByRole('checkbox').isChecked(),false);
   await page.locator('.p-foot button').nth(1).click();
   assert.equal(await classRow.getByRole('checkbox').isChecked(),true);
   const diagnostic=await clip(1,'GDB and ASan','MTkDTjdDP3c',3201,5288,2);
   if(width<=900) await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await diagnostic.locator('[data-source-kind=watch][data-source-index="1"]').click();
   const asan=new URL(await page.locator('.p-body iframe').getAttribute('data-video-src'));
   assert.equal(asan.pathname,'/embed/DblCoI8oAfQ');assert.equal(asan.searchParams.get('end'),'695');
   assert.equal(await diagnostic.getByRole('checkbox').count(),1);
   await clip(17,'BFS, Dijkstra and A*','s-CYnVz-uh4',null,null,3);
   await clip(21,'Meaningful measurement','nXaxk27zwlk',582,1153);
   await clip(5,'Lambdas and captured state','3jCOwajNch0',0,2430);
   await clip(7,'Hash tables','eBgKVqFUUlA',216,2390);
   await clip(10,'Line/voxel traversal','NbSee-XM7WA',0,1743);
   await clip(12,'Cancellation and join','A7sVFJLJM-A',631,1448);
   await clip(12,'Threading, locks and CV','F6Ipn7gCOsY',null,null);
   await clip(14,'Timing principles','P32hvk8b13M',2490,3197);
   await clip(14,'Byte-order concept','8OxtBxXfJHw',571,827);
   const qos=await clip(19,'Executors, QoS and DDS','csRiu24Tmiw',null,null,2);
   assert.match(await qos.innerText(),/Watch covers part of this topic/);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/current Jazzy behavior and details of DDS middleware/);
   await clip(11,'Fixed step intuition','lW6ZtvQVzyg',null,null);
   const nodes=await clip(19,'Nodes and topics','Gg25GfA456o',699,1289,2);
   if(width<=900) await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await nodes.locator('[data-source-kind=watch][data-source-index="1"]').click();
   const next=new URL(await page.locator('.p-body iframe').getAttribute('data-video-src'));
   assert.equal(next.pathname,'/embed/Gg25GfA456o');
   assert.equal(next.searchParams.get('start'),'3815');
   assert.equal(next.searchParams.get('end'),'4445');
   assert.equal(await nodes.getByRole('checkbox').isChecked(),false);
   if(width<=900) await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await nodes.locator('[data-source-kind=read][data-source-index="0"]').click();
   assert.equal(await page.locator('.watch-sequence').count(),0);
   assert.equal(await nodes.getByRole('checkbox').count(),1);
   const cmake=await clip(1,'CMake/CTest','7YcbaupsY8I',null,null,2);
   if(width<=900) await page.getByRole('button',{name:'Close viewer',exact:true}).click();
   await cmake.locator('[data-source-kind=watch][data-source-index="1"]').click();
   const ctest=new URL(await page.locator('.p-body iframe').getAttribute('data-video-src'));
   assert.equal(ctest.pathname,'/embed/MRcztiUS7Uk');
   assert.equal(ctest.searchParams.get('start'),'180');
   assert.equal(ctest.searchParams.get('end'),'2487');
   await page.goto(local+'/#/');
   const showcase=page.locator('#showcase');
   await showcase.getByRole('heading',{name:'Waypoint robotics portfolio',exact:true}).waitFor();
   assert.equal(await showcase.locator('.wp-mod').count(),14);
   assert.match(await showcase.getByRole('link',{name:'Open Day 19',exact:true}).innerText(),/Integration and replay/);
   await showcase.getByRole('link',{name:'Open Day 19',exact:true}).click();
   assert.match(page.url(),/#\/day\/19$/);
   assert.match(await page.locator('.sec-build a').innerText(),/Replay recorded rover inputs/);
   await page.goto(local+'/#/day/8');
   const build=page.locator('.sec-build a');
   assert.match(await build.innerText(),/classroom map/);
   assert.equal(await build.getAttribute('href'),'https://ddlyrabbit.github.io/knowledge_fountain/read/build/08.html');
   assert.equal(await page.locator('.sec-build a[href*="projects/waypoint"]').count(),0);
   await page.close();
  }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
