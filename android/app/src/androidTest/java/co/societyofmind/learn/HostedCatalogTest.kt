package co.societyofmind.learn

import android.os.SystemClock
import android.content.ContentValues
import android.graphics.Bitmap
import android.provider.MediaStore
import android.graphics.pdf.PdfDocument
import android.util.Base64
import java.io.ByteArrayOutputStream
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class HostedCatalogTest {
    @Test fun sameInstallationDiscoversLessonAndCourseThenKeepsBothOffline() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val base=CatalogTestData.json()
        val expected=JSONObject(base).getJSONArray("courses").length()+1
        val pythonDays=CatalogTestData.days("python-robotics")
        fun fixture(title:String,second:Boolean):String {
            val snapshot=JSONObject(base)
            val courses=snapshot.getJSONArray("courses")
            val cpp=(0 until courses.length()).map(courses::getJSONObject).first { it.getString("id")=="cpp" }
            val concepts=cpp.getJSONObject("plan").getJSONArray("days").getJSONObject(0).getJSONArray("concepts")
            concepts.getJSONObject(0).put("title",title)
            if(second){
                val extra=JSONObject(cpp.toString()).put("id","fixture-course")
                    .put("path","/fixture-course/").put("title","Fixture Compatible Course")
                    .put("progressKey","fixture-course-progress-v1")
                extra.getJSONObject("plan").put("title","Fixture Compatible Course")
                    .getJSONArray("days").getJSONObject(0).getJSONArray("concepts").getJSONObject(0).put("title","Fixture lesson")
                val days=extra.getJSONObject("plan").getJSONArray("days")
                for(i in 0 until days.length()){
                    val items=days.getJSONObject(i).getJSONArray("concepts")
                    for(j in 0 until items.length()){
                        val c=items.getJSONObject(j)
                        if(!c.isNull("slug"))c.put("read", c.getString("read").replace("/c++/","/fixture-course/"))
                    }
                }
                courses.put(extra)
            }
            return snapshot.toString()
        }
        val bytes=ByteArrayOutputStream()
        val document=PdfDocument()
        try {
            val pdfPage=document.startPage(PdfDocument.PageInfo.Builder(612,792,1).create())
            document.finishPage(pdfPage);document.writeTo(bytes)
        }finally{document.close()}
        val fixturePdf=Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)
        val root="https://learn.societyofmind.co/"
        val version=context.packageManager.getPackageInfo(context.packageName,0).longVersionCode
        try {
            CourseCatalogFixture.setForTest(context,null)
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(source:String):String {
                    val result=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(source){ v->result.offer(v) } }
                    return result.poll(4,TimeUnit.SECONDS)?:"timeout"
                }
                fun waitFor(expression:String){
                    repeat(100){if(js("Boolean($expression)")=="true")return;SystemClock.sleep(150)}
                    fail("Missing $expression at "+js("location.href")+" body="+js("document.body?.innerText.slice(0,250)")+" pdf="+js("window.pdfProblem")+" catalog="+js("window.catalogProblem")+" online="+js("navigator.onLine"))
                }
                fun load(path:String,online:Boolean=true){
                    scenario.onActivity { a->
                        a.bridge.webView.setNetworkAvailable(online)
                        a.bridge.webView.loadUrl(root+path)
                    }
                }
                // Reset only test catalog data on an inert same-origin document.
                // Deleting the database while the real shell opens it can block.
                scenario.onActivity { a->
                    a.bridge.webView.setNetworkAvailable(false)
                    a.bridge.webView.loadDataWithBaseURL(root,
                        "<!doctype html><body id='catalog-test-reset'>Catalog test setup</body>",
                        "text/html","UTF-8",null)
                }
                waitFor("document.body?.id==='catalog-test-reset'")
                js("""
                    (() => {
                      const request=indexedDB.open('som-hosted-courses-v1',1);
                      request.onupgradeneeded=()=>request.result.createObjectStore('catalog');
                      request.onerror=()=>window.catalogProblem=String(request.error);
                      request.onsuccess=()=>{
                        const db=request.result,tx=db.transaction('catalog','readwrite');
                        tx.objectStore('catalog').delete('last-good');
                        tx.oncomplete=()=>{db.close();window.catalogCleared=true;};
                        tx.onerror=()=>{db.close();window.catalogProblem=String(tx.error);};
                        tx.onabort=()=>{db.close();window.catalogProblem=String(tx.error);};
                      };
                    })()
                """)
                waitFor("window.catalogCleared")
                val oldProgress=js("localStorage.getItem('cpp-refresh-progress-v1:guest')")
                load("c++/index.html?cold=1#/day/1",false)
                waitFor("document.querySelector('main h1')?.textContent==='Connection needed' && !window.PLAN")
                waitFor("document.querySelector('main button')?.textContent==='Retry'")
                assertEquals(oldProgress,js("localStorage.getItem('cpp-refresh-progress-v1:guest')"))

                CourseCatalogFixture.setForTest(context,fixture("Fixture edition A",false))
                load("index.html")
                waitFor("document.querySelector('.course[data-key=\"cpp-refresh-progress-v1\"]')")
                waitFor("navigator.onLine && document.querySelector('.catalog-update-status')?.dataset.refreshing === 'false' && document.querySelector('.catalog-update-status')?.textContent === ''")
                assertEquals("false",js("Boolean(document.querySelector('.catalog-refresh-button'))"))
                js("""
                    (async()=>{
                      const cache=await import(new URL('/course-cache.mjs',location.href).href);
                      const native=await cache.readNativeCatalog();
                      window.fixtureNativeTitle=native.courses.find(c=>c.id==='cpp').plan.days[0].concepts[0].title;
                      const downloaded=await cache.refreshCatalog();
                      window.fixtureCacheTitle=downloaded.courses.find(c=>c.id==='cpp').plan.days[0].concepts[0].title;
                    })().catch(e=>window.catalogProblem=e.message);true
                """)
                waitFor("window.fixtureNativeTitle==='Fixture edition A' && window.fixtureCacheTitle==='Fixture edition A'")
                js("document.querySelector('.course[data-key=\"cpp-refresh-progress-v1\"]').click()")
                waitFor("window.PLAN?.days[0].concepts[0].title==='Fixture edition A'")
                js("location.hash='#/day/1'")
                waitFor("document.querySelector('.checklist input')")
                js("(()=>{const c=document.querySelector('.checklist input');if(!c.checked)c.click();})()")
                val firstId=js("window.PLAN.days[0].concepts[0].id")
                waitFor("JSON.parse(localStorage.getItem('cpp-refresh-progress-v1:guest')).checks[$firstId]===1")
                js("""
                    (async()=> {
                      const root=new URL('/c++/',location.href).href, lib=await import(root+'vendor/pdfjs/pdf.min.mjs');
                      lib.GlobalWorkerOptions.workerSrc=root+'vendor/pdfjs/pdf.worker.min.mjs';
                      const {writeTabletInk}=await import(root+'annotate.mjs');
                      const pdf=new Blob([Uint8Array.from(atob('$fixturePdf'),c=>c.charCodeAt(0))],{type:'application/pdf'});
                      const file=await writeTabletInk(lib,pdf,[{page:1,points:[.2,.2,.4,.4],width:.004,color:[33,75,203],opacity:1}],'catalog-cpp-fixture.pdf');
                      const owner=await tabletOffline.session(null);
                      const old=await tabletOffline.info(owner,'emc');
                      await tabletOffline.put(owner,'emc',file,file.name,0,'local',old?.generation);
                      window.pdfStored=true;
                    })().catch(e=>window.pdfProblem=e.message);true
                """)
                waitFor("window.pdfStored")
                load("index.html")
                waitFor("document.querySelector('.course[href*=python-robotics]')")
                js("document.querySelector('.course[href*=python-robotics]').click()")
                waitFor("window.hostedCourse?.id==='python-robotics' && document.querySelectorAll('.lesson').length===$pythonDays")
                js("location.hash='#/day/2'")
                waitFor("document.querySelector('.sec-problems input') && window.PLAN.days.length===$pythonDays")
                assertEquals("true",js("document.documentElement.scrollWidth<=innerWidth+1"))
                assertEquals("false",js("document.querySelector('.day-meta').textContent.includes('12-hour window')"))
                js("(()=>{const c=document.querySelector('.sec-problems input');if(!c.checked)c.click();})()")
                val pythonId=js("'d'+window.PLAN.days[1].n+'-problems-'+window.PLAN.days[1].slots.problems[0]")
                waitFor("JSON.parse(localStorage.getItem('python-robotics-progress-v1:guest')).checks[$pythonId]===1")
                waitFor("document.querySelector('.top-left .brand')?.dataset.courseMark==='Py'")
                val painted=ArrayBlockingQueue<Boolean>(1)
                scenario.onActivity { activity->
                    activity.bridge.webView.postVisualStateCallback(1,object:android.webkit.WebView.VisualStateCallback(){
                        override fun onComplete(requestId:Long){painted.offer(true)}
                    })
                }
                assertEquals("Python day WebView finished painting",true,painted.poll(5,TimeUnit.SECONDS))
                SystemClock.sleep(250)
                val screenshot=InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
                assertNotNull("Python screen available for visual review",screenshot)
                val values=ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME,"python-day-2.png")
                    put(MediaStore.Images.Media.MIME_TYPE,"image/png")
                    put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/SoMLayout")
                }
                val resolver=context.contentResolver
                val uri=checkNotNull(resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values))
                checkNotNull(resolver.openOutputStream(uri)).use {
                    assertTrue("Python screenshot saved",screenshot!!.compress(Bitmap.CompressFormat.PNG,100,it))
                }
                screenshot?.recycle()
                load("index.html")
                waitFor("document.querySelector('.course[data-key]') && document.querySelector('.catalog-update-status')?.dataset.refreshing === 'false' && document.querySelector('.catalog-update-status')?.textContent === ''")
                waitFor("!document.querySelector('.course[href*=fixture-course]')")
                scenario.moveToState(Lifecycle.State.CREATED)
                CourseCatalogFixture.setForTest(context,fixture("Fixture edition B",true))
                scenario.moveToState(Lifecycle.State.RESUMED)
                waitFor("document.querySelector('.course[href*=fixture-course]')")
                assertEquals("false",js("Boolean(document.querySelector('.catalog-refresh-button'))"))
                js("document.querySelector('.course[href*=fixture-course]').click()")
                waitFor("window.hostedCourse?.id==='fixture-course' && document.querySelector('.plan-action')")
                js("location.hash='#/day/1'")
                waitFor("document.querySelector('.checklist input') && window.PLAN.days[0].concepts[0].title==='Fixture lesson'")
                waitFor("!document.querySelector('.checklist input').checked")
                js("(async()=>{window.coursePDFIsolated=!(await tabletOffline.info('guest','emc'));})().catch(e=>window.pdfProblem=e.message);true")
                waitFor("window.coursePDFIsolated")

                CourseCatalogFixture.setForTest(context,"{\"schemaVersion\":1,\"courses\":[]}")
                load("index.html")
                waitFor("document.querySelector('.course[href*=fixture-course]') && document.querySelector('.catalog-update-status')?.textContent.includes('Showing saved courses')")
                // Reload each course from a warm cache with runtime fetch disabled.
                CourseCatalogFixture.setForTest(context,null)
                load("c++/index.html?course=fixture-course#/day/1",false)
                waitFor("window.hostedCourse?.id==='fixture-course' && document.querySelector('.day .checklist')")
                load("c++/index.html#/day/1",false)
                waitFor("window.PLAN?.days[0].concepts[0].title==='Fixture edition B' && document.querySelector('.checklist input')?.checked")
                js("""
                    (async()=> {
                      const lib=await import(new URL('/c++/vendor/pdfjs/pdf.min.mjs',location.href).href);
                      lib.GlobalWorkerOptions.workerSrc=new URL('/c++/vendor/pdfjs/pdf.worker.min.mjs',location.href).href;
                      const entry=await tabletOffline.info('guest','emc');
                      const file=await tabletOffline.blob(entry);
                      const reopened=await lib.getDocument({data:await file.arrayBuffer()}).promise;
                      const visible=(await (await reopened.getPage(1)).getAnnotations()).filter(a=>a.subtype==='Ink');
                      await reopened.destroy();
                      window.pdfRetained=entry.name==='catalog-cpp-fixture.pdf'&&visible.length===1;
                      await tabletOffline.discard(entry);
                    })().catch(e=>window.pdfProblem=e.message);true
                """)
                waitFor("window.pdfRetained")
                load("c++/index.html?course=python-robotics#/day/2",false)
                waitFor("document.querySelector('.sec-problems input')?.checked")
                js("($oldProgress===null)?localStorage.removeItem('cpp-refresh-progress-v1:guest'):localStorage.setItem('cpp-refresh-progress-v1:guest',$oldProgress)")
                assertEquals(version,context.packageManager.getPackageInfo(context.packageName,0).longVersionCode)
            }
        } finally { CourseCatalogFixture.setForTest(context,null) }
    }
}

