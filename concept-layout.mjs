// Pack related subjects into contiguous regions. Seed from fixed positions,
// then relax short edges and repel nearby points using spatial buckets.
export const colors={
  Mathematics:"#7461ce", Programming:"#397fc1", Robotics:"#158e84",
  "Control theory":"#ca8121", "Perception & estimation":"#c3587c",
  Planning:"#568c48", "Machine learning":"#128ca8", "Reinforcement learning":"#a3449b", Other:"#9a6e53"
};
// Subjects come from the shared concept list; discovered topics are Other.
export function discipline(node){
  return colors[node.field]?node.field:"Other";
}
export function layout(nodes,edges,aspect,saved){
  const groups=new Map(),positions=new Map();
  for(const n of nodes.values()){
    const field=discipline(n);
    if(!groups.has(field))groups.set(field,[]);
    groups.get(field).push(n);
  }
  const all=[...groups.values()].sort((a,b)=>b.length-a.length);
  const width=Math.sqrt(nodes.size*Math.max(.38,Math.min(2,aspect)))*112;
  function split(parts,x,y,w,h){
    if(parts.length>1){
      const total=parts.reduce((sum,g)=>sum+g.length,0);
      let i=1,n=parts[0].length;
      while(i<parts.length-1&&n+parts[i].length/2<total/2)n+=parts[i++].length;
      const k=n/total;
      if(w>h){
        split(parts.slice(0,i),x,y,w*k,h);
        split(parts.slice(i),x+w*k,y,w*(1-k),h);
      }else{
        split(parts.slice(0,i),x,y,w,h*k);
        split(parts.slice(i),x,y+h*k,w,h*(1-k));
      }
      return;
    }
    // Neighbours in a topic sit next to each other within their subject.
    const group=parts[0].slice().sort((a,b)=>(a.topic||"~").localeCompare(b.topic||"~")),cols=Math.max(1,Math.round(Math.sqrt(group.length*w/h)));
    const rows=Math.ceil(group.length/cols);
    group.forEach(({id},i)=>{
      const point=saved.get(id);
      positions.set(id,{x:point?.x??x+w*(i%cols+.5+.16*Math.sin(i*23))/cols,
        y:point?.y??y+h*(Math.floor(i/cols)+.5+.16*Math.cos(i*7))/rows,
        cx:x+w/2,cy:y+h/2,old:!!point});
    });
  }
  if(!nodes.size)return positions;
  split(all,0,0,width,nodes.size*112**2/width);
  const points=[...positions.values()];
  if(!points.every(p=>p.old)){
    for(let i=0;i<46;i++){
      const cells=new Map();
      for(const p of points){
        p.dx=(p.cx-p.x)*.012;p.dy=(p.cy-p.y)*.012;
        const bx=Math.floor(p.x/126),by=Math.floor(p.y/126);
        for(let a=bx-1;a<=bx+1;a++)for(let b=by-1;b<=by+1;b++){
          const others=cells.get(a+","+b);
          if(!others)continue;
          for(const q of others){
            const x=p.x-q.x||.01,y=p.y-q.y,d=Math.hypot(x,y);
            if(d>=126)continue;
            const k=(126-d)*.32/d;
            p.dx+=x*k;p.dy+=y*k;q.dx-=x*k;q.dy-=y*k;
          }
        }
        const key=bx+","+by;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(p);
      }
      for(const edge of edges){
        const a=positions.get(edge.source),b=positions.get(edge.target);
        const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
        if(d<=100)continue;
        const k=Math.min(9,(d-100)*.065)/d;
        a.dx+=x*k;a.dy+=y*k;b.dx-=x*k;b.dy-=y*k;
      }
      for(const p of points)if(!p.old){
        p.x+=Math.max(-15,Math.min(15,p.dx));p.y+=Math.max(-15,Math.min(15,p.dy));
      }
    }
  }
  for(const [id,{x,y}] of positions)saved.set(id,{x,y});
  return saved;
}
