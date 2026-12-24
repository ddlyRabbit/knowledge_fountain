import {validateHostedCourse} from "./course-catalog.mjs";
import {canonicalQuizJSON,prepareQuizPack} from "./quiz.mjs";
import {LIMITS,readCourseZip,safePath} from "./private-course-zip.mjs";
export const COURSE_PREFIX="courses/v1/";
export const isDriveCourseId=id=>typeof id==="string"&&/^drive-[a-f0-9]{32}$/.test(id);
export const hashValid=h=>typeof h==="string"&&/^[a-f0-9]{64}$/.test(h);
const encode=new TextEncoder(),decode=new TextDecoder("utf-8",{fatal:true});
export const jsonBytes=value=>encode.encode(canonicalQuizJSON(value));
export const parseJSON=bytes=>JSON.parse(decode.decode(bytes));
export async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");}
const check=(ok,label)=>{if(!ok)throw Error("Invalid private course: "+label);};
const plain=(x,max=1000,optional=false)=>{check(typeof x==="string"&&(optional||x.trim())&&x.length<=max&&!/[\x00-\x08\x0b-\x1f\x7f]/.test(x),"invalid text");return x;};
const noAngle=(x,max)=>{plain(x,max);check(!/[<>\u0000-\u001f]/.test(x),"card text must be plain");return x;};
const keys=(o,required,optional=[])=>{check(o&&typeof o==="object"&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype&&required.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>required.includes(k)||optional.includes(k)),"unknown or missing fields");return o;};
const arr=(x,max,min=0)=>{check(Array.isArray(x)&&x.length>=min&&x.length<=max,"list length");return x;};
const integer=(n,min,max)=>{check(Number.isSafeInteger(n)&&n>=min&&n<=max,"invalid number");return n;};
const id=x=>{check(typeof x==="string"&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x),"identifier");return x;};
const distinct=items=>check(new Set(items).size===items.length,"duplicate ID");
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
function safeURL(x){
  plain(x,2048);check(/^https:\/\/[^<>\s"'\\]+$/i.test(x),"HTTPS links only");
  let u;try{u=new URL(x);}catch{}check(u&&u.protocol==="https:"&&!u.username&&!u.password&&!u.port,"invalid link");
  const h=u.hostname.toLowerCase();
  check(/^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?)+$/.test(h)&&!/^\d+(\.\d+){3}$/.test(h)&&!/(?:^|\.)(?:local|localhost|internal|invalid|test)$/.test(h)&&!/(?:^|\.)societyofmind\.co$/.test(h),"private or app-origin link");
  return u.href;
}
const link=(title,url)=>'<a href="'+esc(safeURL(url))+'" target="_blank" rel="noopener">'+esc(title)+"</a>";
const para=s=>"<p>"+esc(s)+"</p>";
function refValue(r,assets,withPath=false){
  keys(r,["asset","title","page"]);id(r.asset);plain(r.title,240);const a=assets.get(r.asset);check(a,"unknown PDF asset");integer(r.page,1,a.pageCount||10000);return r;
}
export const virtualPDF=(id,page)=>"https://private-course.invalid/document/"+id+"#page="+page;
export function parseVirtualPDF(url){const m=/^https:\/\/private-course\.invalid\/document\/([a-z][a-z0-9-]{0,39})#page=([1-9]\d{0,4})$/.exec(url||"");return m?{id:m[1],page:Number(m[2])}:null;}
function resource(r,assets){
  if(r&&Object.hasOwn(r,"asset")){refValue(r,assets);return {title:r.title,url:virtualPDF(r.asset,r.page)};}
  keys(r,["title","url"]);plain(r.title,240);return {title:r.title,url:safeURL(r.url)};
}
function act(a){keys(a,["title","instructions"],["url"]);plain(a.title,80);plain(a.instructions,10000);if(a.url)safeURL(a.url);return a;}
export function validateAuthored(input,assetMeta=null){
  keys(input,["schemaVersion","title","description","mark","topics","days","assets"]);
  check(input.schemaVersion===1,"unsupported schema version (use 1)");
  noAngle(input.title,100);check(input.title.trim()===input.title,"title whitespace");noAngle(input.description,500);noAngle(input.mark,8);
  arr(input.topics,20,1).forEach(x=>noAngle(x,80));distinct(input.topics);
  const assets=new Map();
  for(const a of arr(input.assets,LIMITS.assets)){
    keys(a,["id","title","path"]);id(a.id);noAngle(a.title,180);check(a.title.trim()===a.title&&!/[\u0000-\u001f]/.test(a.title),"asset title");check(safePath(a.path)&&/^pdfs\/[A-Za-z0-9_.-]+\.pdf$/.test(a.path),"PDF path");check(!assets.has(a.id),"duplicate asset ID");assets.set(a.id,assetMeta?.get(a.id)||a);
  }
  distinct(input.assets.map(a=>a.path.toLowerCase()));
  let quizCount=0;
  for(const d of arr(input.days,LIMITS.days,1)){
    keys(d,["title","concepts","depth","build","problems"],["quiz"]);plain(d.title,160);
    for(const c of arr(d.concepts,30)){
      keys(c,["title"],["read","watch"]);plain(c.title,160);check(c.read||c.watch,"concept missing Read/Watch");if(c.read)resource(c.read,assets);
      if(c.watch){keys(c.watch,["title","url"]);plain(c.watch.title,160);safeURL(c.watch.url);}
    }
    arr(d.depth,32).forEach(r=>refValue(r,assets));distinct(d.depth.map(r=>r.asset+":"+r.page));
    arr(d.build,1).forEach(act);arr(d.problems,50).forEach(act);
    check(d.concepts.length+d.depth.length+d.build.length+d.problems.length>0,"empty day");
    if(d.quiz!==undefined){keys(d.quiz,["durationSeconds","questions"]);quizCount++;for(const q of arr(d.quiz.questions,25,1)){// source URL will receive normal quiz validation too.
      check(q&&q.source&&typeof q.source==="object","quiz source");safeURL(q.source.url);
    }}
  }
  check(quizCount===0||quizCount===input.days.length,"include quizzes for all days or omit all");
  return input;
}
async function pdfMetadata(bytes){
  check(bytes.length>8&&decode.decode(bytes.subarray(0,5))==="%PDF-"&&new TextDecoder().decode(bytes.subarray(Math.max(0,bytes.length-4096))).includes("%%EOF"),"invalid PDF signature");
  const {PDFDocument,PDFDict,PDFName,PDFArray}=await import("./vendor/pdf-lib.mjs");
  let doc;try{doc=await PDFDocument.load(bytes,{ignoreEncryption:false,updateMetadata:false,throwOnInvalidObject:true});}catch{throw Error("Invalid or encrypted PDF");}
  // Prohibit embedded executables, interactive actions and scripts in imported
  // PDFs. Read-only objects and ordinary web links (URI) remain supported.
  const visited=new Set(),queue=doc.context.enumerateIndirectObjects().map(([,obj])=>obj);
  while(queue.length){
    const obj=queue.pop();if(!obj||typeof obj!=="object"||visited.has(obj))continue;
    visited.add(obj);check(visited.size<=200000,"PDF object complexity");
    const dict=obj instanceof PDFDict?obj:obj?.dict instanceof PDFDict?obj.dict:null;
    if(dict){
      for(const key of ["JS","JavaScript","AA","EmbeddedFiles","RichMedia","XFA"])check(!dict.has(PDFName.of(key)),"active or embedded PDF content");
      const action=dict.get(PDFName.of("S"))?.toString();check(!["/JavaScript","/Launch","/SubmitForm","/ImportData","/GoToR","/GoToE","/Rendition","/Movie","/Sound"].includes(action),"active PDF action");
      for(const [,value] of dict.entries())queue.push(value);
    }else if(obj instanceof PDFArray)for(let i=0;i<obj.size();i++)queue.push(obj.get(i));
  }
  return integer(doc.getPageCount(),1,10000);
}
const activity=a=>para(a.title)+para(a.instructions)+(a.url?"<p>"+link(a.title,a.url)+"</p>":"");
// HTML escapes are generated here, never accepted from the author. Existing
// renderer expects a legacy PLAN; the same validated layout is used on all OSs.
export async function compileCourse(authored,assets){
  const source=validateAuthored(authored,new Map(assets.map(x=>[x.id,x])));
  check(assets.length===source.assets.length,"asset count");
  const sorted=[...assets].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const courseHash=await sha256(jsonBytes({authored:source,assets:sorted})),courseId="drive-"+courseHash.slice(0,32);
  const days=source.days.map((d,i)=>{
    const n=String(i+1),concepts=d.concepts.map((c,j)=>{
      const read=c.read?resource(c.read,new Map(sorted.map(a=>[a.id,a]))):null;
      return {id:"d"+n+"-concept-"+(j+1),title:esc(c.title),...(read?{read:read.url,readTitle:esc(read.title)}:{}),watch:c.watch?safeURL(c.watch.url):"",watchTitle:c.watch?esc(c.watch.title):"",fallback:null,fallbackTitle:null,readOptions:[]};
    });
    const depth=d.depth.map(r=>({b:r.asset,k:"item",x:String(r.page),l:r.title,t:"Page "+r.page}));
    const build=d.build.length?activity(d.build[0]):"";
    const problems=d.problems.map(a=>activity(a));
    return {n,num:i+1,theme:esc(d.title),week:Math.floor(i/7)+1,label:"Day "+n,short:esc(d.title),kind:"study",concepts,topics:[],videos:[],vk:[],build,depth:"",refs:depth,problems,done:"",slots:{build:build?["task"]:["task"],problems:problems.map((_,i)=>"task-"+(i+1)),done:["quiz"]},oldNoteKeys:[]};
  });
  const plan={title:esc(source.title),lead:esc(source.description),days,legacy_start:"",booklist:sorted.map(a=>({id:a.id,title:a.title,unit:"private-drive"})),showcase:{head:["Day","Project","Outcome","Evidence"],rows:[],intro:""},bank:{head:["Question","Answer","Source"],rows:[]},answers:{},leadList:[],leadGroups:[{title:"Private course",items:["Your AI-designed course, privately stored in your own Google Drive."],chips:source.topics.map(esc)}],books:{head:["Material","Use"],rows:[]},notes:"",migration:{version:"drive-v1",depth:{},problems:{},notes:{},localProblems:{}}};
  const course={id:courseId,status:"available",theme:"purple",mark:source.mark,eyebrow:"Your private course",title:source.title,tagline:source.description,stats:[[String(days.length),"days"],[String(sorted.length),"PDFs"]],topics:source.topics,code:"Your Drive · private",path:"/"+courseId+"/",progressKey:"som-"+courseId+"-progress-v1",plan};
  validateHostedCourse(course,{maxBooks:LIMITS.assets});
  const quizPack=source.days.every(d=>d.quiz)?await prepareQuizPack({schemaVersion:1,courseId,days:source.days.map((d,i)=>({day:i+1,dayId:days[i].n,durationSeconds:d.quiz.durationSeconds,questions:d.quiz.questions}))},{courseId,expectedDays:days}):null;
  return {schemaVersion:1,courseHash,courseId,courseTitle:source.title,authored:source,assets:sorted,course,quizPack};
}
export async function validateStoredCourse(value,hash){
  keys(value,["schemaVersion","courseHash","courseId","courseTitle","authored","assets","course","quizPack"]);
  check(value.schemaVersion===1&&hashValid(hash)&&value.courseHash===hash,"manifest identity");
  const assets=arr(value.assets,LIMITS.assets);
  for(const a of assets){keys(a,["id","title","sha256","size","kind","pageCount"]);id(a.id);noAngle(a.title,180);check(a.title.trim()===a.title&&!/[\u0000-\u001f]/.test(a.title),"asset title");check(hashValid(a.sha256)&&a.kind==="pdf","asset identity");integer(a.size,1,LIMITS.pdf);integer(a.pageCount,1,10000);}
  distinct(assets.map(a=>a.id));check(assets.every(a=>value.authored?.assets?.some(x=>x.id===a.id&&x.title===a.title)),"asset metadata mismatch");
  const compiled=await compileCourse(value.authored,assets);
  check(canonicalQuizJSON(value)===canonicalQuizJSON(compiled),"incorrect manifest hash or generated layout");return compiled;
}
export async function inspectCourseZip(bytes,{readPdf=pdfMetadata}={}){
  const entries=readCourseZip(bytes),authored=validateAuthored(parseJSON(entries.get("manifest.json")));
  check(entries.size===authored.assets.length+1&&authored.assets.every(a=>entries.has(a.path)),"undeclared or missing archive assets");
  const files=new Map(),assets=[];
  for(const a of authored.assets){const data=entries.get(a.path);const pageCount=await readPdf(data);const digest=await sha256(data);assets.push({id:a.id,title:a.title,sha256:digest,size:data.length,kind:"pdf",pageCount});files.set(a.id,data);}
  const manifest=await compileCourse(authored,assets);return {manifest,files};
}
