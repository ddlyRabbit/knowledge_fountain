// The reviewed transcription is additive vector ink, not a new sync schema.
// Existing clients can render/export its appearance; this tool never erases
// the source marks or sends their contents to a server for recognition.
import glyphs from "./vendor/handwriting/caveat-outline.mjs";
import {recognitionStatus,installRecognitionModel,recognizeHandwriting} from "./handwriting-recognition.mjs";
import {drawMark} from "./ink-layer.mjs?v=2";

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

// Shared by the web and packaged Android reader. Existing PDF marks are
// rendered in the miniature without the PDF itself. No image/OCR upload.
export async function reviewHandwriting({page,aspect,marks,color,commit,bridge}){
  const dialog=document.createElement("dialog");dialog.className="handwriting-review";
  dialog.setAttribute("aria-label","Handwriting cleanup");
  dialog.innerHTML=`<h2>Clean up handwriting</h2>
    <p>Make a neat, handwritten-style copy. Original ink stays on the PDF.</p>
    <div class="cleanup-layout"><div class="cleanup-preview"><p>Drag around the handwriting to recognize, or tap “Place copy” and choose its position.</p>
    <canvas aria-label="Page ink preview"></canvas><div class="cleanup-buttons"><button id="all" type="button">Select all ink</button><button id="place" type="button" aria-pressed="false">Place copy</button></div></div>
    <div class="cleanup-fields"><label>Language <select id="language"><option value="en-US">English</option><option value="en-GB">English (UK)</option><option value="fr">French</option><option value="de">German</option><option value="es">Spanish</option></select></label>
    <button id="recognize" type="button">Recognize handwriting</button><button id="install" type="button" hidden>Download recognition model</button>
    <p id="recognition-status" role="status"></p><label>Review and edit transcription<textarea maxlength="400" rows="5" placeholder="Type or correct the transcription here"></textarea></label>
    <label>Copy size <input id="size" type="range" min="0.012" max="0.075" step="0.001" value="0.029"></label>
    <div class="cleanup-location"><label>Left (%) <input id="left" type="number" min="0" max="96" value="5"></label><label>Top (%) <input id="top" type="number" min="0" max="97" value="5"></label></div>
    <p id="copy-status" role="status"></p></div></div>
    <div class="cleanup-actions"><button id="cancel" type="button">Cancel</button><button id="apply" type="button" disabled>Insert copy</button></div>`;
  const $=s=>dialog.querySelector(s), canvas=$("canvas"),ctx=canvas.getContext("2d");
  const validAspect=clamp(aspect,.04,25);canvas.width=Math.max(24,Math.round(650/Math.max(1,validAspect)));
  canvas.height=Math.max(24,Math.round(canvas.width*validAspect));
  let rect=[0,0,1,1],selection=handwritingSelection(marks,rect),drag=null,placing=false,preview=[],pending=false,finished=false,recheck=0,canRecognize=false,applying=false;
  const text=$("textarea"),lang=$("#language"),status=$("#recognition-status"),copyStatus=$("#copy-status");
  const options=()=>({page,aspect:validAspect,color,x:$("#left").valueAsNumber/100,y:$("#top").valueAsNumber/100,size:$("#size").valueAsNumber});
  const coords=e=>{const r=canvas.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)];};
  function paint(){
    ctx.resetTransform();ctx.fillStyle="#fffdf8";ctx.fillRect(0,0,canvas.width,canvas.height);
    for(const mark of marks)drawMark(ctx,mark);
    const box=drag?.end?[Math.min(drag.start[0],drag.end[0]),Math.min(drag.start[1],drag.end[1]),Math.max(drag.start[0],drag.end[0]),Math.max(drag.start[1],drag.end[1])]:rect;
    ctx.strokeStyle="#795dc8";ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.strokeRect(box[0]*canvas.width,box[1]*canvas.height,(box[2]-box[0])*canvas.width,(box[3]-box[1])*canvas.height);ctx.setLineDash([]);
    for(const mark of preview)drawMark(ctx,{...mark,color:[117,71,163],opacity:.85});
  }
  function update(){
    try{preview=layoutCleanCopy(text.value,options());copyStatus.textContent=preview.length?"Purple preview shows the copy; position it in an open area.":"";}
    catch(error){preview=[];copyStatus.textContent=error.message;}
    $("#apply").disabled=pending||!preview.length;paint();
  }
  function selectionChanged(){selection=handwritingSelection(marks,rect);status.textContent=selection.length+" ink strokes selected."+(!canRecognize?" You can type manually.":"");paint();}
  canvas.addEventListener("pointerdown",e=>{
    if(pending||e.button!==0)return;
    e.preventDefault();const p=coords(e);
    if(placing){$("#left").value=Math.round(clamp(p[0],0,.96)*100);$("#top").value=Math.round(clamp(p[1],0,.97)*100);placing=false;$("#place").setAttribute("aria-pressed","false");update();return;}
    canvas.setPointerCapture(e.pointerId);drag={pointer:e.pointerId,start:p,end:p};paint();
  });
  canvas.addEventListener("pointermove",e=>{if(drag?.pointer===e.pointerId){drag.end=coords(e);paint();}});
  canvas.addEventListener("pointerup",e=>{if(drag?.pointer!==e.pointerId)return;const p=coords(e),q=drag.start;drag=null;rect=[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])];selectionChanged();});
  canvas.addEventListener("pointercancel",()=>{drag=null;paint();});
  $("#all").onclick=()=>{rect=[0,0,1,1];selectionChanged();};
  $("#place").onclick=()=>{placing=!placing;$("#place").setAttribute("aria-pressed",String(placing));};
  for(const field of [text,$("#size"),$("#left"),$("#top")])field.addEventListener("input",update);
  async function check(){
    const v=++recheck;
    try{const state=await recognitionStatus(lang.value,bridge);if(finished||v!==recheck)return;
      canRecognize=state.ready;$("#recognize").disabled=!state.ready;$("#install").hidden=!state.requiresDownload;
      status.textContent=state.ready?"On-device recognition is ready.":state.requiresDownload?"Download the optional language model before recognition.":"Automatic recognition is unavailable here. Type your transcription manually.";
    }catch(error){if(!finished&&v===recheck){canRecognize=false;$("#recognize").disabled=true;status.textContent=error.message+" You can type manually.";}}
  }
  lang.onchange=check;
  $("#install").onclick=async()=>{
    if(pending)return;pending=true;$("#install").disabled=true;$("#recognize").disabled=true;lang.disabled=true;update();
    status.textContent="Downloading language model. Your handwriting is not uploaded.";
    try{await installRecognitionModel(lang.value,bridge);if(!finished)await check();}
    catch(error){if(!finished)status.textContent=error.message;}
    finally{pending=false;$("#install").disabled=false;lang.disabled=false;if(!finished)update();}
  };
  $("#recognize").onclick=async()=>{
    if(pending)return;if(!selection.length){status.textContent="Select some handwriting first.";return;}
    pending=true;$("#recognize").disabled=true;lang.disabled=true;update();status.textContent="Recognizing the selected ink locally…";
    try{const result=await recognizeHandwriting(recognitionStrokes(selection),{pageWidth:600,pageHeight:600*validAspect,language:lang.value,bridge});if(finished)return;
      if(result.text.length>400)throw Error("Recognition exceeds 400 characters. Select a smaller area.");
      text.value=result.text;status.textContent="Review the recognized text. It may contain mistakes.";update();
    }catch(error){if(!finished)status.textContent=error.message;}
    finally{pending=false;lang.disabled=false;$("#recognize").disabled=false;if(!finished)update();}
  };
  return new Promise(resolve=>{
    function finish(value){if(finished)return;finished=true;dialog.close();dialog.remove();resolve(value);}
    $("#cancel").onclick=()=>finish(false);dialog.oncancel=e=>{e.preventDefault();if(!applying)finish(false);};
    $("#apply").onclick=async()=>{
      if(pending||!preview.length)return;pending=true;applying=true;$("#cancel").disabled=true;update();
      try{const result=layoutCleanCopy(text.value,options());await commit(result);finish(true);}
      catch(error){copyStatus.textContent=error.message;pending=false;applying=false;$("#cancel").disabled=false;$("#apply").disabled=false;}
    };
    document.body.append(dialog);dialog.showModal();$("#recognize").disabled=true;update();void check();
  });
}
