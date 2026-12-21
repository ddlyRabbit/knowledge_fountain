package co.societyofmind.learn

import android.content.ContentValues
import android.content.ComponentName
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.Bitmap
import android.provider.MediaStore
import android.os.SystemClock
import android.util.Log
import android.view.WindowInsets
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.junit.Assert.*
import org.junit.Test
import org.junit.Before
import org.junit.After
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ScreenLayoutTest {
    @Before fun installCatalog()=CatalogTestData.install()
    @After fun resetCatalog()=CatalogTestData.install(null)

    @Test fun launcherUsesSelectedSocietyOfMindBranding() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val pm=context.packageManager
        assertEquals("co.societyofmind.learn.preview",context.packageName)
        assertEquals("SoM",pm.getApplicationLabel(context.applicationInfo).toString())
        assertEquals("SoM",pm.getActivityInfo(ComponentName(context,MainActivity::class.java),0).loadLabel(pm).toString())
        assertEquals(R.mipmap.som_launcher,context.applicationInfo.icon)
        val icon=pm.getApplicationIcon(context.applicationInfo)
        assertTrue("Launcher must use an OEM-mask-aware adaptive icon",icon is AdaptiveIconDrawable)
        val adaptive=icon as AdaptiveIconDrawable
        // Foreground is authored in a 108dp layer, with all mark pixels inside
        // the central 66dp safe circle (allows circle and squircle launchers).
        val foreground=Bitmap.createBitmap(432,432,Bitmap.Config.ARGB_8888)
        try {
            adaptive.foreground.setBounds(0,0,432,432)
            adaptive.foreground.draw(Canvas(foreground))
            var white=0
            for (y in 0 until 432) for (x in 0 until 432) {
                val pixel=foreground.getPixel(x,y)
                if(Color.alpha(pixel)>128){
                    assertTrue("Foreground artwork exceeds adaptive safe zone", (x-216)*(x-216)+(y-216)*(y-216)<=132*132)
                    if(Color.red(pixel)>240 && Color.green(pixel)>240 && Color.blue(pixel)>240)white++
                }
            }
            assertTrue("The selected white wordmark and book must be visible",white>2000)
        } finally { foreground.recycle() }
        val rendered=Bitmap.createBitmap(216,216,Bitmap.Config.ARGB_8888)
        try {
            adaptive.setBounds(0,0,216,216)
            adaptive.draw(Canvas(rendered))
            var white=0
            var indigo=0
            for (y in 0 until 216) for (x in 0 until 216) {
                val pixel=rendered.getPixel(x,y)
                if(Color.alpha(pixel)>240){
                    if(Color.red(pixel)>240 && Color.green(pixel)>240 && Color.blue(pixel)>240)white++
                    if(Color.blue(pixel)>Color.red(pixel)+45 && Color.green(pixel)<40)indigo++
                }
            }
            assertTrue("Rendered launcher icon retains the white artwork and indigo",white>500 && indigo>3000)
        } finally { rendered.recycle() }
    }
    @Test fun fillsSafeWindowAndRespondsAtCurrentScreenSize() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun js(expr: String): String {
                val out = ArrayBlockingQueue<String>(1)
                scenario.onActivity { it.bridge.webView.evaluateJavascript(expr) { value -> out.offer(value) } }
                return out.poll(4, TimeUnit.SECONDS) ?: "timeout"
            }
            fun waitFor(expr: String) {
                repeat(100) {
                    if(js("Boolean($expr)") == "true") return
                    SystemClock.sleep(150)
                }
                fail("Missing $expr at "+js("location.href")+" | online="+js("navigator.onLine")+" | "+js("document.querySelector('.catalog-update-status')?.textContent"))
            }
            fun geometry(label: String) {
                SystemClock.sleep(350)
                var nativeWidth = 0
                var nativeHeight = 0
                scenario.onActivity { activity ->
                    val web = activity.bridge.webView
                    val root = activity.window.decorView
                    val window = activity.windowManager.currentWindowMetrics.bounds
                    val bars = root.rootWindowInsets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    val location = IntArray(2)
                    web.getLocationOnScreen(location)
                    val expectedWidth = window.width()-bars.left-bars.right
                    val expectedHeight = window.height()-bars.top-bars.bottom
                    val detail = "$label window=$window safe=$bars web=${web.width}x${web.height} @ ${location.toList()}"
                    Log.i("LayoutRegression",detail)
                    // Native and Chromium should not each subtract an identical inset.
                    assertTrue(detail,abs(web.width-expectedWidth)<=4)
                    assertTrue(detail,abs(web.height-expectedHeight)<=4)
                    assertTrue(detail,abs(location[0]-(window.left+bars.left))<=4)
                    assertTrue(detail,abs(location[1]-(window.top+bars.top))<=4)
                    nativeWidth=web.width; nativeHeight=web.height
                }
                val layout=js("JSON.stringify({w:innerWidth,h:innerHeight,dpr:devicePixelRatio,scroll:document.documentElement.scrollWidth})")
                Log.i("LayoutRegression", "$label viewport=$layout")
                val expression="Math.abs(innerWidth*devicePixelRatio-$nativeWidth)<8 && Math.abs(innerHeight*devicePixelRatio-$nativeHeight)<8 && document.documentElement.scrollWidth<=innerWidth+2"
                var result=js(expression)
                // Retry a missing instrumentation callback only; a measured false is a real regression.
                repeat(2){if(result=="timeout")result=js(expression)}
                assertEquals("$label: browser must not shrink or clip layout horizontally", "true",result)
                // Capture only synthetic guest views for visual CI review.
                val context=InstrumentationRegistry.getInstrumentation().targetContext
                val bitmap=InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
                if(bitmap!=null) try {
                    // Shared MediaStore survives Gradle's uninstall between screen profiles.
                    val values=ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME,"${nativeWidth}x${nativeHeight}-$label.png")
                        put(MediaStore.Images.Media.MIME_TYPE,"image/png")
                        put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/SoMLayout")
                        put(MediaStore.Images.Media.IS_PENDING,1)
                    }
                    val resolver=context.contentResolver
                    val uri=resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values)
                    if(uri!=null) {
                        resolver.openOutputStream(uri)?.use { bitmap.compress(Bitmap.CompressFormat.PNG,100,it) }
                        resolver.update(uri,ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING,0) },null,null)
                    }
                } finally { bitmap.recycle() }
            }
            scenario.onActivity { it.bridge.webView.loadUrl("https://learn.societyofmind.co/") }
            scenario.onActivity {
                it.bridge.webView.setNetworkAvailable(true)
                it.bridge.webView.loadUrl("https://learn.societyofmind.co/index.html")
            }
            waitFor("document.querySelector('.course[data-key]')")
            geometry("library")
            js("document.querySelector('.mind-launch').click()")
            waitFor("document.querySelector('#concept-mind[open] .cm-graph canvas')")
            waitFor("document.querySelector('.cm-labels button')")
            js("document.querySelector('.cm-labels button').click()")
            waitFor("document.querySelector('.cm-drawer .cm-source')")
            waitFor("['#concept-mind','.cm-drawer'].every(s=>{const e=document.querySelector(s);return e.scrollWidth<=e.clientWidth+1})")
            // Dispatch each Back action once, through the actual native callback.
            // Wait for the resulting UI rather than timing a WebView bridge reply.
            scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            waitFor("document.querySelector('#concept-mind[open] .cm-drawer')?.hidden")
            scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            waitFor("!document.getElementById('concept-mind')")
            js("document.querySelector('.course[data-key]').click()")
            waitFor("document.querySelector('.plan-action')")
            geometry("plan")
            js("location.hash='#/day/2'")
            waitFor("document.querySelector('.day .checklist')")
            geometry("day")
            assertEquals("Phone day navigation must not consume the reading viewport","true",
                js("innerWidth>600 || getComputedStyle(document.querySelector('.top')).position==='static'"))
            js("location.hash='#/settings'")
            waitFor("document.querySelector('.settings-grid')")
            geometry("settings")
            js("location.hash='#/books'")
            waitFor("document.querySelector('.book')")
            geometry("books")
        }
    }
}
