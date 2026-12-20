package co.societyofmind.learn

import android.app.UiModeManager
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SystemThemeTest {
    @Test fun libraryFollowsSystemWithoutReloading() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val modes = instrumentation.targetContext.getSystemService(UiModeManager::class.java)!!
        val original = modes.nightMode
        fun night(value: String) {
            val fd = instrumentation.uiAutomation.executeShellCommand("cmd uimode night $value")
            ParcelFileDescriptor.AutoCloseInputStream(fd).use { it.readBytes() }
            instrumentation.waitForIdleSync()
        }
        CatalogTestData.install()
        try {
            night("yes")
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                fun js(expr: String): String {
                    val out = ArrayBlockingQueue<String>(1)
                    scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { v -> out.offer(v) } }
                    return out.poll(4, TimeUnit.SECONDS) ?: "timeout"
                }
                fun expectTheme(dark: Boolean) {
                    val bg = if (dark) "rgb(19, 20, 25)" else "rgb(241, 218, 195)"
                    val query = """document.body && [matchMedia('(prefers-color-scheme: dark)').matches,
                        getComputedStyle(document.body).backgroundColor].join('/')"""
                    repeat(100) {
                        if (js(query) == "\"$dark/$bg\"") return
                        SystemClock.sleep(150)
                    }
                    fail("Expected $dark/$bg, got " + js(query))
                }
                expectTheme(true)
                js("window.themeTestDocument = true")
                night("no")
                expectTheme(false)
                night("yes")
                expectTheme(true)
                assertEquals("true", js("window.themeTestDocument === true"))
            }
        } finally {
            night(when (original) {
                UiModeManager.MODE_NIGHT_YES -> "yes"
                UiModeManager.MODE_NIGHT_NO -> "no"
                UiModeManager.MODE_NIGHT_CUSTOM -> "custom"
                else -> "auto"
            })
            CatalogTestData.install(null)
        }
    }
}
