import cytoscape from "/c++/vendor/cytoscape-3.33.1.mjs";
import {buildGraph,connections,normalize,prerequisites,ROLES} from "./concept-graph.mjs";
import {colors,discipline,layout} from "./concept-layout.mjs";
import {conceptDestinations,openNotebookDialog} from "/c++/study-mode.mjs";

function el(tag,cls,text){
  const result=document.createElement(tag);
  if(cls)result.className=cls;
  if(text!=null)result.textContent=text;
  return result;
}
function button(name,action,cls){
  const b=el("button",cls,name);
  b.type="button";
  b.onclick=action;
  return b;
}
// State kept on the library history entry contains no private course text.
function key(text){
  let h=2166136261;
  for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}
function read(key){
  try{return JSON.parse(localStorage.getItem(key))}catch{return null}
}
function count(n,word){return n+" "+word+(n===1?"":"s")}

export function openMind(initial,owner,records){
  if(document.getElementById("concept-mind"))return;
  const dialog=el("dialog");
  dialog.id="concept-mind";
  dialog.setAttribute("aria-labelledby","cm-title");
  dialog.innerHTML=`
    <div class="cm-head">
      <h2 id="cm-title">Concept Mind</h2>
      <button class="cm-toggle" aria-controls="cm-filters" type="button">Courses</button>
      <div class="cm-search">
        <input type="search" autocomplete="off" placeholder="Find a concept" aria-label="Find a concept">
        <div class="cm-results" hidden></div>
      </div>
      <button class="cm-close" aria-label="Close Concept Mind" type="button">✕</button>
    </div>
    <div class="cm-workspace">
      <aside id="cm-filters">
        <div class="cm-row"><h3>Courses</h3><button aria-label="Hide courses" type="button">‹</button></div>
        <div class="cm-all"></div><div class="cm-courses"></div>
        <h3>Subjects</h3><div class="cm-key"></div>
        <div class="cm-legend"><div data-type="requires"><span>→</span> Prerequisite</div><div data-type="part"><span>⇢</span> Part of</div><div data-type="related"><span>━</span> Related</div><div data-type="inferred"><span>┄</span> Inferred (unmapped course)</div></div>
      </aside>
      <div class="cm-stage">
        <div class="cm-graph" role="group" aria-label="Concept map"></div>
        <div class="cm-labels"></div>
        <div class="cm-empty" hidden></div>
        <small class="cm-count" aria-live="polite"></small>
        <div class="cm-zoom"></div>
      </div>
      <aside class="cm-drawer" aria-label="Concept resources" hidden></aside>
    </div>`;
  document.body.append(dialog);
  const $=s=>dialog.querySelector(s), stage=$(".cm-graph"),drawer=$(".cm-drawer");
  const search=$("input"),results=$(".cm-results"),filters=$("#cm-filters");
  const compact=matchMedia("(max-width: 880px)");
  const preference="learn-map-hidden-v1:"+owner;
  const stored=read(preference);
  const excluded=new Set(Array.isArray(stored)?stored:[]);
  const saved=history.state?.conceptMap===owner?history.state.viewport:null;
  const offsets=new Map(saved?.positions||[]),positions=new Map();
  let graph=new Map(),courses=[],active,ranking=[],pending,observer,restoring=saved?.active;
  let lastTap=0,lastId,disposed=false,pathIds=null;
  function showFilters(visible){
    filters.hidden=!visible;
    $(".cm-toggle").setAttribute("aria-expanded",String(visible));
    if(visible&&compact.matches&&active)choose(null);
  }
  showFilters(saved?.filters??!compact.matches);
  dialog.showModal();
  const cy=cytoscape({
    // The graph draws simple geometry. Keep text at native resolution in the
    // DOM, but avoid three full-resolution backing canvases on large panels.
    pixelRatio:Math.min(devicePixelRatio,Math.max(1,Math.sqrt(1400000/Math.max(1,stage.clientWidth*stage.clientHeight)))),
    container:stage,layout:{name:"preset"},minZoom:.025,maxZoom:5,
    boxSelectionEnabled:false,autounselectify:true,selectionType:"single",
    style:[
      {selector:"node",style:{"background-color":"data(color)",width:"data(size)",height:"data(size)",
        "border-width":2,"border-color":"#fff","border-opacity":.7,"overlay-opacity":0}},
      {selector:"edge",style:{width:1.8,"line-color":"#928b9a","curve-style":"straight",opacity:.67,"events":"no"}},
      {selector:'edge[type="requires"]',style:{"target-arrow-shape":"triangle","target-arrow-color":"#8978bf","line-color":"#8978bf","curve-style":"bezier","arrow-scale":.95}},
      {selector:'edge[type="part"]',style:{"target-arrow-shape":"vee","target-arrow-color":"#928b9a","line-style":"dotted","curve-style":"bezier","arrow-scale":.8}},
      {selector:'edge[type="inferred"]',style:{"line-style":"dashed","line-dash-pattern":[5,5],opacity:.55}},
      {selector:"node.path",style:{"border-width":4,"border-color":"#a193e4","border-opacity":.9}},
      {selector:".dim",style:{opacity:.15}},
      {selector:"edge.lit",style:{width:3,opacity:1,"line-color":"#9581db","target-arrow-color":"#9581db"}},
      {selector:"node.focus",style:{"border-width":5,"border-color":"#a193e4","border-opacity":1}}
    ]
  });
  function schedule(){
    if(!disposed&&!pending)pending=requestAnimationFrame(paint);
  }
  const measure=document.createElement("canvas").getContext("2d");
  measure.font="600 13px system-ui";
  function paint(){
    pending=0;
    if(disposed)return;
    const labels=$(".cm-labels"),w=stage.clientWidth,h=stage.clientHeight;
    const used=[],neighbors=active?new Set(cy.getElementById(active).neighborhood("node").map(n=>n.id())):null;
    if(pathIds)for(const id of pathIds)neighbors.add(id);
    const ordered=neighbors?[active,...neighbors,...ranking.filter(id=>id!==active&&!neighbors.has(id))]:ranking;
    const visible=new Set();
    const dots=ordered.map(id=>{
      const node=cy.getElementById(id),p=node.renderedPosition(),radius=node.renderedWidth()/2;
      return {x:p.x-radius,y:p.y-radius,w:radius*2,h:radius*2};
    }).filter(p=>p.x>=-50&&p.y>=-50&&p.x<w&&p.y<h);
    for(const id of ordered){
      const node=cy.getElementById(id),p=node.renderedPosition();
      if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
      const n=graph.get(id),b=n.label;
      const near=id===active||neighbors?.has(id);
      const width=Math.min(165,Math.ceil(n.textWidth)+14),height=5+16*Math.ceil(n.textWidth/(width-10));
      const x=Math.max(1,Math.min(w-width-1,p.x-width/2)),offset=node.renderedWidth()/2+3;
      let y=p.y+offset;
      const overlaps=r=>x<r.x+r.w+2&&x+width+2>r.x&&y<r.y+r.h+2&&y+height+2>r.y;
      if(used.some(overlaps)||dots.some(overlaps)||y+height>h-5){
        y=p.y-offset-height;
        if(id!==active&&(y<0||used.some(overlaps)||dots.some(overlaps)))continue;
      }
      used.push({x,y,w:width,h:height});
      visible.add(b);
      b.style.transform="translate("+Math.round(x)+"px,"+Math.round(y)+"px)";
      b.style.width=width+"px";
      b.className="cm-name"+(id===active?" current":active&&!near?" dim":"");
      if(!b.isConnected)labels.append(b);
    }
    for(const b of [...labels.children])if(!visible.has(b))b.remove();
  }
  function focus(id,zoom){
    const node=cy.getElementById(id);
    if(!node.length)return;
    cy.zoom(Math.max(cy.zoom(),zoom));
    const pos=node.position(),z=cy.zoom();
    const width=stage.clientWidth-(compact.matches?0:drawer.offsetWidth);
    const height=stage.clientHeight-(compact.matches?drawer.offsetHeight:0);
    cy.pan({x:width/2-pos.x*z,y:height/2-pos.y*z});
  }
  // Fit elements into the part of the stage the drawer leaves visible.
  function fitVisible(eles){
    const box=eles.boundingBox(),pad=56;
    const width=stage.clientWidth-(compact.matches?0:drawer.offsetWidth);
    const height=stage.clientHeight-(compact.matches?drawer.offsetHeight:0);
    const zoom=Math.min(1.6,(width-2*pad)/Math.max(1,box.w),(height-2*pad)/Math.max(1,box.h));
    cy.animate({zoom,pan:{x:width/2-(box.x1+box.w/2)*zoom,y:height/2-(box.y1+box.h/2)*zoom}},{duration:250});
  }
  function highlight(id,path){
    pathIds=path?new Set(path):null;
    cy.batch(()=>{
      cy.elements().removeClass("lit focus dim path");
      if(!id)return;
      const n=cy.getElementById(id);
      if(path){
        // The learning path: every prerequisite on the map, and the links between them.
        const chain=cy.collection([n,...path.map(p=>cy.getElementById(p))]);
        cy.elements().difference(chain.union(chain.edgesWith(chain))).addClass("dim");
        chain.edgesWith(chain).filter('[type="requires"]').addClass("lit");
        chain.difference(n).addClass("path");
      }else{
        cy.elements().difference(n.closedNeighborhood()).addClass("dim");
        n.connectedEdges().addClass("lit");
      }
      n.addClass("focus");
    });
  }
  function chips(title,ids){
    if(!ids.length)return;
    const box=el("div","cm-related");
    box.append(el("small","",title));
    for(const other of ids.slice().sort((a,b)=>graph.get(a).name.localeCompare(graph.get(b).name)))
      box.append(button(graph.get(other).name,()=>choose(other,true),"cm-chip"));
    drawer.append(box);
  }
  function choose(id,center=false){
    restoring=null;
    active=id;
    results.hidden=true;
    highlight(id);
    drawer.hidden=!id;
    dialog.classList.toggle("cm-selected",!!id);
    drawer.replaceChildren();
    if(!id){schedule();return}
    if(compact.matches)showFilters(false);
    const n=graph.get(id),top=el("div","cm-row");
    const close=button("✕",()=>choose(null));
    close.setAttribute("aria-label","Close resources");
    top.append(el("small","",discipline(n)+(n.topic?" · "+n.topic:"")),close);
    drawer.append(top,el("h3","",n.name),el("small","",count(n.courses.size,"course")+" · "+count(n.sources.length,"resource")));
    if(n.definition)drawer.append(el("p","cm-definition",n.definition));
    if(n.covers?.length)drawer.append(el("p","cm-covers","Covers "+n.covers.join(", ")));
    const intro=courses.filter(c=>n.courses.has(c.id)).map(c=>{
      const own=n.sources.filter(s=>s.course===c.id);
      return (own.find(s=>s.role==="i")||own[0]).dayLabel+" of "+c.title;
    });
    if(intro.length)drawer.append(el("p","cm-intro","First met in "+intro.join("; ")));
    const path=prerequisites(graph,id);
    if(path.length){
      const show=button("Show learning path ("+count(path.length,"concept")+")",()=>{
        const on=show.getAttribute("aria-pressed")!=="true";
        show.setAttribute("aria-pressed",String(on));
        show.textContent=on?"Hide learning path":"Show learning path ("+count(path.length,"concept")+")";
        highlight(id,on?path:null);
        if(on)fitVisible(cy.collection([id,...path].map(p=>cy.getElementById(p))));
        schedule();
      },"cm-path");
      show.setAttribute("aria-pressed","false");
      drawer.append(show);
    }
    chips("Needs first",n.before);
    chips("Part of",n.broader);
    chips("Includes",n.narrower);
    chips("Related",[...new Set([...n.links,...n.related.keys()])]);
    chips("Leads to",n.after);
    const destinations=conceptDestinations(courses,n.sources,id);
    if(destinations.length){
      const details=el("details","cm-notes-list");
      details.append(el("summary","","My notes · "+count(destinations.length,"section")));
      for(const ctx of destinations){
        const control=button(ctx.courseTitle+" · "+ctx.dayTitle+(ctx.topicTitle?" · "+ctx.topicTitle:""),async()=>{
          try {
            const drive=await import("/c++/drive-session.mjs");
            drive.bindStudyDriveHost({owner:()=>{
              try{
                const current=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}");
                const currentOwner=(current.token||current.cookie===true)&&current.user?.id!=null?String(current.user.id):"guest";
                return currentOwner===String(owner)?String(owner):"guest";
              }catch{return "guest";}
            },googleSub:()=>{
              try{
                const current=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}");
                return (current.token||current.cookie===true)&&String(current.user?.id)===String(owner)&&current.user.provider==="google"?current.user.googleSub:null;
              }catch{return null;}
            }});
            if(dialog.open&&active===id)openNotebookDialog(ctx);
          }catch(error){console.warn("Study notebook not available",error);}
        },"cm-chip");
        details.append(control);
      }
      drawer.append(details);
    }
    drawer.scrollTop=0;
    for(const c of courses){
      if(!n.courses.has(c.id))continue;
      drawer.append(el("h4","",c.title));
      let day;
      for(const source of n.sources.filter(r=>r.course===c.id)){
        if(day!==source.dayLabel){
          day=source.dayLabel;
          drawer.append(el("div","cm-day",day));
        }
        const a=el("a","cm-source");
        a.href=source.href;
        a.append(el("small","",source.kind+(source.role&&source.kind!=="Day"?" · "+ROLES[source.role]:"")+" ↗"),el("strong","",source.kind==="Day"?"Open day overview":source.title||source.heading));
        if(source.heading!==source.title&&source.heading&&["Reading","Video"].includes(source.kind))a.append(el("span","",source.heading));
        a.onclick=()=>{
          const state={active:key(id),filters:!filters.hidden,pan:cy.pan(),zoom:cy.zoom(),
            positions:[...positions].map(([name,p])=>[key(name),p])};
          history.replaceState({...history.state,conceptMap:owner,viewport:state},"");
        };
        drawer.append(a);
      }
    }
    if(center)focus(id,1.24);
    schedule();
  }
  function tap(id){
    const now=performance.now();
    const twice=lastId===id&&now-lastTap<360;
    lastId=id;lastTap=now;
    choose(id,true);
    if(twice)focus(id,1.8);
  }
  function fit(){
    cy.resize();
    if(graph.size)cy.fit(cy.nodes(),Math.min(64,stage.clientWidth*.09));
    if(cy.zoom()>1.35){cy.zoom(1.35);cy.center()}
    schedule();
  }
  function bookSections(rows,selected){
    for(const c of selected){
      if(c.id.startsWith("private-"))continue;
      const prefix=(c.id==="cpp"?"cpp-refresh-books-v1":"som-course-v1:"+c.id+":books")+":"+owner;
      const metadata=read(prefix);
      if(!metadata)continue;
      for(const day of c.plan.days)for(const ref of day.refs){
        const book=metadata[ref.b],key=ref.k+":"+ref.x;
        const index=read("learn-map-book:"+prefix+":"+ref.b);
        const section=index?.terms?.[key];
        if(!section||book?.size!==index.size||book?.pages?.[key]?.p!==section.page||!Array.isArray(section.words))continue;
        const row=rows.find(r=>r.course===c.id&&r.item==="d"+day.n+"-depth-"+ref.b+":"+key);
        if(row)row.detail+=" "+section.words.join(" | ");
      }
    }
    return rows;
  }
  function render(){
    const selected=courses.filter(c=>!excluded.has(key(c.id)));
    const previous=graph,wasActive=active;
    graph=buildGraph(bookSections(records(selected,true),selected));
    const edges=connections(graph);
    const counts=new Map();
    for(const n of graph.values()){
      const field=discipline(n);
      counts.set(field,(counts.get(field)||0)+1);
      n.textWidth=measure.measureText(n.name).width;
      n.label=button(n.name,()=>tap(n.id),"cm-name");
      n.label.tabIndex=-1;
      const point=offsets.get(key(n.id));
      if(point&&!positions.has(n.id))positions.set(n.id,point);
    }
    layout(graph,edges,stage.clientWidth/Math.max(1,stage.clientHeight),positions);
    const nodes=[...graph.values()].map(n=>({data:{id:n.id,color:colors[discipline(n)],size:24+Math.min(24,(n.courses.size-1)*8)},position:positions.get(n.id)}));
    cy.batch(()=>{
      cy.elements().remove();
      cy.add([...nodes,...edges.map(data=>({data}))]);
    });
    ranking=cy.nodes().sort((a,b)=>b.degree()-a.degree()||b.data("size")-a.data("size")).map(n=>n.id());
    $(".cm-key").replaceChildren(...[...counts].map(([field,total])=>{
      const row=el("div","cm-field",field);
      row.style.setProperty("--dot",colors[field]);
      row.append(el("small","",total));
      return row;
    }));
    $(".cm-count").textContent=count(graph.size,"concept")+" · "+count(edges.length,"link");
    const kinds=new Set(edges.map(e=>e.type));
    for(const row of dialog.querySelectorAll(".cm-legend [data-type]"))row.hidden=!kinds.has(row.dataset.type);
    $(".cm-empty").hidden=!!graph.size;
    $(".cm-empty").textContent=selected.length?"No concepts identified in the available resources.":"Select a course to see its concepts.";
    const found=ranking.find(id=>key(id)===restoring);
    const restoreLater=restoring;
    choose(found||(graph.has(wasActive)?wasActive:null));
    if(!found&&restoreLater!=null)restoring=restoreLater;
    if(saved&&(!previous.size||found)){
      cy.zoom(saved.zoom);
      cy.pan(saved.pan);
    }else if(!previous.size||(!active&&ranking.some(id=>!previous.has(id)))||!ranking.some(id=>previous.has(id)))fit();
    schedule();
  }
  function change(update){
    restoring=null;
    for(const c of courses){
      if(update(c))excluded.delete(key(c.id));else excluded.add(key(c.id));
    }
    try{localStorage.setItem(preference,JSON.stringify([...excluded]))}catch{}
    for(const input of filters.querySelectorAll("input"))input.checked=!excluded.has(key(input.value));
    render();
    fit();
  }
  $(".cm-all").append(button("Select all",()=>change(()=>true)),button("Clear all",()=>change(()=>false)));
  function toggleCourses(){
    showFilters(filters.hidden);
    if(!compact.matches){fit();if(active)focus(active,1.24)}
  }
  $(".cm-toggle").onclick=toggleCourses;
  $("#cm-filters button").onclick=toggleCourses;
  $(".cm-close").onclick=()=>dialog.close();
  function zoom(factor){
    const point=active?cy.getElementById(active).renderedPosition():{x:stage.clientWidth/2,y:stage.clientHeight/2};
    cy.zoom({level:cy.zoom()*factor,renderedPosition:point});
  }
  for(const [name,title,action] of [["−","Zoom out",()=>zoom(1/1.3)],["+","Zoom in",()=>zoom(1.3)],["Fit","Fit map",()=>{choose(null);fit()}]]){
    const b=button(name,action);
    b.setAttribute("aria-label",title);
    $(".cm-zoom").append(b);
  }
  function searchFor(){
    const query=normalize(search.value);
    const found=ranking.filter(id=>graph.get(id).aliases.some(s=>normalize(s).includes(query)))
      .sort((a,b)=>Number(graph.get(b).aliases.some(s=>normalize(s)===query))-Number(graph.get(a).aliases.some(s=>normalize(s)===query)));
    results.replaceChildren(...found.map(id=>button(graph.get(id).name,()=>{
      search.value=graph.get(id).name;
      search.blur();
      choose(id,true);
    })));
    if(!found.length)results.append(el("small","","No matching concepts"));
    results.hidden=false;
  }
  search.oninput=searchFor;
  search.onclick=searchFor;
  search.onkeydown=e=>{
    if(e.key==="Enter")results.querySelector("button")?.click();
    if(e.key==="ArrowDown")results.querySelector("button")?.focus();
  };
  dialog.addEventListener("pointerdown",e=>{if(!e.target.closest(".cm-search"))results.hidden=true});
  dialog.oncancel=e=>{
    if(!results.hidden){e.preventDefault();results.hidden=true}
    else if(active){e.preventDefault();choose(null)}
  };
  dialog.mapBack=()=>{
    if(!results.hidden)results.hidden=true;
    else if(active)choose(null);
    else if(compact.matches&&!filters.hidden)showFilters(false);
    else dialog.close();
  };
  cy.on("pan zoom position",schedule);
  cy.on("tap","node",e=>tap(e.target.id()));
  cy.on("tap",e=>{if(e.target===cy)choose(null)});
  cy.on("dragfree","node",e=>positions.set(e.target.id(),{...e.target.position()}));
  cy.on("mouseover","node",e=>{stage.style.cursor="pointer";e.target.connectedEdges().addClass("lit")});
  cy.on("mouseout","node",e=>{
    stage.style.cursor="";
    e.target.connectedEdges().removeClass("lit");
    if(active)cy.getElementById(active).connectedEdges().addClass("lit");
  });
  observer=new ResizeObserver(()=>{cy.resize();schedule()});
  observer.observe(stage);
  function resize(){showFilters(!compact.matches);fit();if(active)focus(active,1.24)}
  compact.addEventListener("change",resize);
  dialog.refreshMap=(updated,identity)=>{
    if(identity!==owner||!updated.length){dialog.close();dispose();return}
    if(courses.length===updated.length&&courses.every((c,i)=>c===updated[i]))return;
    const revoked=courses.some(c=>!updated.some(next=>next.id===c.id));
    if(revoked){search.value="";positions.clear();offsets.clear();restoring=null}
    const searching=!results.hidden;
    courses=updated;
    results.replaceChildren();
    $(".cm-courses").replaceChildren(...courses.map(c=>{
      const label=el("label"),input=el("input");
      input.type="checkbox";input.value=c.id;
      input.checked=!excluded.has(key(c.id));
      input.onchange=()=>change(x=>x.id===c.id?input.checked:!excluded.has(key(x.id)));
      label.append(input,el("span","",c.title));
      return label;
    }));
    render();
    if(searching&&!revoked)searchFor();
  };
  function dispose(){
    if(disposed)return;
    disposed=true;
    observer.disconnect();
    compact.removeEventListener("change",resize);
    cancelAnimationFrame(pending);
    cy.destroy();
    dialog.remove();
    const {conceptMap,viewport,...rest}=history.state||{};
    history.replaceState(rest,"");
    document.querySelector(".mind-launch")?.focus({preventScroll:true});
  }
  dialog.onclose=dispose;
  try{dialog.refreshMap(initial,owner)}catch(e){dispose();throw e}
}
