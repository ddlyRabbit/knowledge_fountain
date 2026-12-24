// Optional in-context tour. No account, API calls, data creation, navigation,
// permission prompt or persistent UI when completed. Only local tour state.
export function startTour({app,steps,version=1}){
 if(!Array.isArray(steps)||steps.length<1||steps.length>5)return null;
 const key="som-"+app+"-tour-v"+version,replay="[data-som-tour-replay]";
 const read=()=>{try{const x=JSON.parse(localStorage.getItem(key)||"null");return x&&["active","paused","done"].includes(x.status)&&Number.isInteger(x.step)&&x.step>=0&&x.step<steps.length?x:null;}catch{return null;}};
 let state=read()||{status:"active",step:0},target=null,frame=0,returnFocus=null,started=false;
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(state));}catch{}};
 const make=(tag,attrs={},text="")=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;return n;};
 const btn=(caption,kind="")=>make("button",{type:"button",class:"som-tour-button "+kind},caption);
 const card=make("section",{class:"som-tour",role:"dialog","aria-modal":"false","aria-labelledby":"som-tour-title","aria-describedby":"som-tour-description",hidden:""});
 const top=make("div",{class:"som-tour-kicker"}),count=make("span",{}),skip=btn("Skip tour","som-tour-quiet");
 top.append(count,skip);
 const title=make("h2",{id:"som-tour-title",tabindex:"-1"}),desc=make("p",{id:"som-tour-description"}),progress=make("div",{class:"som-tour-dots","aria-hidden":"true"}),footer=make("div",{class:"som-tour-actions"});
 const back=btn("Back"),next=btn("Next","som-tour-primary"),pause=btn("Later","som-tour-quiet");
 footer.append(pause,back,next);
 const live=make("div",{class:"som-tour-sr",role:"status","aria-live":"polite","aria-atomic":"true"});
 card.append(top,title,desc,progress,footer,live);
 document.body.append(card);
 function unmark(){if(target){target.classList.remove("som-tour-highlight");target=null;}}
 function visible(n){
  if(!n||n.closest("[hidden]")||!n.getClientRects().length)return false;
  const r=n.getBoundingClientRect(),s=getComputedStyle(n);
  return s.visibility!=="hidden"&&r.width>0&&r.height>0&&r.bottom>4&&r.top<innerHeight-4&&r.right>4&&r.left<innerWidth-4;
 }
 function update(){
  frame=0;for(const b of document.querySelectorAll(replay))if(b.textContent!==(state.status==="paused"?"Resume tour":"Quick tour"))b.textContent=state.status==="paused"?"Resume tour":"Quick tour";if(state.status!=="active"||card.hidden){unmark();return;}
  // Never sit over a reader, sign-in, account or workspace dialog. A
  // purposeful visit is more important than the optional introduction.
  if([...document.querySelectorAll("dialog[open],.day.open .pane,[role=dialog][aria-modal=true]")].some(n=>!card.contains(n)&&visible(n))){finish("paused",false);return;}
  const selectors=steps[state.step].targets||[],candidate=selectors.flatMap(s=>Array.from(document.querySelectorAll(s))).find(n=>visible(n)&&!card.contains(n))||null;
  if(candidate!==target){unmark();target=candidate;target?.classList.add("som-tour-highlight");}
  // Avoid covering the highlighted control. No scrolling, resizing or
  // viewport interception; user can continue using the app at any time.
  const rect=target?.getBoundingClientRect();
  const preferred=rect&&rect.top+rect.height/2>innerHeight/2?"top":"bottom";
  // A held catalog can make the search target appear and move the card to
  // the top while a learner is already aiming at the stable import actions.
  // Measure the real card geometry (including wrapped text / safe areas)
  // against the highlighted target and those primary actions before choosing.
  const heroControls=[...document.querySelectorAll(".private-drive-tools button,.private-drive-tools a")].filter(visible);
  if(!heroControls.length){if(card.dataset.place!==preferred)card.dataset.place=preferred;return;}
  const controls=[candidate,...heroControls].filter(n=>n&&visible(n)).map(n=>n.getBoundingClientRect());
  const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const fits=place=>{if(card.dataset.place!==place)card.dataset.place=place;const r=card.getBoundingClientRect();return !controls.some(c=>intersects(r,c));};
  if(!fits(preferred)&&!fits(preferred==="top"?"bottom":"top"))finish("paused",false);
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update);}
 function show({focus=false}={}){
  if(state.status==="active"){
   card.hidden=false;
   const s=steps[state.step];count.textContent="Quick tour · "+(state.step+1)+" of "+steps.length;
   title.textContent=s.title;desc.textContent=s.text;
   progress.replaceChildren(...steps.map((_,i)=>make("i",{"class":i===state.step?"current":""})));
   back.disabled=state.step===0;next.textContent=state.step===steps.length-1?"Finish":"Next";
   live.textContent="Step "+(state.step+1)+" of "+steps.length+": "+s.title;
   schedule();if(focus)title.focus({preventScroll:true});
  }else{card.hidden=true;unmark();}
  for(const b of document.querySelectorAll(replay))if(b.textContent!==(state.status==="paused"?"Resume tour":"Quick tour"))b.textContent=state.status==="paused"?"Resume tour":"Quick tour";
 }
 function finish(status="done",focus=true){
  state={status,step:state.step};save();show();
  const restore=returnFocus;returnFocus=null;
  if(focus&&restore?.isConnected)restore.focus({preventScroll:true});
  else if(focus){const b=[...document.querySelectorAll(replay)].find(visible);b?.focus({preventScroll:true});}
 }
 function begin(origin){returnFocus=origin||null;state={status:"active",step:state.status==="paused"?state.step:0};save();show({focus:true});}
 function change(delta){const step=state.step+delta;if(step>=steps.length)return finish();if(step<0)return;state={status:"active",step};save();show({focus:true});}
 skip.onclick=()=>finish();pause.onclick=()=>finish("paused");next.onclick=()=>change(1);back.onclick=()=>change(-1);
 document.addEventListener("click",e=>{const b=e.target.closest?.(replay);if(b){e.preventDefault();begin(b);}});
 card.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();finish();}});
 // Real navigation and editing pause the optional card without consuming
 // the interaction. Explicit tour replay is always available.
 document.addEventListener("pointerdown",e=>{
  if(state.status==="active"&&!card.contains(e.target)&&e.target.closest?.("a,button,input,textarea,select,summary,[role=button],[contenteditable=true],canvas,#pageArea,.ink-reader canvas")&&!e.target.closest?.(replay))finish("paused",false);
 },{capture:true,passive:true});
 document.addEventListener("focusin",e=>{
  if(started&&state.status==="active"&&!card.contains(e.target)&&e.target.matches?.("input,textarea,select,[contenteditable=true]"))finish("paused",false);
 });
 new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden","class"]});
 if(typeof ResizeObserver==="function")new ResizeObserver(schedule).observe(card);
 addEventListener("resize",schedule,{passive:true});addEventListener("scroll",schedule,{passive:true,capture:true});
 save();show();started=true;
 return {replay:begin,getState:()=>({...state})};
}

const learnSteps=[
 {title:"Find your next course",text:"Use the course catalog and search to find a topic. Choose a course card to see its full plan; sign in when a course needs an account.",targets:["input[type=search]",".courses .course:not([hidden])",".home-link"]},
 {title:"Work through a day",text:"Open any day in Full plan. Read and Watch cover the concepts; Build, Exercises or Practice give you hands-on work. Tick items as you finish.",targets:["#day-checklist",".plan-action",".plan-row","#tabs a[href='#/']"]},
 {title:"Keep notes alongside lessons",text:"Open My notebook while studying. Connect your own Google Drive when you want private synced notes. Split the workspace or focus on the notebook; connecting is optional.",targets:[".study-notebook-button",".study-notes-panel","#day-checklist"]},
 {title:"Make PDFs your own",text:"Open a course PDF or add one in Books. Annotate with the reader’s pen and highlighter, move through pages, and keep your private notes synced when signed in.",targets:[".ink-reader button","#tabs a[href='#/books']"]},
 {title:"Check what you understand",text:"Take the timed daily quiz, then review answers and explanations in Concept Quiz. Concept Mind connects topics across your courses.",targets:["#tabs a[href='#/bank']",".concept-directory"]}
];
if(document.body&&!document.documentElement.dataset.somTourDisabled)startTour({app:"learn",steps:learnSteps});
