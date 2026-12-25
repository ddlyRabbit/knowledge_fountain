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
  const publicWeb=web&&!/^(?:private|drive)-/.test(c.id);
  const path=publicWeb?c.path:(web&&c.id.startsWith("drive-")?"/c++/":"/c++/index.html");
  const query=new URLSearchParams(publicWeb?params:{course:c.id,...params}).toString();
  return path+(query?"?"+query:"")+"#/"+hash;
}
const defaultRole=kind=>({Reading:"i",Video:"i",Book:"d"})[kind]||"p";
const clean=s=>String(s??"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
function itemLabel(course, day, section, value){
  if(!/^(private-)?multi-robot-planning$/.test(course.id) || section!=="build")return clean(value);
  return /^<p>([^<>]{1,80})<\/p>(?=<p>)/.exec(value)?.[1] || day.theme;
}
// One destination for each resource. Indices mirror the deduplicated buttons
// built by the day viewer. Never put a resource URL into a navigation query.
function materials(courses){
  const rows=[];
  for(const c of courses){
    if(c.status!=="available"||!c.plan)continue;
    const start=rows.length;
    // A reviewed course map (cm2 tags) replaces keyword guessing for the course.
    const mapped=c.plan.days.some(day=>(day.topics||[]).some(t=>t.startsWith("cm2|")));
    for(const day of c.plan.days){
      const first=new Map(),all=new Map();
      const add=(kind,item,title,heading,detail="",source)=>{
        const params={item,mind:1};
        if(source!==undefined)params.source=source;
        rows.push({kind,course:c.id,day:day.num,dayLabel:day.label,item,
          title:clean(title),heading:clean(heading),detail:clean(detail),
          href:link(c,"day/"+day.num,params)});
        if(!first.has(item))first.set(item,rows.at(-1));
        if(!all.has(item))all.set(item,[]);
        all.get(item).push(rows.at(-1));
      };
      for(const x of day.concepts){
        const read=new Map();
        if(x.read)read.set(x.read,x.readTitle);
        for(const r of x.readOptions||[])if(!read.has(r.url))read.set(r.url,r.title);
        const watch=x.watchSteps?.length?x.watchSteps:x.watch?[{title:x.watchTitle}]:[];
        let source=0;
        for(const title of read.values()){
          add("Reading",x.id,title||x.title,x.title,title,source++);
        }
        for(const part of watch)add("Video",x.id,part.title||x.title,x.title,part.title,source++);
      }
      for(const r of day.refs||[]){
        const book=c.plan.booklist.find(b=>b.id===r.b);
        add("Book","d"+day.n+"-depth-"+r.b+":"+r.k+":"+r.x,
          [book?.title,r.l,r.t].filter(Boolean).join(" · "),r.t,r.l);
      }
      for(const section of ["build","problems"]){
        const items=[day[section]].flat();
        items.forEach((value,i)=>{
          if(!value)return;
          const title=itemLabel(c,day,section,value).split(" · MIT notebook")[0];
          add(section==="build"?"Project":/colab\.research/.test(value)?"Notebook":"Exercise",
            "d"+day.n+"-"+section+"-"+(day.slots?.[section]?.[i]??i),title.slice(0,130),title);
        });
      }
      // Published section keywords are attached to the exact reading, never
      // distributed to every resource on the same day.
      for(const tag of day.topics||[]){
        if(tag.startsWith("cm2|")){
          const [,item,...entries]=tag.split("|");
          const concepts=entries.map(entry=>{
            const [id,role]=entry.split(":");
            return [id,/^[iudp]$/.test(role)?role:undefined];
          });
          for(const resource of all.get(item)||[])
            resource.concepts=concepts.map(([id,role])=>[id,role||defaultRole(resource.kind)]);
          continue;
        }
        if(mapped||!tag.startsWith("cm1|"))continue;
        const [,item,...words]=tag.split("|");
        const resource=first.get(item);
        if(resource)resource.detail+=" | "+words.join(" | ");
      }
      // Day-level academic terms are useful even on plans whose lesson titles
      // are only lecture numbers. Avoid duplicating terms found in actual items.
      if(first.size){
        const topics=(day.topics||[]).filter(t=>!/^cm[12]\|/.test(t));
        if(day.theme||topics.length)add("Day","",day.theme||day.label,day.theme,topics.join(" | "));
      }
    }
    if(mapped)for(const row of rows.slice(start))row.mapped=true;

  }
  return rows;
}
export function records(courses,forMap=false){
  if(forMap)return materials(courses);
  const rows=[];
  for(const c of courses){
    if(c.status!=="available"||!c.plan)continue;
    const add=(label,href,more="")=>{
      rows.push({label,href,terms:clean([c.title,label,more].join(" ")).toLowerCase()});
    };
    add(c.title,link(c,""));
    for(const d of c.plan.days){
      const path="day/"+d.num;
      const title=c.title+" · "+d.label;
      add(title+" · "+clean(d.theme),link(c,path));
      add(title+" · Daily Quiz · "+clean(d.theme),link(c,path+"/quiz"));
      for(const x of d.concepts||[])add(title+" · "+x.title,link(c,path,{item:x.id}),
        [x.readTitle,x.watchTitle,...(x.readOptions||[]).map(r=>r.title),...(x.watchSteps||[]).map(r=>r.title)].join(" "));
      for(const r of d.refs||[])add(title+" · "+r.l,link(c,path,{item:"d"+d.n+"-depth-"+r.b+":"+r.k+":"+r.x}),r.b+" "+(r.t||""));
      for(const section of ["build","problems"]){
        const items=[d[section]].flat().filter(Boolean);
        items.forEach((v,i)=>add(title+" · "+itemLabel(c,d,section,v).slice(0,120),link(c,path,{item:"d"+d.n+"-"+section+"-"+(d.slots?.[section]?.[i]??i)}),v));
      }
    }

  }
  return rows;
}
// A catalog refresh replaces the panel; preserve a user's pending Open click
// across same-owner rerenders but never across an account change or removal.
let pendingMapOpen=null, activeLibrary=null;
async function requestMapOpen(context){
  if(activeLibrary!==context||!context.panel.isConnected||pendingMapOpen?.owner===context.owner)return;
  const request={owner:context.owner};pendingMapOpen=request;context.launch.disabled=true;
  try{
    const {openMind}=await import("./concept-mind.mjs");
    const latest=activeLibrary;
    if(pendingMapOpen===request&&latest?.owner===request.owner&&latest.panel.isConnected&&latest.available.length)openMind(latest.available,latest.owner,records);
  }catch{
    const latest=activeLibrary;
    if(pendingMapOpen===request&&latest?.owner===request.owner&&latest.panel.isConnected)latest.results.replaceChildren(node("small","Concept Mind is unavailable. Reconnect and try again."));
  }finally{
    if(pendingMapOpen===request){pendingMapOpen=null;if(activeLibrary?.owner===request.owner&&activeLibrary.launch)activeLibrary.launch.disabled=false;}
  }
}
export function libraryTools(anchor,courses,owner){
  const prev=document.getElementById("study-tools");
  if(globalThis.window?.learnReleasePolicy?.required===true){prev?.remove();return;}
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
  const count=node("small",null,"study-count");
  count.setAttribute("role","status");
  count.setAttribute("aria-atomic","true");
  let index;
  input.oninput=()=>{
    results.replaceChildren();
    const q=input.value.trim().toLowerCase();
    if(!q){count.textContent="";return;}
    index??=records(courses);
    const terms=q.split(/\s+/);
    const found=index.filter(r=>terms.every(t=>r.terms.includes(t)));
    count.textContent=found.length+(found.length===1?" match":" matches")+(found.length>40?" · Showing first 40":"");
    for(const r of found.slice(0,40)){
      const a=node("a",r.label);a.href=r.href;results.append(a);
    }
  };
  const search=node("div",null,"study-search");
  search.append(input);

  const available=courses.filter(c=>c.status==="available"&&c.plan);
  if(pendingMapOpen&&(pendingMapOpen.owner!==owner||!available.length))pendingMapOpen=null;
  const context={panel,owner,available,results,launch:null};activeLibrary=context;
  if(available.length){
    const launch=node("button","Concept Mind","mind-launch");context.launch=launch;
    launch.type="button";
    launch.setAttribute("aria-haspopup","dialog");
    launch.disabled=pendingMapOpen?.owner===owner;
    launch.onclick=()=>requestMapOpen(context);
    search.append(launch);
  }
  panel.append(search,count,results);
  const mind=document.getElementById("concept-mind");
  try{mind?.refreshMap?.(available,owner)}
  catch{mind?.close()} // A map error must never block a catalog or account change.
  if(!mind&&available.length&&history.state?.conceptMap===owner){
    queueMicrotask(()=>{if(panel.isConnected)panel.querySelector(".mind-launch")?.click()});
  }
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
    const title=x=>clean(x.concept?.title||x.guide?.title||x.ref?.l||x.brief?.title||x.html||x.label).slice(0,120);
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
    const item=resume?saved.id:query.get("item");
    const k=steps.findIndex(x=>x.id===item || (x.guide && (x.guide.id===item || item==="d"+day.n+"-build-0")));
    if(k>=0){
      const source=resume?saved.source:query.get("source");
      const href=/^\d+$/.test(source)?steps[k].sourceButtons?.[Number(source)]?.url:
        steps[k].guide?.id===item?steps[k].guide.read:null;
      const pos=(key,minimum,maximum)=>{const raw=query.get(key);if(resume||!/^\d{1,8}$/.test(raw||""))return null;const n=Number(raw);return Number.isSafeInteger(n)&&n>=minimum&&n<=maximum?n:null;};
      return {k,resume,href,mind:query.get("mind")==="1",notePosition:{page:pos("notePage",1,100000),time:pos("noteTime",0,3599999)}};
    }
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
study.downloads=function(parent,course,days,documentFor,book,info,size,discard,quizDownload,quizRemove,quizCached){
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
  const quizStatus=node("small",null,"muted");
  quizStatus.setAttribute("role","status");quizStatus.hidden=true;
  box.append(node("summary","Course downloads"),select,detail,save,remove,cancel,status,quizStatus);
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
    const articles=items.length-pdfs.length;
    detail.textContent=articles+(articles===1?" hosted article":" hosted articles")+" · "+pdfs.length+(pdfs.length===1?" PDF":" PDFs")+
      (bytes?" · "+(bytes/1048576).toFixed(1)+" MB of known PDFs":"")+
      (course.privateOwner?". Private content needs an online access check.":". External sites and videos need internet.");
    save.disabled=!items.length&&!quizDownload;
    remove.disabled=!items.length&&!(select.selectedIndex===0&&quizRemove);
    let saved=0,total=0;
    for(const x of items){
      if(token!==run)return;
      try{
        const stored=x.id?await info(x.id):await (await caches.open(shelfName(course.id))).match(x.lesson.read);
        if(stored){saved++;total+=x.id?stored.size:(await stored.blob()).size;}
      }catch{}
    }
    if(token===run)detail.textContent+=" Saved on device: "+saved+"/"+items.length+" · "+(total/1048576).toFixed(1)+" MB.";
    if(quizCached){
      const cached=await Promise.resolve().then(quizCached).catch(()=>false);
      if(token===run){
        quizStatus.hidden=false;
        quizStatus.textContent=cached?"Quiz pack saved on device.":"Quiz pack is not saved on this device.";
        if(select.selectedIndex!==0)quizStatus.textContent+=" Quiz packs are course-wide and are removed only with Entire course.";
        remove.disabled=!items.length&&!(select.selectedIndex===0&&quizRemove&&cached);
      }
    }
  }
  async function execute(clear){
    const all=select.selectedIndex===0;
    if(clear&&!confirm("Remove cached articles and synced PDFs for this selection? Shared chapters use the same book. Local edits and cloud copies are kept."+
      (all&&quizRemove?" This also removes the downloaded quiz pack; quiz drafts and results are kept.":" Quiz packs are course-wide and are kept.")))return;
    ++run;
    const items=resources();
    select.disabled=save.disabled=remove.disabled=true;cancel.hidden=false;
    stopping=false;
    let done=0,failed=0;
    // Course question packs are separate from article/PDF inventory and
    // downloads. They can be saved in parallel with the selected materials.
    let quiz=null;
    if(!clear&&quizDownload){
      quizStatus.hidden=false;quizStatus.textContent="Saving the course's quiz pack…";
      quiz=Promise.resolve().then(quizDownload).catch(()=>false);
    }else if(clear&&all&&quizRemove){
      quizStatus.hidden=false;quizStatus.textContent="Removing the downloaded quiz pack…";
      quiz=Promise.resolve().then(quizRemove).catch(()=>false);
    }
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
      if(quiz){
        const ok=await quiz;
        quizStatus.textContent=clear?(ok?"Quiz pack is not saved on this device.":"Quiz pack could not be removed."):
          (ok?"Quiz pack saved on device.":"Quiz pack unavailable for offline use. Retry when connected.");
      }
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
