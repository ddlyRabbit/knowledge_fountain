// Google Play screenshots from the packaged Android app and the live catalog.
//   (cd android && node package-site.mjs) && node scripts/play-screenshots.cjs <outDir>
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http');
const root=path.resolve(__dirname,'../android/app/build/site/public'),out=path.resolve(process.argv[2]||'play-store-images');
const mime={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://x').pathname,file=path.resolve(root,'.'+(p==='/'?'/index.html':p));
  if(!file.startsWith(root+'/')||!fs.existsSync(file)||fs.statSync(file).isDirectory())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));
});
// Play asks for 16:9 or 9:16. [folder, css width, css height, scale]
const devices=[['phone',432,768,2.5],['tablet-7',960,540,2],['tablet-10',1280,720,2]];
const shots=[
  ['1-courses','/',async p=>p.locator('.course[data-key]').first().waitFor()],
  ['2-course','/python-robotics/',async p=>p.getByRole('heading',{name:'Python for robotics',exact:true}).waitFor()],
  ['3-day','/python-robotics/#/day/1',async p=>p.locator('.day .checklist').waitFor()],
  ['4-lesson','/python-robotics/#/day/1',async p=>{await p.getByRole('button',{name:/^Read Functions that return values/}).first().click();await p.waitForTimeout(2500);}],
  ['6-concepts','/',async p=>{await p.locator('.course[data-key]').first().waitFor();await p.getByText('Concept Mind').first().click();await p.waitForTimeout(3000);}],
];
// The lesson with its notebook beside it: the live pages, signed in to a
// made-up account whose Google Drive is simulated, so no one's work is shown.
async function notebook(browser,name,width,height,deviceScaleFactor){
  const O='https://learn.societyofmind.co',user={id:1000000000000001,login:'Learner',avatar:null,provider:'google',googleSub:'111111222222333333444'};let folder=null;
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,hasTouch:true,colorScheme:'light'});
  await context.addInitScript(()=>{try{localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0}));}catch{}});
  await context.route('**/*',r=>{
    const q=r.request(),u=new URL(q.url()),headers={'Access-Control-Allow-Origin':O,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type, x-learn-account, authorization','Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS'},json=j=>r.fulfill({headers,json:j});
    if(u.origin!==O&&q.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(u.hostname.endsWith('googleapis.com')){
      if(u.hostname.startsWith('openid'))return json({sub:user.googleSub});
      if(u.pathname.endsWith('/about'))return json({user:{permissionId:'p1',displayName:'Learner'}});
      if(u.pathname==='/drive/v3/files')return q.method()==='POST'?json(folder={id:'root1',name:'W',ownedByMe:true,shared:false}):json({files:folder&&u.searchParams.get('q').includes('soMWorkspacePrivateV1')?[folder]:[]});
      return r.fulfill({status:503,headers,json:{}});
    }
    if(u.hostname==='api.societyofmind.co'){
      if(u.pathname==='/auth-config')return json({enabled:true,authProvider:'google'});
      if(u.pathname==='/web-session')return json({enabled:true,authProvider:'google',user});
      if(u.pathname==='/drive/token')return json({accessToken:'t',expiresIn:3600,grantedScopes:['openid','https://www.googleapis.com/auth/drive.file'],googleSub:user.googleSub});
      return json(u.pathname.endsWith('/state')?{data:null,updated:0,conditional:true}:{books:[],schemaVersion:1,courses:[]});
    }
    if(u.origin!==O||q.method()!=='GET')return r.abort();
    return fetch(u).then(async a=>r.fulfill({status:a.status,contentType:a.headers.get('content-type')||undefined,body:Buffer.from(await a.arrayBuffer())})).catch(()=>r.abort());
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
  try{
    await page.goto(O+'/python-robotics/#/settings');await page.getByText(/Signed in as/).waitFor();
    await page.goto(O+'/python-robotics/?x=1#/day/1');await page.getByText('Learner',{exact:true}).first().waitFor();await page.waitForTimeout(3000);await page.getByRole('button',{name:/^Read Functions that return values/}).first().dispatchEvent('click');
    await page.getByRole('button',{name:'My notebook',exact:true}).first().dispatchEvent('click');
    const frame=page.frameLocator('.study-notes-panel iframe');await frame.locator('#pageFrame[data-page-ready="true"]').waitFor();await page.waitForTimeout(800);
    await frame.getByRole('button',{name:'Pen',exact:true}).click();
    const area=await frame.locator('#pageFrame').boundingBox(),view=await frame.locator('#pageArea').boundingBox(),k=Math.min(area.width/420,1.5),x=area.x+area.width*.12,y=view.y+view.height*.42;
    const line=async(points)=>{await page.mouse.move(x+points[0][0]*k,y+points[0][1]*k);await page.mouse.down();for(const [a,b] of points.slice(1))await page.mouse.move(x+a*k,y+b*k,{steps:4});await page.mouse.up();};
    const box=(l,t,w,h)=>line([[l,t],[l+w,t+1],[l+w-1,t+h],[l+1,t+h-1],[l,t]]);
    await box(0,0,62,34);await box(0,58,62,34);await box(124,28,62,34);await box(236,28,62,34);
    await line([[64,17],[118,40]]);await line([[110,32],[119,41],[107,43]]);await line([[64,75],[118,50]]);await line([[107,49],[119,49],[111,58]]);
    await line([[188,45],[231,45]]);await line([[222,38],[232,45],[222,52]]);
    for(const [l,t] of [[12,12],[12,70],[136,40],[248,40]])await line(Array.from({length:10},(_,i)=>[l+i*4,t+5+(i%2?5:-3)]));
    await page.waitForTimeout(900);
  }catch(e){console.log('FAILED',name,'5-notebook',e.message.split('\n')[0]);process.exitCode=1;}
  await page.screenshot({path:path.join(out,name,'5-notebook.png')});await context.close();
}
(async()=>{
  const catalog=await (await fetch('https://learn.societyofmind.co/course-catalog/v1.json?cap=optional-read')).text();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch();
  await Promise.all(devices.map(async([name,width,height,deviceScaleFactor])=>{
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,hasTouch:true,isMobile:true,colorScheme:'light'});
    await context.addInitScript(catalog=>{
      try{localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0}));}catch{}
      const held=new Map();let next=0;
      window.Capacitor={Plugins:{Tablet:{
        fetchCourseCatalog:async()=>{const b=new TextEncoder().encode(catalog),id=String(++next);held.set(id,b);return{id,size:b.length};},
        courseCatalogPart:async({id,offset})=>{const b=held.get(id),end=Math.min(b.length,offset+32768);let s='';for(const c of b.slice(offset,end))s+=String.fromCharCode(c);if(end===b.length)held.delete(id);return{offset,data:btoa(s)};},
        cancelCourseCatalog:async()=>{},offlineSession:async()=>{},setBarSurfaces:async()=>{},versionInfo:async()=>({versionCode:1,versionName:'1.0.1'}),offlineInfo:async()=>({entry:null}),fetchReadLesson:({slug})=>window.readLesson(slug)}}};
    },catalog);
    await context.route('https://api.societyofmind.co/auth-config',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{enabled:true,authProvider:'google'}}));
    await context.exposeFunction('readLesson',slug=>({html:fs.readFileSync(path.join(__dirname,'../python-robotics/read/lessons',path.basename(slug)+'.html'),'utf8')}));
    fs.mkdirSync(path.join(out,name),{recursive:true});
    for(const [shot,url,ready] of shots){
      const page=await context.newPage();page.setDefaultTimeout(12000);
      try{await page.goto(base+url.replace('/python-robotics/','/c++/index.html?course=python-robotics'));await ready(page);await page.waitForTimeout(700);await page.evaluate(()=>document.activeElement?.blur());}
      catch(e){console.log('FAILED',name,shot,e.message.split('\n')[0],page.url());process.exitCode=1;}
      await page.screenshot({path:path.join(out,name,shot+'.png')});await page.close();
    }
    await context.close();
    await notebook(browser,name,width,height,deviceScaleFactor);
  }));
  // Feature graphic: 1024 x 500, no transparency.
  const page=await browser.newPage({viewport:{width:1024,height:500}});
  const shot='data:image/png;base64,'+fs.readFileSync(path.join(out,'tablet-10','5-notebook.png')).toString('base64');
  await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:1024px;height:500px;overflow:hidden;background:linear-gradient(120deg,#320286,#4D418D);color:#FFF2E4;font-family:Inter,system-ui,sans-serif;position:relative}
  main{position:absolute;left:56px;top:136px;width:370px}h1{font-size:50px;line-height:1.08;letter-spacing:-.035em}p{font-size:21px;line-height:1.45;margin-top:18px;color:#E4DAF2}
  img{position:absolute;left:440px;top:92px;width:610px;border-radius:14px;box-shadow:0 24px 60px #0006}</style><main><h1>Learn by doing, one day at a time.</h1><p>Lessons, videos and your own notebook, side by side.</p></main><img src="${shot}">`);
  await page.waitForTimeout(300);await page.screenshot({path:path.join(out,'feature-graphic.png')});
  await browser.close();server.close();
})();
