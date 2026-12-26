package co.societyofmind.learn

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.content.pm.ShortcutManager
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.Process
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Tests installed WebView routing without any Google account or OAuth grant. */
@RunWith(AndroidJUnit4::class)
class StudyDriveBridgeTest {
    @Test fun onlyCanonicalMainFrameCanUseDriveAuthorizationChannel() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val canary="study-drive-probe-"+UUID.randomUUID().toString()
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
                    fail("Missing expected bridge state")
                }
                waitFor("document.readyState==='complete' && location.origin==='https://learn.societyofmind.co' && typeof window.studyDriveAuthBridge?.postMessage==='function'")
                val quote=JSONObject.quote(canary)
                js("""window.__driveProbe=null;window.studyDriveAuthBridge.onmessage=function(e){ window.__driveProbe=JSON.parse(e.data); };
                    window.studyDriveAuthBridge.postMessage(JSON.stringify({method:'probe',id:'main-probe',ignoredCanary:$quote}));true""")
                waitFor("window.__driveProbe?.ready===true")
                assertEquals("true",js("Boolean(__driveProbe.id==='main-probe'&&Object.keys(__driveProbe).sort().join(',')==='id,ready')"))
                // Without a native proof exchange there is no signup result;
                // the canonical frame gets a bounded error, never credentials.
                js("window.__driveProbe=null;window.studyDriveAuthBridge.postMessage(JSON.stringify({method:'consumeGoogle',id:'no-native-login'}));true")
                waitFor("window.__driveProbe?.id==='no-native-login'")
                assertEquals("true",js("Boolean(__driveProbe.error && !__driveProbe.result && !__driveProbe.accessToken)"))
                // A same-origin subframe is also forbidden from calling native
                // authorization directly; the trusted parent is the broker.
                js("""window.__frameReply=false; window.__frameAttempted=false;
                    const f=document.createElement('iframe');f.id='drive-bridge-same-origin';
                    f.srcdoc='<html><body></body></html>';f.onload=()=>{const b=f.contentWindow.studyDriveAuthBridge;
                    if(b){b.onmessage=()=>window.__frameReply=true;b.postMessage(JSON.stringify({method:'probe',id:'iframe-probe',ignoredCanary:$quote}));b.postMessage(JSON.stringify({method:'consumeGoogle',id:'iframe-consume'}));}
                    window.__frameAttempted=true;};document.body.append(f);true""")
                waitFor("window.__frameAttempted===true")
                SystemClock.sleep(1200)
                assertEquals("false",js("window.__frameReply"))
                // An opaque-origin external-content-style sandbox must not even
                // receive a JavaScript authorization object.
                val source=JSONObject.quote("<script>let canReachParent=false;try{canReachParent=!!parent.studyDriveAuthBridge}catch{}parent.postMessage({type:'study-drive-opaque',exposed:!!window.studyDriveAuthBridge,canReachParent},'*')</script>")
                js("""window.__opaque=null;const o=document.createElement('iframe');o.id='drive-bridge-opaque';o.sandbox='allow-scripts';o.srcdoc=$source;
                  window.addEventListener('message',event=>{if(event.source===o.contentWindow&&event.data?.type==='study-drive-opaque')window.__opaque=event.data;});
                  document.body.append(o);true""")
                waitFor("window.__opaque!==null")
                assertEquals("false",js("window.__opaque.exposed||window.__opaque.canReachParent"))
                // The separate notebook device verification/launcher channel
                // also fails closed from a same-origin subframe and malformed
                // challenge. No real biometric credential is requested.
                waitFor("typeof window.learnWorkspaceBridge?.postMessage==='function'")
                js("""window.__workspaceProbe=null;window.learnWorkspaceBridge.onmessage=e=>window.__workspaceProbe=JSON.parse(e.data);
                    window.learnWorkspaceBridge.postMessage(JSON.stringify({method:'probe',id:'workspace-main'}));true""")
                waitFor("window.__workspaceProbe?.result?.ready===true")
                js("""window.__workspaceProbe=null;window.learnWorkspaceBridge.postMessage(JSON.stringify({method:'authenticate',id:'workspace-invalid',challenge:'bad',docId:'d',owner:'o'}));true""")
                waitFor("window.__workspaceProbe?.id==='workspace-invalid'")
                assertEquals("true",js("Boolean(__workspaceProbe.result.error&&!__workspaceProbe.result.verified)"))
                js("""window.__workspaceFrame=false;window.__workspaceAttempt=false;
                    const q=document.createElement('iframe');q.srcdoc='<html><body></body></html>';
                    q.onload=()=>{const b=q.contentWindow.learnWorkspaceBridge;if(b){b.onmessage=()=>window.__workspaceFrame=true;b.postMessage(JSON.stringify({method:'probe',id:'workspace-frame'}));}window.__workspaceAttempt=true;};document.body.append(q);true""")
                waitFor("window.__workspaceAttempt===true");SystemClock.sleep(1200)
                assertEquals("false",js("window.__workspaceFrame"))
                // Exercise the real exported singleTask Activity ingress,
                // not a protected lifecycle callback. Wait for the same
                // Activity to actually resume after delivering each intent.
                val accepted=AtomicInteger()
                lateinit var genuine:Intent
                scenario.onActivity { activity ->
                    assertNull(activity.takeQuickNoteRequest())
                    // Observe acceptance before the production JS listener can
                    // consume the one-shot request. No raw proof is logged.
                    activity.listenQuickNote(Runnable{accepted.incrementAndGet()})
                    val manager=activity.getSystemService(ShortcutManager::class.java)
                        ?: throw AssertionError("Shortcut manager unavailable")
                    val shortcut=manager.dynamicShortcuts.firstOrNull{it.id=="quick-note"}
                        ?: throw AssertionError("Installed Quick Note shortcut missing")
                    genuine=Intent(shortcut.intent ?: throw AssertionError("Launcher intent missing"))
                    assertEquals("co.societyofmind.learn.action.QUICK_NOTE",genuine.action)
                    assertNotNull(genuine.getStringExtra("shortcutProof"))
                }
                fun deliver(intent:Intent){
                    val resumed=CountDownLatch(1)
                    lateinit var app:Application
                    lateinit var observer:Application.ActivityLifecycleCallbacks
                    scenario.onActivity { activity ->
                        app=activity.application
                        observer=object:Application.ActivityLifecycleCallbacks{
                            override fun onActivityCreated(a:Activity,state:Bundle?){}
                            override fun onActivityStarted(a:Activity){}
                            override fun onActivityResumed(a:Activity){if(a===activity)resumed.countDown()}
                            override fun onActivityPaused(a:Activity){}
                            override fun onActivityStopped(a:Activity){}
                            override fun onActivitySaveInstanceState(a:Activity,state:Bundle){}
                            override fun onActivityDestroyed(a:Activity){}
                        }
                        app.registerActivityLifecycleCallbacks(observer)
                        activity.startActivity(intent.setClass(activity,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP))
                    }
                    try{assertTrue("Explicit intent did not resume the existing Activity",resumed.await(10,TimeUnit.SECONDS));instrumentation.waitForIdleSync()}
                    finally{instrumentation.runOnMainSync{app.unregisterActivityLifecycleCallbacks(observer)}}
                }
                deliver(Intent("co.societyofmind.learn.action.QUICK_NOTE").putExtra("shortcutProof","forged"))
                scenario.onActivity { activity ->assertNull(activity.takeQuickNoteRequest());assertEquals(0,accepted.get())}
                // Use the actual installed launcher intent: valid proof yields
                // one UUID request, which is consumed once and never leaked.
                deliver(genuine)
                scenario.onActivity { activity ->
                    assertEquals(1,accepted.get())
                    val request=activity.takeQuickNoteRequest() ?: throw AssertionError("Valid Quick Note was not queued")
                    assertEquals(request,UUID.fromString(request).toString())
                    assertNull(activity.takeQuickNoteRequest())
                }
                // Confirm main frame still replies after both forbidden paths.
                js("window.__driveProbe=null;window.studyDriveAuthBridge.postMessage(JSON.stringify({method:'probe',id:'main-again'}));true")
                waitFor("window.__driveProbe?.id==='main-again'")
                // Drive API HTTP uses the standard Capacitor bridge. Its
                // logger would otherwise serialize every methodData argument.
                // An inert local status call checks that loggingBehavior:none
                // suppresses a synthetic token-like payload even in debug CI.
                js("""window.__capProbe=false;window.Capacitor.Plugins.Tablet.releaseUpdate({action:'state',ignoredCanary:$quote})
                    .then(()=>window.__capProbe=true).catch(()=>window.__capProbe=false);true""")
                waitFor("window.__capProbe===true")
            }
            // Only a synthetic canary, never a real access token, is supplied.
            // Verify the app process has not logged the raw bridge payload.
            val fd=instrumentation.uiAutomation.executeShellCommand("logcat -d --pid=${Process.myPid()}")
            val log=ParcelFileDescriptor.AutoCloseInputStream(fd).bufferedReader().use{it.readText()}
            assertFalse("Synthetic authorization payload must not appear in logs",log.contains(canary))
        } finally {CatalogTestData.install(null)}
    }
}
