// Installed only in the WKWebView main frame. A trusted pinned notebook
// iframe reaches the canonical host wrapper, never the raw native channel.
(()=>{
  if(window!==window.top||location.origin!=="https://learn.societyofmind.co"||!window.webkit?.messageHandlers?.learnWorkspace?.postMessage)return;
  const request=(method,data={})=>window.webkit.messageHandlers.learnWorkspace.postMessage({method,...data});
  window.tabletAuthenticateNotebook=({challenge,docId,owner})=>request("authenticate",{challenge,docId,owner});
  window.tabletTakeQuickNote=()=>request("quickNote");
  const check=()=>import("/c++/study-mode.mjs").then(m=>m.showNativeQuickNoteEntry()).catch(()=>{});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",check,{once:true});else check();
  window.addEventListener("som-quick-note-requested",check);
})();
