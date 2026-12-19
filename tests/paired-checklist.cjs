const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
let home;
const server=http.createServer((req,res)=>{
 if(req.url==="/home"){res.writeHead(200,{"content-type":"text/html"});res.end(home);return;}
 if(req.url.startsWith("/c++/learn.css")){res.writeHead(200,{"content-type":"text/css"});fs.createReadStream(path.join(root,"learn.css")).pipe(res);return;}
 const file=path.join(root,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
 const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'};
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
(async()=>{
 home=(await import('../worker/src/home.js')).homePage();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const hostile=`<html><body><h1>Hosted article</h1><pre><code>int x = 1;</code></pre><script>window.parent.compromised=true</script><img src="https://invalid.example/test" onerror="window.parent.compromised=true"><a href="javascript:alert(1)" onclick="window.parent.compromised=true">bad</a><a href="https://example.com/reference">ref</a><a href="https://sourceware.org/gdb/current/onlinedocs/gdb.html/Sample-Session.html">GDB duplicate</a><a href="https://clang.llvm.org/docs/AddressSanitizer.html">ASan duplicate</a><p>${'Reading material. '.repeat(800)}</p></body></html>`;
 try{
  for(const [mode,width] of [['desktop',1440],['small phone',320],['phone',390],['tablet',1100]]){
   const page=await browser.newPage({viewport:{width,height:width===320?568:width===390?844:900}});
   if(mode==='tablet')await page.addInitScript(html=>{
      window.tabletOffline={session:async()=>'guest',retry:async()=>{}};
      window.tabletReader=async()=>{};
      window.Capacitor={Plugins:{Tablet:{fetchReadLesson:async({slug})=>{window.readSlug=slug;return {html};}}}};
   },hostile);
   else await page.route('https://learn.societyofmind.co/c++/read/lessons/01-debugging-and-sanitizers.html',route=>route.fulfill({status:200,contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:hostile}));
   await page.goto('http://127.0.0.1:'+server.address().port+'/home');
   assert.equal(await page.getByRole('link',{name:'visit the blog'}).getAttribute('href'),'https://societyofmind.co/');
   assert.equal(await page.locator('header a.brand').getAttribute('href'),'/');
   assert.equal(await page.locator('a.course .eyebrow').textContent(),'21-day course · live');
   for(const code of await page.locator('.course .code').all()){
    assert.ok(await code.evaluate(el=>el.scrollWidth<=el.clientWidth),`Code fits at ${width}px`);
   }
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
   const quiz = page.getByRole('link',{name:'Concept Quiz',exact:true});
   assert.equal(await quiz.first().getAttribute('href'),'#/bank');
   await quiz.first().click();
   await page.getByRole('heading',{name:'Concept Quiz',exact:true}).waitFor();
   assert.equal(await page.title(),'Concept Quiz | C++ refresh');
   const answer = page.locator('details.ans').first();
   await answer.locator('summary').click();
   assert.equal(await answer.evaluate(el=>el.open),true);
   const question = page.locator('.questions input[type=checkbox]').first();
   const questionLabel = await question.getAttribute('aria-label');
   await question.check();
   await page.reload();
   assert.equal(await page.getByRole('checkbox',{name:questionLabel,exact:true}).isChecked(),true);
   await page.getByRole('checkbox',{name:questionLabel,exact:true}).uncheck();
   await page.goto('http://127.0.0.1:'+server.address().port+'/#/day/1');
   assert.equal(await page.locator('.sec-videos').count(),0);
   const rows=page.locator('.sec-topics li[data-k]');assert.equal(await rows.count(),3);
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
   const references=page.locator('.read-references');
   const summary=references.locator('summary');
   const readGeometry=await page.locator('.p-body.hosted-read').evaluate(el=>({
    body:el.clientHeight,frame:el.querySelector('iframe').offsetHeight,summary:el.querySelector('summary').offsetHeight
   }));
   assert.ok(readGeometry.frame>(width===320?300:350),`Reader height ${readGeometry.frame}px at ${width}px`);
   assert.ok(Math.abs(readGeometry.body-readGeometry.frame-readGeometry.summary)<=2,`Reader fills its available height at ${width}px`);
   assert.equal(await references.getAttribute('open'),null);
   assert.equal(await summary.innerText(),'References (3)');
   await summary.press('Enter');
   assert.deepEqual(await references.locator('a').evaluateAll(links=>links.map(a=>a.href)),[
    'https://sourceware.org/gdb/current/onlinedocs/gdb.html/Sample-Session.html',
    'https://clang.llvm.org/docs/AddressSanitizer.html','https://example.com/reference'
   ]);
   await summary.press('Enter');
   assert.equal(await references.getAttribute('open'),null);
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
   for(const day of [13,15,16,20,21]){
    await page.goto(local+'/#/day/'+day);
    await page.locator('.sec-problems li[data-k]').first().waitFor();
    assert.equal(await page.locator('.sec-problems input[type=checkbox]').count(),3);
   }
   const problem=page.locator('.sec-problems li[data-k]').first();
   assert.match(await problem.innerText(),/Validate demo command-line options/);
   assert.doesNotMatch(await problem.innerText(),/No simulator changes/);
   await problem.getByRole('button',{name:'Open Problems item 1 here'}).click();
   assert.equal(await page.locator('.p-title').innerText(),'Validate demo command-line options');
   assert.match(await page.locator('.p-body').innerText(),/duplicate flags/);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/LeetCode|come back and tick/);
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   const exercise=problem.getByRole('checkbox');
   await exercise.check();
   await page.reload();
   assert.ok(await exercise.isChecked());
   assert.equal(await page.locator('.sec-problems input[type=checkbox]:checked').count(),1);
   await exercise.uncheck();
   await page.goto(local+'/#/day/1');
   const external=page.locator('.sec-problems li[data-k]').first();
   assert.equal(await external.getByRole('link',{name:'1 Two Sum'}).getAttribute('href'),'https://leetcode.com/problems/two-sum/');
   await external.getByRole('button',{name:'Open Problems item 1 here'}).click();
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/come back and tick|can't be shown/);
   await page.locator('.p-tools [aria-label="Close viewer"]').click();
   const clip=async (day,title,id,start,end,parts=0)=>{
     const close=page.locator('.day.open .p-tools [aria-label="Close viewer"]');
     if(await close.isVisible())await close.click();
     await page.goto(local+'/#/day/'+day);
     const button=page.getByRole('button',{name:'Watch '+title,exact:true});
     const row=button.locator('xpath=ancestor::li');
     assert.equal(await row.getByRole('checkbox').count(),1);
     await button.click();
     const url=new URL(await page.locator('.p-body iframe').getAttribute('src'));
     assert.equal(url.pathname,'/embed/'+id);
     assert.equal(url.searchParams.get('start'),start===null?null:String(start));
     assert.equal(url.searchParams.get('end'),end===null?null:String(end));
     assert.equal(await page.locator('.watch-sequence li').count(),parts);
     return row;
   };
   const classRow=await clip(2,'Class design and initialization','DIZkD_-9_J8',0,2061,2);
   assert.equal(await page.locator('.watch-current').count(),1);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/Watch covers part of this topic/);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/initializer-list syntax and declaration order/);
   assert.equal(await classRow.getByRole('checkbox').isChecked(),false);
   await page.locator('.p-foot button').nth(1).click();
   assert.equal(await classRow.getByRole('checkbox').isChecked(),true);
   const diagnostic=await clip(1,'GDB and ASan','MTkDTjdDP3c',3201,5288,2);
   await page.getByRole('button',{name:'Shah: pointer errors and AddressSanitizer · 00:00–11:35',exact:true}).click();
   const asan=new URL(await page.locator('.p-body iframe').getAttribute('src'));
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
   await clip(19,'Executors, QoS and DDS','csRiu24Tmiw',null,null,2);
   assert.match(await page.locator('.p-body').innerText(),/Watch covers part of this topic/);
   assert.doesNotMatch(await page.locator('.p-body').innerText(),/current Jazzy behavior and details of DDS middleware/);
   await clip(11,'Fixed step intuition','lW6ZtvQVzyg',null,null);
   const nodes=await clip(19,'Nodes and topics','Gg25GfA456o',699,1289,2);
   await page.getByRole('button',{name:'Topics · 1:03:35–1:14:05',exact:true}).click();
   const next=new URL(await page.locator('.p-body iframe').getAttribute('src'));
   assert.equal(next.pathname,'/embed/Gg25GfA456o');
   assert.equal(next.searchParams.get('start'),'3815');
   assert.equal(next.searchParams.get('end'),'4445');
   assert.equal(await nodes.getByRole('checkbox').isChecked(),false);
   await page.locator('.p-tools').getByRole('button',{name:'Read',exact:true}).click();
   assert.equal(await page.locator('.watch-sequence').count(),0);
   assert.equal(await nodes.getByRole('checkbox').count(),1);
   await clip(1,'CMake/CTest','7YcbaupsY8I',null,null,2);
   await page.getByRole('button',{name:'CTest · 03:00–41:27',exact:true}).click();
   const ctest=new URL(await page.locator('.p-body iframe').getAttribute('src'));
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
   assert.match(await page.locator('.sec-build').innerText(),/input replay/);
   await page.goto(local+'/#/day/8');
   assert.equal(await page.getByRole('link',{name:'Waypoint lab and runnable reference'}).getAttribute('href'),
     'https://github.com/ddlyRabbit/knowledge_fountain/tree/main/projects/waypoint');
   await page.close();
  }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
