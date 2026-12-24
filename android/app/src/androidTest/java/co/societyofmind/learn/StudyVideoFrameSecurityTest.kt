package co.societyofmind.learn

import android.os.SystemClock
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.ByteArrayInputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Actual installed WebView: a canonical document cannot borrow Learn's
 * origin when embedded underneath an opaque/untrusted intermediary. */
@RunWith(AndroidJUnit4::class)
class StudyVideoFrameSecurityTest {
    @Test fun canonicalFramePolicyBlocksNestedOriginBorrowing() {
        CatalogTestData.install()
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(expr:String):String {
                    val out=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(expr){v->out.offer(v)} }
                    return out.poll(5,TimeUnit.SECONDS)?:"timeout"
                }
                fun waitFor(expr:String) {
                    repeat(100){if(js("Boolean($expr)")=="true")return;SystemClock.sleep(100)}
                    fail("Expected frame-policy fixture state was not reached")
                }
                waitFor("document.readyState==='complete' && location.origin==='https://learn.societyofmind.co' && document.body")
                // Confirm the production interceptor itself adds the policy to
                // the real pinned notebook editor, not only test fixtures.
                js("""window.__learnProductionHeaders=null;fetch('/c++/notebooks/index.html?security-probe=1',{cache:'no-store'})
                    .then(r=>window.__learnProductionHeaders={ok:r.ok,csp:r.headers.get('content-security-policy'),xfo:r.headers.get('x-frame-options')})
                    .catch(()=>window.__learnProductionHeaders={ok:false});true""")
                waitFor("window.__learnProductionHeaders!==null")
                assertEquals("true",js("Boolean(__learnProductionHeaders.ok && __learnProductionHeaders.csp?.includes(\"frame-ancestors 'self'\") && __learnProductionHeaders.xfo?.toUpperCase()==='SAMEORIGIN')"))

                val nestedRequests=AtomicInteger()
                val directRequests=AtomicInteger()
                val path="/c++/__study-frame-policy-fixture.html"
                val fixture = """<!doctype html><meta charset="utf-8"><script>
                  const tag=new URL(location.href).searchParams.get('tag');
                  let reachable=false;try{reachable=top.__studyFrameCapability==='fixture'}catch{}
                  top.postMessage({type:'study-frame-executed',tag,reachable},'https://learn.societyofmind.co');
                </script>""".trimIndent()
                // Only the synthetic path is overridden; canonical production
                // local content continues through its real WebViewClient.
                lateinit var original:WebViewClient
                scenario.onActivity { activity ->
                    val web=activity.bridge.webView
                    original=web.webViewClient
                    web.webViewClient=object:WebViewClient(){
                        override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):WebResourceResponse? {
                            val url=request.url
                            if(url.scheme=="https"&&url.host=="learn.societyofmind.co"&&url.path==path){
                                if(url.getQueryParameter("tag")=="nested")nestedRequests.incrementAndGet()
                                if(url.getQueryParameter("tag")=="direct")directRequests.incrementAndGet()
                                val response=WebResourceResponse("text/html","UTF-8",200,"OK",
                                  mapOf("Content-Type" to "text/html; charset=utf-8","Cache-Control" to "no-store"),
                                  ByteArrayInputStream(fixture.toByteArray(Charsets.UTF_8)))
                                return learnFrameHeaders(response,url)
                            }
                            return original.shouldInterceptRequest(view,request)
                        }
                        override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean {
                            if(request.url.scheme=="https"&&request.url.host=="learn.societyofmind.co"&&request.url.path==path)return false
                            return original.shouldOverrideUrlLoading(view,request)
                        }
                    }
                }
                try {
                    val direct=JSONObject.quote("https://learn.societyofmind.co$path?tag=direct")
                    js("""window.__studyFrameCapability='fixture';window.__studyFrameEvents=[];
                        window.addEventListener('message',e=>{if(e.data?.type==='study-frame-executed')window.__studyFrameEvents.push(e.data);});
                        const d=document.createElement('iframe');d.id='study-frame-direct';d.src=$direct;document.body.append(d);true""")
                    waitFor("window.__studyFrameEvents.some(e=>e.tag==='direct')")
                    assertTrue("Trusted local iframe directly under Learn was requested",directRequests.get()>0)
                    assertEquals("true",js("Boolean(__studyFrameEvents.some(e=>e.tag==='direct'&&e.reachable))"))
                    val nested=JSONObject.quote("""<html><body><script>
                        const inner=document.createElement('iframe');inner.src='https://learn.societyofmind.co$path?tag=nested';
                        document.body.append(inner);top.postMessage({type:'study-frame-outer-ready'},'*');
                        </script></body></html>""".trimIndent())
                    js("""window.__studyOuterReady=false;
                        const o=document.createElement('iframe');o.id='study-frame-opaque';o.setAttribute('sandbox','allow-scripts');
                        o.srcdoc=$nested;window.addEventListener('message',e=>{if(e.source===o.contentWindow&&e.data?.type==='study-frame-outer-ready')window.__studyOuterReady=true;});
                        document.body.append(o);true""")
                    waitFor("window.__studyOuterReady===true")
                    repeat(60){if(nestedRequests.get()==0)SystemClock.sleep(100)}
                    assertTrue("Opaque intermediary really requested a nested canonical document",nestedRequests.get()>0)
                    // Local synthetic document would execute immediately if
                    // admitted. The ancestor response policy prevents it.
                    SystemClock.sleep(1500)
                    assertEquals("false",js("Boolean(__studyFrameEvents.some(e=>e.tag==='nested'))"))
                    assertEquals("true",js("Boolean(document.getElementById('study-frame-direct')?.contentWindow)"))
                } finally {
                    scenario.onActivity { it.bridge.webView.webViewClient=original }
                }
            }
        } finally {CatalogTestData.install(null)}
    }
}
