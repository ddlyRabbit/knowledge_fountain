// Local-only navigation. Never resolve a URL supplied by a deep link.
const node=(tag,text,cls)=>{
  const n=document.createElement(tag);
  if(text)n.textContent=text;
  if(cls)n.className=cls;
  return n;
};
const key=owner=>"learn-resume-v1:"+owner;
const read=owner=>{try{return JSON.parse(localStorage.getItem(key(owner)))}catch{return null}};
const web=typeof window!=="undefined" && !window.tabletOffline;
function link(c,hash,params={}){
  const publicWeb=web&&!c.id.startsWith("private-");
  const path=publicWeb?c.path:"/c++/index.html";
  const query=new URLSearchParams(publicWeb?params:{course:c.id,...params}).toString();
  return path+(query?"?"+query:"")+"#/"+hash;
}
const clean=s=>String(s??"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
export function records(courses,forMap=false){
  const rows=[];
  for(const c of courses){
    if(c.status!=="available"||!c.plan)continue;
    const add=(label,href,more="",heading="",kind="")=>{
      if(forMap)rows.push({course:c.id,label:clean(label),href,heading:clean(heading),detail:clean(more),kind});
      else rows.push({label,href,terms:clean([c.title,label,more].join(" ")).toLowerCase()});
    };
    add(c.title,link(c,""),forMap?(c.topics||[]).join(" · "):"",c.title,"course");
    for(const d of c.plan.days){
      const path="day/"+d.num;
      const title=c.title+" · "+d.label;
      add(title+" · "+clean(d.theme),link(c,path),"",d.theme,"day");
      for(const x of d.concepts||[])add(title+" · "+x.title,link(c,path,{item:x.id}),
        [x.readTitle,x.watchTitle,...(x.readOptions||[]).map(r=>r.title),...(x.watchSteps||[]).map(r=>r.title)].join(" "),x.title,"lesson");
      for(const r of d.refs||[])add(title+" · "+r.l,link(c,path,{item:"d"+d.n+"-depth-"+r.b+":"+r.k+":"+r.x}),r.b+" "+(r.t||""),r.t||r.l,"reading");
      for(const section of ["build","problems","done"]){
        const items=[d[section]].flat().filter(Boolean);
        items.forEach((v,i)=>add(title+" · "+clean(v).slice(0,120),link(c,path,{item:"d"+d.n+"-"+section+"-"+(d.slots?.[section]?.[i]??i)}),v,v,section));
      }
    }
    for(const [i,q] of (c.plan.bank?.rows||[]).entries())add(c.title+" · Quiz "+q[0]+" · "+clean(q[1]).slice(0,90),link(c,"bank",{question:i}),q.join(" "),q[1],"quiz");
  }
  return rows;
}
export function libraryTools(anchor,courses,owner){
  const prev=document.getElementById("study-tools");
  const panel=node("section",null,"study-tools");
  panel.id="study-tools";
  const saved=read(owner), c=courses.find(x=>x.id===saved?.course&&x.status==="available");
  const d=c?.plan?.days.find(x=>x.num===saved.day);
  if(d){
    const a=node("a",null,"study-resume");
    a.href=link(c,"day/"+d.num,{resume:"1"});
    a.append(node("small","Resume learning  →"),node("strong",saved.title),node("span",c.title+" · "+d.label));
    panel.append(a);
    if(saved.next && saved.next!==saved.id){
      const next=node("a","Next incomplete · "+saved.nextTitle,"study-next");
      next.href=link(c,"day/"+d.num,{item:saved.next});
      panel.append(next);
    }
  }
  const input=node("input");
  input.type="search";input.placeholder="Search courses, lessons, chapters and quizzes";
  input.setAttribute("aria-label","Search all courses");
  const results=node("div",null,"study-results");
  let index;
  input.oninput=()=>{
    results.replaceChildren();
    const q=input.value.trim().toLowerCase();
    if(!q)return;
    index??=records(courses);
    const terms=q.split(/\s+/);
    const found=index.filter(r=>terms.every(t=>r.terms.includes(t)));
    results.append(node("small",found.length+" matches"+(found.length>40?" · Showing first 40":"")));
    for(const r of found.slice(0,40)){
      const a=node("a",r.label);a.href=r.href;results.append(a);
    }
  };
  const search=node("div",null,"study-search");
  search.append(input);

  const available=courses.filter(c=>c.status==="available"&&c.plan);
  if(available.length){
    const launch=node("button","Concept Mind","mind-launch");
    launch.type="button";
    launch.setAttribute("aria-haspopup","dialog");
    launch.onclick=async()=>{
      launch.disabled=true;
      try{
        const {openMind}=await import("./concept-mind.mjs");
        if(launch.isConnected)openMind(available,owner,records);
      }catch{
        if(launch.isConnected)results.replaceChildren(node("small","Concept Mind is unavailable. Reconnect and try again."));
      }finally{launch.disabled=false}
    };
    search.append(launch);
  }
  panel.append(search,results);
  const mind=document.getElementById("concept-mind");
  try{mind?.refreshMap?.(available,owner)}
  catch{mind?.close()} // A map error must never block a catalog or account change.
  const old=prev?.querySelector("input"), focused=old===document.activeElement;
  input.value=old?.value||"";
  if(prev)prev.replaceWith(panel);else anchor.before(panel);
  if(focused)input.focus({preventScroll:true});
  input.oninput();
}

const query=new URLSearchParams(globalThis.location?.search);
let consumed=false;
export const study={
  remember(owner,course,day,step,href,next){
    const title=x=>clean(x.concept?.title||x.ref?.l||x.html||x.label).slice(0,120);
    const source=step.sourceButtons?.findIndex(s=>s.url===href);
    try{localStorage.setItem(key(owner),JSON.stringify({course,day:day.num,id:step.id,title:title(step),source,
      next:next?.id,nextTitle:next&&title(next)}))}catch{}
  },
  // The last task opened in this course, for the course's own "back to" link.
  saved(owner,course){
    const s=read(owner);
    return s?.course===course&&Number.isInteger(s.day)&&typeof s.id==="string"?s:null;
  },
  target(owner,course,day,steps){
    if(consumed)return;
    consumed=true;
    const resume=query.get("resume")==="1", saved=read(owner);
    if(resume&&(saved?.course!==course||saved.day!==day.num))return;
    const k=steps.findIndex(x=>x.id===(resume?saved.id:query.get("item")));
    if(k>=0)return {k,resume,href:resume?steps[k].sourceButtons?.[saved.source]?.url:null};
  },
  quiz(list){
    if(consumed||!query.has("question"))return;
    consumed=true;
    const row=list.children[Number(query.get("question"))];
    if(row)requestAnimationFrame(()=>{row.scrollIntoView({block:"center"});row.focus({preventScroll:true})});
  }
};

const shelfName=id=>"learn-articles-v1-"+id;
export async function article(course,concept,refresh=false){
  const url="https://learn.societyofmind.co"+course.path+"read/lessons/"+concept.slug+".html";
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(concept.slug)||concept.read!==url)throw Error("Invalid lesson");
  let cache;
  if(!course.privateOwner){
    try{
      cache=await caches.open(shelfName(course.id));
      if(!refresh){
        const hit=await cache.match(url);
        if(hit)return hit.text();
      }
    }catch{}
  }
  let html;
  if(web){
    const response=await fetch(url,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!response.ok||!/^text\/html\b/i.test(response.headers.get("content-type")||""))throw Error("Article unavailable");
    const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
    let bytes=0;
    html="";
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>1048576){void reader.cancel();throw Error("Article too large");}
      html+=decoder.decode(value,{stream:true});
    }
    html+=decoder.decode();
  }else ({html}=await window.Capacitor.Plugins.Tablet.fetchReadLesson({slug:concept.slug,coursePath:course.path}));
  if(!html||html.length>1048576)throw Error("Invalid lesson");
  if(refresh){
    if(!cache)throw Error("Local storage unavailable");
    await cache.put(url,new Response(html));
  }
  return html;
}
study.article=article;
study.downloads=function(parent,course,days,documentFor,book,info,size,discard){
  const box=node("details",null,"study-downloads");
  const select=node("select");
  select.setAttribute("aria-label","Download scope");
  const scopes=[["Entire course",days]];
  const weeks=new Set(days.map(d=>d.week));
  for(const week of weeks)if(week!=null)scopes.push(["Week "+(week+1),days.filter(d=>d.week===week)]);
  for(const day of days)scopes.push([day.label,[day]]);
  scopes.forEach(([name],i)=>select.add(new Option(name,String(i))));
  const status=node("p"), detail=node("p"), save=node("button","Download","btn"), remove=node("button","Remove downloads","btn");
  const cancel=node("button","Stop","btn");
  status.setAttribute("role","status");cancel.hidden=true;
  box.append(node("summary","Course downloads"),select,detail,save,remove,cancel,status);
  parent.append(box);
  let stopping=false,run=0;
  function resources(){
    const items=new Map();
    for(const day of scopes[select.selectedIndex][1]){
      for(const x of day.concepts||[]){
        if(x.slug&&!course.privateOwner)items.set(x.read,{lesson:x});
        for(const href of [x.read,...(x.readOptions||[]).map(o=>o.url)]){
          const pdf=documentFor(href);
          if(pdf)items.set(pdf.id,{id:pdf.id});
        }
      }
      for(const ref of day.refs||[])items.set(ref.b,{id:ref.b});
    }
    return [...items.values()];
  }
  async function describe(){
    if(!box.open||select.disabled)return;
    const token=++run, items=resources();
    const pdfs=items.filter(x=>x.id);
    const bytes=pdfs.reduce((total,x)=>total+(size(x.id)||0),0);
    detail.textContent=(items.length-pdfs.length)+" hosted articles · "+pdfs.length+" PDFs"+
      (bytes?" · "+(bytes/1048576).toFixed(1)+" MB of known PDFs":"")+
      (course.privateOwner?". Private content needs an online access check.":". External sites and videos need internet.");
    save.disabled=remove.disabled=!items.length;
    let saved=0,total=0;
    for(const x of items){
      if(token!==run)return;
      try{
        const stored=x.id?await info(x.id):await (await caches.open(shelfName(course.id))).match(x.lesson.read);
        if(stored){saved++;total+=x.id?stored.size:(await stored.blob()).size;}
      }catch{}
    }
    if(token===run)detail.textContent+=" Saved on device: "+saved+"/"+items.length+" · "+(total/1048576).toFixed(1)+" MB.";
  }
  async function execute(clear){
    if(clear&&!confirm("Remove cached articles and synced PDFs for this selection? Shared chapters use the same book. Local edits and cloud copies are kept."))return;
    ++run;
    const items=resources();
    select.disabled=save.disabled=remove.disabled=true;cancel.hidden=false;
    stopping=false;
    let done=0,failed=0;
    try{
      for(const x of items){
        if(stopping||!box.isConnected)break;
        const update=msg=>status.textContent=(done+failed+1)+" of "+items.length+" · "+msg;
        update(clear?"Removing…":"Saving…");
        try{
          if(clear&&x.id){
            const entry=await info(x.id);
            if(entry){
              if(entry.state!=="clean"||entry.inkJournal||entry.syncing)throw Error("Protected");
              await (discard?discard(entry):window.tabletOffline.discard(entry));
            }
          }else if(clear)await (await caches.open(shelfName(course.id))).delete(x.lesson.read);
          else if(x.id){
            const result=await book(x.id,false,true,update);
            if(!result.native&&!result.blob)throw Error("No PDF");
          }else await article(course,x.lesson,true);
          done++;
        }catch{failed++;}
      }
      status.textContent=(stopping?"Stopped · ":"")+done+(clear?" removed":" saved")+(failed?" · "+failed+" unavailable or protected":"");
    }finally{
      select.disabled=save.disabled=remove.disabled=false;cancel.hidden=true;
      void describe();
    }
  }
  box.ontoggle=describe;
  select.onchange=()=>{status.textContent="";void describe()};
  save.onclick=()=>execute(false);remove.onclick=()=>execute(true);
  cancel.onclick=()=>{stopping=true;status.textContent="Stopping after this item…"};
};
