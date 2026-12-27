// Notebook sync against a Drive that answers as slowly as the real one, for an
// account that already keeps many notebooks there. Intercepted origins only.
//   node tests/notebook-sync-speed.cjs            (EVENTS=1500 to change the library size)
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),O='https://learn.societyofmind.co',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const EVENTS=Number(process.env.EVENTS??600),LIMITS=process.env.MEASURE!=='1';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),LIST=450,READ=220,WRITE=650;
const user={id:1000000000000001,login:'Learner',avatar:null,provider:'google',googleSub:'111111222222333333444'};
const drive={files:new Map(),next:1,count:{list:0,meta:0,media:0,write:0},writes:[],throttle:0};
const put=(name,bytes,extra={})=>{const id='f'+drive.next++;drive.files.set(id,{id,name,bytes,parents:['root1'],ownedByMe:true,shared:false,trashed:false,...extra});return id;};
const physical=(p,b)=>'wk1-'+Buffer.from(p).toString('base64url')+'-'+sha(b),logical=n=>{const m=/^wk1-([\w-]+)-[a-f0-9]{64}$/.exec(n);return m&&Buffer.from(m[1],'base64url').toString();};
if(EVENTS)put('Society of Mind',null,{id:'root1',parents:['root'],root:true});
if(EVENTS){const keep=[...drive.files.values()][0];drive.files.clear();drive.files.set('root1',{...keep,id:'root1'});}
for(let i=0;i<EVENTS;i++){
  const n=Math.floor(i/20),docId='notebook-old-'+n,k=i%20,event=k===0
    ?{id:'e'+i,docId,kind:'create',payload:{type:'notebook',title:'Older notebook '+n,provider:'google',pages:[{id:'page-1',template:'ruled'}]},clock:1700000000000+i}
    :{id:'e'+i,docId,kind:'patch',payload:{title:'Older notebook '+n+' v'+k},clock:1700000000000+i};
  const bytes=Buffer.from(JSON.stringify(event));put(physical('m/'+docId+'/'+event.id+'.json',bytes),bytes);
}
const view=f=>({id:f.id,name:f.name,size:String(f.bytes?.length||0),ownedByMe:f.ownedByMe,shared:f.shared,trashed:f.trashed,parents:f.parents,mimeType:f.root?'application/vnd.google-apps.folder':'application/octet-stream'});
async function google(q,u){
  const H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'*'},json=(j,status=200)=>({status,headers:H,json:j});
  if(q.method()==='OPTIONS')return {status:204,headers:H};
  if(u.hostname.startsWith('openid'))return json({sub:user.googleSub});
  if(u.pathname.endsWith('/about')){await wait(READ);return json({user:{permissionId:'p1',displayName:'Learner'}});}
  if(u.pathname==='/upload/drive/v3/files'){
    drive.count.write++;if(drive.throttle-->0)return json({error:{code:403,errors:[{reason:'userRateLimitExceeded'}]}},403);
    await wait(WRITE);const raw=q.postDataBuffer(),text=raw.toString('latin1'),b='--'+/boundary=(\S+)/.exec(q.headers()['content-type'])[1],[,a]=text.split(b),meta=JSON.parse(Buffer.from(a.slice(a.indexOf('\r\n\r\n')+4),'latin1').toString());
    const start=text.indexOf('\r\n\r\n',text.indexOf(b,b.length))+4,id=put(meta.name,raw.subarray(start,text.lastIndexOf('\r\n'+b)));
    drive.writes.push({path:logical(meta.name),at:Date.now()});return json(view(drive.files.get(id)));
  }
  if(u.pathname==='/drive/v3/files'){
    if(q.method()==='POST'){drive.roots=(drive.roots||0)+1;await wait(WRITE);const body=q.postDataJSON();drive.files.set('root1',{id:'root1',name:body.name,parents:['root'],root:true,ownedByMe:true,shared:false,trashed:false});return json({id:'root1'});}
    drive.count.list++;await wait(LIST);const s=u.searchParams.get('q'),prefix=/name contains '([^']+)'/.exec(s)?.[1],all=[...drive.files.values()].filter(f=>s.includes("appProperties")?f.root:!f.root&&(!prefix||f.name.startsWith(prefix))),from=Number(u.searchParams.get('pageToken')||0),size=Number(u.searchParams.get('pageSize')||100);
    return json({files:all.slice(from,from+size).map(view),...(all.length>from+size?{nextPageToken:String(from+size)}:{})});
  }
  const f=drive.files.get(decodeURIComponent(u.pathname.split('/').pop()));await wait(READ);if(!f)return json({error:{code:404}},404);
  if(u.searchParams.get('alt')==='media'){drive.count.media++;return {status:200,headers:{...H,'Content-Type':'application/octet-stream'},body:f.bytes};}
  drive.count.meta++;return json(view(f));
}
const mime={'.mjs':'application/javascript','.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
// Signing in redraws the day once; click after that.
const settled=async page=>{await page.getByText('Learner',{exact:true}).first().waitFor();};
async function open(browser,notebook=true,at=null){
  const context=await browser.newContext({viewport:{width:1280,height:850}});
  await context.addInitScript(()=>localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0})));
  await context.route('**/*',async r=>{
    const q=r.request(),u=new URL(q.url());
    try{
      if(u.hostname.endsWith('googleapis.com'))return await r.fulfill(await google(q,u));
      if(u.hostname==='api.societyofmind.co'){
        const headers={'Access-Control-Allow-Origin':O,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type, X-Learn-Account, Authorization','Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS'};
        if(q.method()==='OPTIONS')return await r.fulfill({status:204,headers});
        const json={'/auth-config':{enabled:true,authProvider:'google'},'/web-session':{enabled:true,authProvider:'google',user},'/membership/v1/status':{enabled:false},'/drive/token':{accessToken:'t',expiresIn:3600,grantedScopes:['openid','https://www.googleapis.com/auth/drive.file'],googleSub:user.googleSub}}[u.pathname]||(u.pathname.endsWith('/state')?{data:null,updated:0,conditional:true}:{books:[],schemaVersion:1,courses:[]});
        return await r.fulfill({headers,json});
      }
      if(u.origin!==O)return await r.abort();
      const f=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,'')||'index.html');
      return await(fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',path:f}):r.fulfill({status:404,body:''}));
    }catch{/* page went away */}
  });
  const page=await context.newPage();page.setDefaultTimeout(Number(process.env.WAIT||100000));const errors=[];page.on('pageerror',e=>{if(!/localStorage/.test(e.message))errors.push(e.message);});
  await page.goto(O+'/c++/#/settings');await page.getByText(/Signed in as/).waitFor();
  if(at){await page.goto(at);await settled(page);return {context,page,errors};}
  await page.goto(O+'/c++/?x=1#/day/1');await settled(page);await page.getByRole('button',{name:/^Read Compilation and linking/}).click();
  if(notebook)await page.getByRole('button',{name:'My notebook',exact:true}).click();
  return {context,page,errors};
}
(async()=>{
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:['--no-sandbox']});
  try{
    const {context,page,errors}=await open(browser,false);
    const start=Date.now(),took=()=>+((Date.now()-start)/1000).toFixed(1),result={};
    await page.getByRole('button',{name:'My notebook',exact:true}).click();
    const frame=page.frameLocator('.study-notes-panel iframe');
    drive.throttle=2; // Google's "slow down" answer, twice
    await frame.locator('#pageFrame[data-page-ready="true"]').waitFor().catch(async e=>{console.log(await page.locator('.study-notes-panel').innerText(),drive.count);throw e;});result.notebookOpens=took();
    const course=()=>drive.writes.filter(w=>w.path?.startsWith('m/course-'));
    // A pen stroke made straight away, while the rest of the library still loads.
    await frame.getByRole('button',{name:'Pen',exact:true}).click();const box=await frame.locator('#pageFrame').boundingBox(),y=Math.max(box.y,200)+120;
    await page.mouse.move(box.x+80,y);await page.mouse.down();await page.mouse.move(box.x+220,y+30,{steps:6});await page.mouse.up();const drawn=Date.now();
    const until=async(test,ms=105000)=>{const end=Date.now()+ms;while(!test()){if(Date.now()>end)return false;await wait(100);}return true;};
    assert(await until(()=>drive.writes.some(w=>w.path?.startsWith('i/course-'))),'handwriting reached Drive');result.strokeSaved=+((drive.writes.find(w=>w.path?.startsWith('i/course-')).at-drawn)/1000).toFixed(1);
    assert(await until(()=>drive.writes.some(w=>w.path?.startsWith('f/v1/'))),'Learn folder reached Drive');result.learnFolder=took();
    await frame.locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});result.allSynced=took();result.requests={...drive.count};result.courseFiles=course().length;result.duplicates=drive.writes.length-new Set(drive.writes.map(w=>w.path)).size;
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    assert(drive.throttle<=0,'the slow-down answers were used');
    if(LIMITS&&EVENTS){
      // Everything is kept, once: a later visit downloads nothing again.
      const before=drive.count.media;assert.equal(before,EVENTS);
      await page.reload();await settled(page);await page.getByRole('button',{name:/^Read Compilation and linking/}).click();await page.getByRole('button',{name:'My notebook',exact:true}).click();
      await frame.locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});assert.equal(drive.count.media,before,'nothing is downloaded twice');
      // Leaving part-way keeps what had arrived.
      const mark=drive.count.media,fresh=await open(browser);
      for(let i=0;i<300&&drive.count.media-mark<200;i++)await wait(50);await fresh.page.goto('about:blank');await wait(400);const partial=drive.count.media-mark;assert(partial>60&&partial<EVENTS,'left part-way: '+partial);
      await fresh.page.goto(O+'/c++/?x=1#/day/1');await settled(fresh.page);await fresh.page.getByRole('button',{name:/^Read Compilation and linking/}).click();await fresh.page.getByRole('button',{name:'My notebook',exact:true}).click();
      await fresh.page.frameLocator('.study-notes-panel iframe').locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});
      const again=drive.count.media-mark-EVENTS;console.log('left after',partial,'downloads; repeated',again);assert(again<80,'a later visit continues where it stopped, repeated '+again);
      await fresh.context.close();
    }
    if(LIMITS){assert(result.notebookOpens<12,'notebook opens before the whole library is read');assert(result.strokeSaved<8,'new writing does not wait for the library');}
    await context.close();
    if(LIMITS){
      // The quiet course setup and the notebook ask for Drive at the same moment,
      // on an account that has no folder yet: one folder, and both are connected.
      drive.files.delete('root1');drive.roots=0;const both=await open(browser,false,O+'/c++/#/');
      const got=await both.page.evaluate(async()=>{const m=await import('/c++/drive-session.mjs');return Promise.all([m.autoConnectDrive({allowCreate:false}).catch(e=>e.message),m.autoConnectDrive({allowCreate:true}).catch(e=>e.message),m.autoConnectDrive({allowCreate:true}).catch(e=>e.message)]);});
      assert.deepEqual(got.slice(1),[true,true],JSON.stringify(got));assert.equal(drive.roots,1);await both.context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
