'use strict';
// A Google Drive of our own for tests; none of them signs in to a real account.
// It answers the requests notebooks/src/cloud.js makes, in the shape Google
// documents, and refuses any it does not know. Nothing is ever forgotten: what
// was put in the Trash or deleted for good stays listed, so a test can say what went.
const crypto=require('node:crypto'),zlib=require('node:zlib'),FOLDER='application/vnd.google-apps.folder',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const ROOT={id:'root1',name:'Workspace private files',mimeType:FOLDER,parents:['my-drive'],appProperties:{soMWorkspacePrivateV1:'1'}};
const physical=(path,bytes)=>'wk1-'+Buffer.from(path).toString('base64url')+'-'+sha(bytes);
const logical=f=>{if(f.appProperties?.somPath)return f.appProperties.somPath;const m=/^wk1-([\w-]+)-[a-f0-9]{64}$/.exec(f.name);return m?Buffer.from(m[1],'base64url').toString():null;};
function makeDrive({root=true,delay=null,subject='111111222222333333444',person='person-1'}={}){
 const files=new Map(),deleted=[],log=[],uploads=new Map(),count={list:0,meta:0,media:0,write:0,trash:0,delete:0,patch:0};let n=0;
 const d={files,deleted,log,count,fail:null,throttle:0,roots:0};
 const add=(meta,bytes=null)=>{const id=meta.id||'f'+(++n),f={id,name:meta.name,mimeType:meta.mimeType||'application/octet-stream',parents:(meta.parents||['my-drive']).map(p=>p==='root'?'my-drive':p),appProperties:meta.appProperties||null,bytes,trashed:false,shared:false,ownedByMe:true};files.set(id,f);return f;};
 if(root)add(structuredClone(ROOT));
 const view=f=>({id:f.id,name:f.name,mimeType:f.mimeType,parents:f.parents,ownedByMe:f.ownedByMe,shared:f.shared,trashed:f.trashed,...(f.appProperties?{appProperties:f.appProperties}:{}),...(f.bytes?{size:String(f.bytes.length),sha256Checksum:sha(f.bytes)}:{})});
 // Only the searches the app makes; anything else must fail loudly.
 const term=s=>{let m;s=s.trim();
  if(s==='trashed = false')return f=>!f.trashed;
  if((m=/^'([^']+)' in parents$/.exec(s)))return f=>f.parents.includes(m[1]==='root'?'my-drive':m[1]);
  if((m=/^mimeType = '([^']+)'$/.exec(s)))return f=>f.mimeType===m[1];
  if((m=/^name contains '([^']+)'$/.exec(s)))return f=>f.name.startsWith(m[1]);
  if((m=/^appProperties has \{ key='([^']+)' and value='([^']+)' \}$/.exec(s)))return f=>f.appProperties?.[m[1]]===m[2];
  throw Error('The stand-in Drive does not know this search: '+s);};
 const split=(s,word)=>{const out=[];let depth=0,quoted=false,from=0;for(let i=0;i<s.length;i++){const c=s[i];if(c==="'")quoted=!quoted;else if(!quoted&&'({'.includes(c))depth++;else if(!quoted&&')}'.includes(c))depth--;else if(!quoted&&!depth&&s.startsWith(word,i)){out.push(s.slice(from,i));from=i+word.length;i=from-1;}}return [...out,s.slice(from)];};
 const query=s=>{s=s.trim();const all=split(s,' and ');if(all.length>1){const t=all.map(query);return f=>t.every(x=>x(f));}const any=split(s,' or ');if(any.length>1){const t=any.map(query);return f=>t.some(x=>x(f));}return s.startsWith('(')&&s.endsWith(')')?query(s.slice(1,-1)):term(s);};
 const json=(status,value,headers={})=>({status,headers:{'content-type':'application/json',...headers},body:value===null?null:Buffer.from(JSON.stringify(value))}),missing=()=>json(404,{error:{code:404}});
 const step=async(kind,f)=>{count[kind]++;log.push({kind,path:f?logical(f):null,name:f?.name,at:Date.now()});if(delay)await new Promise(r=>setTimeout(r,delay[kind]||0));else await new Promise(r=>setTimeout(r,0));};
 d.handle=async({method='GET',url,headers={},body=null})=>{
  const u=new URL(url),head=k=>Object.entries(headers).find(([h])=>h.toLowerCase()===k)?.[1],raw=body==null?Buffer.alloc(0):Buffer.from(body),id=/^\/drive\/v3\/files\/([\w-]+)$/.exec(u.pathname)?.[1];
  if(u.hostname==='openidconnect.googleapis.com')return json(200,{sub:subject});
  if(u.pathname.endsWith('/about'))return json(200,{user:{permissionId:person,displayName:'Learner'}});
  const writes=method!=='GET';if(writes&&d.throttle-->0)return json(403,{error:{code:403,errors:[{reason:'userRateLimitExceeded'}]}});
  const stop=async(kind,path)=>{const how=d.fail?.(kind,path);if(how)throw Error('disconnected');};
  if(u.pathname==='/drive/v3/files'&&method==='GET'){await stop('list');await step('list');const q=query(u.searchParams.get('q')),rows=[...files.values()].filter(q),at=Number(u.searchParams.get('pageToken')||0),size=Number(u.searchParams.get('pageSize')||100);return json(200,{files:rows.slice(at,at+size).map(view),...(rows.length>at+size?{nextPageToken:String(at+size)}:{})});}
  if(u.pathname==='/drive/v3/files'&&method==='POST'){await stop('write');const f=add(JSON.parse(raw));if(f.appProperties?.soMWorkspacePrivateV1)d.roots++;await step('write',f);return json(200,view(f));}
  if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
   if(u.searchParams.get('uploadType')==='resumable'){const key='up'+uploads.size;uploads.set(key,{meta:JSON.parse(raw),bytes:Buffer.alloc(0)});return json(200,null,{location:'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id='+key});}
   const edge='--'+/boundary=([\w-]+)/.exec(head('content-type'))[1],text=raw.toString('latin1'),a=text.indexOf('\r\n\r\n')+4,b=text.indexOf('\r\n'+edge,a),c=text.indexOf('\r\n\r\n',b)+4,e=text.lastIndexOf('\r\n'+edge),meta=JSON.parse(raw.subarray(a,b));
   await stop('write',logical({...meta}));const f=add(meta,raw.subarray(c,e));await step('write',f);await stop('written',logical(f));return json(200,view(f));}
  if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){const up=uploads.get(u.searchParams.get('upload_id')),m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(head('content-range'));if(!up||+m[1]!==up.bytes.length||raw.length!==m[2]-m[1]+1)return json(400,{error:{code:400}});
   await stop('part',up.meta.appProperties?.somPath);up.bytes=Buffer.concat([up.bytes,raw]);if(up.bytes.length<+m[3])return json(308,null,{range:'bytes=0-'+(up.bytes.length-1)});const f=add(up.meta,up.bytes);await step('write',f);return json(200,view(f));}
  const f=id&&files.get(id);if(!f)return missing();
  if(method==='DELETE'){await stop('delete',logical(f));await step('delete',f);if(!files.has(id))return missing();await d.watch?.('delete',f);files.delete(id);deleted.push(f);return json(204,null);}
  if(method==='PATCH'){const v=JSON.parse(raw);if(Object.keys(v).some(k=>!['trashed','name','appProperties'].includes(k)))throw Error('The stand-in Drive does not know '+raw);await stop(v.trashed?'trash':'patch',logical(f));await step(v.trashed?'trash':'patch',f);
   if(v.trashed){await d.watch?.('trash',f);f.trashed=true;}if(v.name)f.name=v.name;if(v.appProperties)f.appProperties={...f.appProperties,...v.appProperties};const gone=u.searchParams.get('removeParents'),into=u.searchParams.get('addParents');if(gone)f.parents=f.parents.filter(x=>x!==gone);if(into)f.parents.push(into);return json(200,{id:f.id});}
  if(method!=='GET')throw Error('The stand-in Drive does not know '+method);
  if(u.searchParams.get('alt')==='media'){await stop('media',logical(f));await step('media',f);return {status:200,headers:{'content-type':'application/octet-stream'},body:f.bytes};}
  await stop('meta',logical(f));await step('meta',f);return json(200,view(f));
 };
 /** The shape of Capacitor's own HTTP plugin, for cloud.js outside a browser. */
 d.request=async({url,method='GET',headers={},data,dataType,responseType})=>{const r=await d.handle({url,method,headers,body:data==null?null:dataType==='file'?Buffer.from(data,'base64'):typeof data==='string'?data:JSON.stringify(data)});return {status:r.status,headers:r.headers,data:r.body===null?'':responseType==='arraybuffer'&&r.status===200?r.body.toString('base64'):r.body.toString()};};
 d.put=(path,bytes)=>add({name:physical(path,bytes),parents:['root1']},Buffer.from(bytes));
 d.live=()=>[...files.values()].filter(f=>!f.trashed&&f.mimeType!==FOLDER);d.trash=()=>[...files.values()].filter(f=>f.trashed);d.paths=()=>d.live().map(logical);
 d.notebook=id=>d.paths().filter(p=>p.startsWith('n/'+id+'/'));d.small=()=>d.paths().filter(p=>/^(?:m|i|f)\//.test(p));
 d.tree=()=>{const up=f=>{const p=files.get(f.parents[0]);return (p?up(p)+'/':'')+f.name;};return d.live().map(up).sort();};
 return d;
}
/** The records a file in Drive holds: itself, or everything packed into a notebook file. */
function records(f){
  const own=logical(f);if(!own?.startsWith('n/'))return own?[own]:[];
  const raw=zlib.gunzipSync(f.bytes.subarray(5)),out=[];let at=4;for(let i=raw.readUInt32LE(0);i--;){const p=raw.readUInt32LE(at),b=raw.readUInt32LE(at+4);out.push(raw.subarray(at+8,at+8+p).toString());at+=8+p+b;}return out;
}
module.exports={makeDrive,physical,logical,records,sha};
