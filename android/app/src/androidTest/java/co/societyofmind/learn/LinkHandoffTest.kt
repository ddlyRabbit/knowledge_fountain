package co.societyofmind.learn

import android.app.Instrumentation
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// New-window links, from the shell and from sandboxed viewer frames (exercise
// pages), go to the browser instead of being dropped. Script-only popups do not.
@RunWith(AndroidJUnit4::class)
class LinkHandoffTest {
    private class ViewMonitor : Instrumentation.ActivityMonitor() {
        val opened = ArrayBlockingQueue<String>(8)
        override fun onStartActivity(intent: Intent): Instrumentation.ActivityResult? {
            if (intent.action != Intent.ACTION_VIEW) return null
            opened.offer(intent.dataString ?: "")
            return Instrumentation.ActivityResult(0, null)
        }
    }

    @Test fun capacitorOpensGoogleSignInWithoutRequestingDriveWhenDisabled() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val monitor = ViewMonitor()
        // Intercept ACTION_VIEW before any external browser or account is used.
        instrumentation.addMonitor(monitor)
        CatalogTestData.install()
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val ready = ArrayBlockingQueue<Boolean>(1)
                try {
                    repeat(100) {
                        scenario.onActivity { activity ->
                            activity.bridge.webView.evaluateJavascript(
                                "document.readyState === 'complete' && location.origin === 'https://learn.societyofmind.co' && typeof window.Capacitor?.Plugins?.Tablet?.login === 'function'"
                            ) { ready.offer(it == "true") }
                        }
                        if (ready.poll(2, TimeUnit.SECONDS) == true) {
                            scenario.onActivity { activity ->
                                activity.bridge.webView.evaluateJavascript(
                                    "window.Capacitor.Plugins.Tablet.login({course:'cpp',google:true,requestDrive:false})", null
                                )
                            }
                            val target = monitor.opened.poll(5, TimeUnit.SECONDS) ?: error("No browser intent")
                            val uri = Uri.parse(target)
                            assertEquals("https", uri.scheme)
                            assertEquals("api.societyofmind.co", uri.authority)
                            assertEquals("/android-login", uri.path)
                            assertEquals("0", uri.getQueryParameter("drive"))
                            assertEquals(43, uri.getQueryParameter("state")?.length)
                            assertEquals(43, uri.getQueryParameter("challenge")?.length)
                            assertNull(uri.getQueryParameter("verifier"))
                            return
                        }
                        SystemClock.sleep(100)
                    }
                    fail("Capacitor login plugin did not become ready")
                } finally {
                    scenario.onActivity { activity ->
                        activity.getPreferences(0).edit().remove("pending").remove("pending-course").remove("started").apply()
                    }
                }
            }
        } finally {
            instrumentation.removeMonitor(monitor)
            CatalogTestData.install(null)
        }
    }

    @Test fun newWindowLinksOpenOutsideTheApp() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val monitor = ViewMonitor()
        instrumentation.addMonitor(monitor)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(source: String): String {
                    val result = ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(source) { v -> result.offer(v) } }
                    return result.poll(4, TimeUnit.SECONDS) ?: "timeout"
                }
                fun waitFor(expression: String) {
                    repeat(100) { if (js("Boolean($expression)") == "true") return; SystemClock.sleep(150) }
                    fail("Missing $expression")
                }
                fun tapCenter() {
                    // Exercise WebView's real touch/gesture handling without racing
                    // emulator window focus or translating to screen coordinates.
                    scenario.onActivity { activity ->
                        val web = activity.bridge.webView
                        assertTrue("WebView must be visible and laid out", web.isShown && web.width > 0 && web.height > 0)
                        val down = SystemClock.uptimeMillis()
                        for (action in intArrayOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
                            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, web.width / 2f, web.height / 2f, 0)
                            try {
                                event.source = InputDevice.SOURCE_TOUCHSCREEN
                                assertTrue("WebView rejected touch $action", web.dispatchTouchEvent(event))
                            } finally {
                                event.recycle()
                            }
                        }
                    }
                }
                fun page(html: String) {
                    // A fresh inert document, so the course library cannot redraw over it.
                    js("document.open();document.write(" + org.json.JSONObject.quote("<!doctype html><body style=margin:0>" + html) + ");document.close()")
                    // Wait for the srcdoc frame too, then for WebView to render the new document.
                    waitFor("document.readyState==='complete' && document.elementFromPoint(innerWidth/2, innerHeight/2)?.id==='target'")
                    val ready = CountDownLatch(1)
                    scenario.onActivity { activity ->
                        activity.bridge.webView.postVisualStateCallback(0L, object : WebView.VisualStateCallback() {
                            override fun onComplete(requestId: Long) = ready.countDown()
                        })
                    }
                    assertTrue("Timed out rendering link target", ready.await(5, TimeUnit.SECONDS))
                }
                waitFor("document.readyState==='complete'&&document.body")
                val big = "display:block;position:fixed;inset:0;font-size:40px"

                // A link in the shell's own document.
                page("<a id=target target=_blank rel=noopener href='https://example.org/shell-link' style='$big'>open</a>")
                tapCenter()
                assertEquals("https://example.org/shell-link", monitor.opened.poll(5, TimeUnit.SECONDS))

                // A link inside a sandboxed frame, as the viewer shows exercise pages.
                val frame = "<a target=_blank rel=noopener href='https://example.org/frame-link' style='$big'>open</a>"
                page("<iframe id=target sandbox='allow-scripts allow-popups allow-popups-to-escape-sandbox' style='$big;border:0;width:100vw;height:100vh' srcdoc=\"" +
                    frame.replace("\"", "&quot;") + "\"></iframe>")
                tapCenter()
                assertEquals("https://example.org/frame-link", monitor.opened.poll(5, TimeUnit.SECONDS))

                // A popup without a tap is ignored.
                js("window.open('https://example.org/no-gesture','_blank')")
                assertNull(monitor.opened.poll(2, TimeUnit.SECONDS))
            }
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }
}
