import {bindCourseDrive,requireCourseBinding,connectCourseDrive,owner} from "./private-course-store.mjs";
import {readerIcon} from "./annotate.mjs?v=45";
let opened=null;
export function openPrivatePdf({manifest,binding,assetId,page=1,current=()=>true}){
 if(opened)throw Error("Close the current PDF first.");
 const asset=manifest.assets.find(a=>a.id===assetId);if(!asset||!Number.isSafeInteger(page)||page<1||page>asset.pageCount)throw Error("Invalid private PDF page.");
 if(!current())return Promise.reject(Error("Course changed."));
 bindCourseDrive();requireCourseBinding(binding);
 return new Promise((resolve,reject)=>{
  const dialog=document.createElement("dialog");dialog.className="private-drive-pdf";dialog.setAttribute("aria-label","Read and annotate "+asset.title);
  const header=document.createElement("header"),heading=document.createElement("strong");heading.textContent=asset.title;
  const close=document.createElement("button");close.type="button";close.className="btn";close.textContent="Close PDF";close.onclick=()=>dialog.close();const buttons=new Map();
  header.append(heading);
  for(const [action,title] of [["finger","Finger drawing"],["continuous","Continuous scrolling"],["lock","Lock horizontal scrolling"]]){
    const b=document.createElement("button");
    b.type="button";b.className="private-reader-tool";b.title=title;b.setAttribute("aria-label",title);
    b.setAttribute("aria-pressed","false");b.disabled=true;b.innerHTML=readerIcon(action);
    b.onclick=()=>{if(active()&&settled)frame.contentWindow.postMessage({type:"som-learn:pdf-toggle",action},location.origin);};
    buttons.set(action,b);header.append(b);
  }
  header.append(close);
  const status=document.createElement("p");status.setAttribute("role","status");status.textContent="Opening your private PDF…";const statusPanel=document.createElement("div");statusPanel.className="private-drive-pdf-status";statusPanel.append(status);dialog.append(header,statusPanel);
  const connect=document.createElement("button");connect.type="button";connect.className="btn";connect.textContent="Connect Google Drive";connect.hidden=true;statusPanel.append(connect);
  const frame=document.createElement("iframe");frame.title="Private PDF annotation reader";frame.setAttribute("referrerpolicy","no-referrer");frame.setAttribute("allow","microphone 'none'; camera 'none'");frame.hidden=true;
  let settled=false,ready=false,accessReady=false,readOnly=true,grant=null,deadline,requestId=null;
  const active=()=>{try{return opened===dialog&&owner()===binding.owner&&!!requireCourseBinding(binding)&&(!settled?current():true);}catch{return false;}};
  const failure=message=>{clearTimeout(deadline);if(!active()){dialog.close();return;}statusPanel.hidden=false;status.hidden=false;status.textContent=message;connect.hidden=false;};
  function send(){
    if(!active()||!ready||!accessReady)return;
    requestId=crypto.randomUUID();statusPanel.hidden=false;status.hidden=false;status.textContent="Opening your private PDF…";connect.hidden=true;frame.hidden=false;
    frame.contentWindow.postMessage({type:"som-notebooks:open-pdf",context:{courseHash:manifest.courseHash,assetId,page,requestId},readOnly:readOnly||grant&&!grant.stillCurrent?.()},location.origin);
    clearTimeout(deadline);deadline=setTimeout(()=>failure("PDF did not open. Reconnect Drive and try again."),45000);
  }
  function message(e){
    if(e.origin!==location.origin||e.source!==frame.contentWindow||!active()||!e.data||typeof e.data!=="object")return;
    if(e.data.type==="som-notebooks:ready"){ready=true;send();}
    else if(e.data.type==="som-learn:pdf-tools"){
      for(const [action,b] of buttons){
        b.disabled=action==="finger"&&(readOnly||!e.data.writable);
        b.setAttribute("aria-pressed",String(e.data[action]===true));
      }
    }
    else if(e.data.type==="som-notebooks:membership"){void import("./membership-learn.mjs").then(m=>m.showLearnMembership()).catch(()=>{});}
    else if(e.data.type==="som-notebooks:connect"){failure("Connect your original Google Drive account to open this PDF.");}
    else if(e.data.requestId===requestId&&e.data.type==="som-notebooks:error"){failure(String(e.data.message||"Could not open PDF.").slice(0,300));}
    else if(e.data.type==="som-notebooks:pdf-opened"&&e.data.requestId===requestId&&e.data.courseHash===manifest.courseHash&&e.data.assetId===assetId&&e.data.page===page){clearTimeout(deadline);statusPanel.hidden=true;status.hidden=true;connect.hidden=true;if(!settled){settled=true;resolve();}}
  }
  function ownerChanged(){if(!active())dialog.close();}
  function mount(){if(frame.isConnected){send();return;}frame.src="/c++/notebooks/index.html?embed=1";dialog.append(frame);deadline=setTimeout(()=>failure("Private PDF reader unavailable. Try again."),15000);}
  connect.onclick=async()=>{connect.disabled=true;try{await connectCourseDrive();if(!active())return;mount();}catch(e){failure(e.message);}finally{connect.disabled=false;}};
  window.addEventListener("message",message);window.addEventListener("learn-study-owner-change",ownerChanged);window.addEventListener("storage",ownerChanged);
  dialog.addEventListener("close",()=>{clearTimeout(deadline);if(ready)frame.contentWindow?.postMessage({type:"som-notebooks:clear"},location.origin);window.removeEventListener("message",message);window.removeEventListener("learn-study-owner-change",ownerChanged);window.removeEventListener("storage",ownerChanged);opened=null;dialog.remove();if(!settled)reject(Error("PDF opening cancelled."));},{once:true});
  document.body.append(dialog);opened=dialog;dialog.showModal();
  void import("./membership-learn.mjs").then(m=>m.beginLearnWorkspace()).then(a=>{if(active()){grant=a;readOnly=!a.writable||!a.stillCurrent();accessReady=true;dialog.setAttribute("aria-label",(readOnly?"Read-only ":"Read and annotate ")+asset.title);send();}}).catch(()=>{if(active()){accessReady=true;readOnly=true;send();}});
  const session=bindCourseDrive();
  if(session.needsAuthorization&&navigator.onLine!==false){status.textContent="Reconnect your Google Drive to sync this PDF and annotations, or open a cached copy.";connect.hidden=false;const cached=document.createElement("button");cached.type="button";cached.className="btn";cached.textContent="Open saved copy";cached.onclick=()=>{cached.remove();mount();};dialog.insertBefore(cached,connect.nextSibling);}
  else mount();
 });
}
