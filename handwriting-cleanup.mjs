// Recognized handwriting is normal vector ink in the existing sync schema.
// Page replacement happens only after a conservative local OCR plan succeeds.
import glyphs from "./vendor/handwriting/caveat-outline.mjs";
import {recognitionStatus,recognizeHandwriting,prepareRecognition} from "./handwriting-recognition.mjs";
import {planTextRegions,acceptedText,terminalMarkPreserved} from "./page-cleanup.mjs";
import {canLocalOCR,modelReady,startLocalOCR,DOWNLOAD_SIZE} from "./trocr.mjs";

export const CLEANUP_TOOL="handwriting-cleanup";
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const lineColor=[33,75,203];
export function handwritingSelection(marks,rect=[0,0,1,1]){
  const [l,t,r,b]=rect;
  return marks.filter(m=>m.brush==="pen"&&m.tool!==CLEANUP_TOOL&&m.opacity!==0&&
    Array.isArray(m.points)&&m.points.length>=2&&m.points.length%2===0&&finite(m.width)&&m.width>0&&m.width<=1&&
    m.points.some((x,i)=>i%2===0&&x>=l&&x<=r&&m.points[i+1]>=t&&m.points[i+1]<=b))
    .sort((a,b)=>a.created-b.created||a.inkId.localeCompare(b.inkId));
}
export function recognitionStrokes(marks){
  return marks.map(m=>({width:m.width,points:Array.from({length:m.points.length/2},(_,i)=>({x:m.points[2*i],y:m.points[2*i+1]}))}));
}
export function layoutCleanCopy(text,{page,aspect,x=.05,y=.05,size=.029,color=lineColor,id=()=>crypto.randomUUID(),created=Date.now()}={}){
  if(!Number.isSafeInteger(page)||page<1||!finite(aspect)||aspect<.04||aspect>25||
    ![x,y,size].every(finite)||x<0||x>.96||y<0||y>.97||size<.012||size>.1||
    !Array.isArray(color)||color.length!==3||!color.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw Error("Invalid copy placement");
  const value=String(text||"").normalize("NFC").trim().replace(/\t/g,"  ");
  if(!value)return [];
  if(value.length>400)throw Error("Use a shorter transcription (400 characters maximum).");
  const chars=[...value];
  const unsupported=chars.filter(c=>c!=="\n"&&!Object.hasOwn(glyphs,c));
  if(unsupported.length)throw Error("The handwriting font cannot render "+[...new Set(unsupported)].slice(0,8).join(" ")+". Edit unsupported characters first.");
  const maxWidth=.98-x,lines=[];
  let row=[],width=0;
  function newline(){lines.push(row);row=[];width=0;}
  for(const token of value.split(/(\n| +)/)){
    if(token==="\n"){newline();continue;}
    if(!token)continue;
    const wordWidth=[...token].reduce((sum,c)=>sum+(glyphs[c][0]*size),0);
    if(row.length&&!/^ +$/.test(token)&&width+wordWidth>maxWidth)newline();
    for(const c of token){
      const g=glyphs[c],advance=g[0]*size;
      if(width+advance>maxWidth&&row.length)newline();
      if(!row.length&&c===" ")continue;
      if(advance>maxWidth)throw Error("Choose a smaller text size or move the copy left.");
      row.push({g,x:x+width});width+=advance;
    }
  }
  if(row.length)newline();
  const marks=[];
  for(let n=0;n<lines.length;n++){
    const baseline=y+(1.05+n*1.48)*size/aspect;
    const outlines=[];let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const {g,x:gx} of lines[n])for(const contour of g[1]){
      const ring=[];
      for(let i=0;i<contour.length;i+=2){
        const px=gx+contour[i]*size,py=baseline-contour[i+1]*size/aspect;
        if(px<0||py<0||px>1||py>1)throw Error("The copy does not fit. Move it or reduce the text size.");
        l=Math.min(l,px);r=Math.max(r,px);t=Math.min(t,py);b=Math.max(b,py);ring.push(px,py);
      }
      if(ring.length>=6)outlines.push(ring);
    }
    if(!outlines.length)continue;
    // Ink-v2's standard non-native envelope has an odd number of contour
    // rings (2N-1). Use one zero-area closing ring, if required, rather
    // than a special metadata field or schema update. Appearance is unchanged.
    if(outlines.length%2===0)outlines.push([l,t,l,t,l,t]);
    const count=(outlines.length+1)/2,points=[],samples=[];
    for(let i=0;i<count;i++){points.push(l+(r-l)*(count===1?.5:i/(count-1)),(t+b)/2);samples.push(0,.5,-1,-1);}
    marks.push({inkId:id(),created:created+n,page,brush:"pen",tool:CLEANUP_TOOL,
      width:Math.max(.001,Math.min(.03,(b-t)*aspect*.3)),color:[...color],opacity:1,points,samples,outlines});
  }
  if(marks.length>64)throw Error("Use a shorter transcription or a smaller text size.");
  return marks;
}

const pointBounds=marks=>{
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(const m of marks)for(const ring of m.outlines||[])for(let i=0;i<ring.length;i+=2){l=Math.min(l,ring[i]);r=Math.max(r,ring[i]);t=Math.min(t,ring[i+1]);b=Math.max(b,ring[i+1]);}
  return {l,t,r,b};
};
const sameColor=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const prose=text=>/^[A-Za-z][A-Za-z'’ .,!?;:-]*[A-Za-z.!?,]$/.test(text)&&text.split(/ +/).filter(w=>/^[A-Za-z]{2,}[A-Za-z'’]*[.!?,]?$/.test(w)).length>=2&&text.replace(/[^A-Za-z]/g,'').length>=8&&text.length<=100;
export function pageRegions(marks){
  if(marks.length>5000||marks.reduce((n,m)=>n+(m.points?.length||0),0)>2000000)return [];
  const source=marks.map(m=>({id:m.inkId,tool:m.brush==="pen"&&m.tool!==CLEANUP_TOOL?"pen":"excluded",width:m.width,
    points:Array.from({length:(m.points||[]).length/2},(_,i)=>({x:m.points[2*i],y:m.points[2*i+1]})),
    nonHandwriting:m.tool===CLEANUP_TOOL||m.opacity!==1}));
  const byId=new Map(marks.map(m=>[m.inkId,m]));
  return planTextRegions(source).map(g=>({...g,marks:g.ids.map(id=>byId.get(id))})).filter(g=>g.marks.length>=3&&g.marks.every(m=>m&&Array.isArray(m.color)&&sameColor(m.color,g.marks[0].color)));
}
function fitCopy(text,group,page,aspect){
  const {x,y,w,h}=group.geometry,color=group.marks[0].color;
  for(let size=Math.min(.075,h*aspect*.95);size>=.012;size-=.0015){
    try{const marks=layoutCleanCopy(text,{page,aspect,color,x:Math.min(.96,x+.002),y:Math.min(.97,y+.001),size});const b=pointBounds(marks);
      // One text box per handwriting group: its recognized text travels
      // with the vector lettering so it can be edited later.
      if(marks.length===1&&b.l>=x&&b.t>=y&&b.r<=x+w&&b.b<=y+h)return [{...marks[0],text}];}
    catch{/* Preserve region if it cannot fit. */}
  }return [];
}
export async function planPageCleanup({page,aspect,marks,recognize,check=()=>true,onProgress=()=>{}}){
  const groups=pageRegions(marks),add=[],remove=[],originals=[];let accepted=0;
  for(let i=0;i<groups.length;i++){
    if(!check())return {cancelled:true,add:[],remove:[],originals:[],accepted:0,attempted:groups.length};
    const group=groups[i];onProgress(i,groups.length);
    if(group.marks.length>1600||group.marks.reduce((n,m)=>n+(m.points?.length||0),0)>200000||remove.length+group.marks.length>1600)continue;
    const result=await recognize(recognitionStrokes(group.marks),{pageWidth:600,pageHeight:600*aspect});
    if(!check())return {cancelled:true,add:[],remove:[],originals:[],accepted:0,attempted:groups.length};
    const text=acceptedText(result);if(!text||!prose(text)||!terminalMarkPreserved(group,text))continue;
    const copies=fitCopy(text,group,page,aspect);if(!copies.length)continue;
    add.push(...copies);remove.push(...group.ids.map(id=>({id,page})));originals.push(...group.marks);accepted++;
  }return {add,remove,originals,accepted,attempted:groups.length};
}
export async function automaticPageCleanup({page,aspect,marks,check=()=>true,signal,status=()=>{},confirmDownload=globalThis.confirm,bridge,ocrFactory=startLocalOCR}){
  if(!pageRegions(marks).length)return {add:[],remove:[],originals:[],accepted:0,attempted:0};
  const live=()=>check()&&!signal?.aborted;
  let local,native,declined=false;
  const engine=await recognitionStatus("en-US",bridge).catch(()=>({available:false,ready:false}));
  if(!live())return {add:[],remove:[],originals:[],accepted:0,attempted:0,cancelled:true};
  async function localEngine(){
    if(local)return local;if(declined||!canLocalOCR())return null;
    const ready=await modelReady();
    if(!live())return null;
    if(!ready&&!confirmDownload("Download the optional English handwriting model once (about "+Math.round(DOWNLOAD_SIZE/1000000)+" MB)? Recognition runs on this device; handwriting is never uploaded.")){declined=true;return null;}
    if(!live())return null;
    local=await ocrFactory({allowDownload:!ready,signal,progress:(n,t)=>status("Preparing private handwriting model · "+Math.round(n/t*100)+"%")});return local;
  }
  try{
    // The tested default English ML Kit model can return candidates with
    // no confidence at all. Do not incur a separate native model download
    // for automatic cleanup; the qualified local English specialist is the
    // default on supported WebViews whether ML Kit is installed or not.
    // iOS Vision remains native-first; no second-model auto download.
    if(engine.ready&&engine.engine==="ios-vision")native=true;
    if(!native&&!await localEngine()){if(!live()||declined)return {add:[],remove:[],originals:[],accepted:0,attempted:0,cancelled:true};throw Error("No local handwriting model available. Original ink is unchanged.");}
    return await planPageCleanup({page,aspect,marks,check:live,onProgress:(i,total)=>status("Reading handwriting locally · "+(i+1)+"/"+total),
      recognize:async(strokes,dims)=>{
        // ML Kit scores may be absent with ordinary handwriting models. A
        // candidate rank alone is not a confidence; use local handwriting specialist then.
        if(native){
          const r=await recognizeHandwriting(strokes,{...dims,bridge});
          if(live()&&acceptedText(r)){
            // Require agreement after a slight aspect/line-width perturbation.
            // No confidence is invented when the native model omits scores.
            const variant=strokes.map(s=>({width:s.width*.92,points:s.points.map(p=>({x:.5+(p.x-.5)*.985,y:p.y}))}));
            const alternate=await recognizeHandwriting(variant,{...dims,bridge});
            if(acceptedText(alternate)&&r.text===alternate.text)return r;
          }
          // Native Vision uncertainty leaves the region unchanged; never
          // start a second model download as a side effect.
          return {};
        }
        if(declined||!live())return {};
        const e=await localEngine();if(!e)return {};
        return e.recognize(prepareRecognition(strokes,dims));
      }});
  }finally{local?.stop();}
}
// Edit a cleaned-up text box in place: keep its position and letter size,
// shrinking only when the new wording would not fit on one line.
export function textBoxAt(marks,x,y,aspect){
  const pad=.006;
  return [...marks].reverse().find(m=>{
    if(m.tool!==CLEANUP_TOOL||typeof m.text!=="string"||!m.outlines?.length)return false;
    const b=pointBounds([m]);return x>=b.l-pad&&x<=b.r+pad&&y>=b.t-pad*aspect&&y<=b.b+pad*aspect;
  })||null;
}
export function editedTextBox(mark,text,{aspect,id=()=>crypto.randomUUID(),created=Date.now()}={}){
  const value=String(text||"").normalize("NFC").replace(/\s+/g," ").trim();
  if(!value)throw Error("Type some text, or erase the text box instead.");
  if(mark?.tool!==CLEANUP_TOOL||typeof mark.text!=="string")throw Error("Not a text box");
  const old=pointBounds([mark]),probe=.03;
  const sample=layoutCleanCopy(mark.text,{page:mark.page,aspect,x:.05,y:.05,size:probe,id,created})[0];
  const b0=pointBounds([sample]),k=(old.b-old.t)/(b0.b-b0.t);
  let size=Math.max(.012,Math.min(.1,probe*k));
  const x=Math.max(0,Math.min(.96,old.l-(b0.l-.05)*k)),y=Math.max(0,Math.min(.97,old.t-(b0.t-.05)*k));
  for(;size>=.012;size*=.94){
    let marks;try{marks=layoutCleanCopy(value,{page:mark.page,aspect,color:mark.color,x,y,size,id,created});}catch(error){if(/cannot render/.test(error.message))throw error;continue;}
    if(marks.length===1)return {...marks[0],created:mark.created,text:value};
  }
  throw Error("That text is too long for this line. Shorten it.");
}
