// Conservative normalized stroke grouping shared with the page cleanup planner.
// Does not alter annotations or make recognition requests.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
function bounds(s){let x=1,y=1,X=0,Y=0,length=0,p0=null;
 for(const p of s.points||[]){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return null;x=Math.min(x,p.x);y=Math.min(y,p.y);X=Math.max(X,p.x);Y=Math.max(Y,p.y);if(p0)length+=Math.hypot(p.x-p0.x,p.y-p0.y);p0=p;}
 if(!p0)return null;const first=s.points[0],span=Math.hypot(X-x,Y-y),ends=Math.hypot(first.x-p0.x,first.y-p0.y),straight=length?ends/length:1;
 return {x,y,w:X-x,h:Y-y,span,straight,length,ends,cx:(x+X)/2,cy:(y+Y)/2};
}
function union(items){let x=1,y=1,X=0,Y=0;for(const b of items){x=Math.min(x,b.x);y=Math.min(y,b.y);X=Math.max(X,b.x+b.w);Y=Math.max(Y,b.y+b.h);}return{x,y,w:X-x,h:Y-y};}
const median=a=>{const n=[...a].sort((x,y)=>x-y);return n[Math.floor(n.length/2)]||.022;};
export function planTextRegions(strokes){
 const candidates=[],excluded=[];
 for(const s of strokes||[]){const b=bounds(s);if(!b||!s.id)continue;
  const likely=s.tool==="pen"&&!s.nonHandwriting&&b.w<=.17&&b.h<=.12&&!(b.straight>.965&&(b.span>.065||(b.w>.035&&b.h<.005)))&&!(b.w>.045&&b.h>.045&&b.ends<b.span*.12);
  (likely?candidates:excluded).push({...b,s});
 }
 const height=clamp(median(candidates.filter(b=>b.h>.004&&b.h<.09).map(b=>b.h)),.012,.065),rows=[];
 for(const b of candidates.sort((a,b)=>a.cy-b.cy||a.x-b.x)){
  const row=rows.find(r=>Math.abs(r.center-b.cy)<=Math.max(height*.7,b.h*.5));
  if(row){row.items.push(b);row.center=row.items.reduce((n,x)=>n+x.cy,0)/row.items.length;}
  else rows.push({center:b.cy,items:[b]});
 }
 const groups=[];
 for(const row of rows){const ordered=row.items.sort((a,b)=>a.x-b.x);let chunk=[],end=-1;
  // Split very long text only at a genuine empty horizontal gap. Every
  // stroke remains intact; short chunks improve handwriting recognition.
  function emit(items){
   if(items.length<3)return;const box=union(items);
   if(box.w>Math.max(.42,height*17)&&items.length>=8){
    let boundary=-1,best=-Infinity,right=items[0].x+items[0].w;
    for(let i=1;i<items.length;i++){
     const gap=items[i].x-right,relative=(items[i].x-box.x)/box.w;
     if(i>=3&&items.length-i>=3&&gap>=Math.max(.008,height*.35)&&relative>=.3&&relative<=.7){
      const score=gap-height*.1*Math.abs(relative-.5);
      if(score>best){best=score;boundary=i;}
     }
     right=Math.max(right,items[i].x+items[i].w);
    }
    if(boundary>0){emit(items.slice(0,boundary));emit(items.slice(boundary));return;}
   }
   const x=clamp(box.x-.004,0,1),y=clamp(box.y-.004,0,1),geom={x,y,w:Math.min(1-x,box.w+.008),h:Math.min(1-y,Math.max(.012,box.h+.008))};
   if(box.w>=Math.max(.025,box.h*1.2)&&box.h<=.105&&!excluded.some(b=>overlap(geom,{x:b.x-.002,y:b.y-.002,w:b.w+.004,h:b.h+.004}))){
    const ids=new Set(items.map(b=>b.s.id));groups.push({geometry:geom,strokes:strokes.filter(s=>ids.has(s.id)),ids:[...ids]});
   }
  }
  const flush=()=>{emit(chunk);chunk=[];end=-1;};
  for(const b of ordered){if(chunk.length&&b.x-end>Math.max(.045,height*2.6))flush();chunk.push(b);end=Math.max(end,b.x+b.w);}
  flush();
 }
 return groups.sort((a,b)=>a.geometry.y-b.geometry.y||a.geometry.x-b.geometry.x).slice(0,24);
}
export function acceptedText(result){
 const text=String(result?.text||'').trim();
 if(!text||text.length>100||/[\r\n]/.test(text))return null;
 const confidence=result?.confidence,scores=result?.scores;
 const accepted=Number.isFinite(confidence)?confidence>=.92:
  Array.isArray(scores)&&Number.isFinite(scores[0])&&Number.isFinite(scores[1])&&scores[1]-scores[0]>=1.5;
 return accepted?text:null;
}
