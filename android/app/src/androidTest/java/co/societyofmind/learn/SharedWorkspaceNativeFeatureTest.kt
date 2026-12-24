package co.societyofmind.learn

import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

/** Test-only native WebView fixture. No production Google, provider or store operations. */
@RunWith(AndroidJUnit4::class)
class SharedWorkspaceNativeFeatureTest {
    @Test fun actualSharedEditorSearchQuickNoteSelectedExportAndAccountBoundary() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val origin="https://learn.societyofmind.co"
        val fixtureScript="""
          (()=>{if(location.origin!=='$origin'||!location.search.includes('qa=shared-native-features'))return;
            if(window.parent===window)localStorage.removeItem('som-learn-tour-v1');
            localStorage.setItem('cpp-refresh-account-v1',JSON.stringify({token:'X'.repeat(43),user:{id:940001,login:'Synthetic',provider:'google',googleSub:'fixture-A',canonicalId:'00000000-0000-4000-8000-000000000111'}}));
            const localFetch=window.fetch.bind(window);window.fetch=async(input,opts={})=>{const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);if(u.origin===location.origin&&u.pathname.startsWith('/c++/notebooks/'))return localFetch(input,opts);
              const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
              if(u.pathname==='/auth-config')return json({enabled:true,authProvider:'google'});
              if(u.pathname==='/membership/v1/status')return json({enabled:true,signedIn:true,premium:true,entitlement:'monthly',accountToken:'00000000-0000-4000-8000-000000000111',purchaseAvailable:false,trialEligible:false,lease:null});
              if(u.pathname==='/private-course-catalog/v1.json')return json({schemaVersion:1,courses:[]});
              if(u.pathname==='/account/me')return json({user:{id:940001,login:'Synthetic',provider:'google',googleSub:'fixture-A',canonicalId:'00000000-0000-4000-8000-000000000111'}});
              return json({},503);
            };
          })()
        """.trimIndent()
        CatalogTestData.install()
        CourseCatalogFixture.setSuppressSyncForTest(context,true)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(expression:String):String {
                    val q=ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(expression) { v->q.offer(v) } }
                    return q.poll(5,TimeUnit.SECONDS)?:"timeout"
                }
                fun waitFor(expression:String,attempts:Int=180) {
                    repeat(attempts){if(js("Boolean($expression)")=="true")return;SystemClock.sleep(150)}
                    fail("Missing shared native state: $expression; "+js("JSON.stringify(window.qaMessages?.slice(-5)||[])")+"; "+js("document.querySelector('iframe#qaShared')?.contentDocument?.body?.innerText.slice(-600)"))
                }
                fun stage(name:String){Log.i("LayoutRegression","Shared native feature: $name")}
                val d="document.querySelector('#qaShared')?.contentDocument"
                scenario.onActivity { a->
                    assertTrue(WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
                    WebViewCompat.addDocumentStartJavaScript(a.bridge.webView,fixtureScript,setOf(origin))
                    a.bridge.webView.setNetworkAvailable(true)
                    a.bridge.webView.loadUrl("$origin/index.html?qa=shared-native-features")
                }
                waitFor("location.search.includes('qa=shared-native-features')&&document.readyState==='complete'")
                stage("tour")
                waitFor("document.querySelector('.som-tour:not([hidden])')")
                js("[...document.querySelectorAll('.som-tour button')].find(b=>b.textContent==='Skip tour').click()")
                waitFor("document.querySelector('.som-tour').hidden")
                assertEquals("false",js("Boolean(document.querySelector('.som-tour:not([hidden])'))"))
                stage("trusted embedded host")
                // Only fixture APIs; the actual packaged frame, editor, renderer,
                // data model, worker and native export bridge remain unchanged.
                js("""
                  (()=>{window.qaOwner='qaA';window.qaMessages=[];window.qaWrites=[];const records=new Map();
                    const scope=()=>qaOwner+':',hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
                    const adapter={listConnections:async()=>qaOwner?[{provider:'google',accountId:qaOwner,folderId:'root-'+qaOwner,mode:'selected'}]:[],
                     listPrivate:async(_p,prefix)=>[...records].filter(([k])=>k.startsWith(scope()+prefix)).map(([k,v])=>({path:k.slice(scope().length),hash:v.hash,size:v.bytes.length,id:k})),
                     readPrivate:async(_p,path)=>records.get(scope()+path)?.bytes,
                     uploadPrivate:async(_p,path,input)=>{const owner=qaOwner,bytes=new Uint8Array(input),hash=await hex(bytes);if(owner!==qaOwner)throw Error('Fixture account changed');const key=scope()+path,old=records.get(key);if(old&&old.hash!==hash)throw Error('Fixture immutable collision');records.set(key,{bytes,hash});qaWrites.push({owner,path});return {path,hash,size:bytes.length,id:key};},
                     connect:async()=>{},disconnect:async()=>{qaOwner=null}};
                    window.__somStudyDriveHost={adapter,driveSessionStatus:()=>({owner:qaOwner,accountId:qaOwner,folderId:'root-'+qaOwner,connected:!!qaOwner,workspaceConnected:!!qaOwner}),connectDrive:async()=>{},disconnectDrive:async()=>{},loadGoogle:async()=>{}};
                    window.qaContext={courseId:'native-qa-course',courseTitle:'Native QA workspace',dayId:'d2',dayTitle:'Day Two',sections:[{dayId:'d1',dayTitle:'Day One'},{dayId:'d2',dayTitle:'Day Two'}]};
                    const f=document.createElement('iframe');f.id='qaShared';f.title='QA study notebook';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483000';
                    f.src='/c++/notebooks/index.html?embed=1&qa=shared-native-features';document.body.append(f);
                    window.qaSend=(type,context,readOnly=false)=>f.contentWindow.postMessage({type,context,readOnly},location.origin);
                    addEventListener('message',e=>{if(e.origin===location.origin&&e.source===f.contentWindow)qaMessages.push(e.data)});
                  })()
                """.trimIndent())
                waitFor("qaMessages.some(m=>m.type==='som-notebooks:ready')")
                js("qaSend('som-notebooks:open',qaContext,false)")
                waitFor("qaMessages.some(m=>m.type==='som-notebooks:opened')&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                assertEquals("\"2 / 2\"",js("$d.querySelector('#pageLabel').textContent"))
                assertEquals("true",js("$d.querySelector('#scanDocument').hidden"))
                assertEquals("true",js("$d.querySelector('#importPdf').hidden"))
                stage("search")
                // Add a real persisted typed page object, not a fake search result.
                js("""
                  void(async()=>{const {Library}=await import('/c++/notebooks/src/library.js');const l=await new Library().open(),m=qaMessages.find(x=>x.type==='som-notebooks:opened');await l.addObject(m.docId,m.pageId,{kind:'text',text:'Native private QA anchor',x:.2,y:.4,w:.5,h:.15,color:'#222222',fontSize:.03,fontFamily:'sans',bold:false,italic:false,align:'left'});window.qaSeeded=true;qaSend('som-notebooks:open',qaContext,false)})()
                """.trimIndent())
                waitFor("qaSeeded&&qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=2&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                js("$d.querySelector('#searchContent').click()")
                waitFor("$d.querySelector('#dialog[open] input[type=search]')")
                js("(()=>{const q=$d.querySelector('#dialog input[type=search]');q.value='Native private QA anchor';q.dispatchEvent(new Event('input',{bubbles:true}))})()")
                waitFor("[...$d.querySelectorAll('.content-search-result')].some(b=>b.textContent.includes('Native private QA anchor'))")
                js("[...$d.querySelectorAll('.content-search-result')].find(b=>b.textContent.includes('Native private QA anchor')).click()")
                waitFor("$d.querySelector('#pageFrame').dataset.pageReady==='true'&&$d.querySelector('.search-hit-layer i')")
                stage("read-only existing export")
                js("qaSend('som-notebooks:open',qaContext,true)")
                waitFor("qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=3&&$d.querySelector('#pageFrame').dataset.pageReady==='true'&&$d.querySelector('#penKind').disabled")
                assertEquals("false",js("$d.querySelector('#exportPDF').disabled"))
                // Wrap the actual native host adapter solely to validate exact PDF
                // bytes and selected page count. The real share intent still opens.
                assertEquals("true",js("typeof window.tabletExportFile==='function'"))
                js("""
                  (()=>{const send=window.tabletExportFile;window.qaExport=null;window.tabletExportFile=async(file,options)=>{const {PDFDocument}=await import('/c++/notebooks/vendor/pdf-lib.mjs');const pdf=await PDFDocument.load(await file.arrayBuffer());window.qaExport={pages:pdf.getPageCount(),share:options.share,type:file.type};return await send(file,options)}})()
                """.trimIndent())
                js("$d.querySelector('#exportPDF').click()")
                waitFor("$d.querySelector('#dialog[open]')&&$d.querySelector('#dialogTitle').textContent==='Export PDF'")
                js("(()=>{const dlg=$d.querySelector('#dialog'),s=dlg.querySelector('select');s.value='selection';s.dispatchEvent(new Event('change'));dlg.querySelector('input[placeholder]').value='2';[...dlg.querySelectorAll('button')].find(b=>b.textContent==='Prepare PDF').click()})()")
                waitFor("$d.querySelector('#dialogTitle').textContent==='PDF ready'")
                js("[...$d.querySelectorAll('#dialog button')].find(b=>b.textContent==='Share PDF').click()")
                waitFor("qaExport?.pages===1&&qaExport.share===true&&qaExport.type==='application/pdf'")
                // Real Android chooser: stop at presentation, never select a recipient.
                var chooser=false
                repeat(60){val pkg=instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString().orEmpty();if(pkg.contains("intentresolver",true)||pkg=="android"){chooser=true;return@repeat};if(!chooser)SystemClock.sleep(100)}
                assertTrue("Native share chooser must be presented",chooser)
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                waitFor("!$d.querySelector('#dialog').open")
                stage("quick note")
                js("document.querySelector('#qaShared').contentWindow.postMessage({type:'som-notebooks:quick-note',requestId:'quick-fixture-1',readOnly:false},location.origin)")
                waitFor("qaMessages.some(m=>m.type==='som-notebooks:quick-note-opened'&&m.requestId==='quick-fixture-1')")
                stage("account switch")
                js("qaOwner='qaB';qaSend('som-notebooks:clear')")
                waitFor("$d.querySelector('#editor').hidden")
                js("qaSend('som-notebooks:open',qaContext,false)")
                waitFor("qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=4&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                js("$d.querySelector('#searchContent').click()")
                waitFor("$d.querySelector('#dialog[open] input[type=search]')")
                js("(()=>{const q=$d.querySelector('#dialog input[type=search]');q.value='Native private QA anchor';q.dispatchEvent(new Event('input',{bubbles:true}))})()")
                waitFor("$d.querySelector('#dialog').innerText.includes('No matches in the indexed content.')")
                assertEquals("0",js("$d.querySelectorAll('.content-search-result').length"))
                stage("complete")
            }
        } finally {
            CatalogTestData.install(null)
            CourseCatalogFixture.setSuppressSyncForTest(context,false)
        }
    }
}
