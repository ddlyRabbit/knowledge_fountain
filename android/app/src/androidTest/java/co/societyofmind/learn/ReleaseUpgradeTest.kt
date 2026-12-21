package co.societyofmind.learn

import android.graphics.pdf.PdfDocument
import android.os.SystemClock
import android.util.Base64
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

/** Runs against both the previous and current debug APK, with an adb install -r between phases. */
@RunWith(AndroidJUnit4::class)
class ReleaseUpgradeTest {
    @Test fun preservesExistingCourseProgressAndPdfInk() {
        val phase=InstrumentationRegistry.getArguments().getString("upgradePhase")
        assumeTrue(phase == "seed" || phase == "verify")
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        CourseCatalogFixture.setForTest(context,CatalogTestData.json())
        val fixture=ByteArrayOutputStream()
        val pdf=PdfDocument()
        try {
            val page=pdf.startPage(PdfDocument.PageInfo.Builder(612,792,1).create())
            pdf.finishPage(page)
            pdf.writeTo(fixture)
        } finally { pdf.close() }
        val encoded=Base64.encodeToString(fixture.toByteArray(),Base64.NO_WRAP)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(source:String):String {
                    val result=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { activity->activity.bridge.webView.evaluateJavascript(source) { result.offer(it) } }
                    return result.poll(4,TimeUnit.SECONDS)?:"timeout"
                }
                fun waitFor(expression:String) {
                    repeat(100) {
                        if(js("Boolean($expression)")=="true")return
                        SystemClock.sleep(150)
                    }
                    fail("Upgrade state not reached: "+js("window.upgradeError || location.href"))
                }
                for ((course,book,days) in listOf(Triple("cpp","emc",CatalogTestData.days("cpp")),Triple("python-robotics","think-python",CatalogTestData.days("python-robotics")))) {
                    val query = if(course=="cpp") "" else "?course=$course"
                    scenario.onActivity { activity->activity.bridge.webView.loadUrl("https://learn.societyofmind.co/c++/index.html"+query+"#/day/1") }
                    waitFor("window.hostedCourse?.id==='$course' && window.PLAN?.days.length===$days && document.querySelector('.checklist input')")
                    js("window.upgradeDone=false;window.upgradeError=null;true")
                    if(phase=="seed"){
                        js("(()=>{const c=document.querySelector('.checklist input');if(!c.checked)c.click();const n=document.querySelector('textarea[aria-label=\"Notes and gaps\"]');n.value='upgrade sentinel $course';n.dispatchEvent(new Event('input'));})()")
                        js("""
                          (async()=>{
                            const root=new URL('/c++/',location.href).href, lib=await import(root+'vendor/pdfjs/pdf.min.mjs');
                            lib.GlobalWorkerOptions.workerSrc=root+'vendor/pdfjs/pdf.worker.min.mjs';
                            const {writeTabletInk}=await import(root+'annotate.mjs');
                            const pdf=new Blob([Uint8Array.from(atob('$encoded'),c=>c.charCodeAt(0))],{type:'application/pdf'});
                            const file=await writeTabletInk(lib,pdf,[{page:1,points:[.2,.2,.4,.4],width:.004,color:[33,75,203],opacity:1}],'upgrade-$course.pdf');
                            const owner=await tabletOffline.session(null);
                            await tabletOffline.put(owner,'$book',file,file.name,0,'local',null);
                            window.upgradeDone=true;
                          })().catch(e=>window.upgradeError=String(e)); true
                        """)
                    }else{
                        waitFor("document.querySelector('.checklist input').checked && document.querySelector('textarea[aria-label=\"Notes and gaps\"]').value==='upgrade sentinel $course'")
                        js("""
                          (async()=>{
                            const root=new URL('/c++/',location.href).href, lib=await import(root+'vendor/pdfjs/pdf.min.mjs');
                            lib.GlobalWorkerOptions.workerSrc=root+'vendor/pdfjs/pdf.worker.min.mjs';
                            const owner=await tabletOffline.session(null), entry=await tabletOffline.info(owner,'$book');
                            if(!entry||entry.name!=='upgrade-$course.pdf')throw Error('Existing $course PDF is missing');
                            const reader=await lib.getDocument({data:await (await tabletOffline.blob(entry)).arrayBuffer()}).promise;
                            const marks=await (await reader.getPage(1)).getAnnotations();
                            window.upgradeDone=marks.filter(mark=>mark.subtype==='Ink').length===1;
                            await reader.destroy();
                          })().catch(e=>window.upgradeError=String(e)); true
                        """)
                    }
                    waitFor("window.upgradeDone")
                    assertEquals("null",js("window.upgradeError"))
                }
            }
        }finally{CourseCatalogFixture.setForTest(context,null)}
    }
}
