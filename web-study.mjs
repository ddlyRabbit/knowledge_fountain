import {mountWebInstall} from './pwa-install.mjs';
import {OPTIONAL_READ_CATALOG_PATH as path,validateHostedCourseCatalog} from "./course-catalog.mjs";
import {study,libraryTools} from "./study.mjs";
export {study};
const storage="learn-web-catalog-v1";
export async function savedCatalog(){
  try{
    const response=await (await caches.open(storage)).match(path);
    if(response)return validateHostedCourseCatalog(await response.json());
  }catch{}
  return null;
}
let pending;
export function refreshPublic(){
  if(pending)return pending;
  const run=async()=>{
    const response=await fetch(path,{credentials:"omit",cache:"no-cache",redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!response.ok||!/^application\/json\b/i.test(response.headers.get("content-type")||""))throw Error("Missing course catalog");
    const result=validateHostedCourseCatalog(await response.json());
    try{
      await (await caches.open(storage)).put(path,Response.json(result));
    }catch{ /* Storage may be restricted or full. Reading online still works. */ }
    return result;
  };
  pending=(navigator.locks?navigator.locks.request("learn-public-catalog",run):run()).finally(()=>{pending=null});
  return pending;
}
export function offerRefresh(message,apply=()=>location.reload()){
  if(window.learnReleasePolicy?.required||document.querySelector(".web-refresh"))return;
  const panel=document.createElement("aside"),button=document.createElement("button");
  panel.className="web-refresh";
  button.textContent="View update";
  button.onclick=()=>{if(window.learnReleasePolicy?.required){document.querySelector(".release-policy-banner button")?.focus();return;}apply();};
  panel.append(message+" ",button);
  document.querySelector("main")?.before(panel);
}
export function homeTools(grid){
  let courses=[], privateCourses=[], imported=[], importOwner=null, owner="guest";
  const paint=()=>libraryTools(grid,[...courses,...privateCourses,...(owner===importOwner?imported:[])],owner);
  addEventListener("learn-imported-course-catalog",e=>{importOwner=e.detail?.owner;imported=Array.isArray(e.detail?.courses)?e.detail.courses.filter(c=>/^drive-[a-f0-9]{32}$/.test(c.id)):[];paint();});
  dispatchEvent(new Event("learn-drive-courses-request"));
  async function load(){
    if(!courses.length){
      courses=(await savedCatalog())?.courses||[];
      paint();
    }
    try{
      const latest=await refreshPublic();
      courses=latest.courses;
      paint();
    }catch{}
  }
  void load();
  addEventListener("online",load);
  addEventListener("learn-release-required",()=>{document.getElementById("study-tools")?.remove();document.querySelector(".web-refresh")?.remove();});
  addEventListener("pageshow",e=>{if(e.persisted)paint()});
  return (profile,admitted=[])=>{
    owner=profile;
    privateCourses=admitted;
    paint();
  };
}

function startPwa(){
  if(!("serviceWorker" in navigator)||window.top!==window.self)return;
  const area=document.createElement("div");
  area.className="web-install";
  const status=document.createElement("span"),install=document.createElement("button");
  status.setAttribute("role","status");
  install.type="button";install.hidden=true;install.className="home-install";install.setAttribute("aria-label","Install app");
  // Icon plus label; narrow phones show the icon alone beside Sign in.
  install.innerHTML='<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M8 2.5v7.2M4.9 6.9 8 10l3.1-3.1M3 13.2h10"/></svg><span>Install app</span>';
  area.append(status);
  const home=document.querySelector(".courses");
  if(home)home.before(area);
  else document.querySelector("main")?.before(area);
  // Install sits in the header beside Sign in.
  const acct=document.querySelector("header .acct");
  if(home&&acct){
    const actions=document.createElement("div");actions.className="home-actions";
    acct.replaceWith(actions);actions.append(install,acct);
  }
  let ready=false;
  function connectivity(){
    status.textContent=navigator.onLine?"":ready?"Offline · Using saved content":"Offline · Some content may be unavailable";
  }
  addEventListener("online",connectivity);
  addEventListener("offline",connectivity);
  connectivity();
  if(home)mountWebInstall(install,"Learn");
  navigator.serviceWorker.register("/c++/learn-sw.js",{scope:"/",updateViaCache:"none"}).then(reg=>{
    function available(){
      if(!reg.waiting||!navigator.serviceWorker.controller)return;
      offerRefresh("A new version of Learn is available.",()=>{
        if(!reg.waiting){location.reload();return;}
        navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload(),{once:true});
        reg.waiting.postMessage("activate-learn");
      });
    }
    available();
    reg.addEventListener("updatefound",()=>{
      const worker=reg.installing;
      worker?.addEventListener("statechange",()=>{if(worker.state==="installed")available()});
    });
    navigator.serviceWorker.ready.then(()=>{ready=true;connectivity()});
    document.addEventListener("visibilitychange",()=>{
      if(!document.hidden&&navigator.onLine)reg.update().catch(()=>{});
    });
  }).catch(()=>{if(home)status.textContent="Offline startup unavailable in this browser."});
}
if(!window.tabletOffline&&!document.body.hasAttribute("data-learn-preview"))startPwa();
