// Installed only in the WKWebView main frame. A trusted pinned notebook
// iframe reaches the canonical host wrapper, never the raw native channel.
(()=>{
  if(window!==window.top||location.origin!=="https://learn.societyofmind.co"||!window.webkit?.messageHandlers?.learnWorkspace?.postMessage)return;
  const request=(method,data={})=>window.webkit.messageHandlers.learnWorkspace.postMessage({method,...data});
  window.tabletAuthenticateNotebook=({challenge,docId,owner})=>request("authenticate",{challenge,docId,owner});
  window.tabletTakeQuickNote=()=>request("quickNote");
  let exportTail=Promise.resolve(),ownerEpoch=0;
  window.addEventListener("learn-study-owner-change",()=>ownerEpoch++);
  window.addEventListener("storage",event=>{if(event.key==="cpp-refresh-account-v1")ownerEpoch++;});
  const owner=()=>{try{const a=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}");return (a.token||a.cookie===true)&&a.user?.id!=null?String(a.user.id)+":"+String(a.user.googleSub||""):"guest";}catch{return "guest";}};
  window.tabletExportFile=(file,{share=true,signal=null,authorize=null}={})=>{
    if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>200*1024*1024||!["application/pdf","application/zip"].includes(file.type))return Promise.reject(Error("Unsupported export file"));
    const epoch=ownerEpoch,account=owner();
    const current=()=>{if(signal?.aborted||epoch!==ownerEpoch||owner()!==account)throw new DOMException("Export cancelled; notebook access changed.","AbortError");};
    const valid=async()=>{current();if(authorize&&await authorize()===false)throw new DOMException("Export cancelled","AbortError");current();};
    const task=exportTail.catch(()=>{}).then(async()=>{
      let token=null;
      try{
        await valid();const start=await request("exportStart",{name:file.name,mime:file.type,size:file.size});token=start?.token;
        if(typeof token!=="string"||!token)throw Error("Private export unavailable");
        await valid();
        const chunk=192*1024;
        for(let offset=0;offset<file.size;offset+=chunk){
          await valid();const bytes=new Uint8Array(await file.slice(offset,offset+chunk).arrayBuffer());await valid();
          let text="";for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
          await request("exportChunk",{token,offset,base64:btoa(text)});await valid();
        }
        await request("exportPrepare",{token});await valid();current();
        return await request("exportPresent",{token,share:!!share});
      }finally{if(token)await request("exportDiscard",{token}).catch(()=>{});}
    });
    exportTail=task.catch(()=>{});return task;
  };
  const check=()=>import("/c++/study-mode.mjs").then(m=>m.showNativeQuickNoteEntry()).catch(()=>{});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",check,{once:true});else check();
  window.addEventListener("som-quick-note-requested",check);
})();
