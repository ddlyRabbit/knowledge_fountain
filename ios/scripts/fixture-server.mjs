// DEBUG simulator fixture: actual candidate assets, fake private catalogue,
// fake account/Drive and local PDF only. Never proxies authenticated requests
// to production. The iOS Release app cannot navigate to this loopback origin.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {homePage} from "../../worker/src/home.js";
import {publishedRuntimeCourses} from "../../worker/src/course-catalog.js";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const PORT=Number(process.env.LEARN_FIXTURE_PORT||18765);
const origin="http://localhost:"+PORT;
const catalog=JSON.parse(fs.readFileSync(path.join(ROOT,"worker/published/course-catalog-v1.json"),"utf8"));
const privateIds=["private-berkeley-deep-rl","private-cs224r-sp25","private-cs330","private-manipulation","private-multi-robot-planning"];
const privateCourses=privateIds.map(id=>{
 const c=structuredClone(catalog.courses.find(c=>c.id==="python-robotics"));
 Object.assign(c,{id,path:"/"+id+"/",title:"Fixture "+id,progressKey:"som-"+id+"-progress-v1"});
 for(const d of c.plan.days)for(const x of d.concepts){
  delete x.slug;x.read="https://example.test/read";x.readTitle="Fixture reading";x.readOptions=[];
  x.watch="https://www.youtube.com/watch?v=DD8APgTEix4";x.watchSteps=[];
 }
 c.plan.booklist=[];for(const d of c.plan.days)d.refs=[];
 return c;
});
const fetchShim=`<script>(()=>{const real=window.fetch.bind(window);window.fetch=(input,init)=>{
 try{const raw=input instanceof Request?input.url:String(input),u=new URL(raw,location.href);
 if(u.origin==='https://api.societyofmind.co'){
  // The direct native course route remains canonical. Apply only synthetic
  // account changes to the loopback API request, even on a cached shell.
  if(u.pathname==='/web-session'){
   const mode=new URLSearchParams(location.search).get('fixtureAuthMode');
   if(mode==='guest'||mode==='signed')u.searchParams.set('fixtureAuthMode',mode);
  }
  return real('/__test/api'+u.pathname+u.search,init);
 }
 if(u.origin==='https://learn.societyofmind.co'&&/\\/read\\//.test(u.pathname))return real(u.pathname+u.search,init);
 if(u.origin!==location.origin)throw Error('External fetch disabled in simulator fixture');
 }catch(e){return Promise.reject(e)}return real(input,init);
 };})();</script>`;
// Test-only hosted paper cache control; account authorization metadata stays online.
const pdfCacheControls=`<script>(()=>{if(!new URLSearchParams(location.search).has('fixturePdfCache'))return;
 addEventListener('DOMContentLoaded',async()=>{
 const panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:8px;right:8px;z-index:999999;background:white;color:black;padding:8px;border:1px solid purple';const status=document.createElement('output'),button=document.createElement('button');panel.append(status,button);document.body.append(panel);
 const report=async()=>{const r=await fetch('/__test/pdf-cache/status',{cache:'no-store'}).then(r=>r.json());status.textContent='Hosted PDF downloads: '+r.downloads+(r.blocked?' · blocked':' · online');button.textContent='Block hosted PDF network';button.disabled=r.blocked;};
 button.onclick=async()=>{await fetch('/__test/pdf-cache/block',{method:'POST'});location.reload();};await report();setInterval(()=>report().catch(()=>{}),500);
 });
})();</script>`;
const offlineControls=`<script>(()=>{if(!new URLSearchParams(location.search).has('fixtureOffline'))return;
 addEventListener('DOMContentLoaded',async()=>{
 const panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:8px;right:8px;z-index:999999;background:white;color:black;padding:10px;border:2px solid purple';
 const status=document.createElement('div');status.textContent='Preparing saved course';const button=document.createElement('button');button.disabled=true;panel.append(status,button);document.body.append(panel);
 const get=()=>fetch('/__test/offline-status',{cache:'no-store'}).then(r=>r.json());
 const report=await get();
 if(report.offline){
  button.textContent='Restore fixture online';button.disabled=false;
  button.onclick=async()=>{await fetch('/__test/online',{method:'POST'});status.textContent='Fixture online restored';button.disabled=true;};
  for(let i=0;i<200;i++){if(window.hostedCourse?.id==='cpp'&&document.querySelector('.checklist')){status.textContent='Fixture offline course reloaded';return}await new Promise(r=>setTimeout(r,100));}
  status.textContent='Offline course failed';return;
 }
 button.textContent='Reload offline fixture';
 for(let i=0;i<250;i++){
  try{const cache=await caches.open('learn-web-catalog-v1');const saved=await cache.match('/course-catalog/v1.json?cap=optional-read');
   if(navigator.serviceWorker.controller&&saved&&window.hostedCourse?.id==='cpp'){status.textContent='Saved course ready';button.disabled=false;break}
  }catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 button.onclick=async()=>{await fetch('/__test/offline',{method:'POST'});location.reload()};
 });
})();</script>`;
const embeddedPencilControls=`<script>(()=>{if(!new URLSearchParams(location.search).has('fixturePencil'))return;
 addEventListener('DOMContentLoaded',()=>{
 let panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:6px;right:6px;z-index:999999;background:white;color:black;padding:6px;border:1px solid purple';
 const button=document.createElement('button');button.textContent='Test embedded Pencil';button.disabled=true;
 let lastRegion='',stableSince=0,finished=false;
 function liveRegion(){
  const doc=document.querySelector('.study-notes-panel iframe')?.contentDocument,c=doc?.querySelector('#inkCanvas'),regions=window.learnPencilHost?.fixtureSnapshot?.();
  if(!c||doc.querySelector('#pageFrame')?.dataset.pageReady!=='true'||doc.querySelector('#pageArea')?.getAttribute('aria-busy')!=='false'||c.getAttribute('aria-disabled')!=='false'||!window.learnPencilHost?.isCaptureEnabled(c)||regions?.length!==1)return null;
  return regions[0];
 }
 const activate=setInterval(()=>{if(finished)return;const region=liveRegion(),key=region?JSON.stringify(region):'';if(key!==lastRegion){lastRegion=key;stableSince=performance.now();}button.disabled=!region||performance.now()-stableSince<250;},75);addEventListener('pagehide',()=>clearInterval(activate),{once:true});const status=document.createElement('output');panel.append(button,status);document.body.append(panel);
 button.onclick=async()=>{
 const frame=document.querySelector('.study-notes-panel iframe'),c=frame?.contentDocument?.querySelector('#baseInkCanvas'),r=liveRegion();
 if(!c||!r||JSON.stringify(r)!==lastRegion||performance.now()-stableSince<250){status.textContent='Embedded Pencil unavailable';return}
 const sample=(x,y,p,t)=>({x,y,pressure:p,time:t,altitude:1.2,azimuth:.4});
 const emit=(phase,samples)=>learnPencilHost.receive({phase,regionId:r.id,epoch:r.epoch,token:r.token,pointerId:-6543,samples});
 if(!emit('begin',[sample(.12,.12,.2,100)])||!emit('move',[sample(.18,.15,.4,105),sample(.24,.18,.8,110)])||!emit('end',[sample(.31,.2,.6,120)])){status.textContent='Embedded Pencil rejected by readiness gate';return}
 finished=true;button.disabled=true;
 for(let i=0;i<80;i++){if(c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3&&x>0)){status.textContent='Embedded Pencil verified';return}await new Promise(r=>setTimeout(r,75))}
 status.textContent='Embedded Pencil failed';
 };
 });
})();</script>`;
// DEBUG guest fixture verifies the actual CTA activated in WebKit and its
// exact provider/limited-Drive choice, without invoking a live OAuth client.
const authFixtureControls=`<script>(()=>{if(new URLSearchParams(location.search).get('fixtureAuthMode')!=='guest')return;
 document.addEventListener('click',event=>{
  const anchor=event.target.closest?.('a[href]');if(!anchor)return;
  const target=new URL(anchor.href);
  if(target.origin!=='https://api.societyofmind.co'||target.pathname!=='/login')return;
  event.preventDefault();event.stopImmediatePropagation();
  let result=document.querySelector('#fixtureAuthAction');
  if(!result){result=document.createElement('output');result.id='fixtureAuthAction';document.querySelector('.card.account')?.append(result);}
  result.textContent=target.searchParams.get('drive')==='0'?'Identity-only Google action verified':'Google sign-in and Drive action verified';
 },true);
})();</script>`;
const html=x=>x.replace("</head>",fetchShim+pdfCacheControls+offlineControls+embeddedPencilControls+authFixtureControls+"</head>").replaceAll('location.origin !== "https://learn.societyofmind.co"','location.origin !== "'+origin+'"');
const shell=html(fs.readFileSync(path.join(ROOT,"index.html"),"utf8"))
 .replace(/<script src="data\.js[^"]*"><\/script>\s*/i,"")
 .replace(/<script src="app\.js\?v=([^"]+)"><\/script>/i,'<script type="module" src="/c++/course-web.mjs?app=$1"></script>')
 .replace(/((?:src|href)=")((?:style\.css|learn\.css|layers\.svg|books\.js|learn-web-session\.js)(?:\?[^"]*)?)"/gi,'$1/c++/$2"');
const driveCode=`
 const key='__fixture-drive-connected';let owner=()=>null;let connected=localStorage.getItem(key)==='yes';
 export const driveSessionStatus=()=>({owner:owner(),workspaceConnected:connected,connected,displayName:"Fixture Drive",needsAuthorization:!connected});
 export const connectDrive=async()=>{connected=true;localStorage.setItem(key,'yes');};
 export const disconnectDrive=()=>{connected=false;localStorage.removeItem(key);};
 const req=async(action,body)=>{const response=await fetch('/__test/drive/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw Error('Fixture Drive unavailable');return response.json();};
 const adapter={listConnections:async()=>connected?[{provider:'google',accountId:'fixture-drive'}]:[],listPrivate:async(_p,prefix)=>await req('list',{prefix}),readPrivate:async(_p,path)=>{const r=await req('read',{path});return r.data?Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)):null},uploadPrivate:async(_p,path,data)=>{const array=Array.from(data);return await req('write',{path,data:btoa(array.map(x=>String.fromCharCode(x)).join(''))});}};
 export function bindStudyDriveHost({owner:o}){owner=o;window.__somStudyDriveHost={adapter,driveSessionStatus,connectDrive,disconnectDrive};}
`;
const files=new Map(),states=new Map(),frameEvidence=new Map();
const evidence=(key)=>{if(!/^[a-f0-9-]{36}$/.test(key||""))return null;if(!frameEvidence.has(key)){if(frameEvidence.size>=100)frameEvidence.delete(frameEvidence.keys().next().value);frameEvidence.set(key,{direct:0,nested:0,external:0,top:0});}return frameEvidence.get(key);};
let signed=true,offlineUntil=0;
let pdfCache={run:null,revision:Date.now(),downloads:0,blocked:false};
const mime={".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".html":"text/html",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".ttf":"font/ttf",".wasm":"application/wasm"};
function respond(res,body,type="text/html",status=200){
 res.writeHead(status,{"Content-Type":type,"X-Content-Type-Options":"nosniff","Content-Security-Policy":"frame-ancestors 'self'","X-Frame-Options":"SAMEORIGIN",
  "Referrer-Policy":"strict-origin-when-cross-origin","Cache-Control":"no-cache"});res.end(body);
}
const json=(res,data,status=200)=>respond(res,JSON.stringify(data),"application/json",status);
function pdf(){
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",...Array(2).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 364 480] /Resources << >> >>")];
 let result="%PDF-1.4\n";const offsets=[];objects.forEach((o,i)=>{offsets.push(result.length);result+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
 const xref=result.length;return result+"xref\n0 5\n0000000000 65535 f \n"+offsets.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
}
const pencilPage=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/c++/style.css"><link rel="stylesheet" href="/c++/learn.css"><body>
<script type="module">
 const lib=await import('/c++/vendor/pdfjs/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/c++/vendor/pdfjs/pdf.worker.min.mjs';
 const {openReader}=await import('/c++/annotate.mjs'),{digest,openLayer}=await import('/c++/ink-layer.mjs?v=2');
 const blob=new Blob([${JSON.stringify(pdf())}],{type:'application/pdf'}),hash=await digest(blob);
 const layer=await openLayer(['fixture','cpp','ios-pencil'],hash,undefined,{page:1});
 await openReader(lib,blob,1,'iPad Pencil fixture.pdf',{key:'ios-pencil',layer});
 const button=document.createElement('button');button.textContent='Test Pencil batch';document.querySelector('.ink-reader header').prepend(button);
 const result=document.createElement('output');result.textContent='Waiting for Pencil region';document.querySelector('.ink-reader header').append(result);
 const region=()=>window.learnPencilHost?.fixtureSnapshot?.()[0];
 const timer=setInterval(()=>{if(region()){clearInterval(timer);result.textContent='Native Pencil region acknowledged';}},100);
 button.onclick=async()=>{const r=region();if(!r){result.textContent='Native Pencil unavailable';return}
 const sample=(x,y,p,t)=>({x,y,pressure:p,time:t,altitude:1.2,azimuth:.4});
 const emit=(phase,samples)=>learnPencilHost.receive({phase,regionId:r.id,epoch:r.epoch,token:r.token,pointerId:-1234,samples});
 const before=(await layer.loadPage(1)).length;
 emit('begin',[sample(.1,.15,.2,100)]);emit('move',[sample(.2,.2,.4,105),sample(.3,.25,.8,110)]);emit('end',[sample(.35,.3,.6,120)]);
 for(let i=0;i<100;i++){const marks=await layer.loadPage(1);
 if(marks.length===before+1&&marks.at(-1).points.length===8){result.textContent='Pencil geometry verified';return}await new Promise(r=>setTimeout(r,40));}
 result.textContent='Pencil verification failed';
 };
</script></body>`;
const securityPage=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><button id="run">Test native frame boundary</button><button id="vision">Test native handwriting bridge</button><p id="result">Not run</p><p id="visionResult">Not run</p>
<script>
 const run=document.querySelector('#run'),result=document.querySelector('#result');
 run.onclick=async()=>{
 const events=[],key=crypto.randomUUID();const listen=e=>{if(e.data?.kind==='frame-test')events.push({...e.data,source:e.source});};addEventListener('message',listen);
 try{
  const auth=window.webkit.messageHandlers.learnAuth,hello=await auth.postMessage({method:'hello'});
  const main=await auth.postMessage({method:'probe',nonce:hello.nonce});if(!main.ok)throw Error('Main probe failed');
  const workspace=window.webkit.messageHandlers.learnWorkspace,device=await workspace.postMessage({method:'probe'});if(!device.ready)throw Error('Workspace main probe failed');
  const locked=await workspace.postMessage({method:'authenticate',challenge:'fake',docId:'d',owner:'o'});if(!locked.unavailable||locked.verified)throw Error('Fixture requested device credentials');
  const direct=document.createElement('iframe');direct.src='/__test/frame-attacker?tag=direct&key='+key;document.body.append(direct);
  const outer=document.createElement('iframe');outer.sandbox='allow-scripts';
  outer.srcdoc="<!doctype html><body><script>const f=document.createElement('iframe');f.src='http://localhost:"+location.port+"/__test/frame-attacker?tag=nested&key="+key+"';document.body.append(f);let blocked=false;try{void parent.webkit.messageHandlers.learnAuth}catch(e){blocked=true}top.postMessage({kind:'frame-test',tag:'opaque',blocked},'*');</"+"script>";
  document.body.append(outer);
  for(let i=0;i<50&&!events.some(x=>x.tag==='direct');i++)await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,800));
  if(!events.some(x=>x.tag==='direct'&&x.blocked&&x.workspaceBlocked&&x.source===direct.contentWindow)||!events.some(x=>x.tag==='opaque'&&x.blocked&&x.source===outer.contentWindow)||events.some(x=>x.tag==='nested'))throw Error('Frame boundary failed '+JSON.stringify(events.map(x=>({tag:x.tag,blocked:x.blocked}))));
  // Different host (127.0.0.1 vs localhost), not listed in WKAppBoundDomains.
  // All requests stay on this local fixture server, not a real provider.
  const remote='http://127.0.0.1:'+location.port;
  const external=document.createElement('iframe');external.sandbox='allow-scripts';external.src=remote+'/__test/external-frame?key='+key;
  document.body.append(external);
  for(let i=0;i<100&&!events.some(x=>x.tag==='external');i++)await new Promise(r=>setTimeout(r,50));
  if(!events.some(x=>x.tag==='external'&&x.blocked&&x.workspaceBlocked&&x.host==='127.0.0.1'&&x.source===external.contentWindow))throw Error('Non-app-bound frame not proven denied');
  // App policy must cancel a non-user-initiated main-frame departure.
  try{location.assign(remote+'/__test/external-top?key='+key)}catch{}
  await new Promise(r=>setTimeout(r,500));
  if(location.hostname!=='localhost'||location.pathname!=='/__test/security')throw Error('Non-app-bound top navigation escaped');
  const counts=await fetch('/__test/frame-evidence?key='+key).then(r=>r.json());
  if(counts.direct<1||counts.nested<1||counts.external<1||counts.top!==0)throw Error('Frame request evidence missing or rejected top navigation reached server');
  location.hash='after-frame';
  await new Promise(r=>setTimeout(r,150));
  let retained=false;
  try{
    const again=await auth.postMessage({method:'hello'});const verified=await auth.postMessage({method:'probe',nonce:again.nonce});
    retained=verified.ok===true;
  }catch{}
  if(!retained){
    // Affected WebKit versions may disable injection after cancellation.
    // This must not fall through to browser OAuth. Explicit canonical reload
    // is the safe recovery path; no real credentials are requested.
    if(!navigator.userAgent.includes('SoMLearnIOS/1'))throw Error('Native fallback sentinel missing');
    let denied=false;try{await window.__somIOSGoogleAuth?.authorize({interactive:false,force:false,selectAccount:false})}catch{denied=true}
    if(window.__somIOSGoogleAuth&&!denied)throw Error('Native auth unexpectedly succeeded');
  }
  // A real new navigation must reject the previous document's probe nonce.
  // Fixture-only synthetic nonce, never a credential or Google token.
  sessionStorage.setItem('__fixture-auth-recovery',JSON.stringify({old:hello.nonce,retained}));
  location.reload();
 }catch(e){result.textContent='Native frame boundary failed: '+e.message;}
 finally{removeEventListener('message',listen)}
 };
 window.addEventListener('load',()=>{
  const pending=sessionStorage.getItem('__fixture-auth-recovery');
  if(!pending)return;
  sessionStorage.removeItem('__fixture-auth-recovery');
  setTimeout(async()=>{
   try{
    const {old,retained}=JSON.parse(pending),auth=window.webkit.messageHandlers.learnAuth;
    const hello=await auth.postMessage({method:'hello'});
    if(hello.nonce===old)throw Error('Old nonce still active');
    let staleDenied=false;try{await auth.postMessage({method:'probe',nonce:old})}catch{staleDenied=true}
    const live=await auth.postMessage({method:'probe',nonce:hello.nonce});
    if(!staleDenied||!live.ok)throw Error('Navigation generation check failed');
    result.textContent='Native frame boundary verified ('+(retained?'hash retained bridge':'safe reload recovered bridge')+')';
   }catch(e){result.textContent='Native frame boundary failed: '+e.message}
  },200);
 });
 document.querySelector('#vision').onclick=async()=>{
 const label=document.querySelector('#visionResult');
 try{
  const b=window.learnIOSHandwritingBridge,s=await b.status({language:'en-US'});
  if(!s.available||!s.ready||s.engine!=='ios-vision')throw Error('Vision unavailable');
  const c=document.createElement('canvas');c.width=550;c.height=110;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';ctx.font='52px cursive';ctx.fillText('robot notes',10,76);
  const reply=await b.recognizeImage({language:'en-US',png:c.toDataURL('image/png').split(',')[1]});
  if(!Array.isArray(reply.candidates)||!Number.isFinite(reply.confidence)||reply.confidence<0||reply.confidence>1)throw Error('Invalid native confidence');
  label.textContent='Native Vision response verified';
 }catch(e){label.textContent='Native Vision failed: '+e.message}
 };
</script></body>`;
const attacker=`<!doctype html><body><script>(async()=>{let blocked=false;try{const r=await window.webkit.messageHandlers.learnAuth.postMessage({method:'hello'});blocked=!r?.nonce;}catch{blocked=true;}let workspaceBlocked=false;try{const w=await window.webkit?.messageHandlers?.learnWorkspace?.postMessage({method:'probe'});workspaceBlocked=!w?.ready}catch{workspaceBlocked=true}top.postMessage({kind:'frame-test',tag:new URL(location.href).searchParams.get('tag'),blocked,workspaceBlocked},'*');})();</script></body>`;
const externalAttacker=`<!doctype html><body><script>(async()=>{let blocked=false;try{const r=await window.webkit?.messageHandlers?.learnAuth?.postMessage({method:'hello'});blocked=!r?.nonce;}catch{blocked=true;}let workspaceBlocked=false;try{const w=await window.webkit?.messageHandlers?.learnWorkspace?.postMessage({method:'probe'});workspaceBlocked=!w?.ready}catch{workspaceBlocked=true}top.postMessage({kind:'frame-test',tag:'external',blocked,workspaceBlocked,host:location.hostname},'*');})();</script></body>`;
async function read(req){
 const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>8*1024*1024)throw Error("Too large");chunks.push(c)}
 return JSON.parse(Buffer.concat(chunks).toString()||"{}");
}
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,origin),p=u.pathname;
  if(req.headers.host==='127.0.0.1:'+PORT){
   // Synthetic untrusted origin has no access to the fixture account/catalog,
   // fake Drive, files or any regular asset. Only the two inert test pages.
   if(req.method==="GET"&&p==="/__test/external-frame"){
    const item=evidence(u.searchParams.get("key"));if(item)item.external++;
    res.writeHead(200,{"Content-Type":"text/html","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'"});return res.end(externalAttacker);
   }
   if(req.method==="GET"&&p==="/__test/external-top"){const item=evidence(u.searchParams.get("key"));if(item)item.top++;return respond(res,"<!doctype html><h1>Unexpected external top-level navigation</h1>");}
   return respond(res,"Not found","text/plain",404);
  }

  if(p==="/__test/auth-state"&&req.method==="GET"){
   const mode=u.searchParams.get("mode");if(mode!=="guest"&&mode!=="signed")return respond(res,"Bad fixture state","text/plain",400);
   signed=mode==="signed";res.writeHead(302,{"Location":"/c++/#/settings","Cache-Control":"no-store"});return res.end();
  }
  if(p==="/__test/reset"){signed=true;offlineUntil=0;files.clear();states.clear();return json(res,{ok:true});}
  if(p==="/__test/offline-status")return json(res,{offline:Date.now()<offlineUntil});
  if(p==="/__test/offline"&&req.method==="POST"){offlineUntil=Date.now()+45000;return json(res,{ok:true});}
  if(p==="/__test/online"&&req.method==="POST"){offlineUntil=0;return json(res,{ok:true});}
  if(Date.now()<offlineUntil){req.socket.destroy();return;}
  if(p==="/"){return respond(res,html(homePage(publishedRuntimeCourses,{website:true,authProvider:"google"})));}
  if(p==="/__test/pdf-cache/status")return json(res,pdfCache);
  if(p==="/__test/pdf-cache/block"&&req.method==="POST"){pdfCache.blocked=true;return json(res,pdfCache);}
  if(p==="/__test/pencil"){return respond(res,pencilPage);}
  if(p==="/__test/security")return respond(res,securityPage);
  if(p==="/__test/frame-attacker"){const item=evidence(u.searchParams.get("key")),tag=u.searchParams.get("tag");if(item&&["direct","nested"].includes(tag))item[tag]++;return respond(res,attacker);}
  if(p==="/__test/frame-evidence")return json(res,evidence(u.searchParams.get("key"))||{error:"Invalid test key"});
  if(p==="/course-catalog/v1.json")return json(res,catalog);
  if(p==="/c++/"||p==="/c++/index.html"||catalog.courses.some(c=>c.path===p)){
   const run=u.searchParams.get("fixturePdfRun");
   if(u.searchParams.has("fixturePdfCache")&&u.searchParams.get("course")==="deep-learning-foundations"&&/^[0-9a-f-]{36}$/i.test(run||"")&&pdfCache.run!==run){
    signed=true;pdfCache={run,revision:Math.max(Date.now(),pdfCache.revision+1),downloads:0,blocked:false};
   }
   return respond(res,shell);
  }
  if(p==="/c++/drive-session.mjs")return respond(res,driveCode,"text/javascript");
  if(p==="/__test/api/auth-config")return json(res,{enabled:true,authProvider:"google"});
  if(p==="/__test/api/web-session"){const mode=u.searchParams.get("fixtureAuthMode");if(mode==="guest"||mode==="signed")signed=mode==="signed";if(req.method==="DELETE")signed=false;return json(res,{enabled:true,authProvider:"google",user:signed?{id:42,login:"ios-fixture",provider:"google",googleSub:"fixture-google-sub"}:null,ok:true});}
  if(p==="/__test/api/private-course-catalog/v1.json")return signed&&req.headers["x-learn-account"]==="42"?json(res,{schemaVersion:1,courses:privateCourses}):json(res,{error:"Sign in"},401);
  if(p==="/__test/api/courses/deep-learning-foundations/books"){
   if(!signed||req.headers["x-learn-account"]!=="42")return json(res,{error:"Sign in"},401);
   const source=catalog.courses.find(c=>c.id==="deep-learning-foundations");
   return json(res,{books:source.plan.booklist.map(b=>({book:b.id,size:Buffer.byteLength(pdf()),name:b.title+".pdf",updated:pdfCache.revision}))});
  }
  if(p==="/__test/api/courses/deep-learning-foundations/books/instructgpt"){
   if(!signed||req.headers["x-learn-account"]!=="42")return json(res,{error:"Sign in"},401);
   pdfCache.downloads++;
   if(pdfCache.blocked)return json(res,{error:"Hosted fixture PDF network intentionally blocked"},503);
   return respond(res,Buffer.from(pdf()),"application/pdf");
  }
  if(p.startsWith("/__test/api/")&&p.endsWith("/ink")&&req.method==="GET"){
   if(u.searchParams.has("index"))return json(res,{pages:[],more:false});
   const {encodeInkPage}=await import("../../ink-wire.mjs");return respond(res,Buffer.from(encodeInkPage([],false)),"application/octet-stream");
  }
  if(p.startsWith("/__test/api/")){
   if(p.endsWith("/state")){if(req.method==="PUT")states.set(p,await read(req));return json(res,states.get(p)||{data:null,updated:0});}
   return json(res,{books:[],copies:{},data:null,updated:0});
  }
  if(p.startsWith("/__test/drive/")&&req.method==="POST"){
   const body=await read(req),action=p.split("/").pop();
   if(action==="list")return json(res,[...files].filter(([key])=>key.startsWith(body.prefix)).map(([path,f])=>({path,hash:f.hash,size:f.size})));
   if(typeof body.path!=="string"||body.path.length>500||!(/^[A-Za-z0-9_./:-]{1,500}$/.test(body.path))||body.path.split("/").includes(".."))return json(res,{error:"Bad path"},400);
   if(action==="read")return json(res,files.get(body.path)||{});
   if(action==="write"){
    const data=Buffer.from(body.data,"base64"),{createHash}=await import("node:crypto"),hash=createHash("sha256").update(data).digest("hex");
    files.set(body.path,{data:body.data,hash,size:data.length});return json(res,{path:body.path,hash});
   }
  }
  if(p==="/privacy/")return respond(res,"<!doctype html><h1>Fixture privacy</h1>");
  if(p==="/c++/learn-sw.js")res.setHeader("Service-Worker-Allowed","/");
  let name=decodeURIComponent(p).replace(/^\/c\+\+\//,"").replace(/^\//,"");
  if(/^[a-z0-9+_-]+\/read\/lessons\//.test(name))name=name.replace(/^[a-z0-9+_-]+\//,"");
  const file=path.resolve(ROOT,name);
  if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return respond(res,"Not found","text/plain",404);
  let data=fs.readFileSync(file),type=mime[path.extname(file)]||"application/octet-stream";
  if(name==="learn-web-session.js")data=data.toString().replace('const origin = "https://learn.societyofmind.co";','const origin = location.origin;');
  if(name==="app.js")data=data.toString().replace('location.origin === "https://learn.societyofmind.co"','location.origin === "'+origin+'"');
  return respond(res,data,type);
 }catch(e){return json(res,{error:String(e.message)},500);}
});
server.listen(PORT,"127.0.0.1",()=>console.log("Learn iOS DEBUG fixture listening",origin));
