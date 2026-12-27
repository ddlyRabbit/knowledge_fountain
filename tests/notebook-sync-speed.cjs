// Notebook sync against a Drive that answers as slowly as the real one, for an
// account that already keeps many notebooks there. Intercepted origins only.
//   node tests/notebook-sync-speed.cjs            (EVENTS=1500 to change the library size)
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {chromium}=require('playwright'),{makeDrive,logical}=require('./drive-stand-in.cjs');
const ROOT=path.resolve(__dirname,'..'),O='https://learn.societyofmind.co';
const EVENTS=Number(process.env.EVENTS??600),LIMITS=process.env.MEASURE!=='1',NOTEBOOKS=Math.ceil(EVENTS/20);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const user={id:1000000000000001,login:'Learner',avatar:null,provider:'google',googleSub:'111111222222333333444'};
// The library an earlier version left: one small file for every change.
function library(){
  const d=makeDrive({root:!!EVENTS,person:'p1',subject:user.googleSub,delay:{list:450,meta:220,media:220,write:650,patch:300,trash:300,delete:300}});
  for(let i=0;i<EVENTS;i++){
    const n=Math.floor(i/20),docId='notebook-old-'+n,k=i%20,event=k===0
      ?{id:'e'+i,docId,kind:'create',payload:{type:'notebook',title:'Older notebook '+n,provider:'google',pages:[{id:'page-1',template:'ruled'}]},clock:1700000000000+i}
      :{id:'e'+i,docId,kind:'patch',payload:{title:'Older notebook '+n+' v'+k},clock:1700000000000+i};
    d.put('m/'+docId+'/'+event.id+'.json',Buffer.from(JSON.stringify(event)));
  }
  return d;
}
let drive=library();
/** The records a file in Drive holds: itself, or everything packed into a notebook file. */
function records(f){
  const own=logical(f);if(!own?.startsWith('n/'))return own?[own]:[];
  const raw=zlib.gunzipSync(f.bytes.subarray(5)),out=[];let at=4;for(let i=raw.readUInt32LE(0);i--;){const p=raw.readUInt32LE(at),b=raw.readUInt32LE(at+4);out.push(raw.subarray(at+8,at+8+p).toString());at+=8+p+b;}return out;
}
const reached=start=>drive.live().some(f=>records(f).some(p=>p.startsWith(start)));
async function google(q,u){
  const H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE','Access-Control-Expose-Headers':'*'};
  if(q.method()==='OPTIONS')return {status:204,headers:H};
  const r=await drive.handle({method:q.method(),url:u.href,headers:q.headers(),body:q.postDataBuffer()});return {status:r.status,headers:{...H,...r.headers},body:r.body||''};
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
    // A pen stroke made straight away, while the rest of the library still loads.
    await frame.getByRole('button',{name:'Pen',exact:true}).click();const box=await frame.locator('#pageFrame').boundingBox(),y=Math.max(box.y,200)+120;
    await page.mouse.move(box.x+80,y);await page.mouse.down();await page.mouse.move(box.x+220,y+30,{steps:6});await page.mouse.up();const drawn=Date.now();
    const until=async(test,ms=105000)=>{const end=Date.now()+ms;while(!test()){if(Date.now()>end)return false;await wait(100);}return true;};
    assert(await until(()=>reached('i/course-')),'handwriting reached Drive');result.strokeSaved=+((Date.now()-drawn)/1000).toFixed(1);
    assert(await until(()=>reached('f/v1/')),'Learn folder reached Drive');result.learnFolder=took();
    await frame.locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});result.allSynced=took();result.requests={...drive.count};result.files={before:EVENTS,after:drive.live().length,trash:drive.trash().length};
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    assert(drive.throttle<=0,'the slow-down answers were used');
    if(LIMITS){
      // One file for each notebook and one for the folders; the small ones wait in the Trash.
      assert.deepEqual(drive.paths().filter(p=>/^(?:m|i|f)\//.test(p)),[]);assert.equal(drive.live().length,NOTEBOOKS+2);assert.equal(drive.trash().length,EVENTS);
      assert(drive.tree().some(x=>/^Society of Mind Notebooks\/Notebooks\/Learn\/.+\.som$/.test(x)),drive.tree().join('\n'));
    }
    if(LIMITS&&EVENTS){
      // Everything is kept, once: a later visit downloads nothing again.
      const before=drive.count.media;assert(before<=EVENTS+4,'read once: '+before);
      await page.reload();await settled(page);await page.getByRole('button',{name:/^Read Compilation and linking/}).click();await page.getByRole('button',{name:'My notebook',exact:true}).click();
      await frame.locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});assert.equal(drive.count.media,before,'nothing is downloaded twice');
      // A new device now needs one download for each notebook.
      const calls={...drive.count},began=Date.now(),next=await open(browser),theirs=next.page.frameLocator('.study-notes-panel iframe');
      await theirs.locator('#pageFrame[data-page-ready="true"]').waitFor();const opens=+((Date.now()-began)/1000).toFixed(1);await theirs.locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});
      const used=Object.fromEntries(Object.entries(drive.count).map(([k,v])=>[k,v-calls[k]]));console.log(JSON.stringify({newDevice:{pageAndNotebook:opens,allSynced:+((Date.now()-began)/1000).toFixed(1),requests:used}}));
      assert(used.media<=NOTEBOOKS+4,'one download for each notebook: '+used.media);assert.equal(used.trash,0);await next.context.close();
      // Leaving part-way keeps what had arrived.
      drive=library();const fresh=await open(browser);
      for(let i=0;i<600&&drive.count.media<200;i++)await wait(50);await fresh.page.goto('about:blank');await wait(400);const partial=drive.count.media;assert(partial>60&&partial<EVENTS,'left part-way: '+partial);
      await fresh.page.goto(O+'/c++/?x=1#/day/1');await settled(fresh.page);await fresh.page.getByRole('button',{name:/^Read Compilation and linking/}).click();await fresh.page.getByRole('button',{name:'My notebook',exact:true}).click();
      await fresh.page.frameLocator('.study-notes-panel iframe').locator('#networkState').filter({hasText:/^Synced$/}).waitFor({state:'attached'});
      const again=drive.count.media-EVENTS;console.log('left after',partial,'downloads; repeated',again);assert(again<80,'a later visit continues where it stopped, repeated '+again);assert.equal(drive.live().length,NOTEBOOKS+2);
      await fresh.context.close();
    }
    if(LIMITS){assert(result.notebookOpens<12,'notebook opens before the whole library is read');assert(result.strokeSaved<8,'new writing does not wait for the library');}
    await context.close();
    if(LIMITS){
      // The quiet course setup and the notebook ask for Drive at the same moment,
      // on an account that has no folder yet: one folder, and both are connected.
      drive=makeDrive({root:false,person:'p1',subject:user.googleSub,delay:{list:450,meta:220,media:220,write:650}});const both=await open(browser,false,O+'/c++/#/');
      const got=await both.page.evaluate(async()=>{const m=await import('/c++/drive-session.mjs');return Promise.all([m.autoConnectDrive({allowCreate:false}).catch(e=>e.message),m.autoConnectDrive({allowCreate:true}).catch(e=>e.message),m.autoConnectDrive({allowCreate:true}).catch(e=>e.message)]);});
      assert.deepEqual(got.slice(1),[true,true],JSON.stringify(got));assert.equal(drive.roots,1);await both.context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
