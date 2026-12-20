package co.societyofmind.learn

import android.app.Instrumentation
import android.content.Intent
import android.os.SystemClock
import android.view.MotionEvent
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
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
                    val point = IntArray(2)
                    var width = 0; var height = 0
                    scenario.onActivity { a -> a.bridge.webView.getLocationOnScreen(point); width = a.bridge.webView.width; height = a.bridge.webView.height }
                    val x = point[0] + width / 2f; val y = point[1] + height / 2f
                    val time = SystemClock.uptimeMillis()
                    instrumentation.sendPointerSync(MotionEvent.obtain(time, time, MotionEvent.ACTION_DOWN, x, y, 0))
                    instrumentation.sendPointerSync(MotionEvent.obtain(time, time + 50, MotionEvent.ACTION_UP, x, y, 0))
                }
                fun page(html: String) {
                    // A fresh inert document, so the course library cannot redraw over it.
                    js("document.open();document.write(" + org.json.JSONObject.quote("<!doctype html><body style=margin:0>" + html) + ");document.close()")
                    waitFor("document.querySelector('#target')")
                    SystemClock.sleep(500)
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
