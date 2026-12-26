// Course notebooks in Learn: each lesson's part starts under its own heading,
// and space can be added between two pieces of content.
import {movedHeadingId,byDay} from './learn-headings.js';
import {pageGeometry,DEFAULT_SPACING,MAX_SPACING} from './paper.js';
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};

/** First page of every day and lesson, from what each page already knows. */
export function lessonStarts(doc,headed=null){
 if(!doc?.course)return [];const out=[],days=new Set(),topics=new Set();
 for(const p of doc.pages){
  const c=p.context;if(!c?.dayId||headed?.has(c.dayId))continue;const key=c.dayId+'\0'+(c.topicId||''),day=!days.has(c.dayId),topic=!!c.topicId&&!topics.has(key);days.add(c.dayId);topics.add(key);
  if(day||topic)out.push({pageId:p.id,day:day?c.dayTitle:'',topic:topic?c.topicTitle||'':''});
 }
 return out;
}
export const lessonDays=(doc,headed)=>lessonStarts(doc,headed).filter(s=>s.day).map(s=>({level:1,text:s.day,pageId:s.pageId,x:0,y:-1,lesson:true}));
const HEIGHT={day:58,topic:44},PAD=14;
// Until a day has its own heading (learn-headings.js), and in notebooks made with
// a page per lesson, the view shows one. Fixed heights keep hundreds cheap.
export function showLessonHeadings(continuous,doc,titleBlock,headed=null){
 const starts=lessonStarts(doc,headed),all=lessonStarts(doc),insets=continuous.insets,signature=doc.id+JSON.stringify(starts);
 let info=titleBlock.querySelector('.lesson-info');
 if(!all.length)info?.remove();else{const days=all.filter(s=>s.day).length,text=days+(days===1?' day':' days')+' · Course notebook · kept in Learn, in your Google Drive';if(!info)titleBlock.querySelector('textarea').after(info=make('p','lesson-info'));if(info.textContent!==text)info.textContent=text;}
 if(!starts.length){for(const k of [...insets.keys()])if(k.startsWith('lesson:'))continuous.setInset(k,null,null);continuous.lessonSignature='';return;}
 if(continuous.lessonSignature===signature&&insets.has('lesson:'+starts[0].pageId))return;
 for(const [k,v] of [...insets])if(k.startsWith('lesson:')){v.element.remove();insets.delete(k);}
 for(const s of starts){
  const element=make('header','page-inset lesson-heading');if(s.day)element.append(make('h2','',s.day));if(s.topic)element.append(make('h3','',s.topic));
  const height=PAD+(s.day?HEIGHT.day:0)+(s.topic?HEIGHT.topic:0);element.style.height=height+'px';
  insets.set('lesson:'+s.pageId,{pageId:s.pageId,y:0,element,height});continuous.root.append(element);
 }
 continuous.lessonSignature=signature;continuous.relayout();
}
/** Opening a day or lesson lands on its heading, also below the contents. */
export function goToLesson(continuous,pageId,smooth=false){
 const at=continuous.insets.get('lesson:'+pageId)?.element.offsetTop??continuous.topOf(pageId,0);if(!Number.isFinite(at))return;
 continuous.area.scrollTo({top:Math.max(0,at),behavior:smooth?'smooth':'instant'});
}

const EPS=1e-6,MAX_PAGES=5;
// The same whole number of rows per page that the paper draws.
const lineOf=page=>1/Math.max(1,Math.round(pageGeometry(page).height/Math.min(MAX_SPACING,page.paper?.spacing||DEFAULT_SPACING)));
/** Where everything below y goes when `amount` page heights open up there.
 *  Items keep their arrangement; what no longer fits starts the next page. */
export function planSpace(items,y,amount,line){
 const moved=items.filter(i=>(i.top+i.bottom)/2>=y),steps=v=>Math.round(v/line)*line;amount=Math.min(MAX_PAGES,Math.max(line,amount));
 if(!moved.length)return {pages:Math.max(1,Math.round(amount)),moves:[]};
 const top=Math.min(y,...moved.map(i=>i.top)),bottom=Math.max(...moved.map(i=>i.bottom)),start=y+amount,first=Math.floor(start+EPS),shift=steps(start-first-y);
 // The cut between this page and the next never goes through an item.
 let cut=1-shift;
 if(bottom>cut+EPS){for(let again=true;again;){again=false;for(const i of moved)if(i.top<cut-EPS&&i.bottom>cut+EPS){cut=i.top;again=true;}}}
 const rest=moved.filter(i=>bottom>1-shift+EPS&&i.top>=cut-EPS),lead=rest.length?Math.min(...rest.map(i=>i.top)):0,low=rest.length?Math.max(...rest.map(i=>i.bottom)):0;
 const restShift=-lead+Math.min(line,Math.max(0,1-(low-lead))),here=new Set(rest),stay=moved.filter(i=>!here.has(i)),up=stay.length&&top+shift<0?-(top+shift):0;
 return {pages:first+(rest.length?1:0),moves:[...stay.map(item=>({item,page:first,dy:shift+up})),...rest.map(item=>({item,page:first+1,dy:restShift}))]};
}

const TIP='learn-space-tip';
// A move states the whole box.
const boxAt=({x,w,h:was},y,h=was)=>{h=Math.max(.01,Math.min(1,h));return {x,w,h,y:Math.max(0,Math.min(1-h,y))};};
/** A longer page for a notebook kept by day, or null when it would be too long.
 *  Heights are stored as parts of the page, so what stays put is rescaled too. */
export function growPage(page,amount){
 const paper=page.paper;if(!paper||paper.backgroundId||paper.height<paper.width)return null;const line=lineOf(page),lines=Math.max(1,Math.round(amount/line)),rows=Math.round(1/line)+lines,height=Math.round(rows*paper.height*line*100)/100;
 return height>1440?null:{paper:{...paper,height},scale:paper.height/height,added:lines*line};
}
export function createSpaceTool({continuous,library,ink,courses,inkDocumentId,editOrder,history,getDoc,setDoc,canEdit,busy,commit,refresh,addPage,toast,onEnd}){
 let layer=null,line=null,handle=null,spot=null,drag=null,timer=0;
 const active=()=>!!layer;
 function place(at){spot=at;const row=continuous.rows.find(r=>r.key===at.key);if(!row)return;line.hidden=false;Object.assign(line.style,{left:continuous.leftOf(row.w)+'px',width:row.w+'px',top:row.top+(at.y-row.start)*row.fullH+'px'});}
 function stop(){if(!layer)return;clearInterval(timer);layer.remove();layer=line=handle=spot=drag=null;onEnd();}
 function preview(row,y){
  // A picture of what is below the line slides down; the notes move on release.
  const h=(row.end-y)*row.fullH,canvas=make('canvas','space-below'),scale=Math.min(2,devicePixelRatio||1);canvas.width=Math.max(1,row.w*scale);canvas.height=Math.max(1,h*scale);
  const sources=row.key===continuous.activeKey?[...continuous.frame.querySelectorAll('canvas')]:[continuous.views.get(row.key)?.canvas].filter(Boolean),ctx=canvas.getContext('2d');
  for(const s of sources)if(s.width>1)try{ctx.drawImage(s,0,y*s.height,s.width,(row.end-y)*s.height,0,0,canvas.width,canvas.height);}catch{}
  const gap=make('div','space-gap');gap.append(make('span'));const top=line.offsetTop,left=line.style.left;
  Object.assign(canvas.style,{left,top:top+'px',width:row.w+'px',height:h+'px'});Object.assign(gap.style,{left,top:top+'px',width:row.w+'px',height:'0px'});layer.append(canvas,gap);return {canvas,gap};
 }
 function pull(clientY){if(!drag)return;drag.clientY=clientY;const y=clientY-continuous.root.getBoundingClientRect().top,px=Math.max(0,Math.min(MAX_PAGES*drag.row.fullH,y-drag.from));drag.px=px;
  if(px>6&&!drag.view)drag.view=preview(drag.row,spot.y);if(!drag.view)return;drag.view.gap.style.height=px+'px';drag.view.canvas.style.transform='translateY('+px+'px)';handle.style.transform='translate(-50%,calc(-50% + '+px+'px))';
  const lines=Math.max(1,Math.round(px/drag.row.fullH/drag.line));drag.view.gap.firstChild.textContent=px>30?lines+(lines===1?' line':' lines'):'';}
 function start(){
  if(layer){stop();return;}
  endDemo?.();try{localStorage.setItem(TIP,'1');}catch{}
  layer=make('div','space-layer');line=make('div','space-line');line.hidden=true;handle=make('button','space-handle','↕');handle.type='button';handle.title='Drag down to add space';handle.setAttribute('aria-label','Add space here. Press the down arrow for one line, Enter for five.');
  line.append(handle,make('span','space-hint','Drag down'));layer.append(line);continuous.root.append(layer);
  const rowAt=e=>{const at=continuous.locate(e.clientX,e.clientY);return at&&{...at};};
  layer.addEventListener('pointermove',e=>{if(drag){e.preventDefault();pull(e.clientY);}else if(e.pointerType==='mouse'){const at=rowAt(e);if(at)place(at);}});
  layer.addEventListener('pointerdown',e=>{
   if(e.button!==0||drag)return;e.preventDefault();const near=!line.hidden&&spot&&Math.abs(e.clientY-line.getBoundingClientRect().top)<28;
   if(!near){const at=rowAt(e);if(!at)return;place(at);}
   const row=continuous.rows.find(r=>r.key===spot.key),page=getDoc()?.pages.find(p=>p.id===spot.id);if(!row||!page)return;
   layer.setPointerCapture(e.pointerId);drag={row,line:lineOf(page),from:line.offsetTop,px:0,pointer:e.pointerId};line.classList.add('pulling');
   // Holding near the edge keeps going, so a large space needs one pull.
   timer=setInterval(()=>{const r=continuous.area.getBoundingClientRect();if(drag?.clientY>r.bottom-36){continuous.area.scrollTop+=14;pull(drag.clientY);}},30);
  });
  const end=e=>{if(!drag||e.pointerId!==drag.pointer)return;clearInterval(timer);const {px,row,view}=drag,at=spot;drag=null;line?.classList.remove('pulling');
   if(e.type==='pointercancel'||px<10){view?.canvas.remove();view?.gap.remove();handle.style.transform='';return;}
   void insert(at.id,at.y,px/row.fullH).catch(error=>toast(error.message)).finally(stop);};
  layer.addEventListener('pointerup',end);layer.addEventListener('pointercancel',end);
  handle.addEventListener('keydown',e=>{const n=e.key==='ArrowDown'?1:e.key==='Enter'?5:0;if(e.key==='Escape'){e.preventDefault();stop();}else if(n&&spot){e.preventDefault();const page=getDoc().pages.find(p=>p.id===spot.id);void insert(spot.id,spot.y,n*lineOf(page)).catch(error=>toast(error.message)).finally(stop);}});
  // Ready for the keyboard too: the line starts in the middle of the view.
  const r=continuous.area.getBoundingClientRect(),at=continuous.locate(r.left+r.width/2,r.top+r.height/2);if(at)place(at);
 }
 // Everything done inside becomes one step in the order of edits.
 async function grouped(work){
  // The same lists throughout: a redo in progress is still holding them.
  const {past,future}=editOrder,later=[...future];let entries=[];
  await editOrder.together(async()=>{const mine=editOrder.group;try{await work();}finally{entries=editOrder.past.filter(e=>e.group===mine);const rest=editOrder.past.filter(e=>e.group!==mine);past.splice(0,past.length,...rest);future.splice(0,future.length,...later);editOrder.past=past;editOrder.future=future;}});
  return entries;
 }
 async function insert(pageId,y,amount,redoing=false){
  if(!canEdit()||busy())throw Error('Finish the current edit first.');await commit();let doc=getDoc();const page=doc.pages.find(p=>p.id===pageId);if(!page)return;
  if(continuous.rows.some(r=>r.id===pageId&&r.start>0))throw Error('Space cannot be added on a page with a meeting in it.');
  const inkId=inkDocumentId(doc),strokes=await ink.getPage(inkId,pageId),objects=(doc.objects||[]).filter(o=>o.pageId===pageId&&!o.paperBackground);
  const items=[...strokes.map(s=>({s,top:Math.min(...s.points.map(p=>p.y)),bottom:Math.max(...s.points.map(p=>p.y))})),...objects.map(o=>({o,top:o.y,bottom:Math.min(1,o.y+o.h)}))];
  const grown=byDay(doc)&&growPage(page,amount);
  if(grown){
   const at=i=>(i.top+i.bottom)/2>=y?grown.added:0,entries=await grouped(async()=>{
    if(strokes.length)await ink.replaceStrokes(inkId,pageId,items.filter(i=>i.s).map(i=>({id:i.s.id,fragments:[{...i.s,points:i.s.points.map(p=>({...p,y:Math.min(1,(p.y+at(i))*grown.scale)}))}]})));
    for(const i of items.filter(i=>i.o)){const next=await library.updateObject(doc.id,i.o.id,boxAt(i.o,(i.o.y+at(i))*grown.scale,i.o.h*grown.scale));history.record(doc.id,pageId,i.o,next.objects.find(x=>x.id===i.o.id));}
    await library.setPagesPaper(doc.id,[{id:pageId,paper:grown.paper}]);
   }),record={entries,pages:[],paper:page.paper};record.take=redo=>redo?insert(pageId,y,amount,true):close(record,inkId,pageId);
   if(redoing){await refresh(pageId,[pageId]);return record;}
   editOrder.note({space:record},inkId,pageId);await refresh(pageId,[pageId]);return record;
  }
  const plan=planSpace(items,y,amount,lineOf(page)),clamp=v=>Math.max(0,Math.min(1,v)),media=new Map();
  for(const {item:{o},page:n} of plan.moves)if(o&&n&&o.assetHash){const bytes=await library.asset(doc.id,o.assetHash);if(!bytes)throw Error('An item below is not on this device yet. Sync, then try again.');media.set(o.id,bytes);}
  const pages=[pageId];for(let n=0;n<plan.pages;n++){const id=await addPage(doc,page,pages.at(-1));pages.push(id);}
  const entries=await grouped(async()=>{
   const shifted=({s},dy)=>({...s,points:s.points.map(p=>({...p,y:clamp(p.y+dy)}))}),here=plan.moves.filter(m=>m.item.s&&!m.page),away=plan.moves.filter(m=>m.item.s&&m.page);
   // Copies first, originals last: a failure can repeat a mark, never lose one.
   for(const m of away){const {id,...stroke}=shifted(m.item,m.dy);await ink.addStroke(inkId,pages[m.page],stroke);}
   for(const m of plan.moves.filter(m=>m.item.o)){const {o}=m.item;
    if(m.page){const {id,pageId:_,cleanup,...copy}=o,next=id.startsWith('heading-')?await library.addHeadings(doc.id,[{...copy,id:movedHeadingId(id),pageId:pages[m.page],y:clamp(o.y+m.dy)}]):await library.addObject(doc.id,pages[m.page],{...copy,y:clamp(o.y+m.dy)},{bytes:media.get(o.id)});history.record(doc.id,pages[m.page],null,next.objects.at(-1));await library.removeObject(doc.id,o.id);history.record(doc.id,pageId,o,null);}
    else{const next=await library.updateObject(doc.id,o.id,boxAt(o,o.y+m.dy));history.record(doc.id,pageId,o,next.objects.find(x=>x.id===o.id));}}
   if(away.length)await ink.erase(inkId,pageId,away.map(m=>m.item.s.id));
   if(here.length)await ink.replaceStrokes(inkId,pageId,here.map(m=>({id:m.item.s.id,fragments:[shifted(m.item,m.dy)]})));
  });
  // One entry stands for all of it, so one Undo closes the space again.
  const record={entries,pages:pages.slice(1)};record.take=redo=>redo?insert(pageId,y,amount,true):close(record,inkId,pageId);
  if(redoing)return record;
  editOrder.note({space:record},inkId,pageId);await refresh(pageId,pages);return record;
 }
 async function close(record,inkId,pageId){
  if(editOrder.past.some(e=>e.doc!==undefined&&record.pages.includes(e.page)&&!record.entries.includes(e)))throw Error('Undo the newer changes on the next page first.');
  const doc=getDoc();for(const e of [...record.entries].reverse()){if(e.kind==='ink')await ink.undo(e.doc,e.page);else await history.undo(e.doc,e.page);}
  if(record.paper)await library.setPagesPaper(doc.id,[{id:pageId,paper:record.paper}]);
  const now=await library.get(doc.id);for(const id of record.pages)if(!(now.objects||[]).some(o=>o.pageId===id)&&!(await ink.getPage(inkId,id)).length)await library.trashPage(doc.id,id);
  await refresh(pageId,[pageId]);
 }
 // A new notebook shows how to make room, on its own page: the lines below a
 // heading slide down and back. Nothing is written, and the pen works throughout.
 let endDemo=null;
 function demo(pageId,y){
  try{if(localStorage.getItem(TIP))return;}catch{return;}
  endDemo?.();const row=continuous.rowAt(pageId,y);if(!row||layer)return;
  const root=make('div','space-demo'),below=make('canvas','space-below'),gap=make('div','space-gap'),rule=make('div','space-line'),knob=make('span','space-handle','↕'),tip=make('div','space-tip'),left=continuous.leftOf(row.w)+'px',width=row.w+'px',top=row.top+(y-row.start)*row.fullH,h=(row.end-y)*row.fullH,scale=Math.min(2,devicePixelRatio||1),reach=Math.min(130,5*lineOf(getDoc().pages.find(p=>p.id===pageId))*row.fullH);
  below.width=Math.max(1,row.w*scale);below.height=Math.max(1,h*scale);const ctx=below.getContext('2d');
  for(const s of row.key===continuous.activeKey?continuous.frame.querySelectorAll('canvas'):[continuous.views.get(row.key)?.canvas])if(s?.width>1)try{ctx.drawImage(s,0,y*s.height,s.width,(row.end-y)*s.height,0,0,below.width,below.height);}catch{}
  Object.assign(below.style,{left,width,top:top+'px',height:h+'px'});Object.assign(gap.style,{left,width,top:top+'px',height:'0px'});Object.assign(rule.style,{left,width,top:top+'px'});rule.append(knob);
  const seen=()=>{try{localStorage.setItem(TIP,'1');}catch{}},say=make('p','');say.append('Need more room? Tap ',make('b','','Space'),' on the Insert tab, then pull down.');
  const tryIt=make('button','','Try it'),ok=make('button','','Got it');for(const b of [tryIt,ok])b.type='button';tryIt.onclick=()=>{seen();endDemo?.();start();};ok.onclick=()=>{seen();endDemo?.();};
  tip.setAttribute('role','note');tip.append(say,tryIt,ok);continuous.area.parentElement.append(tip);root.append(below,gap,rule);continuous.root.append(root);
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches,pose=n=>{const px=n*reach;gap.style.height=px+'px';below.style.transform='translateY('+px+'px)';knob.style.transform='translate(-50%,calc(-50% + '+px+'px))';},ease=t=>t<.5?2*t*t:1-(2-2*t)**2/2;
  let frame=0,begin=0;const tick=now=>{begin||=now;const t=(now-begin)/1000,k=t%3.4;if(t>=10.2){root.remove();return;}pose(k<.5?0:k<1.7?ease((k-.5)/1.2):k<2.4?1:k<3.1?1-ease((k-2.4)/.7):0);frame=requestAnimationFrame(tick);};
  if(still)pose(1);else frame=requestAnimationFrame(tick);
  // Writing or scrolling away ends the picture; the next new notebook shows it again.
  const area=continuous.area,away=()=>endDemo?.();area.addEventListener('pointerdown',away,{once:true});area.addEventListener('wheel',away,{once:true,passive:true});
  endDemo=()=>{cancelAnimationFrame(frame);root.remove();tip.remove();area.removeEventListener('pointerdown',away);area.removeEventListener('wheel',away);endDemo=null;};
 }
 return {start,stop,active,insert,demo,endDemo:()=>endDemo?.()};
}
