package co.societyofmind.learn

import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.os.SystemClock
import android.util.Base64
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class PrivateCourseReaderTest {
    @Test fun enrollmentGuardsNativeReadAndDurableInk() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val courseId="private-native-reader-test"
        val owner=(System.currentTimeMillis()+1_000_000_000).toString()
        val book="packet"
        val bookName="Synthetic chapter packet.pdf"
        val root="https://learn.societyofmind.co"
        val api="https://api.societyofmind.co"
        val scope="/courses/$courseId"
        val readUrl="$api$scope/books/$book#page=2"
        val pdf=PdfDocument()
        val stream=ByteArrayOutputStream()
        try {
            for (i in 1..3) {
                val page=pdf.startPage(PdfDocument.PageInfo.Builder(612,792,i).create())
                page.canvas.drawText("Synthetic chapter $i",50f,70f,Paint().apply{textSize=24f})
                pdf.finishPage(page)
            }
            pdf.writeTo(stream)
        } finally { pdf.close() }
        val bytes=stream.toByteArray()
        val base=JSONObject(CatalogTestData.json()).getJSONArray("courses")
        val cpp=(0 until base.length()).map(base::getJSONObject).first{it.getString("id")=="cpp"}
        cpp.put("id",courseId).put("title","Synthetic private reader").put("path","/$courseId/")
            .put("progressKey","som-$courseId-progress-v1")
        val plan=cpp.getJSONObject("plan")
        val day=plan.getJSONArray("days").getJSONObject(0)
        val first=day.getJSONArray("concepts").getJSONObject(0)
        first.remove("slug")
        first.put("title","Native chapter two").put("read",readUrl).put("readTitle","Chapter two PDF")
            .put("readOptions",JSONArray()).put("fallback",JSONObject.NULL).put("fallbackTitle",JSONObject.NULL)
        day.put("concepts",JSONArray().put(first)).put("refs",JSONArray())
        plan.put("days",JSONArray().put(day))
            .put("booklist",JSONArray().put(JSONObject().put("id",book).put("title","Synthetic chapter packet").put("unit","chapter")))
        val catalog=JSONObject().put("schemaVersion",1).put("courses",JSONArray().put(cpp))
        val privateJson=JSONObject.quote(catalog.toString())
        val pdf64=Base64.encodeToString(bytes,Base64.NO_WRAP)
        val authKey="cpp-refresh-account-v1"
        // Only synthetic targets are serviced. No JS fetch is forwarded to the network.
        val fixtureScript="""
            (() => {
                if (location.origin !== '$root' || location.pathname !== '/c++/index.html' ||
                        new URL(location.href).searchParams.get('course') !== '$courseId') return;
                const mode=new URL(location.href).searchParams.get('qa');
                const previous=localStorage.getItem('$authKey');
                if (sessionStorage.getItem('prior-private-test-account')===null)
                    sessionStorage.setItem('prior-private-test-account',JSON.stringify(previous));
                if (mode==='guest') localStorage.removeItem('$authKey');
                else localStorage.setItem('$authKey',JSON.stringify({token:'X'.repeat(43),user:{id:$owner,login:'synthetic-fixture'}}));
                window.privateFixtureMode=mode;
                window.privateFixtureCalls=[];
                window.syncedInk=new Map();
                const edits=[];
                const original=Uint8Array.from(atob('$pdf64'),c=>c.charCodeAt(0));
                const card=JSON.parse($privateJson);
                const row={book:'$book',name:'$bookName',size:${bytes.size},updated:7};
                const account={id:$owner,login:'synthetic-fixture'};
                let state={progress:{checks:{},notes:{},start:'',off:[]},books:{}}, revision=1;
                const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
                window.fetch=async(input,options={})=>{
                    const url=new URL(typeof input==='string'?input:input.url||input.href,location.href);
                    const method=options.method||'GET';
                    const headers=new Headers(options.headers||{});
                    const allowed=mode==='enrolled' && !window.privateFixtureRevoked &&
                        headers.get('Authorization')==='Bearer '+'X'.repeat(43);
                    if(url.origin!=='$api') return json({},404);
                    if(url.pathname==='/private-course-catalog/v1.json'){
                        window.privateFixtureCalls.push('catalog');
                        return allowed ? json(card) : json({error:'Not enrolled'},404);
                    }
                    if(url.pathname==='$scope/books'){
                        window.privateFixtureCalls.push('list');
                        return allowed ? json({books:[row]}) : json({error:'Not enrolled'},404);
                    }
                    if(url.pathname==='$scope/books/$book' && method==='GET'){
                        window.privateFixtureCalls.push('pdf');
                        return allowed ? new Response(original,{headers:{'Content-Type':'application/pdf'}}) : json({error:'Not enrolled'},404);
                    }
                    if(url.pathname==='$scope/books/$book/ink'){
                        if(!allowed)return json({error:'Not enrolled'},404);
                        if(url.searchParams.get('v')!=='2')return json({error:'Upgrade required'},426);
                        const {decodeInkChanges,encodeInkPage}=await import(new URL('/c++/ink-wire.mjs?v=2',location.href).href);
                        const page=Number(url.searchParams.get('page'));
                        if(method==='PUT'){
                            const changes=decodeInkChanges(new Uint8Array(await new Response(options.body).arrayBuffer()));
                            for(const change of changes){
                                edits.push({...change,page,seq:edits.length+1});
                                if(change.mark)window.syncedInk.set(change.id,change.mark);
                                else window.syncedInk.delete(change.id);
                            }
                            return json({saved:changes.length});
                        }
                        if(url.searchParams.get('index')==='1'){
                            const pages=new Map();
                            for(const change of edits) pages.set(change.page,change.seq);
                            return json({pages:[...pages].sort((a,b)=>a[0]-b[0]).map(([page,seq])=>({page,seq})),more:false});
                        }
                        const after=Number(url.searchParams.get('after')||0);
                        return new Response(encodeInkPage(edits.filter(e=>e.page===page && e.seq>after),false),
                            {headers:{'Content-Type':'application/octet-stream'}});
                    }
                    if(url.pathname==='$scope/state'){
                        if(!allowed)return json({error:'Not enrolled'},404);
                        if(method==='PUT'){state=JSON.parse(options.body).data;return json({conditional:true,updated:++revision});}
                        return json({conditional:true,updated:revision,data:state});
                    }
                    if(url.pathname==='/me')return allowed?json({user:account}):json({error:'Not enrolled'},401);
                    return json({},404);
                };
            })()
        """.trimIndent()
        CatalogTestData.install()
        CourseCatalogFixture.setSuppressSyncForTest(context,true)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(expr:String):String {
                    val events=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { activity -> activity.bridge.webView.evaluateJavascript(expr) { events.offer(it) } }
                    return events.poll(4,TimeUnit.SECONDS) ?: "timeout"
                }
                fun waitFor(expr:String) {
                    repeat(110) {
                        if(js("Boolean($expr)")=="true") return
                        SystemClock.sleep(150)
                    }
                    fail("Missing $expr at "+js("location.href")+" body="+js("document.body?.innerText.slice(-350)")+
                        " mock="+js("window.privateFixtureCalls")+" pdf="+js("window.privateInkProblem"))
                }
                scenario.onActivity { activity ->
                    assertTrue("Android WebView document-start instrumentation",WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
                    WebViewCompat.addDocumentStartJavaScript(activity.bridge.webView,fixtureScript,setOf(root))
                }
                fun open(mode:String) = scenario.onActivity { activity ->
                    activity.bridge.webView.setNetworkAvailable(true)
                    activity.bridge.webView.loadUrl("$root/c++/index.html?course=$courseId&qa=$mode#/day/1")
                }
                fun clickRead() {
                    val read="""document.querySelector('[aria-label="Read Native chapter two"]')"""
                    waitFor(read)
                    js("$read.click()")
                }
                fun checkPageTwo() {
                    waitFor("document.querySelector('.ink-reader input[type=number]')?.value==='2' && document.querySelector('#count')?.textContent==='/ 3'")
                    waitFor("document.querySelector('#close:enabled') && !document.querySelector('.day.open')")
                    assertEquals("false",js("Boolean(document.querySelector('.day .ink-launch'))"))
                    scenario.onActivity { activity ->
                        val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                        assertTrue("Read opens a native reader, not an iframe",parent.getChildAt(parent.childCount-1) is Reader)
                    }
                    var loaded=false
                    repeat(100){
                        if(!loaded){
                            scenario.onActivity { activity ->
                                val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                                loaded=(parent.getChildAt(parent.childCount-1) as? Reader)?.pageLoaded(2)==true
                            }
                            if(!loaded)SystemClock.sleep(100)
                        }
                    }
                    assertTrue("Native current page ink cache installed",loaded)
                    assertEquals("false",js("Boolean(document.querySelector('.p-body iframe'))"))
                }
                fun closeReader() {
                    waitFor("document.querySelector('#close:enabled')")
                    js("document.querySelector('#close').click()")
                    waitFor("!document.querySelector('.ink-reader, .day.open')")
                }
                fun stylus(eraser:Boolean=false) = scenario.onActivity { activity ->
                    val parent=activity.findViewById<ViewGroup>(android.R.id.content)
                    val reader=parent.getChildAt(parent.childCount-1) as Reader
                    assertTrue(reader.ready && reader.pageLoaded(2))
                    assertTrue(reader.width>200 && reader.height>200)
                    val start=SystemClock.uptimeMillis()-60
                    for(i in 0..6){
                        val properties=MotionEvent.PointerProperties().apply{
                            id=0;toolType=if(eraser)MotionEvent.TOOL_TYPE_ERASER else MotionEvent.TOOL_TYPE_STYLUS
                        }
                        val coords=MotionEvent.PointerCoords().apply{x=80f+i*10;y=120f+i*3;pressure=.4f+i*.06f}
                        val action=when(i){0->MotionEvent.ACTION_DOWN;6->MotionEvent.ACTION_UP;else->MotionEvent.ACTION_MOVE}
                        val event=MotionEvent.obtain(start,start+i*10L,action,1,arrayOf(properties),arrayOf(coords),
                            0,0,1f,1f,0,0,InputDevice.SOURCE_STYLUS,0)
                        reader.dispatchTouchEvent(event)
                        event.recycle()
                    }
                }
                fun savedMarks(label:String, expected:Int, baseline:String) {
                    js("""
                        (async()=>{
                            window.privateInkResult=null;
                            const root=new URL('/c++/',location.href).href;
                            const {openLayer,digest}=await import(root+'ink-layer.mjs?v=2');
                            const original=new Blob([Uint8Array.from(atob('$pdf64'),c=>c.charCodeAt(0))]);
                            const hash=await digest(original);
                            for(let i=0;i<90;i++){
                                const entry=await tabletOffline.info('$owner','$book');
                                if(entry?.generation===$baseline){
                                    const layer=await openLayer(['$owner','$courseId','$book'],hash,undefined,{page:2,prefetch:false});
                                    if(layer.marks.length===$expected && window.syncedInk.size===$expected &&
                                        layer.marks.every(m=>m.page===2 && m.outlines.length &&
                                            JSON.stringify(m.samples)===JSON.stringify(window.syncedInk.get(m.inkId)?.samples))){
                                        window.privateInkResult='$label';window.privateInkGeneration=entry.generation;return;
                                    }
                                }
                                await new Promise(r=>setTimeout(r,120));
                            }
                            window.privateInkProblem='No expected durable generation for $label';
                        })().catch(e=>window.privateInkProblem=String(e));true
                    """)
                    waitFor("window.privateInkResult==='$label'")
                }

                try {
                    open("guest")
                    waitFor("window.privateFixtureMode==='guest' && document.querySelector('main h1')?.textContent==='Private course unavailable'")
                    assertEquals("0",js("window.privateFixtureCalls.length"))
                    assertEquals("undefined",js("typeof window.PLAN").trim('"'))

                    open("nonmember")
                    waitFor("window.privateFixtureMode==='nonmember' && window.privateFixtureCalls.includes('catalog') && document.querySelector('main h1')?.textContent==='Private course unavailable'")
                    assertEquals("[\"catalog\"]",js("window.privateFixtureCalls"))
                    assertEquals("undefined",js("typeof window.PLAN").trim('"'))

                    open("enrolled")
                    waitFor("window.hostedCourse?.id==='$courseId' && document.querySelector('.checklist')")
                    clickRead()
                    checkPageTwo()
                    // Wait for the native overlay and paper geometry as in the general reader test.
                    SystemClock.sleep(650)
                    js("window.firstPrivateGeneration=null; tabletOffline.info('$owner','$book').then(e=>window.firstPrivateGeneration=e.generation)")
                    waitFor("window.firstPrivateGeneration")
                    assertEquals("1",js("window.privateFixtureCalls.filter(c=>c==='pdf').length"))
                    stylus()
                    savedMarks("saved",1,"window.firstPrivateGeneration")
                    val markedGeneration=js("window.privateInkGeneration")
                    closeReader()
                    clickRead()
                    checkPageTwo()
                    SystemClock.sleep(650)
                    stylus(eraser=true)
                    savedMarks("erased",0,markedGeneration)
                    closeReader()
                    clickRead()
                    checkPageTwo()
                    assertEquals("1",js("window.privateFixtureCalls.filter(c=>c==='pdf').length"))
                    closeReader()

                    // The file is already cached but access is checked again on every Read.
                    js("window.privateFixtureRevoked=true")
                    clickRead()
                    waitFor("document.querySelector('.p-body [role=status]')?.textContent.includes('Not enrolled')")
                    assertEquals("false",js("Boolean(document.querySelector('.p-body button'))"))
                    assertEquals("false",js("Boolean(document.querySelector('.ink-reader'))"))
                } finally {
                    js("""
                        (()=>{
                            const persisted=sessionStorage.getItem('prior-private-test-account');
                            if(persisted===null)return;
                            const saved=JSON.parse(persisted);
                            if(saved===null)localStorage.removeItem('$authKey');else localStorage.setItem('$authKey',saved);
                            sessionStorage.removeItem('prior-private-test-account');
                        })()
                    """)
                }
            }
        } finally {
            try {
                OfflineBooks(context).setSession("guest",null)
                File(context.noBackupFilesDir,"book-shelf-v1/_courses/$courseId/$owner").deleteRecursively()
                File(context.noBackupFilesDir,"native-ink-v2/$owner/$courseId").deleteRecursively()
            } finally {
                try { CatalogTestData.install(null) }
                finally { CourseCatalogFixture.setSuppressSyncForTest(context,false) }
            }
        }
    }
}
