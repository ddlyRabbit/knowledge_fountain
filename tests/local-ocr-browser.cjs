// Actual pinned OCR inference; no private notes, images or research datasets.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const fixture=process.env.OCR_MODEL_FIXTURES;
if(!fixture)throw Error('Set OCR_MODEL_FIXTURES to directory containing inference.onnx and ort-wasm-simd-threaded.wasm.');
const server=http.createServer((req,res)=>{
 const target=new URL(req.url,'http://fixture').pathname;
 if(target==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Private OCR test</title>');
 const file=path.resolve(root,'.'+target);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end();
 const headers={'Content-Type':'application/javascript'};
 if(target==='/local-ocr-worker.mjs')headers['Content-Security-Policy']="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'none'";
 res.writeHead(200,headers).end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH&&{executablePath:process.env.CHROMIUM_PATH}),args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage(),network=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
 await page.route('https://**/*',async route=>{
  const url=route.request().url();network.push(url);
  assert.equal(route.request().method(),'GET');
  assert.equal(route.request().postData(),null);
  assert.ok(!route.request().headers().authorization&&!route.request().headers().cookie&&!route.request().headers().referer);
  if(url.includes('huggingface.co/PleIAs/Pleias-OCR/resolve/62cdc1b3e666d80e03c27183315808670ab22a9c/'))return route.fulfill({path:path.join(fixture,'inference.onnx'),headers:{'Access-Control-Allow-Origin':'*'}});
  if(url==='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort-wasm-simd-threaded.wasm')return route.fulfill({path:path.join(fixture,'ort-wasm-simd-threaded.wasm'),headers:{'Access-Control-Allow-Origin':'*'}});
  return route.abort();
 });
 const result=await page.evaluate(async()=>{
  const glyph={
   h:[[[0,.02],[0,1]],[[0,.65],[.25,.46],[.53,.52],[.59,1]]],
   e:[[[.57,.7],[.02,.7],[.11,.48],[.38,.45],[.56,.63],[.48,.85],[.26,1],[.04,.85],[.04,.68]]],
   l:[[[.18,0],[.14,.58],[.16,.95],[.42,1]]],
   o:[[[.53,.49],[.24,.47],[.02,.66],[.06,.9],[.28,1],[.55,.84],[.57,.60],[.53,.49]]],
   w:[[[0,.49],[.13,1],[.32,.59],[.5,1],[.68,.49]]],
   r:[[[.08,1],[.04,.49]],[[.06,.65],[.22,.47],[.48,.54]]],
   d:[[[.54,.03],[.54,.99]],[[.54,.56],[.31,.46],[.05,.56],[.02,.85],[.21,1],[.54,.88]]],
   b:[[[.04,.02],[.04,1]],[[.05,.57],[.36,.46],[.56,.58],[.59,.84],[.32,1],[.05,.93]]],
   t:[[[.22,.10],[.20,.77],[.27,.96],[.46,.92]],[[0,.48],[.54,.45]]],
   n:[[[.04,1],[.03,.48]],[[.05,.66],[.27,.49],[.55,.53],[.6,.99]]],
   s:[[[.53,.55],[.32,.45],[.08,.51],[.04,.63],[.34,.75],[.56,.85],[.49,.95],[.18,1],[.02,.93]]],
   c:[[[.55,.52],[.34,.46],[.06,.55],[.03,.82],[.25,.98],[.56,.89]]],
   p:[[[.04,.50],[.05,1.38]],[[.05,.59],[.29,.46],[.55,.54],[.59,.76],[.38,.96],[.08,.9]]]
  };

  function vector(phrase){
   let x=.05;const strokes=[];
   for(const ch of phrase){if(ch===' '){x+=.045;continue;}if(!glyph[ch])throw Error('Unknown fixture character '+ch);
    for(const points of glyph[ch])strokes.push({width:.0045,points:points.map(([a,b])=>({x:x+a*.045,y:.25+b*.040}))});
    x+=.045;
   }return strokes;
  }
  window.fixtureStroke=vector;
  // Simulate Capacitor's patched GET fetch: OCR assets must use the saved
  // original browser streaming API, never the native proxy.
  window.CapacitorWebFetch=window.fetch.bind(window);
  const originalFetch=window.fetch;
  window.fetch=(input,opts)=>{if(String(input).includes('huggingface.co/')||String(input).includes('cdn.jsdelivr.net/'))throw Error('OCR used the patched HTTP proxy');return originalFetch(input,opts);};
  const {startLocalOCR,modelReady}=await import('/local-ocr.mjs'),{prepareRecognition}=await import('/handwriting-recognition.mjs');
  const dims={pageWidth:600,pageHeight:792};
  const missingBefore=!(await modelReady());
  let refused=false;try{await startLocalOCR({allowDownload:false})}catch(e){refused=e.message.includes('Download');}
  const start=performance.now(),ocr=await startLocalOCR({allowDownload:true}),initMs=performance.now()-start;
  const t=performance.now(),positive=await ocr.recognize(prepareRecognition(vector('robot notes'),dims)),recognizeMs=performance.now()-t;
  const uncertain=await ocr.recognize(prepareRecognition(vector('hello world'),dims));
  const diagram=await ocr.recognize(prepareRecognition([{width:.003,points:[{x:.1,y:.1},{x:.1,y:.4},{x:.6,y:.4}]},{width:.003,points:[{x:.1,y:.4},{x:.3,y:.25},{x:.5,y:.15}]}],dims));
  const blank=await ocr.recognize({width:200,height:64,strokes:[]});
  ocr.stop();
  return {missingBefore,refused,positive,uncertain,diagram,blank,initMs,recognizeMs,ready:await modelReady()};
 });
 assert.equal(result.missingBefore,true);assert.equal(result.refused,true);assert.equal(result.positive.text,'robot notes');assert.ok(result.positive.confidence>=.97);
 assert.equal(result.uncertain.text,'');assert.equal(result.diagram.text,'');assert.equal(result.blank.text,'');assert.equal(result.ready,true);
 assert.equal(network.length,2);assert.equal(errors.length,0);
 const offline=await page.evaluate(async()=>{
  const {startLocalOCR}=await import('/local-ocr.mjs'),{prepareRecognition}=await import('/handwriting-recognition.mjs');
  const ocr=await startLocalOCR({allowDownload:false});const out=await ocr.recognize(prepareRecognition(fixtureStroke('robot notes'),{pageWidth:600,pageHeight:792}));ocr.stop();
  return out;
 });
 assert.equal(offline.text,'robot notes');assert.equal(network.length,2);
 const planner=await page.evaluate(async()=>{
  const {automaticPageCleanup,pageRegions}=await import('/handwriting-cleanup.mjs');
  const strokes=fixtureStroke('robot notes'),marks=strokes.map((s,i)=>({page:1,inkId:crypto.randomUUID(),created:i,brush:'pen',tool:'pen',width:s.width,color:[20,30,40],opacity:1,points:s.points.flatMap(p=>[p.x,p.y]),samples:s.points.flatMap((_,i)=>[i*10,.5,-1,-1]),outlines:[]}));
  const highlight={...marks[0],inkId:crypto.randomUUID(),brush:'highlight',tool:'highlight',opacity:.4,points:[.05,.5,.8,.5],width:.02};
  const underline={...marks[0],inkId:crypto.randomUUID(),points:[.05,.6,.8,.6]};
  const all=[...marks,highlight,underline],before=JSON.stringify(all);
  let nativeInstalled=false;
  const bridge={status:async()=>({available:true,ready:false,requiresDownload:true,engine:'android-digital-ink'}),installModel:async()=>{nativeInstalled=true;throw Error('Unnecessary native model download');}};
  const result=await automaticPageCleanup({page:1,aspect:792/600,marks:all,bridge,confirmDownload:()=>{throw Error('Unexpected model consent');}});
  if(nativeInstalled)throw Error('Unexpected native installation');
  let tries=0;
  const unscored={status:async()=>({available:true,ready:true,engine:'android-digital-ink'}),recognizeInk:async()=>{tries++;return {candidates:['robot notos','robot notes'],scores:[null,null]};}};
  const fallback=await automaticPageCleanup({page:1,aspect:792/600,marks:all,bridge:unscored,confirmDownload:()=>{throw Error('Unexpected model consent');}});
  if(tries!==0||fallback.accepted!==1)throw Error('Installed unscored native model must not be used for automatic English cleanup');
  return {regions:pageRegions(all).map(r=>r.ids.length),accepted:result.accepted,added:result.add.length,removed:result.remove.length,sourceCount:marks.length,unchanged:JSON.stringify(all)===before,unrelated:result.remove.some(m=>m.id===highlight.inkId||m.id===underline.inkId)};
 });
 assert.equal(planner.accepted,1,JSON.stringify(planner));assert.equal(planner.added,1);assert.equal(planner.removed,planner.sourceCount);assert.equal(planner.unchanged,true);assert.equal(planner.unrelated,false);
 assert.equal(network.length,2);assert.equal(errors.length,0);
 console.log('Actual private OCR model, cache-only repeat, negative shapes and page planner PASS',JSON.stringify({result,planner}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
