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
            if(window.parent===window)localStorage.setItem('cpp-refresh-account-v1',JSON.stringify({token:'X'.repeat(43),user:{id:940001,login:'Synthetic',provider:'google',googleSub:'fixture-A',canonicalId:'00000000-0000-4000-8000-000000000111'}}));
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
                    fail("Missing shared native state: $expression; "+js("window.qaFixtureError")+"; "+js("JSON.stringify(window.qaMessages?.slice(-5)||[])")+"; "+js("document.querySelector('iframe#qaShared')?.contentDocument?.body?.innerText.slice(-600)"))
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
                  void(async()=>{try{window.qaOwner='qaA';window.qaMessages=[];window.qaWrites=[];const records=new Map();
                    const actual=await import('https://learn.societyofmind.co/c++/drive-session.mjs'), previous=window.__somStudyDriveHost;
                    const owner=()=>qaOwner==='qaA'?'940001':'940002',subject=()=>qaOwner==='qaA'?'fixture-A':'fixture-B';
                    const root=()=> 'root-'+qaOwner,scope=()=>qaOwner+':',dec=new TextDecoder('latin1');
                    const response=(data,status=200)=>({data,status,headers:{'Content-Type':'application/json'}});
                    const transport={request:async({url,method='GET',headers={},data,dataType,responseType})=>{
                     const u=new URL(url),auth=new Headers(headers).get('Authorization');if(u.hostname!=='www.googleapis.com'||auth!=='Bearer synthetic-'+qaOwner)throw Error('Unexpected fixture provider request');
                     if(u.pathname==='/drive/v3/about')return response({user:{permissionId:qaOwner,displayName:'Synthetic'}});
                     if(u.pathname==='/drive/v3/files'&&method==='GET'){const q=u.searchParams.get('q')||'';if(q.includes('soMWorkspacePrivateV1'))return response({files:[{id:root(),ownedByMe:true,shared:false}]});return response({files:[...records].filter(([k])=>k.startsWith(scope())).map(([,v])=>v.meta)});}
                     if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
                       if(dataType!=='file')throw Error('Expected native binary multipart');const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),s=dec.decode(bytes),boundary=new Headers(headers).get('Content-Type').split('boundary=')[1];
                       const h=s.indexOf('\r\n\r\n')+4,stop=s.indexOf('\r\n--'+boundary,h),input=JSON.parse(s.slice(h,stop));if(input.parents[0]!==root())throw Error('Wrong fixture root');
                       const marker='Content-Type: application/octet-stream\r\n\r\n',start=s.indexOf(marker)+marker.length,end=s.lastIndexOf('\r\n--'+boundary+'--'),body=bytes.slice(start,end),id=scope()+input.name;
                       const meta={id,name:input.name,parents:[root()],mimeType:'application/octet-stream',size:String(body.length),ownedByMe:true,shared:false,trashed:false};records.set(id,{meta,bytes:body});qaWrites.push({owner:qaOwner,id});return response(meta);}
                     const id=decodeURIComponent(u.pathname.split('/').at(-1)),r=records.get(id);if(r&&id.startsWith(scope()))return u.searchParams.get('alt')==='media'?response(btoa(String.fromCharCode(...r.bytes))):response(r.meta);
                     throw Error('Unexpected fixture Drive path '+u.pathname);
                    }};
                    Object.defineProperty(window.Capacitor.Plugins,'CapacitorHttp',{value:transport,configurable:true,writable:true});
                    const oldFetch=window.fetch.bind(window);window.fetch=async(input,opts)=>{const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);if(u.hostname==='openidconnect.googleapis.com'){if(new Headers(opts.headers).get('Authorization')!=='Bearer synthetic-'+qaOwner)throw Error('Wrong fixture identity token');return new Response(JSON.stringify({sub:subject()}),{status:200});}return oldFetch(input,opts);};
                    window.qaBind=async()=>{const uid=owner();localStorage.setItem('cpp-refresh-account-v1',JSON.stringify({token:'X'.repeat(43),user:{id:Number(uid),login:'Synthetic',provider:'google',googleSub:subject(),canonicalId:qaOwner==='qaA'?'00000000-0000-4000-8000-000000000111':'00000000-0000-4000-8000-000000000222'}}));actual.bindStudyDriveHost({owner,googleSub:subject});await actual.seedGoogleDriveGrant({owner:uid,googleSub:subject(),accessToken:'synthetic-'+qaOwner,grantedScopes:['openid','profile','https://www.googleapis.com/auth/drive.file'],expiresIn:3600});await actual.connectDrive({interactive:false,allowCreate:false});if(actual.driveSessionStatus().accountId!==qaOwner||!actual.driveSessionStatus().workspaceConnected||previous!==window.__somStudyDriveHost)throw Error('Fixture root verification failed');};
                    await qaBind();
                    window.qaContext={courseId:'native-qa-course',courseTitle:'Native QA workspace',dayId:'d2',dayTitle:'Day Two',sections:[{dayId:'d1',dayTitle:'Day One'},{dayId:'d2',dayTitle:'Day Two'}]};
                    const f=document.createElement('iframe');f.id='qaShared';f.title='QA study notebook';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483000';
                    f.src='/c++/notebooks/index.html?embed=1&qa=shared-native-features';document.body.append(f);
                    window.qaSend=(type,context,readOnly=false)=>f.contentWindow.postMessage({type,context,readOnly},location.origin);
                    addEventListener('message',e=>{if(e.origin===location.origin&&e.source===f.contentWindow)qaMessages.push(e.data)});
                  }catch(e){window.qaFixtureError=String(e.stack||e)}})()
                """.trimIndent())
                waitFor("qaMessages?.some(m=>m.type==='som-notebooks:ready')")
                js("qaSend('som-notebooks:open',qaContext,false)")
                waitFor("qaMessages.some(m=>m.type==='som-notebooks:opened')&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                assertEquals("\"2 / 2\"",js("$d.querySelector('#pageLabel').textContent"))
                assertEquals("true",js("$d.querySelector('#scanDocument').hidden"))
                assertEquals("true",js("$d.querySelector('#importPdf').hidden"))
                stage("search")
                // Add a real persisted typed page object, not a fake search result.
                js("""
                  void(async()=>{const {Library}=await import('https://learn.societyofmind.co/c++/notebooks/src/library.js');const l=await new Library().open(),m=qaMessages.find(x=>x.type==='som-notebooks:opened');await l.addObject(m.docId,m.pageId,{kind:'text',text:'Native private QA anchor',x:.2,y:.4,w:.5,h:.15,color:'#222222',fontSize:.03,fontFamily:'sans',bold:false,italic:false,align:'left'});window.qaSeeded=true;qaSend('som-notebooks:open',qaContext,false)})()
                """.trimIndent())
                waitFor("qaSeeded&&qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=2&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                js("(()=>{const d=$d;if(!d.querySelector('#searchContent').getClientRects().length||d.querySelector('#searchContent').getBoundingClientRect().right<=0)d.querySelector('#libraryToggle').click();d.querySelector('#searchContent').click()})()")
                waitFor("$d.querySelector('#dialog[open] input[type=search]')")
                js("(()=>{const q=$d.querySelector('#dialog input[type=search]');q.value='Native private QA anchor';q.dispatchEvent(new Event('input',{bubbles:true}))})()")
                waitFor("[...$d.querySelectorAll('.content-search-result')].some(b=>b.textContent.includes('Native private QA anchor'))")
                js("[...$d.querySelectorAll('.content-search-result')].find(b=>b.textContent.includes('Native private QA anchor')).click()")
                waitFor("$d.querySelector('#pageFrame').dataset.pageReady==='true'&&$d.querySelector('.search-hit-layer i')")
                stage("held optional native recognizer")
                // Deliberately stall only the native capability status. Typed search
                // must still work through the real local index and current account.
                // Capacitor's injected bridge may exist independently in each frame.
                // Intercept the bridge selected by the actual embedded editor, not
                // just the top-level WebView. Require successful fault injection
                // before checking the real search dialog or indexing results.
                assertEquals("true",js("""
                  (()=>{try{
                    const frame=document.querySelector('#qaShared').contentWindow;
                    window.qaHeldStatusCalls=0;
                    const chosen=frame.Capacitor?.Plugins?.HandwritingNative ? frame.Capacitor.Plugins : window.Capacitor.Plugins;
                    const original=Object.getOwnPropertyDescriptor(chosen,'HandwritingNative');
                    const stub={status:()=>{window.qaHeldStatusCalls++;return new Promise(()=>{})}};
                    Object.defineProperty(chosen,'HandwritingNative',{value:stub,writable:true,configurable:true});
                    window.qaRestoreRecognizer=()=>{if(original)Object.defineProperty(chosen,'HandwritingNative',original);else delete chosen.HandwritingNative};
                    const active=frame.Capacitor?.Plugins?.HandwritingNative||frame.learnIOSHandwritingBridge||window.Capacitor?.Plugins?.HandwritingNative||window.learnIOSHandwritingBridge;
                    if(active!==stub||typeof active.status!=='function')throw Error('Held status bridge not selected by embedded frame');
                    return window.qaHeldStatusCalls===0;
                  }catch(e){window.qaFixtureError=String(e.stack||e);return false}})()
                """.trimIndent()))
                js("(()=>{const d=$d;if(!d.querySelector('#searchContent').getClientRects().length||d.querySelector('#searchContent').getBoundingClientRect().right<=0)d.querySelector('#libraryToggle').click();d.querySelector('#searchContent').click()})()")
                waitFor("qaHeldStatusCalls>0&&$d.querySelector('#dialog[open] input[type=search]')")
                js("(()=>{const q=$d.querySelector('#dialog input[type=search]');q.value='Native private QA anchor';q.dispatchEvent(new Event('input',{bubbles:true}))})()")
                waitFor("[...$d.querySelectorAll('.content-search-result')].some(b=>b.textContent.includes('Native private QA anchor'))")
                assertTrue("Actual optional status was deliberately held",js("qaHeldStatusCalls>0")=="true")
                js("$d.querySelector('#dialogClose').click();window.qaRestoreRecognizer()")
                waitFor("!$d.querySelector('#dialog').open")
                stage("read-only existing export")
                js("qaSend('som-notebooks:open',qaContext,true)")
                waitFor("qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=3&&$d.querySelector('#pageFrame').dataset.pageReady==='true'&&$d.querySelector('#penKind').disabled")
                assertEquals("false",js("$d.querySelector('#exportPDF').disabled"))
                // Wrap the actual native host adapter solely to validate exact PDF
                // bytes and selected page count. The real share intent still opens.
                assertEquals("true",js("typeof window.tabletExportFile==='function'"))
                js("""
                  (()=>{const send=window.tabletExportFile;window.qaExport=null;window.tabletExportFile=async(file,options)=>{const {PDFDocument}=await import('https://learn.societyofmind.co/c++/vendor/pdf-lib.mjs');const pdf=await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));window.qaExport={pages:pdf.getPageCount(),share:options.share,type:file.type};return await send(file,options)}})()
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
                js("void(async()=>{qaOwner='qaB';qaSend('som-notebooks:clear');try{await qaBind();window.qaRebound=true}catch(e){window.qaFixtureError=String(e.stack||e)}})()")
                waitFor("qaRebound&&$d.querySelector('#editor').hidden")
                js("qaSend('som-notebooks:open',qaContext,false)")
                waitFor("qaMessages.filter(m=>m.type==='som-notebooks:opened').length>=4&&$d.querySelector('#pageFrame').dataset.pageReady==='true'")
                js("(()=>{const d=$d;if(!d.querySelector('#searchContent').getClientRects().length||d.querySelector('#searchContent').getBoundingClientRect().right<=0)d.querySelector('#libraryToggle').click();d.querySelector('#searchContent').click()})()")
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
