package co.societyofmind.learn

import android.content.ContentValues
import android.net.Uri
import android.os.SystemClock
import android.provider.MediaStore
import android.view.MotionEvent
import android.view.InputDevice
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

@RunWith(AndroidJUnit4::class)
class PrivateDriveCoursePickerTest {
    @Test fun realFilePickerAndNativeTemplateDownload() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val resolver=context.contentResolver
        val downloads=MediaStore.Downloads.EXTERNAL_CONTENT_URI
        val root="https://learn.societyofmind.co"
        val owner=(System.currentTimeMillis()+2000000000L).toString()
        val templateName="Learn-example-course.zip"
        val unsafeName="learn-unsafe-test-$owner.zip"
        val owned=mutableListOf<Uri>()
        fun files(name:String):Set<Uri>{
            val out=mutableSetOf<Uri>()
            resolver.query(downloads,arrayOf(MediaStore.MediaColumns._ID),"${MediaStore.MediaColumns.DISPLAY_NAME}=?",arrayOf(name),null)?.use { cursor ->
                while(cursor.moveToNext())out.add(Uri.withAppendedPath(downloads,cursor.getLong(0).toString()))
            }
            return out
        }
        fun unsafeZip():Uri{
            val output=ByteArrayOutputStream()
            ZipOutputStream(output).use { zip ->
                zip.putNextEntry(ZipEntry("../manifest.json"));zip.write("{}".toByteArray());zip.closeEntry()
            }
            val uri=resolver.insert(downloads,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,unsafeName)
                put(MediaStore.MediaColumns.MIME_TYPE,"application/zip")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            })?:error("Cannot create synthetic ZIP")
            owned.add(uri)
            resolver.openOutputStream(uri)!!.use{it.write(output.toByteArray())}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            return uri
        }
        val before=files(templateName)
        val authKey="cpp-refresh-account-v1"
        val fixture="""
            (() => {
                if (location.origin!=='$root'||new URL(location.href).searchParams.get('qa')!=='private-course-picker')return;
                localStorage.setItem('som-learn-tour-v1',JSON.stringify({status:'done',step:0}));
                localStorage.setItem('$authKey',JSON.stringify({token:'X'.repeat(43),user:{id:$owner,login:'synthetic',provider:'google',googleSub:'native-picker-fixture',canonicalId:'00000000-0000-4000-8000-000000000111'}}));
                localStorage.setItem('som-learn-drive-v1:$owner',JSON.stringify({owner:'$owner',accountId:'synthetic-private-drive',displayName:'Fixture',folderId:'synthetic-root',disconnected:false}));
                window.privatePickerNetwork=[];
                document.addEventListener("pointerdown",e=>{const n=e.target;sessionStorage.setItem("private-picker-last-pointer",JSON.stringify({x:e.clientX,y:e.clientY,tag:n.tagName,text:n.textContent?.slice(0,80),link:n.closest?.("a")?.href,button:n.closest?.("button")?.textContent}));},{capture:true});
                window.fetch=async(input,options={})=>{
                    const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);
                    window.privatePickerNetwork.push({host:u.hostname,path:u.pathname,method:options.method||'GET'});
                    if(u.hostname==='api.societyofmind.co'&&u.pathname==='/private-course-catalog/v1.json')return new Response(JSON.stringify({schemaVersion:1,courses:[]}),{headers:{'Content-Type':'application/json'}});
                    if(u.hostname==='api.societyofmind.co'&&u.pathname==='/auth-config')return new Response(JSON.stringify({authProvider:'google',enabled:true}),{headers:{'Content-Type':'application/json'}});
                    return new Response('{}',{status:503,headers:{'Content-Type':'application/json'}});
                };
            })()
        """.trimIndent()
        CatalogTestData.install()
        CourseCatalogFixture.setSuppressSyncForTest(context,true)
        try{
            unsafeZip()
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(expr:String):String{
                    val q=ArrayBlockingQueue<String>(1)
                    scenario.onActivity{it.bridge.webView.evaluateJavascript(expr){v->q.offer(v)}}
                    return q.poll(4,TimeUnit.SECONDS)?:"timeout"
                }
                fun waitJs(expr:String){
                    repeat(120){if(js("Boolean($expr)")=="true")return;SystemClock.sleep(150)}
                    fail("Missing $expr at "+js("location.href")+" | "+js("document.querySelector('.private-course-dialog')?.innerText.slice(-350)")+" tap="+js("sessionStorage.getItem('private-picker-last-pointer')"))
                }
                fun requireAppWindow(label:String){
                    var details="unknown"
                    for(attempt in 0 until 60){
                        var focused=false
                        scenario.onActivity{a->focused=a.hasWindowFocus()&&a.bridge.webView.hasWindowFocus()&&a.bridge.webView.isShown}
                        val owner=instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString().orEmpty()
                        details="focused=$focused owner=$owner"
                        if(focused&&owner==context.packageName)return
                        SystemClock.sleep(100)
                    }
                    fail("App-owned focused WebView required before real tap $label; $details")
                }
                fun click(text:String){
                    val lookup="Array.from(document.querySelectorAll('button')).find(b=>!b.hidden&&b.textContent.trim()===${JSONObject.quote(text)})"
                    requireAppWindow(text)
                    waitJs(lookup)
                    js("$lookup.scrollIntoView({block:'center'})")
                    // A native tap requires the actual visible button's settled geometry.
                    // evaluateJavascript can return JSON null during document/layout turnover;
                    // don't parse null as an object or tap stale coordinates.
                    val geometry="JSON.stringify((()=>{const b=$lookup,v=window.visualViewport;if(!b||!b.isConnected||!v)return null;const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!r.width||!r.height)return null;return{x,y,dpr:devicePixelRatio,scale:v.scale,offsetX:v.offsetLeft,offsetY:v.offsetTop,hit:document.elementFromPoint(x,y)?.closest('button')===b,scroll:scrollY}})())"
                    var settled:JSONObject?=null;var previous:JSONObject?=null;var last="unmeasured"
                    for(attempt in 0 until 40){
                        last=js(geometry)
                        val candidate=runCatching{JSONObject(org.json.JSONTokener(last).nextValue().toString())}.getOrNull()
                        if(candidate!=null&&previous!=null&&kotlin.math.abs(candidate.getDouble("x")-previous.getDouble("x"))<1.0&&kotlin.math.abs(candidate.getDouble("y")-previous.getDouble("y"))<1.0){settled=candidate;break}
                        previous=candidate
                        SystemClock.sleep(75)
                    }
                    val rect=settled?:error("No stable actual WebView geometry for $text; last=$last; current="+js("location.href"))
                    assertTrue("Actual WebView hit target for $text: $rect",rect.getBoolean("hit"))
                    requireAppWindow(text)
                    val final=runCatching{JSONObject(org.json.JSONTokener(js(geometry)).nextValue().toString())}.getOrNull()?:error("Focused WebView geometry disappeared before tap $text")
                    assertTrue("Focused actual hit target and unchanged position for $text: $final",final.getBoolean("hit")&&kotlin.math.abs(final.getDouble("x")-rect.getDouble("x"))<1&&kotlin.math.abs(final.getDouble("y")-rect.getDouble("y"))<1)
                    val pos=IntArray(2);scenario.onActivity{it.bridge.webView.getLocationOnScreen(pos)}
                    val scale=rect.getDouble("dpr")*rect.getDouble("scale")
                    val x=pos[0]+((rect.getDouble("x")-rect.getDouble("offsetX"))*scale).toFloat()
                    val y=pos[1]+((rect.getDouble("y")-rect.getDouble("offsetY"))*scale).toFloat()
                    Log.i("LayoutRegression","Private picker real touch $text CSS=$rect native=$x,$y origin=${pos.toList()}")
                    val time=SystemClock.uptimeMillis()
                    MotionEvent.obtain(time,time,MotionEvent.ACTION_DOWN,x,y,0).also{it.source=InputDevice.SOURCE_TOUCHSCREEN;instrumentation.sendPointerSync(it);it.recycle()}
                    MotionEvent.obtain(time,time+40,MotionEvent.ACTION_UP,x,y,0).also{it.source=InputDevice.SOURCE_TOUCHSCREEN;instrumentation.sendPointerSync(it);it.recycle()}

                }
                fun find(label:String,exact:Boolean=true):AccessibilityNodeInfo?{
                    val start=instrumentation.uiAutomation.rootInActiveWindow?:return null
                    val q=ArrayDeque<AccessibilityNodeInfo>();q.add(start)
                    while(q.isNotEmpty()){
                        val n=q.removeFirst()
                        val values=listOfNotNull(n.text?.toString(),n.contentDescription?.toString())
                        if(values.any{if(exact)it==label else it.contains(label,true)})return n
                        for(i in 0 until n.childCount)n.getChild(i)?.let(q::addLast)
                    }
                    return null
                }
                fun select(n:AccessibilityNodeInfo):Boolean{
                    var current:AccessibilityNodeInfo?=n
                    while(current!=null){
                        if(current.isClickable&&current.performAction(AccessibilityNodeInfo.ACTION_CLICK))return true
                        current=current.parent
                    }
                    return false
                }
                fun chooseFile(name:String){
                    click("Choose ZIP from Files")
                    var clicked=false;var navigated=false
                    repeat(100){
                        if(clicked)return@repeat
                        val item=find(name,true)?:find(name,false)
                        if(item!=null&&select(item)){clicked=true;return@repeat}
                        if(!navigated&&it>8){
                            val drawer=find("Show roots",false)?:find("Open navigation drawer",false)
                            if(drawer!=null&&select(drawer)){SystemClock.sleep(400);find("Downloads",true)?.let{nav->navigated=select(nav)}}
                            else find("Downloads",true)?.let{nav->navigated=select(nav)}
                        }
                        SystemClock.sleep(200)
                    }
                    assertTrue("System Files picker must display and select $name; active root="+instrumentation.uiAutomation.rootInActiveWindow?.packageName+", pointer="+js("sessionStorage.getItem('private-picker-last-pointer')"),clicked)
                    // Some Android DocumentsUI configurations show an explicit Open button.
                    repeat(12){val open=find("Open",true);if(open!=null&&open.packageName?.toString()?.contains("documentsui",true)==true)select(open);SystemClock.sleep(80)}
                }
                scenario.onActivity{activity->
                    assertTrue(WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
                    WebViewCompat.addDocumentStartJavaScript(activity.bridge.webView,fixture,setOf(root))
                    activity.bridge.webView.setNetworkAvailable(true)
                    activity.bridge.webView.loadUrl("$root/index.html?qa=private-course-picker")
                }
                waitJs("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Create a course')")
                click("Create a course")
                waitJs("document.querySelector('.private-course-dialog[open]')")
                waitJs("document.querySelector('.private-course-dialog[open] textarea[aria-label=\"Copyable AI course prompt\"]')?.value.includes('manifest.json')")
                assertEquals("true",js("document.querySelector('.private-course-dialog[open] textarea[aria-label=\"Copyable AI course prompt\"]').value.includes('manifest.json')"))
                click("Download example ZIP")
                var downloaded:Uri?=null
                repeat(100){if(downloaded==null){downloaded=(files(templateName)-before).firstOrNull();SystemClock.sleep(100)}}
                val file=downloaded?:error("Native MediaStore example ZIP not saved")
                owned.add(file)
                resolver.openInputStream(file)!!.use{stream->
                    ZipInputStream(stream).use{zip->
                        assertEquals("manifest.json",zip.nextEntry.name)
                        val manifest=JSONObject(zip.readBytes().toString(Charsets.UTF_8))
                        assertEquals(1,manifest.getInt("schemaVersion"));assertEquals("Introduction to Python",manifest.getString("title"))
                    }
                }
                chooseFile(templateName)
                waitJs("document.querySelector('.private-course-preview h3')?.textContent==='Introduction to Python'")
                waitJs("document.querySelector('.private-course-dialog')?.innerText.includes('No files have been uploaded yet')")
                chooseFile(unsafeName)
                waitJs("document.querySelector('.private-course-dialog')?.innerText.includes('Invalid course ZIP')")
                assertEquals("false",js("window.privatePickerNetwork.some(x=>x.host==='www.googleapis.com'||x.method==='POST'||x.method==='PUT')"))
                assertEquals("false",js("Boolean(document.querySelector('.private-course-preview h3'))"))
                click("Close")
                waitJs("!document.querySelector('.private-course-dialog')")
                js("localStorage.removeItem('$authKey');localStorage.removeItem('som-learn-drive-v1:$owner')")
            }
        } finally {
            owned.forEach{resolver.delete(it,null,null)}
            CatalogTestData.install(null)
            CourseCatalogFixture.setSuppressSyncForTest(context,false)
        }
    }
}
