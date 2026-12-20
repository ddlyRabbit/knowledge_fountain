// One current value per stroke. Replacing a row advances its cursor, including
// on erase. A client only writes IDs it edited, never a whole stale page.
export const INK_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS ink (seq INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, book TEXT NOT NULL, doc TEXT NOT NULL, id TEXT NOT NULL, data TEXT, UNIQUE(uid,book,doc,id))",
  "CREATE INDEX IF NOT EXISTS ink_changes ON ink(uid,book,doc,seq)"
];
const vector = (a, min, max) => Array.isArray(a) && a.length>=2 && !(a.length%2) &&
  a.every(n=>Number.isFinite(n)&&n>=min&&n<=max);
function valid(m) {
  if(!m || !Array.isArray(m.points) || !Array.isArray(m.outlines) || m.id!=null || m.quad!=null)return false;
  if(m.native!=null){
    const n=m.native;
    if(!vector(n.xy,-1e7,1e7)||n.xy.length!==m.points.length||
       !vector(n.frame,-1e7,1e7)||n.frame.length!==4||n.frame[2]<=n.frame[0]||n.frame[3]<=n.frame[1]||
       !Number.isInteger(n.argb)||![n.size,n.epsilon,n.unit].every(Number.isFinite)||
       n.size<=0||n.epsilon<=0||n.size<n.epsilon)return false;
  }else if(m.outlines.length!==m.points.length-1)return false;
  return Number.isInteger(m.page) && m.page>0 && m.page<=1000000 &&
    Number.isSafeInteger(m.created) && ['pen','highlight'].includes(m.brush) &&
    vector(m.points,0,1) && Array.isArray(m.outlines) && m.outlines.length>0 &&
    m.outlines.every(p=>vector(p,-1,2)&&p.length>=6) &&
    Array.isArray(m.samples) && m.samples.length===m.points.length*2 && m.samples.every(Number.isFinite) &&
    Array.isArray(m.color) && m.color.length===3 && m.color.every(n=>Number.isInteger(n)&&n>=0&&n<=255) &&
    Number.isFinite(m.width) && m.width>0 && m.width<=1 &&
    Number.isFinite(m.opacity) && m.opacity>=0 && m.opacity<=1;
}
export async function ink(env,req,user,book,{json,err,boundedJSON}) {
  const params=new URL(req.url).searchParams, doc=params.get('doc');
  const bad=()=>err(env,req,400,"Invalid ink request.");
  if(!/^[0-9a-f]{64}$/.test(doc))return bad();
  const key=[user.id,book,doc];
  if(req.method==='GET'){
    const after=Number(params.get('after')||0);
    if(!Number.isSafeInteger(after)||after<0)return bad();
    const {results}=await env.DB.prepare("SELECT seq,id,data FROM ink WHERE uid=? AND book=? AND doc=? AND seq>? ORDER BY seq LIMIT 12")
      .bind(...key,after).all();
    return json(env,req,{changes:results.map(({seq,id,data})=>({seq,id,mark:data?JSON.parse(data):null})),more:results.length===12});
  }
  if(req.method!=='PUT')return err(env,req,405,"Method not allowed.");
  if(!req.headers.get('Content-Type')?.startsWith('application/json'))return bad();
  const {body,error}=await boundedJSON(req,1500000);
  if(error)return err(env,req,error,"Invalid ink payload.");
  if(!Array.isArray(body)||!body.length||body.length>64)return bad();
  const writes=[];
  for(const change of body){
    if(!change||typeof change.id!=='string'||!/^[a-f0-9-]{36}$/.test(change.id))return bad();
    const {id,mark}=change;
    if(mark!==null&&(!valid(mark)||mark.inkId!==id))return bad();
    writes.push(env.DB.prepare("INSERT OR REPLACE INTO ink(uid,book,doc,id,data) VALUES(?,?,?,?,?)")
      .bind(...key,id,mark===null?null:JSON.stringify(mark)));
  }
  await env.DB.batch(writes);
  return json(env,req,{saved:writes.length});
}
