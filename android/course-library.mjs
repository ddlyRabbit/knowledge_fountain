import {libraryTools} from "/study.mjs";
import {cachedCatalog,refreshCatalog} from "/course-cache.mjs";
import {nativePrivateAccount,privateCatalog,cachedPrivate,forgetPrivate} from "/private-course-client.mjs";

function item(tag,className,text){
  const e=document.createElement(tag);
  if(className)e.className=className;
  if(text!==undefined)e.textContent=text;
  return e;
}
function owner(){
  try{
    const a=JSON.parse(localStorage.getItem("cpp-refresh-account-v1"));
    if(a?.token&&/^[0-9]{1,20}$/.test(String(a.user?.id)))return String(a.user.id);
  }catch(_){}
  return "guest";
}
function localProgress(key,profile){
  try{return localStorage.getItem(key+":"+profile);}
  catch(_){return null;}
}
let hasSaved=false;
let renderedCards, publicSnapshot, privateCards=[], privateIdentity=null, privateRequest=null,importOwner=null,imported=[];
function render(snapshot){
  if(snapshot)publicSnapshot=snapshot;
  snapshot=publicSnapshot;
  const account=nativePrivateAccount();
  const admitted=account && account.id===privateIdentity?.id && account.token===privateIdentity?.token;
  const merged=[...(snapshot?.courses||[]), ...(admitted?privateCards:[])];
  if(!snapshot)return;
  const courses=document.querySelector(".courses");
  if(!courses)return;
  const profile=owner();
  // Validation and caching can refresh the lesson plan without changing the cards.
  // Don't replace identical links under an in-flight press when a refresh settles.
  const key=JSON.stringify([profile,merged.map(({plan,...card})=>[
    card,card.progressKey&&localProgress(card.progressKey,profile)
  ])]);
  libraryTools(courses,[...merged,...(profile===importOwner?imported:[])],profile);
  if(renderedCards===key)return;
  const cards=merged.map(c=>{
    const enabled=c.status==="available";
    const a=item(enabled?"a":"div","course"+(enabled?"":" is-soon")+(c.theme==="py"?" t-py":""));
    let continued=false;
    if(enabled){
      const key=c.progressKey;
      a.href="/c++/index.html"+(c.id==="cpp"?"":"?course="+encodeURIComponent(c.id));
      a.dataset.key=key;
      try{continued=Object.values(JSON.parse(localStorage.getItem(key+":"+profile)||localStorage.getItem("som-course-v1:"+c.id+":progress:"+profile)||"{}").checks||{}).some(Boolean);}catch(_){}
    }else a.setAttribute("aria-disabled","true");
    const art=item("div","art");
    art.setAttribute("aria-hidden","true");
    art.append(item("span","mark",c.mark),item("pre","code",c.code||""));
    const body=item("div","body");
    const stats=item("dl","stats");
    for(const [value,label] of c.stats){
      const row=item("div");row.append(item("dt",null,value),item("dd",null,label));stats.append(row);
    }
    body.append(item("div","eyebrow",c.eyebrow),item("h2",null,c.title),item("p","tag",c.tagline),stats);
    if(c.topics.length){
      const topics=item("ul","topics");
      for(const topic of c.topics)topics.append(item("li",null,topic));
      body.append(topics);
    }
    const cta=item("div","cta");
    cta.append(item("span",enabled?"go":"go off",enabled?(continued?"Continue":"Start the course"):"Coming soon"));
    body.append(cta);a.append(art,body);
    return a;
  });
  courses.replaceChildren(...cards);
  renderedCards=key;
  hasSaved=true;
}

const status=item("p","catalog-update-status");
status.setAttribute("role","status");
document.querySelector(".courses")?.before(status);

const retryDelays=[4000,12000,30000];
let running=false,recheck=false,retries=0,retryTimer;
function notify(text){status.textContent=text;}
function clearRetry(){clearTimeout(retryTimer);retryTimer=undefined;}

async function update(){
  if(running)return;
  clearRetry();
  running=true;
  status.dataset.refreshing="true";
  if(!hasSaved)notify(navigator.onLine===false?"Connection needed · Courses will download automatically when you reconnect.":"Downloading courses…");
  try{
    render(await refreshCatalog());
    retries=0;
    notify("");
  }catch(_){
    if(!hasSaved)try{render(await cachedCatalog());}catch(_){}
    const offline=navigator.onLine===false;
    const willRetry=!offline && retries<retryDelays.length;
    notify(hasSaved
      ? (offline?"Offline · Showing saved courses.":"Couldn't check for changes · Showing saved courses.")
      : (offline?"Connection needed · Courses will download automatically when you reconnect."
        : willRetry?"Couldn't download courses · Trying again automatically."
        :"Couldn't download courses · We'll try again when you reopen the app or reconnect."));
    if(willRetry){
      retryTimer=setTimeout(()=>{
        retryTimer=undefined;
        if(document.visibilityState!=="hidden")void update();
      },retryDelays[retries++]);
    }
  }finally{
    running=false;
    status.dataset.refreshing="false";
    if(recheck){recheck=false;void update();}
  }
}
async function refreshPrivate() {
  privateRequest?.abort();
  const account=nativePrivateAccount();
  if(!account){
    // Signed out: nothing private stays on the device.
    forgetPrivate();
    if(privateIdentity||privateCards.length){privateCards=[];privateIdentity=null;render();}
    return;
  }
  if(account.id!==privateIdentity?.id||account.token!==privateIdentity?.token){
    // This account's saved cards show at once; the server's answer replaces them.
    privateIdentity=account;privateCards=cachedPrivate(account.id);render();
  }
  if(navigator.onLine===false)return;
  const request=privateRequest=new AbortController();
  try{
    const cards=await privateCatalog(account,{signal:request.signal});
    const current=nativePrivateAccount();
    if(request.signal.aborted||current?.id!==account.id||current?.token!==account.token)return;
    privateIdentity=account;privateCards=cards;render();
  } catch(_) { /* Offline or unavailable: keep the saved cards; only a refusal removes them. */ }
}
function reconnect(){
  void refreshPrivate();
  retries=0;
  if(running)recheck=true;
  else void update();
}
function foreground(){
  if(document.visibilityState==="hidden")return;
  void refreshPrivate();
  retries=0;
  if(running)recheck=true;
  else void update();
}
function showOffline(){
  clearRetry();
  notify(hasSaved?"Offline · Showing saved courses.":"Connection needed · Courses will download automatically when you reconnect.");
}

window.addEventListener("learn-imported-course-catalog",e=>{importOwner=e.detail?.owner;imported=Array.isArray(e.detail?.courses)?e.detail.courses.filter(c=>/^drive-[a-f0-9]{32}$/.test(c.id)):[];render();});
window.dispatchEvent(new Event("learn-drive-courses-request"));
void refreshPrivate();
window.addEventListener("storage",e=>{if(e.key==="cpp-refresh-account-v1")void refreshPrivate();});
cachedCatalog().then(render).catch(()=>{}).finally(()=>void update());
window.addEventListener("online",reconnect);
window.addEventListener("offline",showOffline);
window.addEventListener("pageshow",e=>{if(e.persisted)foreground();});
window.addEventListener("som-catalog-resume",foreground);
document.addEventListener("visibilitychange",foreground);
