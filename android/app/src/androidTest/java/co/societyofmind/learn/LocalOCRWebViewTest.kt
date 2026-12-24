package co.societyofmind.learn

import android.os.SystemClock
import android.util.Log
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.Before
import org.junit.After
import org.junit.runner.RunWith

/** Runs the actual bundled browser OCR engine on API 36 WebView.
 * Uses only original synthetic pen vectors and official public model assets.
 * No user credentials or note data. External download outage is a reported
 * skipped measurement, while inference/cache/capability failures are failures. */
@RunWith(AndroidJUnit4::class)
class LocalOCRWebViewTest {
    @Before fun installCatalog()=CatalogTestData.install()
    @After fun resetCatalog()=CatalogTestData.install(null)

    @Test fun actualEnglishLocalModelAndCacheOnAndroidWebView() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun js(expr: String): String {
                val queue = ArrayBlockingQueue<String>(1)
                scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { value -> queue.offer(value) } }
                return queue.poll(4,TimeUnit.SECONDS) ?: "timeout"
            }
            val suffix="?localOCRProbe="+SystemClock.uptimeMillis()
            scenario.onActivity {
                it.bridge.webView.setNetworkAvailable(true)
                it.bridge.webView.loadUrl("https://learn.societyofmind.co/index.html"+suffix)
            }
            val boot=SystemClock.elapsedRealtime()+20000L
            while(js("Boolean(location.search==='$suffix'&&document.readyState==='complete'&&window.Capacitor)")!="true"&&SystemClock.elapsedRealtime()<boot)SystemClock.sleep(250)
            assertEquals("true",js("Boolean(location.search==='$suffix'&&window.Capacitor)"))
            js("""
                window.localOCRProbe={phase:'starting'};
                (async()=>{
                  const originalFetch=window.fetch, originalWebFetch=window.CapacitorWebFetch, calls=[];
                  const tracked=(impl)=>function(input,opts){
                    const url=String(input?.url||input);
                    if(url.includes('PleIAs/Pleias-OCR/resolve/')||url.includes('onnxruntime-web@1.22.0/dist/ort-wasm-simd-threaded.wasm')){
                      if(opts?.credentials!=='omit'||opts?.referrerPolicy!=='no-referrer'||opts?.mode!=='cors'||opts?.body)throw Error('Non-private model request');
                      calls.push(url);
                    }
                    return impl.call(window,input,opts);
                  };
                  window.fetch=tracked(originalFetch);
                  if(typeof originalWebFetch==='function')window.CapacitorWebFetch=tracked(originalWebFetch);
                  let engine,modelReady,startLocalOCR,phase='capability',abortTimer;
                  try{
                    const mod=await import(new URL('/c++/local-ocr.mjs',location.href).href);
                    modelReady=mod.modelReady;startLocalOCR=mod.startLocalOCR;
                    if(!mod.canLocalOCR())throw Error('API36 WebView local OCR capability missing');
                    const {prepareRecognition}=await import(new URL('/c++/handwriting-recognition.mjs',location.href).href);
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


                    // First fixture exactly matches the known-positive desktop
                    // reference, including normalized vectors and 600×792 page.
                    function reference(){
                      let x=.05;const strokes=[];
                      for(const ch of 'robot notes'){if(ch===' '){x+=.045;continue;}
                        for(const points of glyph[ch])strokes.push({width:.0045,points:points.map(([a,b])=>({x:x+a*.045,y:.25+b*.04}))});
                        x+=.045;
                      }return strokes;
                    }
                    function prepared(variant){
                      const [aspect,ratio,width]=variant;
                      const source=reference();
                      if(aspect===1.32&&ratio===1&&width===.0045)return prepareRecognition(source,{pageWidth:600,pageHeight:792});
                      const strokes=source.map(s=>({width,points:s.points.map(p=>({x:.05+(p.x-.05)*ratio,y:.1+(p.y-.25)*ratio*(1.32/aspect)}))}));
                      return prepareRecognition(strokes,{pageWidth:600,pageHeight:600*aspect});
                    }
                    const variants=[[1.32,1,.0045]];
                    for(const aspect of [.75,1.294,1.414])for(const ratio of [.6,.85,1,1.3])for(const width of [.002,.0045])variants.push([aspect,ratio,width]);
                    // Diagnostic only: actual raw three-way token confidence of
                    // the exact reference if no variant passes. Never accepts
                    // or renders a result by weakening the production gate.
                    async function diagnostic(){
                      const {loadOCRAssets}=await import(new URL('/c++/local-ocr-assets.mjs',location.href).href);
                      const assets=await loadOCRAssets({allowDownload:false});
                      const worker=new Worker(new URL('/c++/local-ocr-worker.mjs',location.href),{type:'module'});
                      let id=0;
                      function call(type,payload,transfer=[]){return new Promise((resolve,reject)=>{
                        const n=++id,timer=setTimeout(()=>reject(Error('Diagnostic timeout')),60000);
                        worker.onmessage=({data})=>{if(data.id===n){clearTimeout(timer);data.error?reject(Error(data.error)):resolve(data.result??data.ready)}};
                        worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message||'Diagnostic worker error'))};
                        worker.postMessage({id:n,type,...payload},transfer);
                      })}
                      try{
                        await call('initialize',{assets},Object.values(assets));
                        const fixture=prepared(variants[0]),results=[];
                        for(const v of [1,1.12,.88]){
                          const c=new OffscreenCanvas(fixture.width,fixture.height),ctx=c.getContext('2d');
                          ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=ctx.strokeStyle='#111';ctx.lineCap=ctx.lineJoin='round';
                          for(const stroke of fixture.strokes){
                            ctx.lineWidth=Math.max(1,stroke.width*v);const first=stroke.points[0];ctx.beginPath();
                            if(stroke.points.length===1){ctx.arc(first.x,first.y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();continue;}
                            ctx.moveTo(first.x,first.y);for(const p of stroke.points.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();
                          }
                          const pixels=ctx.getImageData(0,0,c.width,c.height).data.buffer;
                          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels)),x=>x.toString(16).padStart(2,'0')).join('');
                          results.push({v,width:c.width,height:c.height,digest,raw:await call('recognize',{image:{width:c.width,height:c.height,pixels}},[pixels])});
                        }
                        return results;
                      }finally{worker.terminate();}
                    }
                    phase='download';
                    const controller=new AbortController();abortTimer=setTimeout(()=>controller.abort(),120000);
                    const initiallyCached=await modelReady();
                    const firstStart=performance.now();
                    engine=await startLocalOCR({allowDownload:true,signal:controller.signal});
                    clearTimeout(abortTimer);
                    phase='recognize';
                    const results=[];
                    for(const variant of variants){
                      const result=await engine.recognize(prepared(variant));
                      results.push({variant,...result});
                    }
                    // Preserve the original three held-out slight-aspect
                    // variants separately; safe rejection is allowed for them.
                    const heldout=[];
                    for(const [ratio,width] of [[1,.0045],[.6,.0045],[1.3,.002]]){
                      const strokes=reference().map(stroke=>({width,points:stroke.points.map(p=>({x:.05+(p.x-.05)*ratio,y:.25+(p.y-.25)*ratio}))}));
                      const result=await engine.recognize(prepareRecognition(strokes,{pageWidth:600,pageHeight:776.4}));
                      heldout.push({ratio,width,...result});
                    }
                    if([...results,...heldout].some(r=>r.text&&r.text!=='robot notes'))throw Error('Incorrect accepted handwriting: '+JSON.stringify({results,heldout}));
                    engine.stop();engine=null;
                    if(!results.some(r=>r.text==='robot notes'))throw Error('All exact and scaled references left safely unchanged: '+JSON.stringify({results,heldout,diagnostic:await diagnostic()}));
                    phase='cached-repeat';
                    const count=calls.length;
                    const variant=results.find(r=>r.text==='robot notes').variant;
                    engine=await startLocalOCR({allowDownload:false});
                    const cached=await engine.recognize(prepared(variant));
                    if(cached.text!=='robot notes'||calls.length!==count||count!==(initiallyCached?0:2))throw Error('Cached repeat or network accounting failed');
                    window.localOCRProbe={phase:'passed',results,heldout,cached,assetRequests:count,elapsed:Math.round(performance.now()-firstStart),originalWebFetch:typeof originalWebFetch==='function'};
                  }catch(error){
                    const message=String(error?.message||error);
                    const downloaded=modelReady?await modelReady().catch(()=>false):false;
                    const unreachable=phase==='download'&&!downloaded&&/Failed to fetch|Could not download|aborted|network error|Load failed/i.test(message);
                    window.localOCRProbe={phase:unreachable?'download-unavailable':'failed',stage:phase,message,assetRequests:calls.length};
                  }finally{
                    clearTimeout(abortTimer);engine?.stop();
                    window.fetch=originalFetch;if(typeof originalWebFetch==='function')window.CapacitorWebFetch=originalWebFetch;
                  }
                })().catch(e=>window.localOCRProbe={phase:'failed',message:String(e)});true
            """.trimIndent())
            val deadline=SystemClock.elapsedRealtime()+280000L
            while(SystemClock.elapsedRealtime()<deadline) {
                val phase=js("window.localOCRProbe?.phase")
                if(phase in listOf("\"passed\"","\"failed\"","\"download-unavailable\""))break
                SystemClock.sleep(500)
            }
            val report=JSONObject(js("window.localOCRProbe"))
            Log.i("LayoutRegression","Actual Android WebView local OCR "+report.toString())
            assumeTrue("External model download unavailable in emulator: "+report.optString("message"), report.optString("phase")!="download-unavailable")
            assertEquals("API36 WebView OCR failed: "+report.toString(),"passed",report.optString("phase"))
        }
    }
}
