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
 if(u.origin==='https://api.societyofmind.co')return real('/__test/api'+u.pathname+u.search,init);
 if(u.origin==='https://learn.societyofmind.co'&&/\\/read\\//.test(u.pathname))return real(u.pathname+u.search,init);
 if(u.origin!==location.origin)throw Error('External fetch disabled in simulator fixture');
 }catch(e){return Promise.reject(e)}return real(input,init);
 };})();</script>`;
const html=x=>x.replace("</head>",fetchShim+"</head>").replaceAll('location.origin !== "https://learn.societyofmind.co"','location.origin !== "'+origin+'"');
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
const files=new Map(),states=new Map();
let signed=true;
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
 const emit=(phase,samples)=>learnPencilHost.receive({phase,regionId:r.id,epoch:r.epoch,pointerId:-1234,samples});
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
 const events=[];const listen=e=>{if(e.data?.kind==='frame-test')events.push(e.data);};addEventListener('message',listen);
 try{
  const auth=window.webkit.messageHandlers.learnAuth,hello=await auth.postMessage({method:'hello'});
  const main=await auth.postMessage({method:'probe',nonce:hello.nonce});if(!main.ok)throw Error('Main probe failed');
  const direct=document.createElement('iframe');direct.src='/__test/frame-attacker?tag=direct';document.body.append(direct);
  const outer=document.createElement('iframe');outer.sandbox='allow-scripts';
  outer.srcdoc="<script>const f=document.createElement('iframe');f.src='http://localhost:"+location.port+"/__test/frame-attacker?tag=nested';document.body.append(f);let blocked=false;try{void parent.webkit.messageHandlers.learnAuth}catch(e){blocked=true}top.postMessage({kind:'frame-test',tag:'opaque',blocked},'*');<\/script>";
  document.body.append(outer);
  for(let i=0;i<50&&!events.some(x=>x.tag==='direct');i++)await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,800));location.hash='after-frame';
  const again=await auth.postMessage({method:'hello'});const verified=await auth.postMessage({method:'probe',nonce:again.nonce});
  if(!verified.ok||!events.some(x=>x.tag==='direct'&&x.blocked)||!events.some(x=>x.tag==='opaque'&&x.blocked)||events.some(x=>x.tag==='nested'))throw Error('Frame boundary failed');
  result.textContent='Native frame boundary verified';
 }catch(e){result.textContent='Native frame boundary failed: '+e.message;}
 finally{removeEventListener('message',listen)}
 };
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
const attacker=`<!doctype html><body><script>(async()=>{let blocked=false;try{const r=await window.webkit.messageHandlers.learnAuth.postMessage({method:'hello'});blocked=!r?.nonce;}catch{blocked=true;}top.postMessage({kind:'frame-test',tag:new URL(location.href).searchParams.get('tag'),blocked},'*');})();</script></body>`;
async function read(req){
 const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>8*1024*1024)throw Error("Too large");chunks.push(c)}
 return JSON.parse(Buffer.concat(chunks).toString()||"{}");
}
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,origin),p=u.pathname;
  if(p==="/__test/reset"){signed=true;files.clear();states.clear();return json(res,{ok:true});}
  if(p==="/"){return respond(res,html(homePage(publishedRuntimeCourses,{website:true})));}
  if(p==="/__test/pencil"){return respond(res,pencilPage);}
  if(p==="/__test/security")return respond(res,securityPage);
  if(p==="/__test/frame-attacker")return respond(res,attacker);
  if(p==="/course-catalog/v1.json")return json(res,catalog);
  if(p==="/c++/"||p==="/c++/index.html"||catalog.courses.some(c=>c.path===p))return respond(res,shell);
  if(p==="/c++/drive-session.mjs")return respond(res,driveCode,"text/javascript");
  if(p==="/__test/api/web-session"){if(req.method==="DELETE")signed=false;return json(res,{enabled:true,user:signed?{id:42,login:"ios-fixture"}:null,ok:true});}
  if(p==="/__test/api/private-course-catalog/v1.json")return signed&&req.headers["x-learn-account"]==="42"?json(res,{schemaVersion:1,courses:privateCourses}):json(res,{error:"Sign in"},401);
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
