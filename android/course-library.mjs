import {cachedCatalog,refreshCatalog} from "/course-cache.mjs";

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
let hasSaved=false;
function render(snapshot){
  if(!snapshot)return;
  const courses=document.querySelector(".courses");
  if(!courses)return;
  const profile=owner();
  const cards=snapshot.courses.map(c=>{
    const enabled=c.status==="available";
    const a=item(enabled?"a":"div","course"+(enabled?"":" is-soon")+(c.theme==="py"?" t-py":""));
    let continued=false;
    if(enabled){
      const key=c.id==="cpp"?"cpp-refresh-progress-v1":"som-course-v1:"+c.id+":progress";
      a.href="/c++/index.html"+(c.id==="cpp"?"":"?course="+encodeURIComponent(c.id));
      a.dataset.key=key;
      try{continued=Object.values(JSON.parse(localStorage.getItem(key+":"+profile)||"{}").checks||{}).some(Boolean);}catch(_){}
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
  hasSaved=true;
  button.textContent="Check for course updates";
}
const tools=item("div","catalog-refresh");
const button=item("button","catalog-refresh-button","Retry");
button.type="button";
const status=item("span","catalog-update-status");
status.setAttribute("role","status");
tools.append(button,status);
document.querySelector(".courses")?.before(tools);

async function update(manual=false){
  if(button.disabled)return;
  button.disabled=true;
  status.textContent=hasSaved?"Checking for course updates…":"Downloading courses…";
  try{
    render(await refreshCatalog());
    status.textContent=manual?"Courses are up to date.":"";
  }catch(_){
    if(!hasSaved)try{render(await cachedCatalog());}catch(_){}
    status.textContent=!hasSaved?"Connection needed · Connect to the internet and tap Retry to download courses.":navigator.onLine===false?"Offline · Showing saved courses.":"Couldn't check for changes · Showing saved courses.";
  }finally{button.disabled=false;}
}
button.addEventListener("click",()=>update(true));
cachedCatalog().then(render).catch(()=>{}).finally(()=>update());
window.addEventListener("online",()=>update());
window.addEventListener("pageshow",e=>{if(e.persisted)update();});
