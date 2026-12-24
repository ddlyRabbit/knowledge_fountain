// Actual shared Notebooks editor mounted inside Learn with the native host
// geometry adapter. Only the native Pencil samples and Drive provider are
// synthetic. No production account or course material is accessed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."),port=18766,origin="http://localhost:"+port,token="12345678-1234-4321-abcd-123456789012";
(async()=>{
 const server=spawn(process.execPath,["ios/scripts/fixture-server.mjs"],{cwd:ROOT,env:{...process.env,LEARN_FIXTURE_PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 let log="";server.stdout.on("data",b=>log+=b);server.stderr.on("data",b=>log+=b);
 let browser;
 try{
  for(let i=0;i<100;i++){try{if((await fetch(origin+"/__test/reset")).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.ok((await fetch(origin+"/__test/reset")).ok,log);
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:1180,height:820}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript({content:
   "window.registrations=[];window.webkit={messageHandlers:{learnPencil:{postMessage:async data=>{registrations.push(data);return {ok:true,generation:data.generation};}}}};\n"+
   fs.readFileSync(path.join(ROOT,"ios/Resources/native-pencil.js"),"utf8")+
   "\nif(window.top===window)window.learnPencilHost?.activate("+JSON.stringify(token)+");"
  });
  await page.goto(origin+"/c++/?course=cpp#/day/1");
  await page.getByRole("button",{name:"Watch Compilation and linking · Compiler",exact:true}).click();
  const source=await page.locator(".p-body iframe").elementHandle();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  await page.getByRole("button",{name:"Connect Google Drive",exact:true}).click();
  const iframe=page.frameLocator(".study-notes-panel iframe");
  await iframe.locator("#courseContext").getByText("Compilation and linking",{exact:false}).waitFor();
  await page.waitForFunction(()=>{
   const frame=document.querySelector(".study-notes-panel iframe"),canvas=frame?.contentDocument?.querySelector("#inkCanvas");
   return canvas&&learnPencilHost.isCaptureEnabled(canvas);
  });
  const visible=await page.evaluate(()=>{
   const frame=document.querySelector(".study-notes-panel iframe"),bounds=frame.getBoundingClientRect();
   return {bounds:bounds.toJSON(),region:registrations.at(-1).regions[0]};
  });
  const r=visible.region;assert.ok(r.clipWidth>100&&r.clipHeight>100);
  assert.ok(r.clipLeft>=visible.bounds.left-1&&r.clipTop>=visible.bounds.top-1&&r.clipLeft+r.clipWidth<=visible.bounds.right+1&&r.clipTop+r.clipHeight<=visible.bounds.bottom+1);
  const sample=(x,y,pressure,time)=>({x,y,pressure,time,altitude:1.2,azimuth:.3});
  const send=(phase,samples)=>page.evaluate(({phase,samples,r,token})=>learnPencilHost.receive({phase,regionId:r.id,epoch:r.epoch,token,pointerId:-5678,samples}),{phase,samples,r,token});
  assert.equal(await send("begin",[sample(.12,.12,.22,100)]),true);
  assert.equal(await send("move",[sample(.18,.14,.4,104),sample(.23,.17,.78,108)]),true);
  assert.equal(await send("end",[sample(.28,.20,.5,111)]),true);
  const painted=async()=>await iframe.locator("#baseInkCanvas").evaluate(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3&&x>0));
  for(let i=0;i<100&&!await painted();i++)await page.waitForTimeout(60);
  assert.equal(await painted(),true);
  assert.equal(await source.evaluate(n=>n.isConnected),true);
  // Reopen the same canonical note: the stroke exists in the real journal.
  await page.getByRole("button",{name:"Close notebook",exact:true}).click();
  await page.getByRole("button",{name:"My notebook",exact:true}).click();
  await iframe.locator("#courseContext").getByText("Compilation and linking",{exact:false}).waitFor();
  for(let i=0;i<100&&!await painted();i++)await page.waitForTimeout(60);
  assert.equal(await painted(),true);
  assert.equal(await source.evaluate(n=>n.isConnected),true);
  const files=await fetch(origin+"/__test/drive/list",{method:"POST",headers:{"Content-Type":"application/json"},body:'{"prefix":""}'}).then(r=>r.json());
  assert.ok(files.some(f=>/\.bin$/.test(f.path)),"private fixture Drive contains synced ink bytes");
  assert.deepEqual(errors,[]);
  console.log("PASS: real embedded shared editor receives top-level native Pencil geometry/pressure, keeps source mounted and restores durable ink after close/reopen and fixture Drive sync.");
 }finally{if(browser)await browser.close();server.kill("SIGTERM");}
})().catch(error=>{console.error(error);process.exitCode=1});
