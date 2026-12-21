import {buildGraph, normalize, pathTo} from "./concept-graph.mjs";

function element(tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  return el;
}
function button(text,action,cls){
  const b=element("button",cls,text);
  b.type="button";
  b.onclick=action;
  return b;
}
function options(control,entries){
  const previous=control.value;
  control.replaceChildren(...entries.map(([id,name])=>new Option(name,id)));
  if(entries.some(([id])=>id===previous))control.value=previous;
}
function sourceLink(source){
  const a=element("a","cm-source");
  a.href=source.href;
  a.append(element("strong","",source.label),element("small","",source.kind+" · "+source.term+" ↗"));
  return a;
}
function count(n,noun){return n+" "+noun+(n===1?"":"s")}

// Draw from measured button positions, including after rotation or text wrapping.
function connect(map){
  const svg=map.querySelector("svg"), center=map.querySelector(".cm-center");

  const origin=svg.getBoundingClientRect();
  svg.replaceChildren();
  function join(start,target,inferred=false){
    const box=start.getBoundingClientRect();
    const rect=target.getBoundingClientRect(), left=rect.left<box.left;
    const x=(left?box.left:box.right)-origin.left,y=box.top+box.height/2-origin.top;
    const u=(left?rect.right:rect.left)-origin.left,v=rect.top+rect.height/2-origin.top;
    const line=document.createElementNS("http://www.w3.org/2000/svg","path");
    line.setAttribute("d",`M${x},${y} C${(x+u)/2},${y} ${(x+u)/2},${v} ${u},${v}`);
    if(inferred)line.setAttribute("stroke-dasharray","4 4");
    svg.append(line);
  }
  if(center){
    for(const target of map.querySelectorAll(".cm-branch"))join(center,target,target.classList.contains("cm-inferred"));
  }else{
    for(const from of map.querySelectorAll("[data-course]")){
      for(const to of map.querySelectorAll("[data-field]")){
        if(to.courseIds.has(from.dataset.course))join(from,to);
      }
    }
  }
}

export function openMind(initial,owner,records){
  if(document.getElementById("concept-mind"))return;
  const dialog=element("dialog");
  dialog.id="concept-mind";
  dialog.setAttribute("aria-labelledby","cm-title");
  // This template contains no course data. Course and learner text is always textContent.
  dialog.innerHTML=`
    <div class="cm-head">
      <div><h2 id="cm-title">Concept Mind</h2><small id="cm-count"></small></div>
      <button type="button" class="cm-close" aria-label="Close Concept Mind">✕</button>
    </div>
    <div class="cm-actions">
      <input type="search" placeholder="Find a concept" aria-label="Find a concept">
      <select aria-label="Filter by course"></select>
      <select aria-label="Compare with" hidden></select>
      <div class="cm-modes" role="group" aria-label="View"></div>
    </div>
    <div class="cm-body">
      <div class="cm-index" aria-label="Concepts"></div>
      <select class="cm-mobile" aria-label="Choose a concept"></select>
      <div class="cm-detail" tabindex="-1"></div>
    </div>`;
  const find=s=>dialog.querySelector(s);
  const search=find("input"), [course,compare]=dialog.querySelectorAll("select");
  const list=find(".cm-index"), detail=find(".cm-detail"), mobile=find(".cm-mobile");
  let courses,graph,active,mode="Map",overview=true,matches=[],history=[];
  const observer=new ResizeObserver(()=>{
    const map=find(".cm-map");
    if(map)connect(map);
  });
  function dispose(){
    observer.disconnect();
    dialog.remove();
    dialog.refreshMap=null;
  }
  find(".cm-close").onclick=()=>dialog.close();
  dialog.onclose=()=>{
    dispose();
    document.querySelector(".mind-launch")?.focus({preventScroll:true});
  };
  dialog.refreshMap=(updated,identity)=>{
    if(owner!==identity||!updated.length){dialog.close();dispose();return}
    if(courses?.length===updated.length&&courses.every((c,i)=>c===updated[i]))return;
    courses=updated;
    graph=buildGraph(records(courses,true));
    history=[];
    const items=courses.map(c=>[c.id,c.title]);
    options(course,[["","All courses"],...items]);
    options(compare,[["","Any other course"],...items]);
    find("#cm-count").textContent=count(courses.length,"course")+" · "+count(graph.size,"concept");
    filter();
  };
  function switchMode(next,showOverview=false){
    overview=showOverview;
    mode=next;
    for(const b of find(".cm-modes").children)b.setAttribute("aria-pressed",b.textContent===mode);
    compare.hidden=mode!=="Connections";
    filter();
  }
  for(const name of ["Map","Connections","Study path"]){
    find(".cm-modes").append(button(name,()=>switchMode(name)));
  }
  function filter(){
    if(compare.value===course.value)compare.value="";
    for(const o of compare.options)o.disabled=!!course.value&&o.value===course.value;
    const query=normalize(search.value);
    matches=[...graph.values()].filter(n=>
      (!course.value||n.courses.has(course.value))&&
      (mode!=="Connections"||(n.courses.size>1&&(!compare.value||n.courses.has(compare.value))))&&
      (!query||[...n.aliases,n.field].some(s=>normalize(s).includes(query)))
    ).sort((a,b)=>Number(normalize(b.name)===query)-Number(normalize(a.name)===query)||
      b.courses.size-a.courses.size||a.name.localeCompare(b.name,"en"));
    if(!matches.some(n=>n.id===active))active=matches[0]?.id;
    list.replaceChildren(element("small","cm-label",count(matches.length,"result")));
    for(const n of matches){
      const b=button(n.name,()=>select(n.id));
      b.dataset.id=n.id;
      if(n.courses.size>1){
        const badge=element("span","",String(n.courses.size));
        badge.title=count(n.courses.size,"course");
        b.append(badge);
      }
      list.append(b);
    }
    options(mobile,matches.map(n=>[n.id,n.name]));
    const prompt=new Option(matches.length?"Choose a concept…":"No results","");
    prompt.disabled=true;
    mobile.prepend(prompt);
    mobile.disabled=!matches.length;
    draw();
  }
  function select(id,remember=true){
    if(remember&&!overview&&active&&active!==id)history.push(active);
    overview=false;
    active=id;
    if(!matches.some(n=>n.id===id)){
      search.value=course.value=compare.value="";
      switchMode("Map");
    }else draw();
    const current=list.querySelector('[aria-current="true"]');
    current?.scrollIntoView({block:"nearest"});
  }
  function universe(){
    const indexed=[...graph.values()].filter(n=>n.sources.length);
    const common=indexed.filter(n=>n.courses.size>1);
    detail.append(element("h3","","Your library"));
    const map=element("div","cm-map cm-universe");
    map.innerHTML='<svg aria-hidden="true"></svg>';
    const left=element("div","cm-stack"),right=element("div","cm-stack");
    function branch(name,size,action){
      const b=button("",action,"cm-branch");
      b.append(element("strong","",name),element("small","",count(size,"concept")));
      return b;
    }
    for(const c of courses){
      const size=indexed.filter(n=>n.courses.has(c.id)).length;
      const b=branch(c.title,size,()=>{
        course.value=c.id;
        active=null;
        overview=false;
        filter();
      });
      b.dataset.course=c.id;
      left.append(b);
    }
    for(const field of new Set(indexed.map(n=>n.field))){
      const items=indexed.filter(n=>n.field===field);
      const b=branch(field,items.length,()=>{
        search.value=field;
        active=null;
        overview=false;
        filter();
      });
      b.dataset.field=field;
      b.courseIds=new Set(items.flatMap(n=>[...n.courses]));
      right.append(b);
    }
    map.append(left,right);
    detail.append(element("p","","Choose a course or subject to explore its concepts."),map);
    observer.observe(map);
    if(common.length){
      detail.append(element("h4","","Shared across courses"));
      const links=element("div","cm-common");
      for(const n of matches.filter(x=>x.courses.size>1).slice(0,6)){
        links.append(button(n.name,()=>select(n.id)));
      }
      links.append(button("Compare courses →",()=>switchMode("Connections")));
      detail.append(links);
    }
  }
  function sources(n){
    const area=element("div","cm-sources");
    for(const c of courses){
      const items=n.sources.filter(r=>r.course===c.id);
      if(!items.length)continue;
      const group=element("details");
      group.open=true;
      group.append(element("summary","",c.title+" · "+items.length));
      for(const source of items)group.append(sourceLink(source));
      area.append(group);
    }
    if(!n.sources.length)area.append(element("p","","Foundation from the registry. No direct match in these course plans."));
    return area;
  }
  function diagram(n){
    const map=element("div","cm-map");
    map.innerHTML='<svg aria-hidden="true"></svg>';
    const left=element("div","cm-stack"),right=element("div","cm-stack");
    const center=element("div","cm-center");
    center.append(element("small","",n.field),element("strong","",n.name));
    const branch=(side,name,action,type,inferred=false)=>{
      const b=button("",action,"cm-branch"+(inferred?" cm-inferred":""));
      b.append(element("small","",type),element("strong","",name));
      side.append(b);
    };
    for(const id of n.before)branch(left,graph.get(id).name,()=>select(id),"Foundation");
    for(const id of n.after)branch(right,graph.get(id).name,()=>select(id),"Builds on this");
    const related=[...n.related].filter(([id])=>!n.before.includes(id)&&!n.after.includes(id))
      .sort((a,b)=>b[1].length-a[1].length);
    for(const [id] of related.slice(0,Math.max(0,5-left.childElementCount-right.childElementCount))){
      branch(left.childElementCount<=right.childElementCount?left:right,graph.get(id).name,()=>select(id),"Co-occurs",true);
    }
    if(!left.childElementCount&&!right.childElementCount){
      for(const c of courses.filter(c=>n.courses.has(c.id))){
        branch(left.childElementCount<=right.childElementCount?left:right,c.title,()=>{course.value=c.id;filter()},"Course");
      }
    }
    map.append(left,center,right);
    detail.append(map);
    observer.observe(map);
    const info=element("details","cm-evidence");
    info.append(element("summary","","Why these connections?"));
    info.append(element("p","","Solid links show registry foundations or course matches. Dashed links connect terms found together in a single course entry. They do not imply prerequisites."));
    for(const [id,rows] of related){
      const item=element("div");
      item.append(button(graph.get(id).name,()=>select(id)),sourceLink(rows[0]));
      info.append(item);
    }
    detail.append(info);
  }
  function draw(){
    observer.disconnect();
    for(const b of list.querySelectorAll("button"))b.setAttribute("aria-current",!overview&&b.dataset.id===active);
    mobile.value=overview?"":active||"";
    detail.replaceChildren();
    detail.scrollTop=0;
    if(overview){
      universe();
      return;
    }
    const home=button("All courses & subjects",()=>{
      search.value=course.value=compare.value="";
      history=[];
      switchMode("Map",true);
    });
    if(!active){
      detail.append(home);
      detail.append(element("p","",mode==="Connections"?"No shared concepts for this selection. Try another course or clear the search.":"No concepts match. Try another course or search term."));
      return;
    }
    const n=graph.get(active), top=element("div","cm-top");
    if(history.length)top.append(button("← Back",()=>select(history.pop(),false)));
    top.append(home);
    top.append(element("span","",n.field==="Course topics"?"From a course heading":"Registry · "+n.field));
    detail.append(top);
    if(mode==="Map")diagram(n);
    else detail.append(element("h3","",n.name));
    if(mode==="Study path"){
      const path=pathTo(graph,n.id);
      detail.append(element("p","",path.length===1?"No registered prerequisites.":"Explore the foundations in order, then return to your goal."));
      const steps=element("ol","cm-path");
      for(const step of path){
        const li=element("li");
        li.append(button(step.name,()=>select(step.id)));
        const first=step.sources.find(r=>r.kind==="lesson")||step.sources[0];
        li.append(first?sourceLink(first):element("small","","No matching material in your library"));
        steps.append(li);
      }
      detail.append(steps);
    }
    for(const [id,row] of n.suggestions){
      detail.append(element("h4","","Possible prerequisite · inferred"),button(graph.get(id).name,()=>select(id)),sourceLink(row));
    }
    detail.append(element("h4","",mode==="Connections"?"Shared across "+count(n.courses.size,"course"):"In your courses"),sources(n));
  }
  search.oninput=course.onchange=compare.onchange=()=>{
    overview=false;
    history=[];
    filter();
  };
  mobile.onchange=()=>{if(mobile.value)select(mobile.value)};
  dialog.refreshMap(initial,owner);
  find(".cm-modes button").setAttribute("aria-pressed","true");
  document.body.append(dialog);
  dialog.showModal();
}
