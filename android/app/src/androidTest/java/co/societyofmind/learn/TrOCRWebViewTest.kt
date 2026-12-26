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

/** Runs the pinned fp32 TrOCR model used by one-click PDF cleanup in the real
 * Android WebView: about 262 MB downloaded, verified, cached and executed.
 * Synthetic pen vectors and public model files only. A download outage is a
 * reported skip; a capability, memory, inference or cache failure is a failure. */
@RunWith(AndroidJUnit4::class)
class TrOCRWebViewTest {
    @Before fun installCatalog()=CatalogTestData.install()
    @After fun resetCatalog()=CatalogTestData.install(null)

    @Test fun pdfCleanupModelRunsAndCachesInAndroidWebView() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun js(expr: String): String {
                val queue = ArrayBlockingQueue<String>(1)
                scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { value -> queue.offer(value) } }
                return queue.poll(4,TimeUnit.SECONDS) ?: "timeout"
            }
            val suffix="?trocrProbe="+SystemClock.uptimeMillis()
            scenario.onActivity {
                it.bridge.webView.setNetworkAvailable(true)
                it.bridge.webView.loadUrl("https://learn.societyofmind.co/index.html"+suffix)
            }
            val boot=SystemClock.elapsedRealtime()+20000L
            while(js("Boolean(location.search==='$suffix'&&document.readyState==='complete'&&window.Capacitor)")!="true"&&SystemClock.elapsedRealtime()<boot)SystemClock.sleep(250)
            assertEquals("true",js("Boolean(location.search==='$suffix'&&window.Capacitor)"))
            js("""
                window.trocrProbe={phase:'starting'};
                (async()=>{
                  let engine,mod,phase='capability';
                  try{
                    mod=await import(new URL('/c++/trocr.mjs',location.href).href);
                    if(!mod.canLocalOCR())throw Error('WebView local OCR capability missing');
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
                    let x=.05;const strokes=[];
                    for(const ch of 'robot notes'){if(ch===' '){x+=.045;continue;}
                      for(const points of glyph[ch])strokes.push({width:.0045,points:points.map(([a,b])=>({x:x+a*.045,y:.25+b*.04}))});
                      x+=.045;
                    }
                    const prepared=()=>prepareRecognition(strokes,{pageWidth:600,pageHeight:792});
                    phase='download';window.trocrProbe={phase};
                    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),240000),started=performance.now();
                    engine=await mod.startLocalOCR({allowDownload:true,signal:abort.signal,progress:(n,t)=>{if(n===t)phase='load';}});
                    clearTimeout(timer);
                    const loadedMs=Math.round(performance.now()-started);
                    phase='recognize';const t=performance.now();
                    const first=await engine.recognize(prepared()),recognizeMs=Math.round(performance.now()-t);
                    engine.stop();engine=null;
                    if(first.text!=='robot notes')throw Error('Unexpected reading '+JSON.stringify(first));
                    phase='cached';const c=performance.now();
                    if(!await mod.modelReady())throw Error('Model was not cached');
                    engine=await mod.startLocalOCR({allowDownload:false});
                    window.trocrProbe={phase:'passed',first,loadedMs,recognizeMs,cachedLoadMs:Math.round(performance.now()-c)};
                  }catch(error){
                    const message=String(error?.message||error),outage=phase==='download'&&/Failed to fetch|Could not download|cancelled|aborted|network error|Load failed/i.test(message);
                    window.trocrProbe={phase:outage?'download-unavailable':'failed',stage:phase,message};
                  }finally{engine?.stop();}
                })();true
            """.trimIndent())
            val deadline=SystemClock.elapsedRealtime()+380000L
            while(SystemClock.elapsedRealtime()<deadline) {
                val phase=js("window.trocrProbe?.phase")
                if(phase in listOf("\"passed\"","\"failed\"","\"download-unavailable\""))break
                SystemClock.sleep(500)
            }
            val report=JSONObject(js("window.trocrProbe"))
            Log.i("LayoutRegression","Android WebView TrOCR "+report.toString())
            assumeTrue("Model download unavailable in emulator: "+report.optString("message"), report.optString("phase")!="download-unavailable")
            assertEquals("Android WebView TrOCR failed: "+report.toString(),"passed",report.optString("phase"))
        }
    }
}
