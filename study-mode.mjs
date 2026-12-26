// Shared Learn study-mode host. Never move/remount an active lesson iframe and
// never put a token, private document URL or OAuth grant in a message.
const FRAME_PATH="/c++/notebooks/index.html?embed=1";
export const cleanTitle=value=>{
  const text=String(value??"").replace(/<[^>]*>/g," ");
  // Metadata comes from catalogue HTML. Render it as literal text, never HTML.
  const decoded=text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi,token=>{
    const name=token.slice(1,-1).toLowerCase(),map={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
    if(Object.hasOwn(map,name))return map[name];
    const n=name.startsWith("#x")?parseInt(name.slice(2),16):parseInt(name.slice(1),10);
    return Number.isSafeInteger(n)&&n>0&&n<=0x10ffff&&(n<0xd800||n>0xdfff)?String.fromCodePoint(n):"";
  });
  return decoded.replace(/\s+/g," ").trim().slice(0,180);
};
const identifier=value=>String(value??"");
function tags(day,item,extra=[]){
  return [...new Set([...extra,...(day.topics||[]).filter(t=>t.startsWith("cm2|"+item+"|")).flatMap(t=>t.split("|").slice(2).map(x=>x.split(":")[0]))])];
}
function itemKey(day,kind,i){return "d"+day.n+"-"+kind+"-"+(day.slots?.[kind]?.[i]??i);}
export function courseSections(plan){
  return (plan?.days||[]).flatMap(day=>{
    const base={dayId:identifier(day.n??day.num),dayTitle:cleanTitle([day.label,day.theme].filter(Boolean).join(" · "))};
    const topics=(day.concepts||[]).map(c=>({...base,topicId:identifier(c.id),topicTitle:cleanTitle(c.title),conceptIds:tags(day,c.id)}));
    for(const r of day.refs||[]){
      const id="d"+day.n+"-depth-"+r.b+":"+r.k+":"+r.x;
      topics.push({...base,topicId:id,topicTitle:cleanTitle([r.l,r.t].filter(Boolean).join(" · ")),conceptIds:tags(day,id)});
    }
    for(const kind of ["build","problems"]){
      const values=[day[kind]].flat();
      values.forEach((value,i)=>{
        if(!value)return;
        const id=itemKey(day,kind,i);
        topics.push({...base,topicId:id,topicTitle:cleanTitle(value),conceptIds:tags(day,id)});
      });
    }
    return [base,...topics].filter(s=>s.topicId!==""&&s.dayId);
  });
}
export function sectionContext(course,plan,day,step,sectionList=courseSections(plan)){
  const dayId=identifier(day.n??day.num), topicId=step?.id;
  const match=sectionList.find(s=>s.dayId===dayId&&s.topicId===topicId);
  const base=sectionList.find(s=>s.dayId===dayId&&!s.topicId)||{dayId,dayTitle:cleanTitle(day.label+" · "+day.theme)};
  // Legacy resources with stable progress IDs may not be in the modern list.
  const extra=topicId?{...base,topicId,topicTitle:cleanTitle(step.concept?.title||step.guide?.title||step.brief?.title||step.html||step.label),conceptIds:tags(day,topicId)}:base;
  const selected=match||extra;
  return {courseId:course.id,courseTitle:cleanTitle(course.title),...selected,sections:match||!topicId?sectionList:[...sectionList,extra]};
}
// Links contain only the stable Learn route and validated source position.
// The standalone app never receives private PDF or signed storage URLs.
export function sourceReference(context,dayNum,{index,label,page,time,video=false,minTime,maxTime}={}){
  if(!context||!Number.isSafeInteger(Number(dayNum))||Number(dayNum)<1)return context;
  const url=new URL("https://learn.societyofmind.co/c++/");
  url.searchParams.set("course",context.courseId);
  if(context.topicId)url.searchParams.set("item",context.topicId);
  if(Number.isSafeInteger(index)&&index>=0)url.searchParams.set("source",String(index));
  if(Number.isSafeInteger(page)&&page>=1&&page<=100000)url.searchParams.set("notePage",String(page));
  if(Number.isSafeInteger(time)&&time>=0&&time<=3599999)url.searchParams.set("noteTime",String(time));
  url.hash="/day/"+Number(dayNum);
  return {...context,sourceUrl:url.href,sourceLabel:cleanTitle(label||context.topicTitle||context.dayTitle),
    ...(Number.isSafeInteger(page)&&page>=1&&page<=100000?{sourcePage:page}:{}),
    ...(Number.isSafeInteger(time)&&time>=0&&time<=3599999?{sourceTime:time}:{}),
    ...(video?{sourceVideo:true,...(Number.isSafeInteger(minTime)?{sourceMinTime:minTime}:{}),...(Number.isSafeInteger(maxTime)?{sourceMaxTime:maxTime}:{})}:{})};
}
export function parseStudyTime(value){
  const s=String(value||"").trim();
  if(!/^\d{1,7}(?::[0-5]\d){0,2}$/.test(s))return null;
  const time=s.split(":").reduce((n,part)=>n*60+Number(part),0);
  return Number.isSafeInteger(time)&&time<=3599999?time:null;
}
export function conceptDestinations(courses,sources,conceptId){
  const result=[],seen=new Set();
  for(const source of sources){
    const c=courses.find(value=>value.id===source.course);
    const day=c?.plan?.days?.find(d=>String(d.num)===String(source.day));
    if(!day)continue;
    const key=JSON.stringify([c.id,day.n,source.item||""]);
    if(seen.has(key))continue;seen.add(key);
    const sections=courseSections(c.plan);
    const step=source.item?{id:source.item,html:source.heading||source.title}:null;
    const context=sectionContext(c,c.plan,day,step,sections);
    context.conceptIds=[...new Set([...(context.conceptIds||[]),...(/^[-\w.:]{1,180}$/.test(conceptId)?[conceptId]:[])])];
    let index;
    try{const raw=new URL(source.href,"https://learn.societyofmind.co").searchParams.get("source");if(/^\d+$/.test(raw||""))index=Number(raw);}catch{}
    result.push(sourceReference(context,day.num,{index,label:source.title||source.heading}));
  }
  return result;
}
let style;
function styles(){
  if(!style){style=document.createElement("link");style.rel="stylesheet";style.href="/c++/study-mode.css";document.head.append(style);}
}
function button(label,text,click){
  const b=document.createElement("button");b.className="btn";b.type="button";b.textContent=text;b.title=label;b.setAttribute("aria-label",label);b.addEventListener("click",click);return b;
}
function icon(b){
  b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M3 7h4M3 12h4M3 17h4m6-9h4m-4 4h4"/></svg>';
  return b;
}
export function createStudyHost(host,{onOpen=()=>{},onClose=()=>{},onResize=()=>{},sourceProvider=null,loginHref=null,notebookOnly=false,quickNoteOnly=false,quickNoteRequestId=null}={}){
  styles();let panel,frame,grip,ready=false,active=false,context,buttonNode,focus=false,swapped=false,expanded=false,lastWidth=40,lastHeight=48,wasCompact=null;
  let deadline,observer,connectDrive,disconnectDrive,driveStatus,autoConnect,googleSignIn,autoTried=false,openedKey=null,authConfigRequested=false,sessionWritable=false,sessionPending=false,sessionEpoch=0,writeSession=null,quickSent=false,quickOpened=false;
  const contextKey=c=>c&&JSON.stringify([c.courseId,c.dayId,c.topicId||""]);
  const driveReady=import("/c++/drive-session.mjs").then(m=>{connectDrive=m.connectDrive;disconnectDrive=m.disconnectDrive;driveStatus=m.driveSessionStatus;autoConnect=m.autoConnectDrive;googleSignIn=m.signInWithGoogle;return true;}).catch(()=>false);
  host.classList.add("study-mode-host");
  if(notebookOnly)host.classList.add("study-mode-only");
  const setContext=(next,force=false)=>{
    context=next;
    if(active&&ready&&frame?.contentWindow&&(context||quickNoteOnly)){
      if(sessionPending){status.hidden=false;status.textContent="Checking workspace access…";if(sourceButton)sourceButton.disabled=true;return;}
      if(writeSession&&!writeSession.stillCurrent()){sessionWritable=false;writeSession=null;}
      // Read and Watch of one stable topic share the same notebook page.
      // Changing only the resource retains the learner's current page or
      // explicitly selected ordinary notebook; a different topic reopens
      // the canonical contextual notebook.
      if(quickNoteOnly&&(quickSent||quickOpened))return;
      if(!quickNoteOnly&&!force&&openedKey===contextKey(context)){if(sourceButton)sourceButton.disabled=!sessionWritable;return;}
      if(sourceButton)sourceButton.disabled=true;
      if(!driveStatus){
        status.hidden=false;status.textContent="Checking your notebook connection…";
        void driveReady.then(ok=>{if(active){if(ok)setContext(context);else status.textContent="Notebook connection unavailable. Reopen and retry.";}});return;
      }
      const session=driveStatus();
      if(!session.owner){guestStatus();return;}
      if(session&&!session.workspaceConnected){
        // The Learn sign-in covers the notebook's Drive folder: just open it.
        if(session.google&&!session.disconnected&&!autoTried){
          autoTried=true;status.hidden=false;status.textContent="Opening your notebook…";
          void autoConnect({allowCreate:sessionWritable}).then(ok=>{if(!active)return;if(ok){status.hidden=true;setContext(context,true);}else showConnect();},error=>{if(active)showConnect(String(error?.message||"").slice(0,260));});
          return;
        }
        showConnect();return;
      }
      if(quickNoteOnly){quickSent=true;status.hidden=false;status.textContent="Opening your quick note…";frame.contentWindow.postMessage({type:"som-notebooks:quick-note",requestId:quickNoteRequestId,readOnly:!sessionWritable},location.origin);}
      else frame.contentWindow.postMessage({type:"som-notebooks:open",context:sourceProvider?.(context)||context,readOnly:!sessionWritable},location.origin);
    }
  };
  function changed(){reserve();onResize();host.dispatchEvent(new CustomEvent("study-layout-change"));}
  function toggleFocus(){
    focus=!focus;host.classList.toggle("study-focus",focus);glyph(maximize,focus?"restore":"maximize");maximize.setAttribute("aria-pressed",String(focus));changed();
  }
  function toggleSwap(){
    swapped=!swapped;host.classList.toggle("study-swapped",swapped);swap.setAttribute("aria-pressed",String(swapped));changed();
  }
  function setExpanded(on){
    expanded=on;host.classList.toggle("study-expanded",on);
    if(expand){glyph(expand,on?"restore":"maximize");expand.setAttribute("aria-expanded",String(on));}
    changed();
  }
  function toggleExpand(){setExpanded(!expanded);}
  function setSize(amount,mobile){
    const value=Math.round(Math.max(30,Math.min(mobile?75:70,amount)));
    if(mobile){lastHeight=value;host.style.setProperty("--study-height",value+"%");}
    else{lastWidth=value;host.style.setProperty("--study-width",value+"%");}
    grip.setAttribute("aria-valuenow",String(value));changed();
  }
  const compact=()=>matchMedia("(max-width: 760px), (orientation: portrait) and (max-width: 1024px)").matches;
  function drag(e){
    if(e.button!==0&&e.pointerType==="mouse")return;
    e.preventDefault();grip.setPointerCapture(e.pointerId);
    host.classList.add("study-resizing");
    const move=event=>{
      const r=host.getBoundingClientRect(),mobile=compact();
      const amount=mobile?(r.bottom-event.clientY)/r.height*100:((swapped?event.clientX-r.left:r.right-event.clientX)/r.width*100);
      setSize(amount,mobile);
    };
    const end=()=>{host.classList.remove("study-resizing");grip.removeEventListener("pointermove",move);grip.removeEventListener("pointerup",end);grip.removeEventListener("pointercancel",end);changed();};
    grip.addEventListener("pointermove",move);grip.addEventListener("pointerup",end);grip.addEventListener("pointercancel",end);
  }
  let maximize,swap,expand,status,sourceButton;
  // Icons that keep their names, drawn over the free right end of the
  // notebook's own first bar so the panel needs no header of its own.
  const GLYPHS={source:"M7 4h10v16l-5-3.6L7 20zM12 7.5v5M9.5 10h5",swap:"M7 7h12M16 4l3 3-3 3M17 17H5M8 14l-3 3 3 3",maximize:"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",restore:"M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",close:"m6 6 12 12M18 6 6 18"};
  function glyph(b,name){if(!b)return;b.title=b.getAttribute("aria-label");b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+GLYPHS[name]+'"/></svg>';}
  function reserve(){try{const bar=panel?.querySelector(".study-notes-bar"),root=frame?.contentDocument?.documentElement;if(bar&&root)root.style.setProperty("--host-actions",Math.ceil(bar.getBoundingClientRect().width)+"px");}catch{}}
  function mount(){
    panel=document.createElement("section");panel.className="study-notes-panel";panel.setAttribute("aria-label","My notebook");
    const bar=document.createElement("div");bar.className="study-notes-bar";
    const title=document.createElement("strong");title.textContent=quickNoteOnly?"Quick Note":"My notebook";
    swap=button("Swap lesson and notebook","Swap",toggleSwap);
    maximize=button("Maximize notebook","Maximize",toggleFocus);
    expand=button("Expand notebook","Expand",toggleExpand);
    title.className="study-name";bar.append(title);
    if(sourceProvider){sourceButton=button("Save source reference","Save source",saveSource);sourceButton.disabled=true;bar.append(sourceButton);}
    bar.append(swap,maximize,expand,button("Close notebook","✕",close));
    glyph(sourceButton,"source");glyph(swap,"swap");glyph(maximize,"maximize");glyph(expand,"maximize");glyph(bar.lastChild,"close");
    status=document.createElement("p");status.className="study-notes-status";status.setAttribute("aria-live","polite");status.textContent="Opening notebook…";
    frame=document.createElement("iframe");frame.title="Study notebook";frame.src=FRAME_PATH;frame.referrerPolicy="no-referrer";frame.allow="microphone 'self'; camera 'none'";
    // Same origin is intentional: only the trusted pinned editor may access
    // the local capability adapter. No externally supplied iframe URLs.
    panel.append(bar,status,frame);
    grip=document.createElement("div");grip.className="study-notes-grip";grip.tabIndex=0;grip.setAttribute("role","separator");grip.setAttribute("aria-label","Resize notebook");grip.setAttribute("aria-orientation",compact()?"horizontal":"vertical");grip.setAttribute("aria-valuemin","30");grip.setAttribute("aria-valuemax","70");grip.setAttribute("aria-valuenow",String(compact()?lastHeight:lastWidth));
    grip.addEventListener("pointerdown",drag);grip.addEventListener("keydown",e=>{
      if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
      e.preventDefault();const mobile=compact(),current=mobile?lastHeight:lastWidth;
      const more=mobile?e.key==="ArrowUp":swapped?e.key==="ArrowRight":e.key==="ArrowLeft";
      setSize(e.key==="Home"?30:e.key==="End"?70:current+(more?5:-5),mobile);
    });
    host.append(grip,panel);
    window.addEventListener("message",message);
    window.addEventListener("resize",resized);
    window.addEventListener("storage",accountChanged);window.addEventListener("learn-study-owner-change",accountChanged);
    observer=new MutationObserver(()=>{if(!host.isConnected)dispose();});observer.observe(document.body,{childList:true,subtree:true});
    deadline=setTimeout(()=>{if(!ready){status.textContent="Notebook could not load. Close and reopen to retry.";status.hidden=false;}},15000);
  }
  function accountChanged(e){
    const owner=raw=>{try{const a=JSON.parse(raw||"{}");return a.token||a.cookie===true?String(a.user?.id||"guest"):"guest";}catch{return "guest";}};
    if(e.type==="learn-study-owner-change"||(e.key==="cpp-refresh-account-v1"&&owner(e.oldValue)!==owner(e.newValue))){driveStatus?.();close();}
  }
  function resized(){
    if(!grip)return;
    const mobile=compact();
    if(wasCompact!==null&&mobile!==wasCompact){
      // Avoid a hidden native PDF surface after orientation changes. Reset to
      // an appropriate split or one-tap focus on especially short phones.
      focus=false;host.classList.remove("study-focus");
      if(maximize){glyph(maximize,"maximize");maximize.setAttribute("aria-pressed","false");}
      setExpanded(mobile&&innerHeight<650&&!notebookOnly);
    }
    wasCompact=mobile;
    grip.setAttribute("aria-orientation",mobile?"horizontal":"vertical");
    grip.setAttribute("aria-valuemax",mobile?"75":"70");grip.setAttribute("aria-valuenow",String(mobile?lastHeight:lastWidth));
    changed();
  }
  function message(e){
    if(e.origin!==location.origin||e.source!==frame?.contentWindow||!e.data||typeof e.data!=="object")return;
    if(e.data.type==="som-notebooks:ready"){ready=true;clearTimeout(deadline);reserve();status.hidden=true;if(active&&(context||quickNoteOnly))setContext(context);}
    if(!active)return;
    if(e.data.type==="som-notebooks:error"){
      openedKey=null;if(quickNoteOnly&&!quickOpened)quickSent=false;if(sourceButton)sourceButton.disabled=true;status.hidden=false;status.replaceChildren(document.createTextNode(String(e.data.message||"Could not open notebook").slice(0,200)+" "));
      status.append(button("Retry contextual notebook","Retry",()=>setContext(context,true)),button("Open Drive settings","Storage",showConnect));
    }
    if(e.data.type==="som-notebooks:opened"&&contextKey(e.data)===contextKey(context)){
      openedKey=contextKey(context);status.hidden=true;if(sourceButton)sourceButton.disabled=!sessionWritable;
    }
    if(e.data.type==="som-notebooks:referenced"){status.hidden=false;status.textContent="Source saved in your notebook.";setTimeout(()=>{if(status?.textContent==="Source saved in your notebook.")status.hidden=true;},2500);}
    if(e.data.type==="som-notebooks:quick-note-opened"&&quickNoteOnly&&e.data.requestId===quickNoteRequestId){
      quickOpened=true;status.hidden=true;
    }
    if(e.data.type==="som-notebooks:connect"){if(quickNoteOnly&&!quickOpened)quickSent=false;showConnect();}
    if(e.data.type==="som-notebooks:membership"){if(quickNoteOnly){quickSent=false;status.hidden=false;status.replaceChildren(document.createTextNode("New quick notes require membership. "),button("Retry workspace access","Retry",retryQuickAccess));}import("/c++/membership-learn.mjs").then(m=>m.showLearnMembership()).catch(()=>{}); }
  }
  function saveSource(){
    if(!active||!ready||!context||sessionPending||!sessionWritable||writeSession&&!writeSession.stillCurrent())return;
    const source=sourceProvider?.(context)||context;
    if(!source?.sourceUrl)return;
    function send(value){
      frame?.contentWindow?.postMessage({type:"som-notebooks:reference",context:value},location.origin);
      status.hidden=false;status.textContent="Adding source reference…";
    }
    if(source.sourceVideo&&source.sourceTime==null){
      status.hidden=false;status.replaceChildren(document.createTextNode("Enter the current video time (mm:ss or hh:mm:ss): "));
      const field=document.createElement("input");field.type="text";field.placeholder="12:34";field.setAttribute("aria-label","Video timestamp");
      const save=button("Save video timestamp","Save",()=>{
        const time=parseStudyTime(field.value);
        if(time===null){field.setCustomValidity("Enter seconds, mm:ss or hh:mm:ss.");field.reportValidity();return;}
        if(Number.isSafeInteger(source.sourceMinTime)&&time<source.sourceMinTime||Number.isSafeInteger(source.sourceMaxTime)&&time>=source.sourceMaxTime){field.setCustomValidity("Enter a timestamp within this video clip.");field.reportValidity();return;}
        const u=new URL(source.sourceUrl);u.searchParams.set("noteTime",String(time));
        send({...source,sourceTime:time,sourceUrl:u.href});
      });
      field.addEventListener("input",()=>field.setCustomValidity(""));
      field.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();save.click();}});
      status.append(field,save,button("Cancel video timestamp","Cancel",()=>{status.hidden=true;}));field.focus();
    }else send(source);
  }
  const primary=(label,act)=>{const b=button(label,label,act);b.classList.add("primary");return b;};
  const refreshGuestAuth=()=>{if(active&&!driveStatus?.()?.owner)guestStatus();};
  function guestStatus(){
    const provider=window.learnAuthProvider||document.body.dataset.authProvider;
    const label=provider==="google"?"Continue with Google":provider==="github"?"Sign in with GitHub":"Sign in";
    status.hidden=false;status.replaceChildren(document.createTextNode("Sign in to Learn to open your notebook. "));
    if(provider==="google"&&googleSignIn)status.append(primary(label,()=>googleSignIn()));
    else{const link=document.createElement("a");link.className="btn primary";link.textContent=label;link.href=loginHref?.()||"/c++/#/settings";status.append(link);}
    if(!provider&&!authConfigRequested){
      authConfigRequested=true;
      fetch("https://api.societyofmind.co/auth-config",{cache:"no-store",credentials:"omit"}).then(r=>r.ok?r.json():null).then(x=>{
        if(x?.authProvider==="google"||x?.authProvider==="github"){
          window.learnAuthProvider=x.authProvider;window.dispatchEvent(new Event("learn-auth-provider-change"));
        }
      }).catch(()=>{});
    }
  }
  function showConnect(problem=""){
    if(typeof problem!=="string")problem="";
    status.hidden=false;
    const session=driveStatus?.();
    if(!session?.owner){guestStatus();return;}
    const learnGoogle=(window.learnAuthProvider||document.body.dataset.authProvider)==="google";
    if(session.google||learnGoogle){
      // One Google sign-in for Learn and its notebooks.
      status.replaceChildren(document.createTextNode((problem||(session.disconnected?"Notebook sync is off on this device.":session.workspaceConnected?"Your notebook is saved in your Google Drive.":"Continue with Google once to open your notebook. It stays in your own Google Drive."))+" "));
      if(session.workspaceConnected)status.append(button("Turn off notebook sync on this device","Turn off on this device",async()=>{try{await disconnectDrive();frame?.contentWindow?.postMessage({type:"som-notebooks:clear"},location.origin);openedKey=null;if(sourceButton)sourceButton.disabled=true;showConnect();}catch(error){showConnect(String(error.message||"").slice(0,200));}}));
      else if(problem)status.append(primary("Try again",()=>{autoTried=false;setContext(context,true);}));
      else status.append(primary(session.disconnected?"Turn on":"Continue with Google",async()=>{
        if(!session.disconnected){googleSignIn();return;}
        status.textContent="Opening your notebook…";
        try{await connectDrive({interactive:true,allowCreate:false});status.hidden=true;setContext(context,true);}catch(error){showConnect(String(error.message||"").slice(0,260));}
      }));
      status.append(button("Close notebook connection","Close",()=>{status.hidden=true;}));
      return;
    }
    status.replaceChildren(document.createTextNode(session?.workspaceConnected?
      "Connected to "+String(session.displayName||"Google Drive")+". "+(session.needsAuthorization?"Reconnect to resume syncing. Your local work is retained. ":"Your notebook stays in your private workspace. "):
      "Keep this notebook private in your own Google Drive. "));
    const label=session?.workspaceConnected?"Reconnect Google Drive":"Connect Google Drive";
    const connect=button(label,label,async()=>{
      if(!connectDrive){status.textContent="Drive connection unavailable.";return;}
      connect.disabled=true;
      try{await connectDrive({interactive:true,allowCreate:false});status.hidden=true;setContext(context,true);}
      catch(error){
        const message=String(error.message||"Drive connection not completed").slice(0,260);
        showConnect();status.prepend(document.createTextNode(message+" "));
        if(message.startsWith("No private workspace is visible")&&sessionWritable&&!sessionPending){
          const create=button("Create private workspace","Create private workspace",async()=>{
            create.disabled=true;
            try{await connectDrive({interactive:true,allowCreate:true});status.hidden=true;setContext(context,true);}
            catch(e){showConnect();status.prepend(document.createTextNode(String(e.message||"Workspace creation did not finish").slice(0,260)+" "));}
            finally{create.disabled=false;}
          });
          status.append(document.createTextNode("If you already use Notebooks, reconnect the same account and app registration instead. "),create);
        }
      }
      finally{connect.disabled=false;}
    });
    status.append(connect);
    if(session?.workspaceConnected&&disconnectDrive){
      const disconnect=button("Disconnect Drive on this device","Disconnect on this device",()=>{
        status.replaceChildren(document.createTextNode("Disconnect stops syncing on this device. Existing files and unsynced local work remain intact. Google’s wider account grant is unchanged. "));
        status.append(button("Keep Drive connected","Cancel",showConnect),button("Confirm disconnect","Disconnect",async()=>{
          try{await disconnectDrive();frame?.contentWindow?.postMessage({type:"som-notebooks:clear"},location.origin);openedKey=null;if(sourceButton)sourceButton.disabled=true;showConnect();}
          catch(error){showConnect();status.prepend(document.createTextNode(String(error.message||"Could not disconnect").slice(0,200)+" "));}
        }));
      });
      status.append(disconnect);
    }
    status.append(button("Hide storage settings","Close",()=>{status.hidden=true;}));
  }
  async function retryQuickAccess(){
    if(!active||!quickNoteOnly)return;
    const epoch=++sessionEpoch;sessionPending=true;sessionWritable=false;quickSent=false;
    try{const grant=await (await import("/c++/membership-learn.mjs")).beginLearnWorkspace();if(!active||epoch!==sessionEpoch)return;writeSession=grant;sessionWritable=grant.writable&&grant.stillCurrent();}
    catch{if(!active||epoch!==sessionEpoch)return;writeSession=null;sessionWritable=false;}
    if(active&&epoch===sessionEpoch){sessionPending=false;setContext(context,true);}
  }
  async function open(){
    if(active||(!context&&!quickNoteOnly))return;
    const epoch=++sessionEpoch;sessionWritable=false;sessionPending=true;writeSession=null;
    // The callback may collapse the checklist, but never remounts the lesson.
    onOpen();
    if(!panel)mount();
    active=true;autoTried=false;window.addEventListener("learn-auth-provider-change",refreshGuestAuth);panel.hidden=false;grip.hidden=notebookOnly;host.classList.add("study-mode-open");
    wasCompact=compact();setExpanded(wasCompact&&innerHeight<650&&!notebookOnly);
    buttonNode?.setAttribute("aria-pressed","true");changed();if(ready)setContext(context);
    try{const grant=await (await import("/c++/membership-learn.mjs")).beginLearnWorkspace();
      if(!active||epoch!==sessionEpoch)return;
      writeSession=grant;sessionWritable=grant.writable&&grant.stillCurrent();
    }catch{if(!active||epoch!==sessionEpoch)return;sessionWritable=false;}
    sessionPending=false;if(ready)setContext(context,true);
  }
  function close(){
    if(!active)return;active=false;++sessionEpoch;sessionPending=false;sessionWritable=false;writeSession=null;window.removeEventListener("learn-auth-provider-change",refreshGuestAuth);focus=expanded=false;openedKey=null;
    if(maximize){glyph(maximize,"maximize");maximize.setAttribute("aria-pressed","false");}
    if(expand){glyph(expand,"maximize");expand.setAttribute("aria-expanded","false");}
    host.classList.remove("study-mode-open","study-focus","study-expanded");
    if(ready&&frame?.contentWindow)frame.contentWindow.postMessage({type:"som-notebooks:clear"},location.origin);
    if(panel)panel.hidden=true;if(grip)grip.hidden=true;
    buttonNode?.setAttribute("aria-pressed","false");onClose();changed();
    // Keep the editor runtime mounted; it clears private content on close and
    // retains its already durable local journal. Destroy only with the host.
    if(!ready){disposeMounted();}
    buttonNode?.focus({preventScroll:true});
  }
  function disposeMounted(){
    clearTimeout(deadline);observer?.disconnect();window.removeEventListener("message",message);window.removeEventListener("resize",resized);window.removeEventListener("storage",accountChanged);window.removeEventListener("learn-study-owner-change",accountChanged);
    panel?.remove();grip?.remove();panel=grip=frame=null;ready=false;openedKey=null;
  }
  function dispose(){window.removeEventListener("learn-auth-provider-change",refreshGuestAuth);close();disposeMounted();}
  function attachButton(parent,before){
    if(!buttonNode){buttonNode=icon(button("My notebook","",()=>active?close():open()));buttonNode.classList.add("study-notebook-button");buttonNode.setAttribute("aria-pressed",String(active));}
    parent.insertBefore(buttonNode,before||null);return buttonNode;
  }
  return {setContext,attachButton,open,close,dispose,get active(){return active}};
}
export function openNotebookDialog(context){
  styles();const dialog=document.createElement("dialog");dialog.className="study-notebook-dialog";dialog.setAttribute("aria-label","My notebook");
  document.body.append(dialog);dialog.showModal();
  const host=createStudyHost(dialog,{notebookOnly:true,onClose:()=>{dialog.close();dialog.remove();}});
  dialog.addEventListener("cancel",e=>{e.preventDefault();host.close();});
  host.setContext(context);host.open();return host;
}

// A launcher proof can only surface an explicit entry. The user's second
// action opens the ordinary private editor, never inventing course context or
// silently requesting Google Drive on app launch.
const seenNativeQuickNotes=new Set();
export async function showNativeQuickNoteEntry(){
  if(window!==window.top||typeof window.tabletTakeQuickNote!=="function")return;
  let result;try{result=await window.tabletTakeQuickNote();}catch{return;}
  const id=result?.requestId;
  if(typeof id!=="string"||!/^[-A-Za-z0-9_]{16,128}$/.test(id)||seenNativeQuickNotes.has(id))return;
  seenNativeQuickNotes.add(id);
  if(document.querySelector(".native-quick-note-entry[open]"))return;
  const dialog=document.createElement("dialog");dialog.className="native-quick-note-entry";dialog.setAttribute("aria-label","Quick Note");
  const title=document.createElement("h2");title.textContent="Quick Note";
  const detail=document.createElement("p");detail.textContent="Open an ordinary private notebook. Your course and lesson progress stay unchanged.";
  dialog.append(title,detail);
  const close=()=>{dialog.close();dialog.remove();};
  dialog.append(button("Cancel quick note","Cancel",close),button("Open Quick Note","Open Quick Note",async()=>{
    close();await openQuickNoteDialog(id);
  }));
  dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
  document.body.append(dialog);dialog.showModal();
}
export async function openQuickNoteDialog(requestId=crypto.randomUUID()){
  if(typeof requestId!=="string"||!/^[-A-Za-z0-9_]{16,128}$/.test(requestId))return null;
  const drive=await import("/c++/drive-session.mjs");
  const account=()=>{try{return JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"{}")||{};}catch{return {};}};
  const owner=()=>{const a=account();return (a.cookie===true||a.token)&&/^[0-9]{1,20}$/.test(String(a.user?.id))?String(a.user.id):"guest";};
  drive.bindStudyDriveHost({owner,googleSub:()=>account().user?.provider==="google"?account().user.googleSub:null});
  styles();const dialog=document.createElement("dialog");dialog.className="study-notebook-dialog";dialog.setAttribute("aria-label","Quick Note");
  document.body.append(dialog);dialog.showModal();
  const host=createStudyHost(dialog,{notebookOnly:true,quickNoteOnly:true,quickNoteRequestId:requestId,onClose:()=>{dialog.close();dialog.remove();}});
  dialog.addEventListener("cancel",e=>{e.preventDefault();host.close();});
  host.open();return host;
}
