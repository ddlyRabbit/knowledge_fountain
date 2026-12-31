package co.societyofmind.learn

import android.graphics.pdf.PdfDocument
import android.graphics.Paint
import android.os.SystemClock
import android.util.Base64
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.ByteArrayOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test
import org.junit.Before
import org.junit.After
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReaderTest {
    @Before fun installCatalog()=CatalogTestData.install()
    @After fun resetCatalog()=CatalogTestData.install(null)

    @Test fun selectedResourcesOpenInPackagedCourse() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun js(expr: String): String {
                val result = ArrayBlockingQueue<String>(1)
                scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { value -> result.offer(value) } }
                return result.poll(4, TimeUnit.SECONDS) ?: "timeout"
            }
            fun waitFor(expr: String) {
                repeat(100) {
                    if (js("Boolean($expr)") == "true") return
                    SystemClock.sleep(150)
                }
                fail("Missing packaged viewer state: $expr")
            }
            // Wait for this navigation, not the initial library that the
            // Activity can still be displaying as we request the fixture.
            val query="?readerTest="+SystemClock.uptimeMillis()
            scenario.onActivity {
                it.bridge.webView.setNetworkAvailable(true)
                it.bridge.webView.loadUrl("https://learn.societyofmind.co/index.html$query")
            }
            waitFor("location.search==='$query' && document.readyState==='complete'")
            val cppCard="document.querySelector('.course[data-key=\"cpp-refresh-progress-v1\"]')"
            waitFor("$cppCard && document.querySelector('.catalog-update-status')?.dataset.refreshing === 'false'")
            js("$cppCard.click()")
            waitFor("document.querySelector('.plan-action')")
            // Inspect generated embed URLs without depending on video servers or emulator networking.
            js("""
                (() => {
                  const set = Element.prototype.setAttribute;
                  Element.prototype.setAttribute = function(name, value) {
                    if (this.tagName==='IFRAME' && name==='data-video-src' && (value.startsWith('https://www.youtube.com/embed/') || value.startsWith('https://player.vimeo.com/video/'))) {
                      set.call(this,'data-watch-test-src',value);
                    } else if (this.tagName==='IFRAME' && name==='srcdoc' && this.hasAttribute('data-watch-test-src')) {
                      value='<!doctype html><title>Mock video</title>';
                    } else if (this.tagName==='IFRAME' && name==='src' && typeof value==='string' && (value.startsWith('https://www.learncpp.com/') ||
                        value.startsWith('https://ddlyrabbit.github.io/knowledge_fountain/read/build/'))) {
                      set.call(this,'data-read-test-src',value);
                      value='about:blank';
                    }
                    return set.call(this,name,value);
                  };
                  location.hash='#/day/1';
                })()
            """)
            fun openWatch(day: Int, name: String, parts: Int): String {
                js("""document.querySelector('[aria-label="Close viewer"]')?.click(); location.hash='#/day/$day'""")
                val button = """([...document.querySelectorAll('[data-source-kind=watch][data-source-index="0"]')].find(b=>b.getAttribute('aria-label')==='Watch $name'||b.getAttribute('aria-label').startsWith('Watch $name ·')))"""
                waitFor(button)
                js("$button.click()")
                waitFor("""$button.closest('li').querySelectorAll('[data-source-kind=watch]').length===${maxOf(1,parts)} &&
                    $button.closest('li').querySelectorAll('input[type=checkbox]').length===1 && !document.querySelector('.p-body button,.p-body .p-note')""")
                return button
            }
            fun waitEmbed(url: String) {
                waitFor("document.querySelector('iframe[data-watch-test-src]')?.dataset.watchTestSrc==='$url'")
            }
            fun chooseSource(index: Int) {
                js("""
                    (() => {
                      const row=document.querySelector('.checklist li.current');
                      const button=row.querySelector('[data-source-kind=watch][data-source-index="$index"]');
                      document.querySelector('[aria-label="Close viewer"]').click();
                      button.click();
                    })()
                """)
                waitFor("""document.querySelector('.checklist li.current [data-source-kind=watch][data-source-index="$index"]')?.getAttribute('aria-pressed')==='true'""")
            }

            val readCompilation = """document.querySelector('[aria-label="Read Compilation and linking"]')"""
            waitFor(readCompilation)
            // The static pages themselves are exercised in hosted-android.cjs.
            // Check native WebView navigation and geometry without a live Pages deployment.
            js("document.querySelector('.sec-build .txt a').click()")
            waitFor("""(() => {
                const frame=document.querySelector('.p-body iframe');
                const pane=document.querySelector('.pane').getBoundingClientRect();
                return frame?.dataset.readTestSrc==='https://ddlyrabbit.github.io/knowledge_fountain/read/build/01.html' &&
                    document.querySelectorAll('.sec-build input[type=checkbox]').length===1 &&
                    !document.querySelector('.sec-build [data-source-kind],.pane [data-source-kind]') &&
                    (innerWidth>900 ? document.querySelector('.checklist').getBoundingClientRect().right<=pane.left :
                        Math.abs(pane.width-innerWidth)<=2 && Math.abs(pane.height-innerHeight)<=2);
            })()""")
            js("""document.querySelector('[aria-label="Close viewer"]').click()""")
            js("$readCompilation.click()")
            waitFor("document.querySelector('iframe[data-read-test-src]')")
            waitFor("""(() => {
                const body=document.querySelector('.p-body.read-frame');
                const frame=body.querySelector('iframe'), rect=document.querySelector('.pane').getBoundingClientRect();
                return Math.abs(body.clientHeight-frame.offsetHeight)<=2 &&
                    (innerWidth>900 || (Math.abs(rect.width-innerWidth)<=2 && Math.abs(rect.height-innerHeight)<=2)) &&
                    !body.querySelector('.p-note, summary');
            })()""")
            js("""document.querySelector('[aria-label="Close viewer"]').click()""")
            waitFor("!document.body.classList.contains('reading-fullscreen')")
            val diagnostics = openWatch(1, "GDB and ASan", 2)
            waitEmbed("https://www.youtube.com/embed/MTkDTjdDP3c?rel=0&autoplay=1&start=3201&end=5288")
            chooseSource(1)
            waitEmbed("https://www.youtube.com/embed/DblCoI8oAfQ?rel=0&autoplay=1&start=0&end=695")
            waitFor("!${diagnostics}.closest('li').querySelector('input[type=checkbox]').checked")
            js("document.querySelectorAll('.p-foot button')[1].click()")
            waitFor("${diagnostics}.closest('li').querySelector('input[type=checkbox]').checked")
            waitFor("${diagnostics}.closest('li').querySelectorAll('input[type=checkbox]').length===1")
            chooseSource(0)
            waitEmbed("https://www.youtube.com/embed/MTkDTjdDP3c?rel=0&autoplay=1&start=3201&end=5288")
            waitFor("${diagnostics}.closest('li').querySelector('input[type=checkbox]').checked")

            openWatch(2, "Class design and initialization", 2)
            waitEmbed("https://www.youtube.com/embed/DIZkD_-9_J8?rel=0&autoplay=1&start=0&end=2061")
            chooseSource(1)
            waitEmbed("https://www.youtube.com/embed/1nfuYMXjZsA?rel=0&autoplay=1&start=0&end=381")

            openWatch(5, "Lambdas and captured state", 0)
            waitEmbed("https://www.youtube.com/embed/3jCOwajNch0?rel=0&autoplay=1&start=0&end=2430")
            openWatch(5, "Containers and complexity", 2)
            chooseSource(1)
            waitEmbed("https://www.youtube.com/embed/ZMUKa2kWtTk?rel=0&autoplay=1&start=2731&end=3521")

            openWatch(19, "Executors, QoS and DDS", 2)
            waitEmbed("https://www.youtube.com/embed/csRiu24Tmiw?rel=0&autoplay=1")
            chooseSource(1)
            waitEmbed("https://player.vimeo.com/video/379127762?autoplay=1")
        }
    }

    @Test fun libraryCourseReaderAndInk() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun js(expr: String): String {
                val result = ArrayBlockingQueue<String>(1)
                scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { value -> result.offer(value) } }
                return result.poll(4,TimeUnit.SECONDS) ?: "timeout"
            }
            fun waitFor(expr: String) {
                repeat(100) {
                    if (js("Boolean($expr)") == "true") return
                    SystemClock.sleep(150)
                }
                fail("Missing $expr. Page: "+js("document.body?.innerText?.slice(-260)")+" Error: "+js("window.problem"))
            }
            // Wait for this navigation, not the initial library that the
            // Activity can still be displaying as we request the fixture.
            val query="?readerTest="+SystemClock.uptimeMillis()
            scenario.onActivity {
                it.bridge.webView.setNetworkAvailable(true)
                it.bridge.webView.loadUrl("https://learn.societyofmind.co/index.html$query")
            }
            waitFor("location.search==='$query' && document.readyState==='complete'")
            val cppCard="document.querySelector('.course[data-key=\"cpp-refresh-progress-v1\"]')"
            waitFor("$cppCard && document.querySelector('.catalog-update-status')?.dataset.refreshing === 'false'")
            js("$cppCard.click()")
            waitFor("document.querySelector('.plan-action')")
            android.util.Log.i("LayoutRegression","Reader diagnostic: plan ready")
            // Exercise both directions of the installed binary path, with a multi-chunk PDF
            // fixture and account/generation checks inherited from native shelf operations.
            js("""
                (async()=>{
                  let bytes=new Uint8Array(1700000);
                  for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
                  const owner=await tabletOffline.session(null);
                  const old=await tabletOffline.info(owner,'emc');
                  const file=new File([bytes],"transfer.pdf",{type:"application/pdf"});
                  const entry=await tabletOffline.put(owner,'emc',file,file.name,0,'local',old?.generation);
                  const result=new Uint8Array(await (await tabletOffline.blob(entry)).arrayBuffer());
                  window.transferVerified=result.length===bytes.length && result.every((byte,i)=>byte===bytes[i]);
                  window.binaryVerified=!!window.tabletBinary;
                  await tabletOffline.discard(entry);
                })().catch(e=>window.problem=String(e));true
            """)
            waitFor("window.transferVerified && window.binaryVerified")
            android.util.Log.i("LayoutRegression","Reader diagnostic: binary roundtrip verified")
            js("location.hash='#/day/1'")
            waitFor("document.querySelector('.day .checklist')")
            js("(()=>{const c=document.querySelector('.checklist input');if(!c.checked)c.click();})()")
            waitFor("document.querySelector('.checklist input').checked")
            android.util.Log.i("LayoutRegression","Reader diagnostic: day checklist verified")
            val stream = ByteArrayOutputStream()
            val doc = PdfDocument()
            try {
                for (i in 1..300) {
                    val page = doc.startPage(PdfDocument.PageInfo.Builder(612,792,i).create())
                    page.canvas.drawText("Chapter $i",50f,70f,Paint().apply { textSize = 24f })
                    doc.finishPage(page)
                }
                doc.writeTo(stream)
            } finally {
                doc.close()
            }
            val data = Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP)
            js("""
                (async () => {
                  const editor = await import(new URL('./annotate.mjs',location.href).href);
                  const lib = await import(new URL('./vendor/pdfjs/pdf.min.mjs',location.href).href);
                  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs',location.href).href;
                  const blob = new Blob([Uint8Array.from(atob('$data'), c=>c.charCodeAt(0))],{type:'application/pdf'});
                  window.savedFixture=blob;
                  const {openLayer,drawMark,inkContext}=await import(new URL('/c++/ink-layer.mjs?v=2',location.href).href);
                  const key=['test','cpp',crypto.randomUUID()];
                  window.nativePageReads=[];
                  window.fixtureLayer=async (digest,options)=>{
                    const layer=await openLayer(key,digest,undefined,options);
                    const getPage=layer.loadPage;
                    layer.loadPage=async n=>{window.nativePageReads.push(n);return getPage(n);};
                    const edit=layer.edit;
                    layer.edit=async(add,remove)=>{
                      await edit(add,remove);
                      const saved=await openLayer(key,digest,undefined,{page:2,prefetch:false});
                      if(saved.marks.some(m=>!m.outlines.length||!m.samples.length||(!m.native&&m.tool!=="handwriting-cleanup")))throw Error('Incomplete ink');
                      if(saved.marks.length===1 && !window.webInk){
                        const canvas=document.createElement('canvas');
                        canvas.width=1224;canvas.height=1584;
                        drawMark(inkContext(canvas),saved.marks[0]);
                        window.webInk=canvas.toDataURL().split(',')[1];
                      }
                      window.savedMarks=saved.marks;window.verified=saved.marks.length;
                    };
                    return layer;
                  };
                  await tabletReader({id:'test',blob,page:2,name:'test.pdf',editor,pdfjs:async()=>lib,openInk:window.fixtureLayer,
                    study:{context:{courseId:'cpp',courseTitle:'C++ refresh',dayId:'1',dayTitle:'Day 1'}}});
                })().catch(e=>window.problem=String(e));true
            """)
            waitFor("document.querySelector('#count')?.textContent==='/ 300'")
            android.util.Log.i("LayoutRegression","Reader diagnostic: native 300 page reader created")
            waitFor("document.querySelector('.ink-reader input[type=number]').value==='2'")
            SystemClock.sleep(900)
            // The reader ignores the pen until existing annotations have loaded,
            // which can take longer than any fixed delay on a busy emulator.
            fun waitReady(page:Int=2) {
                repeat(120) {
                    var ready=false
                    scenario.onActivity { activity ->
                        val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                        val reader=parent.getChildAt(parent.childCount-1) as? Reader
                        ready=reader!=null && reader.pageLoaded(page) &&
                            reader.paper.pageAt(reader.width/2f,120f)?.first==page-1
                    }
                    if(ready)return
                    SystemClock.sleep(150)
                }
                fail("Native reader never became ready")
            }
            fun draw(offset:Float,eraser:Boolean=false,button:Boolean=false,across:Float?=null,step:Float=10f,finger:Boolean=false) = waitReady().let { scenario.onActivity { activity ->
                val parent = activity.findViewById<ViewGroup>(android.R.id.content)
                val reader = parent.getChildAt(parent.childCount-1) as Reader
                assertTrue(reader.width>200 && reader.height>200)
                val start = SystemClock.uptimeMillis()-60
                for (i in 0..6) {
                    val properties = MotionEvent.PointerProperties().apply { id = 0; toolType = if(finger) MotionEvent.TOOL_TYPE_FINGER else if(eraser) MotionEvent.TOOL_TYPE_ERASER else MotionEvent.TOOL_TYPE_STYLUS }
                    // `across` draws a short vertical pass through x, crossing a stroke drawn at `offset`.
                    val coords = MotionEvent.PointerCoords().apply {
                        x = across ?: (80f+i*step); y = if (across != null) 105f+offset+i*8 else 120f+i*3+offset; pressure = .4f+i*.06f }
                    val action = when (i) {0->MotionEvent.ACTION_DOWN;6->MotionEvent.ACTION_UP;else->MotionEvent.ACTION_MOVE}
                    val event = MotionEvent.obtain(start,start+i*10L,action,1,arrayOf(properties),arrayOf(coords),
                        0,if(button) MotionEvent.BUTTON_STYLUS_PRIMARY else 0,1f,1f,0,0, if(finger) InputDevice.SOURCE_TOUCHSCREEN else InputDevice.SOURCE_STYLUS,0)
                    reader.dispatchTouchEvent(event)
                    event.recycle()
                }
            } }
            fun raster():android.graphics.Bitmap {
                val image=android.graphics.Bitmap.createBitmap(1224,1584,android.graphics.Bitmap.Config.ARGB_8888)
                scenario.onActivity { activity ->
                    val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                    val reader=parent.getChildAt(parent.childCount-1) as Reader
                    reader.drawMarks(android.graphics.Canvas(image),2,android.graphics.RectF(0f,0f,1224f,1584f))
                }
                return image
            }
            draw(0f)
            android.util.Log.i("LayoutRegression","Reader diagnostic: first pen gesture dispatched")
            waitFor("!document.querySelector('#save')")
            waitFor("window.verified===1")
            android.util.Log.i("LayoutRegression","Reader diagnostic: first gesture durably saved")
            // The actual native surface must never cover the split panel.
            // No production Google login or notebook writes during emulator tests.
            waitFor("document.querySelector('.ink-reader [aria-label=\"My notebook\"]:enabled')")
            lateinit var fullReaderGeometry: List<Int>
            fun geometry(reader: Reader) = listOf(reader.left,reader.top,reader.width,reader.height)
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                assertEquals(android.view.View.VISIBLE,reader.visibility)
                fullReaderGeometry=geometry(reader)
            }
            js("document.querySelector('.ink-reader [aria-label=\"My notebook\"]').click()")
            android.util.Log.i("LayoutRegression","Reader diagnostic: study toggle dispatched")
            waitFor("document.querySelector('.ink-reader.study-mode-open .study-notes-panel')")
            android.util.Log.i("LayoutRegression","Reader diagnostic: study panel present")
            waitFor("""(() => {const p=document.querySelector('.native-surface').getBoundingClientRect(),n=document.querySelector('.study-notes-panel').getBoundingClientRect();return p.right<=n.left+1||n.right<=p.left+1||p.bottom<=n.top+1;})()""")
            val compact=js("matchMedia('(max-width: 760px), (orientation: portrait) and (max-width: 1024px)').matches")=="true"
            val maximize=if(compact) "Expand notebook" else "Maximize notebook"
            js("document.querySelector('.study-notes-panel [aria-label=\"$maximize\"]').click()")
            android.util.Log.i("LayoutRegression","Reader diagnostic: study maximize dispatched")
            repeat(30){
                var hidden=false
                scenario.onActivity { activity ->
                    val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                    hidden=(parent.getChildAt(parent.childCount-1) as Reader).visibility==android.view.View.INVISIBLE
                }
                if(!hidden)SystemClock.sleep(60)
            }
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                assertEquals(android.view.View.INVISIBLE,(parent.getChildAt(parent.childCount-1) as Reader).visibility)
            }
            // Measure when Android actually reaches a visible pre-draw frame,
            // not when the instrumentation thread returns from onActivity.
            // Large busy emulators can delay that round-trip after rendering.
            val restoreStartClock=java.util.concurrent.atomic.AtomicLong(0)
            val firstReadyFrame=java.util.concurrent.atomic.AtomicLong(0)
            lateinit var measuredReader:Reader
            lateinit var frameListener:android.view.ViewTreeObserver.OnPreDrawListener
            fun restoredNative(reader:Reader):Boolean =
                reader.visibility==android.view.View.VISIBLE&&reader.isShown&&
                    reader.pageLoaded(2)&&reader.paper.pageAt(reader.width/2f,120f)?.first==1&&
                    geometry(reader)==fullReaderGeometry
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                measuredReader=parent.getChildAt(parent.childCount-1) as Reader
                frameListener=android.view.ViewTreeObserver.OnPreDrawListener {
                    val started=restoreStartClock.get()
                    if(started>0&&firstReadyFrame.get()==0L&&restoredNative(measuredReader)) {
                        firstReadyFrame.compareAndSet(0,SystemClock.elapsedRealtime())
                    }
                    true
                }
                measuredReader.viewTreeObserver.addOnPreDrawListener(frameListener)
            }
            val restoreStarted=SystemClock.elapsedRealtime()
            restoreStartClock.set(restoreStarted)
            js("document.querySelector('.study-notes-panel [aria-label=\"Close notebook\"]').click()")
            val restoreDispatch=SystemClock.elapsedRealtime()-restoreStarted
            waitFor("!document.querySelector('.ink-reader.study-mode-open') && document.querySelector('.ink-reader input[type=number]').value==='2'")
            val restoreDom=SystemClock.elapsedRealtime()-restoreStarted
            var restored=false
            var observed=""
            do {
                scenario.onActivity { activity ->
                    val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                    val reader=parent.getChildAt(parent.childCount-1) as Reader
                    val actualGeometry=geometry(reader)
                    val pageReady=reader.pageLoaded(2)&&reader.paper.pageAt(reader.width/2f,120f)?.first==1
                    restored=restoredNative(reader)
                    observed="visibility=${reader.visibility}, shown=${reader.isShown}, geometry=$actualGeometry, expected=$fullReaderGeometry, pageReady=$pageReady"
                }
                if(!restored||firstReadyFrame.get()==0L)SystemClock.sleep(50)
            } while((!restored||firstReadyFrame.get()==0L)&&SystemClock.elapsedRealtime()-restoreStarted<5000)
            // Five seconds above only bounds collection of the timestamp.
            // The actual native pre-draw frame MUST be ready within two.
            val observedElapsed=SystemClock.elapsedRealtime()-restoreStarted
            val frameAt=firstReadyFrame.get()
            val frameElapsed=if(frameAt>0)frameAt-restoreStarted else Long.MAX_VALUE
            scenario.onActivity {
                if(measuredReader.viewTreeObserver.isAlive)measuredReader.viewTreeObserver.removeOnPreDrawListener(frameListener)
            }
            android.util.Log.i("LayoutRegression","Native reader restore: frame=${frameElapsed}ms (dispatch=${restoreDispatch}ms, DOM=${restoreDom}ms, observed=${observedElapsed}ms); $observed")
            assertTrue("Native reader pre-draw must regain exact full geometry, page 2 and VISIBLE within 2s: frame=${frameElapsed}ms, observed=${observedElapsed}ms; $observed",restored&&frameElapsed in 0L..2000L)
            waitReady()
            assertEquals("1",js("window.verified"))
            val committed=raster()
            // The production web painter and native renderer receive the same
            // varying-pressure stroke. Allow only edge antialiasing differences.
            val bytes=Base64.decode(js("window.webInk").trim('"'),Base64.DEFAULT)
            val web=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size)
            var ink=0L
            var difference=0L
            var webInk=0L
            val row=IntArray(committed.width)
            val other=IntArray(committed.width)
            for(y in 0 until committed.height){
                committed.getPixels(row,0,row.size,0,y,row.size,1)
                web.getPixels(other,0,row.size,0,y,row.size,1)
                for(i in row.indices){
                    val alpha=row[i] ushr 24
                    ink+=alpha
                    webInk+=other[i] ushr 24
                    difference+=kotlin.math.abs(alpha-(other[i] ushr 24))
                }
            }
            android.util.Log.i("LayoutRegression","Ink coverage native=$ink web=$webInk absolute difference=$difference")
            web.recycle()
            assertTrue("Web and native ink differ by $difference of $ink",ink>0 && difference<ink*0.10)
            waitFor("document.querySelector('#close:enabled')")
            draw(60f)
            waitFor("!document.querySelector('#save')")
            waitFor("window.verified===2")
            waitFor("document.querySelector('#close:enabled')")
            // One-click cleanup of two non-text marks must do nothing,
            // keep the real native surface visible, and never show a review.
            waitFor("document.querySelector('#clean-ink:enabled')")
            // Switched off for learners: no visible control. The retained path must still leave ink alone.
            assertEquals("true",js("document.querySelector('#clean-ink').getClientRects().length===0"))
            js("document.querySelector('#clean-ink').click()")
            waitFor("document.querySelector('#clean-ink:enabled') && !document.querySelector('.handwriting-review') && document.querySelector('.ink-reader [role=status]').textContent.includes('Original ink is unchanged')")
            val beforeCleanup=raster()
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                assertEquals(android.view.View.VISIBLE,(parent.getChildAt(parent.childCount-1) as Reader).visibility)
            }
            // Feed a known OCR result at the native commit boundary without
            // assuming ML Kit model availability or emulator pen recognition.
            // Atomic replacement and grouped undo use the actual native outbox.
            js("""(async()=>{const {layoutCleanCopy}=await import(new URL('/c++/handwriting-cleanup.mjs',location.href).href);window.cleanupFixture=layoutCleanCopy('Robot notes',{page:2,aspect:792/612,x:.18,y:.45,size:.04}).map(m=>({...m,text:'Robot notes'}));window.cleanupSource=window.savedMarks[1].inkId;})().catch(e=>window.problem=String(e));true""")
            waitFor("Array.isArray(window.cleanupFixture) && !!window.cleanupSource")
            val cleanup=org.json.JSONArray(js("window.cleanupFixture"))
            val sourceId=js("window.cleanupSource").trim('"')
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                reader.beginCleanup(2)
                try { reader.insertCleanup(2,cleanup,org.json.JSONArray().put(sourceId)) }
                finally { reader.finishCleanup() }
            }
            waitFor("window.savedMarks?.some(m=>m.tool==='handwriting-cleanup' && m.text==='Robot notes') && window.verified===2 && !window.savedMarks.some(m=>m.inkId===window.cleanupSource) && document.querySelector('#undo:enabled')")
            // A finger tap on the text box opens the native editor. Unusable
            // wording reopens it with the reason; Save is one undo step.
            fun tablet(activity:MainActivity)=activity.bridge.getPlugin("Tablet").instance as Tablet
            fun editor(expected:String,replacement:String,rejected:Boolean=false) {
                var shown=""
                repeat(80) {
                    if(shown.isEmpty()){
                        scenario.onActivity { shown=tablet(it).textField?.takeIf{f->!rejected||f.error!=null}?.text?.toString() ?: "" }
                        if(shown.isEmpty())SystemClock.sleep(100)
                    }
                }
                assertEquals("Text box editor",expected,shown)
                scenario.onActivity {
                    tablet(it).textField!!.setText(replacement)
                    tablet(it).textDialog!!.getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick()
                }
            }
            SystemClock.sleep(250)
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                val (index,bounds)=reader.paper.pageAt(reader.width/2f,120f)!!
                assertEquals(1,index)
                var l=1.0;var r=0.0;var t=1.0;var b=0.0
                val rings=cleanup.getJSONObject(0).getJSONArray("outlines")
                for(i in 0 until rings.length()){val ring=rings.getJSONArray(i);for(j in 0 until ring.length() step 2){
                    l=minOf(l,ring.getDouble(j));r=maxOf(r,ring.getDouble(j));t=minOf(t,ring.getDouble(j+1));b=maxOf(b,ring.getDouble(j+1))}}
                val px=(bounds.left+(l+r)/2*bounds.width()).toFloat();val py=(bounds.top+(t+b)/2*bounds.height()).toFloat()
                val start=SystemClock.uptimeMillis()
                for((action,at) in listOf(MotionEvent.ACTION_DOWN to 0L,MotionEvent.ACTION_UP to 40L)){
                    val properties=MotionEvent.PointerProperties().apply { id=0; toolType=MotionEvent.TOOL_TYPE_FINGER }
                    val coords=MotionEvent.PointerCoords().apply { x=px; y=py; pressure=1f }
                    val event=MotionEvent.obtain(start,start+at,action,1,arrayOf(properties),arrayOf(coords),0,0,1f,1f,0,0,InputDevice.SOURCE_TOUCHSCREEN,0)
                    reader.dispatchTouchEvent(event);event.recycle()
                }
            }
            editor("Robot notes","\u03c0")
            editor("\u03c0","Robot nodes",rejected=true)
            waitFor("window.verified===2 && window.savedMarks.filter(m=>m.tool==='handwriting-cleanup').map(m=>m.text).join()==='Robot nodes' && document.querySelector('#undo:enabled')")
            js("document.querySelector('#undo').click()")
            waitFor("window.verified===2 && window.savedMarks.filter(m=>m.tool==='handwriting-cleanup').map(m=>m.text).join()==='Robot notes' && document.querySelector('#undo:enabled')")
            js("document.querySelector('#undo').click()")
            waitFor("window.verified===2 && !window.savedMarks.some(m=>m.tool==='handwriting-cleanup') && document.querySelector('#close:enabled')")
            val afterCleanup=raster()
            assertTrue("Atomic cleanup undo must restore exact native geometry",beforeCleanup.sameAs(afterCleanup))
            beforeCleanup.recycle();afterCleanup.recycle()
            fun jumpTo(n:Int){
                val start=SystemClock.elapsedRealtime()
                js("""(()=>{const input=document.querySelector('.ink-reader input[type=number]');input.value='$n';input.dispatchEvent(new Event('change'));})()""")
                waitReady(n)
                android.util.Log.i("LayoutRegression","Native 300-page jump to $n: "+(SystemClock.elapsedRealtime()-start)+" ms")
                scenario.onActivity { activity ->
                    val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                    val reader=parent.getChildAt(parent.childCount-1) as Reader
                    assertTrue("Reader keeps only a bounded page window",reader.loadedPageCount<=10)
                }
                if(n==250){
                    var evicted=false
                    repeat(100){
                        if(!evicted){
                            scenario.onActivity{activity->
                                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                                evicted=!(parent.getChildAt(parent.childCount-1) as Reader).pageLoaded(2)
                            }
                            if(!evicted)SystemClock.sleep(75)
                        }
                    }
                    assertTrue("Old page not retained after jump",evicted)
                }
            }
            jumpTo(250)
            assertEquals("false",js("window.nativePageReads.some(n=>n>10&&n<240)"))
            jumpTo(2)
            js("document.querySelector('#undo').click()")
            waitFor("window.verified===1")
            js("document.querySelector('#close').click()")
            waitFor("!document.querySelector('.ink-reader')")
            // The saved layer stroke must be visible in the
            // reopened Android native overlay and erasable as a stroke.
            js("""
                (async()=>{
                  const editor=await import(new URL('./annotate.mjs',location.href).href);
                  const lib=await import(new URL('./vendor/pdfjs/pdf.min.mjs',location.href).href);
                  await tabletReader({id:'test',blob:window.savedFixture,page:2,name:'test.pdf',editor,pdfjs:async()=>lib,openInk:window.fixtureLayer});
                })().catch(e=>window.problem=String(e));true
            """)
            waitFor("document.querySelector('#count')?.textContent==='/ 300' && document.querySelector('#close:enabled')")
            waitReady()
            val reopened=raster()
            assertTrue("Native ink changed after reopening",committed.sameAs(reopened))
            committed.recycle()
            reopened.recycle()
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                val bitmap=android.graphics.Bitmap.createBitmap(reader.width,reader.height,android.graphics.Bitmap.Config.ARGB_8888)
                try {
                    reader.draw(android.graphics.Canvas(bitmap))
                    var blue=0
                    for(y in 0 until bitmap.height step 2)for(x in 0 until bitmap.width step 2){
                        val px=bitmap.getPixel(x,y)
                        if(android.graphics.Color.blue(px)>android.graphics.Color.red(px)+75 &&
                            android.graphics.Color.blue(px)>android.graphics.Color.green(px)+60)blue++
                    }
                    assertTrue("Reopened blue ink should be drawn by native reader",blue>5)
                }finally{bitmap.recycle()}
            }
            // Hover preview follows the S Pen and hides when it leaves.
            scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                fun hover(action:Int) {
                    val properties=MotionEvent.PointerProperties().apply { id=0; toolType=MotionEvent.TOOL_TYPE_STYLUS }
                    val coords=MotionEvent.PointerCoords().apply { x=200f; y=200f }
                    val now=SystemClock.uptimeMillis()
                    val event=MotionEvent.obtain(now,now,action,1,arrayOf(properties),arrayOf(coords),0,0,1f,1f,0,0,InputDevice.SOURCE_STYLUS,0)
                    reader.dispatchGenericMotionEvent(event); event.recycle()
                }
                hover(MotionEvent.ACTION_HOVER_ENTER); hover(MotionEvent.ACTION_HOVER_MOVE)
                assertTrue("Hover preview should show over the page",reader.hoverShown)
                hover(MotionEvent.ACTION_HOVER_EXIT)
                assertTrue("Hover preview should hide when the pen leaves",!reader.hoverShown)
            }
            // A long stroke with points 60px apart, so a 12dp S Pen eraser cuts
            // exactly one point at any test density.
            draw(300f,step=60f)
            waitFor("window.verified===2")
            // Holding the S Pen button cuts it in two, as one undo step.
            draw(300f,button=true,across=260f)
            waitFor("window.verified===3")
            js("document.querySelector('#undo').click()")
            waitFor("window.verified===2")
            // The eraser tip still removes the reopened stroke whole.
            draw(0f,true)
            waitFor("window.verified===1")
            // Use the actual toolbar and dispatch touch to the native reader.
            waitFor("document.querySelector('#continuous[aria-pressed=true]:enabled')")
            js("document.querySelector('#continuous').click()")
            waitFor("document.querySelector('#continuous[aria-pressed=false]')")
            js("document.querySelector('#lock-x').click()")
            waitFor("document.querySelector('#lock-x[aria-pressed=true]')")
            SystemClock.sleep(300) // allow post-stylus palm rejection to expire
            fun swipe(forward:Boolean) = scenario.onActivity { activity ->
                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                val reader=parent.getChildAt(parent.childCount-1) as Reader
                val paper=reader.paper
                assertFalse(paper.continuous)
                assertTrue(paper.horizontalLocked)
                assertFalse(reader.fingerDrawing)
                if (forward) {
                    paper.scaleBy(2f,reader.width/2f,120f)
                    val original=paper.pageAt(reader.width/2f,120f)!!.second
                    paper.pan(120f,80f)
                    val moved=paper.pageAt(reader.width/2f,120f)!!.second
                    assertEquals(original.left,moved.left,.01f)
                    assertTrue(moved.top<original.top)
                }
                val start=SystemClock.uptimeMillis()-120
                for (i in 0..6) {
                    val p=MotionEvent.PointerProperties().apply { id=0; toolType=MotionEvent.TOOL_TYPE_FINGER }
                    val c=MotionEvent.PointerCoords().apply {
                        x=reader.width*(if(forward) .8f-i*.1f else .2f+i*.1f)
                        y=160f; pressure=1f
                    }
                    val action=when(i){0->MotionEvent.ACTION_DOWN;6->MotionEvent.ACTION_UP;else->MotionEvent.ACTION_MOVE}
                    val event=MotionEvent.obtain(start,start+i*20L,action,1,arrayOf(p),arrayOf(c),0,0,1f,1f,0,0,InputDevice.SOURCE_TOUCHSCREEN,0)
                    reader.dispatchTouchEvent(event)
                    event.recycle()
                }
                assertEquals(-reader.width/2f,paper.pageAt(reader.width/2f,120f)!!.second.left,.1f)
            }
            swipe(true)
            waitReady(3)
            swipe(false)
            waitReady()
            js("document.querySelector('#continuous').click()")
            waitFor("document.querySelector('#continuous[aria-pressed=true]')")
            js("document.querySelector('[data-mode=highlight]').click();document.querySelector('.ink-finger input').click()")
            waitFor("document.querySelector('.ink-finger input:checked:enabled')")
            draw(90f,finger=true)
            waitFor("window.verified===2 && window.savedMarks.some(m=>m.brush==='highlight')")
            js("document.querySelector('#close').click()")
            waitFor("!document.querySelector('.ink-reader')")
        }
    }
}
