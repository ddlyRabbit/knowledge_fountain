import {cachedCatalog,refreshCatalog} from "/course-cache.mjs";
import {nativePrivateAccount,privateCatalog,storedAccount} from "/private-course-client.mjs";

function item(tag,className,text){
  const e=document.createElement(tag);
  if(className)e.className=className;
  if(text!==undefined)e.textContent=text;
  return e;
}
function localProgress(key,profile){
  try{return localStorage.getItem(key+":"+profile);}
  catch(_){return null;}
}
let hasSaved=false;
let renderedCards, publicSnapshot, privateCards=[], privateIdentity=null, privateRequest=null;
function render(snapshot){
  if(snapshot)publicSnapshot=snapshot;
  snapshot=publicSnapshot;
  const account=nativePrivateAccount();
  const admitted=account && account.id===privateIdentity?.id && account.token===privateIdentity?.token;
  const merged=[...(snapshot?.courses||[]), ...(admitted?privateCards:[])];
  if(!snapshot)return;
  const courses=document.querySelector(".courses");
  if(!courses)return;
  const profile=account?.id||"guest";
  // Validation and caching can refresh the lesson plan without changing the cards.
  // Don't replace identical links under an in-flight press when a refresh settles.
  const key=JSON.stringify([profile,merged.map(({plan,...card})=>[
    card,card.progressKey&&localProgress(card.progressKey,profile)
  ])]);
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
    if(enabled)cta.append(item("span","prog",continued?"View course progress":""));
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
const accountStatus=item("p","catalog-update-status");
accountStatus.setAttribute("role","status");
status.after(accountStatus);
const accountLink=document.querySelector("#acct");
const loginHref="https://api.societyofmind.co/login?return="+encodeURIComponent(location.origin+"/");
let privateRetry;
function resetPrivate(){
  privateCards=[];privateIdentity=null;render();
}
function promptLogin(expired){
  // Use tablet.js's normal GitHub handoff. Never import a browser cookie or
  // erase the local profile and pending study data to recover a stale session.
  if(!expired&&accountLink.href===loginHref&&accountLink.textContent==="Sign in")return;
  accountLink.href=loginHref;
  accountLink.classList.remove("in");
  accountLink.removeAttribute("title");
  accountLink.textContent=expired?"Sign in again":"Sign in";
  accountStatus.textContent=expired?"Sign in again on this device to see all your courses.":"";
}
async function refreshPrivate(attempt=0) {
  clearTimeout(privateRetry);
  privateRequest?.abort();
  const account=nativePrivateAccount();
  if(!account||account.id!==privateIdentity?.id||account.token!==privateIdentity?.token)resetPrivate();
  if(!account){
    const saved=storedAccount();
    promptLogin(!!(saved?.cookie||saved?.token));
    return;
  }
  const name=storedAccount()?.user?.login||"Account";
  if(!accountLink.classList.contains("in")||accountLink.textContent!==name){
    accountLink.href="/c++/index.html#/settings";
    accountLink.classList.add("in");
    accountLink.textContent=name;
    accountStatus.textContent="";
  }
  if(navigator.onLine===false){resetPrivate();return;}
  const request=privateRequest=new AbortController();
  function current(){
    const active=nativePrivateAccount();
    return !request.signal.aborted&&active?.id===account.id&&active.token===account.token;
  }
  try{
    const cards=await privateCatalog(account,{signal:request.signal});
    if(!current())return;
    accountStatus.textContent="";
    privateIdentity=account;privateCards=cards;render();
  }catch(error){
    if(!current())return;
    resetPrivate();
    if(error?.status===401){promptLogin(true);return;}
    const retry=attempt<retryDelays.length;
    accountStatus.textContent=retry?"Couldn't check your courses. Trying again…":"Couldn't check your courses. Reopen Courses to try again.";
    if(retry)privateRetry=setTimeout(()=>{
      if(current()&&document.visibilityState!=="hidden")void refreshPrivate(attempt+1);
    },retryDelays[attempt]);
  }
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
  clearTimeout(privateRetry);
  privateRequest?.abort();
  resetPrivate();
  accountStatus.textContent="";
  clearRetry();
  notify(hasSaved?"Offline · Showing saved courses.":"Connection needed · Courses will download automatically when you reconnect.");
}

void refreshPrivate();
window.addEventListener("storage",e=>{if(e.key===null||e.key==="cpp-refresh-account-v1")void refreshPrivate();});
cachedCatalog().then(render).catch(()=>{}).finally(()=>void update());
window.addEventListener("online",reconnect);
window.addEventListener("offline",showOffline);
window.addEventListener("pageshow",e=>{if(e.persisted)foreground();});
window.addEventListener("som-catalog-resume",foreground);
document.addEventListener("visibilitychange",foreground);
