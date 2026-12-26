// A course notebook in Learn is one page per day. The day and each of its
// lessons start with an ordinary text box, five lines apart: it can be moved,
// edited or deleted like any other. They are written when a day is first
// reached, so starting a course does not send hundreds of small files to Drive.
import {createTextObject,textLayout} from './objects.js';
import {ensureFonts,DEFAULT_FONT} from './fonts.js';
import {NOTE_SIZE,MIN_SPACING,MAX_SPACING,cleanPaper} from './paper.js';
import {sha256} from './library.js';
export const HALF_SPACING=(MIN_SPACING+MAX_SPACING)/2,TEXT_SIZE=12/NOTE_SIZE.width,LINES_AFTER=5;
const LEAST=Math.ceil(NOTE_SIZE.width/HALF_SPACING),MOST=Math.floor(1440/HALF_SPACING),ROWS=3;
export const gridPaper=rows=>{const p=cleanPaper({width:NOTE_SIZE.width,height:NOTE_SIZE.height,spacing:HALF_SPACING,margin:NOTE_SIZE.width/16,color:'#fffdf8'});return {...p,height:Math.round(Math.max(LEAST,Math.min(MOST,rows))*p.spacing*100)/100};};
/** Paper for a day before its headings are measured. */
export const dayPaper=lessons=>gridPaper(1+(lessons+1)*(ROWS+LINES_AFTER));
const short=async text=>(await sha256(new TextEncoder().encode(text))).slice(0,16);
export const headingId=async(dayId,topicId='')=>'heading-'+await short(dayId)+'-'+(topicId?await short(topicId):'day');
const isHeading=o=>o.id.startsWith('heading-'),sameHeading=(o,id)=>o.id===id||o.id.startsWith(id+'-m');
/** The id a heading keeps when added space carries it to the next page. */
export const movedHeadingId=id=>id.replace(/-m\d+$/,'')+'-m'+Date.now();
// Notebooks made before this layout have a page per lesson and keep it.
export const byDay=doc=>!!doc?.course&&(!doc.pages.some(p=>p.context?.topicId)||(doc.objects||[]).some(isHeading));
export const dayOnly=({topicId,topicTitle,conceptIds,sourceUrl,sourceLabel,sourceVideo,sourcePage,sourceTime,sections,...day})=>day;
export function dayEntries(sections){
 const days=new Map();for(const s of sections){if(!days.has(s.dayId))days.set(s.dayId,{context:dayOnly(s),lessons:new Set()});if(s.topicId)days.get(s.dayId).lessons.add(s.topicId);}
 return [...days.values()].map(({context,lessons})=>({context,template:'grid',paper:dayPaper(lessons.size)}));
}
/** Rows for each heading on as few sheets as possible, five lines after each. */
export function layHeadings(heights){
 const sheets=[{rows:1,items:[]}];for(const [index,h] of heights.entries()){let s=sheets.at(-1);if(s.items.length&&s.rows+h+LINES_AFTER>MOST)sheets.push(s={rows:1,items:[]});s.items.push({index,row:s.rows});s.rows+=h+LINES_AFTER;}return sheets;
}
const lessonsOf=(sections,dayId)=>[...new Map(sections.filter(s=>s.dayId===dayId&&s.topicId).map(s=>[s.topicId,s])).values()];
/** Days whose headings were written, including any the learner has deleted. */
export async function headedDays(library,doc){
 const done=new Set((await library.events(doc.id)).filter(e=>e.kind==='object-add'&&isHeading(e.payload.object)).map(e=>e.payload.object.id.split('-')[1])),out=new Set();
 for(const dayId of new Set(doc.pages.map(p=>p.context?.dayId).filter(Boolean)))if(done.has(await short(dayId)))out.add(dayId);return out;
}
let measuring=null;
/** Writes a day's missing headings. Returns the updated notebook, or null. */
export async function writeHeadings({library,ink,inkId,doc,dayId,sections}){
 const pages=doc.pages.filter(p=>p.context?.dayId===dayId);if(!byDay(doc)||!pages.length)return null;
 const before=new Set((await library.events(doc.id)).filter(e=>e.kind==='object-add').map(e=>e.payload.object.id)),day=pages[0].context,
  wanted=[{id:await headingId(dayId),text:'# '+day.dayTitle}];for(const s of lessonsOf(sections,dayId))wanted.push({id:await headingId(dayId,s.topicId),text:'## '+(s.topicTitle||'Lesson')});
 const missing=wanted.filter(w=>!before.has(w.id));if(!missing.length)return null;
 await ensureFonts([DEFAULT_FONT]);measuring||=document.createElement('canvas').getContext('2d');
 const unit=gridPaper(0),scale=2,W=unit.width*scale,H=2000,items=missing.map(({id,text})=>{const object={...createTextObject(text,{x:.06,y:0,w:.88,h:.03,fontSize:TEXT_SIZE}),id};return {object,points:textLayout(measuring,object,W,H).requiredHeight*H/scale};}),
  sheets=layHeadings(items.map(i=>Math.ceil(i.points/unit.spacing)));
 // Somewhere already used is left as it is; what is new follows on its own page.
 const marked=new Set((doc.objects||[]).map(o=>o.pageId));let used=pages.some(p=>marked.has(p.id));for(const p of used?[]:pages)if((await ink.getPage(inkId,p.id)).length){used=true;break;}
 let after=pages.at(-1).id,updated=doc;const objects=[];
 for(const [n,sheet] of sheets.entries()){
  let page=!n&&!used?pages[0]:null;const need=gridPaper(sheet.rows);
  if(!page){const known=new Set(updated.pages.map(p=>p.id));updated=await library.addPage(doc.id,'grid',after,{context:dayOnly(day),paper:need});page=updated.pages.find(p=>!known.has(p.id));after=page.id;}
  else if(!page.paper||page.paper.height<need.height)updated=await library.setPagesPaper(doc.id,[{id:page.id,paper:need}]);
  const {height,spacing}=updated.pages.find(p=>p.id===page.id).paper;
  for(const {index,row} of sheet.items){const {object,points}=items[index];objects.push({...object,pageId:page.id,y:row*spacing/height,h:Math.min(1,points/height)});}
 }
 return library.addHeadings(doc.id,objects);
}
/** Where a day or lesson starts now, wherever its heading has been moved. */
export async function findHeading(doc,dayId,topicId){
 const order=new Map(doc.pages.map((p,i)=>[p.id,i]));
 for(const id of [...(topicId?[await headingId(dayId,topicId)]:[]),await headingId(dayId)]){const o=(doc.objects||[]).filter(o=>sameHeading(o,id)&&order.has(o.pageId)).sort((a,b)=>order.get(a.pageId)-order.get(b.pageId))[0];if(o)return o;}
 return null;
}
// Opening a lesson keeps a plain link to it. A page, a time or any other source
// was saved by the learner.
const saved=r=>r.kind!=='web'||r.pdfPage!=null||r.timestamp!=null||!!r.excerpt||!String(r.url).startsWith('https://learn.societyofmind.co/c++/?');
/** Nothing has been written in it: only what Learn itself put there. */
export async function untouched(doc,ink){
 if((doc.objects||[]).some(o=>!isHeading(o))||(doc.trashPages||[]).length||doc.locked||doc.pages.some(p=>!p.id.startsWith('section-')||p.bookmarked||p.outlineTitle)||(doc.sections||[]).some(s=>!s.course||s.type!=='handwritten'||Object.keys(s.records||{}).length)||Object.entries(doc.study||{}).some(([key,v])=>key==='references'?v.some(saved):Array.isArray(v)?v.length:v&&typeof v==='object'?Object.keys(v).length:v))return false;
 return !(await ink.pageIds(doc.id)).length;
}
