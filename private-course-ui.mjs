import {AI_PROMPT,COURSE_SCHEMA,exampleZip} from "./private-course-template.mjs";
import {account,owner,bindCourseDrive,courseBinding,connectCourseDrive,requireCourseBinding,privateCourses} from "./private-course-store.mjs";

import {LIMITS} from "./private-course-zip.mjs";
import {chooseDriveZip,pickerConfig} from "./private-course-picker.mjs";
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn){const b=el("button",text,"btn");b.type="button";b.onclick=fn;return b;}
const AKEY="cpp-refresh-account-v1";
const updateRequired=()=>window.learnReleasePolicy?.required===true;
let sequence=0,verifiedOwner=null,verificationPending=false,activeDialog=null,refreshDialog=null,picker=null,lastCards=[];
function announce(){window.dispatchEvent(new CustomEvent("learn-imported-course-catalog",{detail:{owner:isReady()?owner():null,courses:isReady()?lastCards.map(m=>m.course):[]}}));}
// The import action belongs in the static hero, not below an asynchronously
// rendered catalog. Keep its DOM node and hit rectangle stable while cards
// or account state settle. Only the imported cards follow the ordinary grid.
const tools=el("section",undefined,"private-drive-tools");
tools.setAttribute("aria-label","Create and manage your courses");
const actions=el("div",undefined,"private-drive-actions"),status=el("p","","private-drive-status");
const createAction=button("Create a course",showImport);
const connectAction=button("Connect Google Drive",async()=>{if(updateRequired())return;
  connectAction.disabled=true;
  try{if(!courseBinding()||bindCourseDrive().needsAuthorization)await connectCourseDrive();await refresh();}
  catch(e){notice(e.message);}finally{connectAction.disabled=false;}
});
connectAction.hidden=true;actions.append(createAction,connectAction);status.setAttribute("role","status");
tools.append(actions,el("p","Import an AI-designed course ZIP into your own Drive.","private-drive-caption"),status);
const section=el("section",undefined,"private-drive-courses");section.setAttribute("aria-label","Your imported courses");section.hidden=true;
const grid=el("div",undefined,"courses");section.append(el("h2","Your imported courses"),grid);
const mainGrid=document.querySelector("main .courses"),hero=document.querySelector("main .hero");
if(hero)hero.append(tools);else if(mainGrid)mainGrid.before(tools);
if(mainGrid)mainGrid.after(section);
const notice=x=>status.textContent=x;
function isReady(){return owner()!==null&&verifiedOwner===owner();}
function current(o){return isReady()&&owner()===o;}
async function authorizeAccount(){
  const o=owner(),a=account();if(!o)return null;
  if(window.tabletOffline){return a.token?o:null;}
  if(navigator.onLine===false)return a?.cookie&&courseBinding()?o:null;
  const web=window.learnWebSession;if(!web?.canonical())return null;
  const s=await web.probe();return s?.enabled===true&&String(s?.user?.id)===o&&s?.user?.provider==="google"&&s.user.googleSub===a.user.googleSub&&owner()===o?o:null;
}
function linkCourse(m){return "/c++/"+(window.tabletOffline?"index.html":"")+"?course="+encodeURIComponent(m.courseId);}
function card(m){
 const c=m.course,a=el("a",undefined,"course"+(c.theme==="py"?" t-py":""));a.href=linkCourse(m);a.dataset.key=c.progressKey;
 const art=el("div",undefined,"art");art.setAttribute("aria-hidden","true");art.append(el("span",c.mark,"mark"),el("pre",c.code,"code"));
 const b=el("div",undefined,"body"),stats=el("dl",undefined,"stats");
 for(const [v,l] of c.stats){const row=el("div");row.append(el("dt",v),el("dd",l));stats.append(row);}
 b.append(el("div",c.eyebrow,"eyebrow"),el("h2",c.title),el("p",c.tagline,"tag"),stats);
 const tags=el("ul",undefined,"topics");tags.append(...c.topics.map(t=>el("li",t)));b.append(tags);
 let continued=false;try{continued=Object.values(JSON.parse(localStorage.getItem(c.progressKey+":"+owner())||"{}").checks||{}).some(Boolean);}catch{}
 const cta=el("div",undefined,"cta");cta.append(el("span",continued?"Continue":"Start the course","go"));b.append(cta);a.append(art,b);return a;
}
function paint(courses=[]){
  lastCards=isReady()?courses:[];courses=lastCards;announce();
  grid.replaceChildren(...courses.map(m=>{const wrapper=el("article",undefined,"private-drive-course");wrapper.append(card(m));const remove=button("Remove from Learn",async()=>{if(updateRequired())return;if(!confirm("Remove this course from Learn on all connected devices? Your original PDF and private notes stay in Drive. This exact course cannot be reimported unless its manifest changes."))return;try{await privateCourses.remove(m.courseHash);await refresh();}catch(e){notice(e.message);}});remove.classList.add("private-drive-remove");wrapper.append(remove);return wrapper;}));
  section.hidden=courses.length===0;
  connectAction.hidden=!isReady();
  connectAction.textContent=courseBinding()?"Refresh my courses":"Connect Google Drive";
  refreshDialog?.();
}
async function refresh({probe=true}={}){
 const generation=++sequence,o=owner();if(probe){verificationPending=true;let verified=null;try{bindCourseDrive();verified=await authorizeAccount();}catch{}if(generation!==sequence)return;verifiedOwner=verified;verificationPending=false;}
 if(generation!==sequence)return;if(!current(o)){paint();notice("Sign in with Google to import and sync your courses.");return;}
 bindCourseDrive();const binding=courseBinding();if(!binding){paint();notice("Connect your Google Drive to keep your course and PDFs private.");return;}
 try{const cached=await privateCourses.cached(binding);if(generation!==sequence||!current(o))return;paint(cached);if(navigator.onLine===false||bindCourseDrive().needsAuthorization){notice("Showing saved courses. Refresh my courses to reconnect and sync.");return;}
 const result=await privateCourses.refresh(binding);if(generation!==sequence||!current(o))return;paint(result.courses);notice(result.issues.length?"Some imported course manifests are invalid or unavailable.":result.courses.length?"Stored privately in your connected Google Drive.":"Create a course using your own AI.");}catch(e){if(generation===sequence&&current(o))notice("Could not refresh your courses. "+e.message);}
}
async function download(name,bytes,type){const blob=new Blob([bytes],{type});if(window.tabletCourseTemplateDownload)return window.tabletCourseTemplateDownload(blob,type==="application/zip"?"zip":"schema");const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function validateInWorker(bytes){
  return new Promise((resolve,reject)=>{
    let worker;try{worker=new Worker(new URL("./private-course-validate-worker.mjs",import.meta.url),{type:"module"});}catch{reject(Error("ZIP validation worker unavailable; update your browser or app."));return;}
    let done=false;const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);worker.terminate();error?reject(Error(error)):resolve(result);};
    const timer=setTimeout(()=>finish("ZIP or PDF validation timed out. Try a smaller archive."),45000);
    worker.onmessage=e=>e.data?.ok?finish(null,e.data.result):finish(e.data?.error||"Invalid ZIP");
    worker.onerror=()=>finish("ZIP validation failed; this archive may be damaged.");
    const value=bytes instanceof Uint8Array?bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength):bytes;
    worker.postMessage(value,[value]);
  });
}
function showImport(){
 if(updateRequired()){notice("Update required before creating a private course.");return;}
 if(activeDialog)return;
 const dialog=el("dialog",undefined,"private-course-dialog");activeDialog=dialog;
 const o=owner(),allowed=()=>!updateRequired()&&current(o),head=el("h2","Create a private course"),desc=el("p","Use the prompt with your preferred AI. Import the generated ZIP here. The ZIP is checked on this device before anything is sent to your Drive."),close=button("Close",()=>dialog.close());
 const prompt=el("textarea");prompt.readOnly=true;prompt.value=AI_PROMPT;prompt.rows=8;prompt.setAttribute("aria-label","Copyable AI course prompt");
 const localStatus=el("p");localStatus.setAttribute("role","status");
 const buttons=el("div",undefined,"private-drive-actions");
 buttons.append(button("Copy AI prompt",async()=>{try{await navigator.clipboard.writeText(prompt.value);localStatus.textContent="Prompt copied.";}catch{prompt.select();localStatus.textContent="Select and copy the prompt.";}}),button("Download example ZIP",async()=>{try{await download("Learn-example-course.zip",await exampleZip(),"application/zip");}catch(e){localStatus.textContent=e.message;}}),button("Download JSON schema",async()=>{try{await download("Learn-course-schema-v1.json",JSON.stringify(COURSE_SCHEMA,null,2),"application/json");}catch(e){localStatus.textContent=e.message;}}));
 const file=el("input");file.type="file";file.accept=".zip,application/zip,application/x-zip-compressed";file.setAttribute("aria-label","Choose private course ZIP");
 const choose=button("Choose ZIP from Files",()=>file.click()),chooseDrive=button("Choose ZIP from Google Drive",async()=>{if(!allowed())return;try{const binding=requireCourseBinding();localStatus.textContent="Open a private ZIP in Google Drive…";const bytes=await chooseDriveZip(picker,binding);if(bytes)await review(bytes);}catch(e){localStatus.textContent=e.message;}});
 const connect=button("Connect Google Drive",async()=>{if(!allowed()){document.getElementById("acct")?.click();return;}connect.disabled=true;try{await connectCourseDrive();localStatus.textContent="Drive connected. Choose a ZIP.";update();}catch(e){localStatus.textContent=e.message;}finally{connect.disabled=false;}});
 const preview=el("div",undefined,"private-course-preview"),confirm=button("Confirm import to my Drive",async()=>{if(!staged||!allowed())return;const same=staged,binding=requireCourseBinding();busy=true;update();localStatus.textContent="Importing verified files privately…";try{const result=await privateCourses.importCourse(same,binding,(n,total)=>localStatus.textContent="Verified and stored "+n+" of "+total+" PDFs…");if(!allowed()||dialog!==activeDialog)return;staged=null;preview.replaceChildren();localStatus.textContent=result.duplicate?"This course was already imported.":"Course imported to your private Drive.";await refresh({probe:false});dialog.close();}catch(e){if(dialog===activeDialog){localStatus.textContent=e.message+(e.code==="MEMBERSHIP_REQUIRED"?" Existing courses and your private files remain available.":" · Retry with the same ZIP; uploaded immutable files are reused.");if(e.code==="MEMBERSHIP_REQUIRED")void import("./membership-learn.mjs").then(m=>m.showLearnMembership(()=>document.getElementById("acct")?.click())).catch(()=>{});}}finally{busy=false;update();}});
 confirm.classList.add("primary");let staged=null,busy=false,epoch=0,pickerLoaded=false,wasReady=false;
 function update(){
   const ready=allowed(),connected=ready&&!!courseBinding();
   connect.hidden=!ready||connected;choose.hidden=!connected;chooseDrive.hidden=!connected||!picker;confirm.hidden=!staged;
   file.disabled=busy||!connected;choose.disabled=busy;chooseDrive.disabled=busy;confirm.disabled=busy||!connected;close.disabled=busy;
   if(!ready&&!busy)localStatus.textContent=o&&verificationPending?"Checking your Learn sign-in.":"Sign in to Learn first. You can still copy the prompt or download the example.";
   else if(ready&&!wasReady&&!busy)localStatus.textContent=connected?"Choose a ZIP to preview.":"Connect Drive to choose and import your ZIP.";
   wasReady=ready;
   if(ready&&!pickerLoaded){pickerLoaded=true;pickerConfig().then(c=>{if(dialog===activeDialog){picker=c;update();}});}
 }

 async function review(bytes){
   if(!allowed()||busy)return;const ticket=++epoch;busy=true;staged=null;preview.replaceChildren();update();localStatus.textContent="Checking ZIP, manifest, PDF files and quiz questions on this device…";
   try{const result=await validateInWorker(bytes);if(!allowed()||epoch!==ticket||dialog!==activeDialog)return;staged=result;
     const m=result.manifest;preview.append(el("h3",m.courseTitle),el("p",m.course.tagline),el("p",m.course.plan.days.length+" days · "+m.assets.length+" PDFs · "+(m.quizPack?m.quizPack.days.reduce((n,d)=>n+d.questions.length,0)+" quiz questions":"no timed quiz")));
     const list=el("ol");list.append(...m.authored.days.slice(0,100).map(d=>el("li",d.title)));preview.append(list);localStatus.textContent="Review the course, then confirm. No files have been uploaded yet.";
   }catch(e){if(dialog===activeDialog)localStatus.textContent=e.message;}finally{busy=false;update();}
 }
 file.onchange=async()=>{const f=file.files?.[0];file.value="";if(!f)return;if(f.size<22||f.size>LIMITS.zip){localStatus.textContent="Choose a ZIP up to 64 MiB.";return;}try{await review(await f.arrayBuffer());}catch(e){localStatus.textContent=e.message;}};
 file.hidden=true;dialog.append(head,desc,prompt,buttons,connect,choose,chooseDrive,file,preview,confirm,localStatus,close);document.body.append(dialog);
 dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
 dialog.addEventListener("close",()=>{epoch++;staged=null;dialog.remove();if(activeDialog===dialog){activeDialog=null;refreshDialog=null;}});dialog.showModal();refreshDialog=update;update();
}
function changed(){sequence++;verifiedOwner=null;verificationPending=false;lastCards=[];announce();grid.replaceChildren();section.hidden=true;if(activeDialog)activeDialog.close();void refresh();}
window.addEventListener("storage",e=>{if(e.key===AKEY||e.key===null)changed();});
window.addEventListener("learn-study-owner-change",changed);
window.addEventListener("learn-drive-courses-request",announce);
window.addEventListener("learn-drive-courses-change",()=>{/* explicit import/refresh controls repaint */});
window.addEventListener("learn-release-required",()=>{createAction.disabled=true;connectAction.disabled=true;refreshDialog?.();});
window.addEventListener("online",()=>void refresh());window.addEventListener("pageshow",()=>void refresh());
paint();void refresh();
