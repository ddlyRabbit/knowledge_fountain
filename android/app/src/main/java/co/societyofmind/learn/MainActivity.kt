package co.societyofmind.learn

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.addCallback
import androidx.core.view.WindowCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import com.getcapacitor.BridgeWebViewClient
import java.util.UUID

// Apply to every packaged canonical-origin response, including HTML aliases,
// SPA fallbacks and local errors, without consuming or rewriting the body.
internal fun learnFrameHeaders(response: WebResourceResponse, url: Uri): WebResourceResponse {
    if (url.scheme != "https" || url.host != "learn.societyofmind.co" ||
        (url.port != -1 && url.port != 443)) return response
    val headers = response.responseHeaders?.toMutableMap() ?: mutableMapOf()
    val cspKey = headers.keys.firstOrNull { it.equals("Content-Security-Policy", true) } ?: "Content-Security-Policy"
    val existing = headers[cspKey].orEmpty().trim()
    val ancestor = "frame-ancestors 'self'"
    val localWorker = if (url.path == "/c++/local-ocr-worker.mjs") ", default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'none'" else ""
    headers[cspKey] = (if (existing.isEmpty()) ancestor else "$existing, $ancestor") + localWorker
    if (headers.keys.none { it.equals("X-Frame-Options", true) }) headers["X-Frame-Options"] = "SAMEORIGIN"
    response.responseHeaders = headers
    return response
}

class MainActivity : BridgeActivity() {
    private val topBar = ColorDrawable(Color.TRANSPARENT)
    private val bottomBar = ColorDrawable(Color.TRANSPARENT)
    private val edges = LayerDrawable(arrayOf(bottomBar, topBar))
    private var startX = 0f
    private var startY = 0f
    private var tracking = false

    fun setBarSurfaces(top: Int, bottom: Int) {
        topBar.color = top or Color.BLACK
        bottomBar.color = bottom or Color.BLACK
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = Color.luminance(topBar.color) > 0.179f
        controller.isAppearanceLightNavigationBars = Color.luminance(bottomBar.color) > 0.179f
    }

    // Sandboxed articles cannot send scroll events to the course shell.
    // Observe completed one-finger swipes without intercepting WebView input.
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = event.x
                startY = event.y
                tracking = true
            }
            MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> tracking = false
            MotionEvent.ACTION_UP -> if (tracking) {
                tracking = false
                val dy = event.y - startY
                if (kotlin.math.abs(dy) > 36 * resources.displayMetrics.density &&
                    kotlin.math.abs(dy) > kotlin.math.abs(event.x - startX)) {
                    val web = bridge.webView
                    val origin = IntArray(2)
                    web.getLocationInWindow(origin)
                    if (web.width > 0 && web.height > 0) {
                        val x = (startX - origin[0]) / web.width
                        val y = (startY - origin[1]) / web.height
                        web.evaluateJavascript("window.tabletArticleSwipe?.($x,$y,${dy < 0})", null)
                    }
                }
            }
        }
        return super.dispatchTouchEvent(event)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        LearnUpdate.schedule(this)
        // Capacitor 8's SystemBars inset workaround is disabled in package-site.mjs.
        // Pad the common WebView/native reader parent exactly once, including IME.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val content = findViewById<View>(android.R.id.content)
        @Suppress("DEPRECATION")
        window.apply {
            statusBarColor = Color.TRANSPARENT
            navigationBarColor = Color.TRANSPARENT
            isNavigationBarContrastEnforced = false
            isStatusBarContrastEnforced = false
        }
        edges.setLayerGravity(1, Gravity.TOP or Gravity.FILL_HORIZONTAL)
        content.background = edges
        content.setOnApplyWindowInsetsListener { view, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            edges.setLayerHeight(1, bars.top)
            edges.setBounds(0, 0, 0, 0)
            edges.setBounds(0, 0, view.width, view.height)
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            // Child WebViews must not subtract these same safe areas again.
            WindowInsets.CONSUMED
        }
        content.requestApplyInsets()
        onBackPressedDispatcher.addCallback(this) {
            val web = bridge.webView
            web.evaluateJavascript("window.tabletBack?.() === true") { handled ->
                if (handled != "true") {
                    if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
                }
            }
        }
        intent?.let(::restoreSignIn)
    }

    override fun onResume() {
        super.onResume()
        // The catalog page listens only while it is the active WebView document.
        bridge?.webView?.evaluateJavascript("window.dispatchEvent(new Event('som-catalog-resume'))", null)
    }

    override fun load() {
        registerPlugin(Tablet::class.java)
        registerPlugin(HandwritingNative::class.java)
        registerPlugin(StudyDriveNative::class.java)
        super.load()
        val learnBridge = bridge
        learnBridge.setWebViewClient(object : BridgeWebViewClient(learnBridge) {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return super.shouldInterceptRequest(view, request)?.let { learnFrameHeaders(it, request.url) }
            }
        })
        openNewWindowsOutside()
    }

    // Links that open a new window (target="_blank" or window.open), including
    // those inside sandboxed viewer frames such as exercise pages, follow
    // Capacitor's rule for top-level links: other sites open in the browser or
    // their app, Learn's own pages load in place. Without this the WebView drops
    // new windows from frames.
    private fun openNewWindowsOutside() {
        val web = bridge.webView
        web.settings.setSupportMultipleWindows(true)
        web.webChromeClient = object : BridgeWebChromeClient(bridge) {
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                if (!isUserGesture) return false
                val popup = WebView(view.context)
                popup.webViewClient = object : WebViewClient() {
                    private var done = false
                    private fun handOff(target: WebView, url: Uri?) {
                        if (done || url == null || url.toString() == "about:blank") return
                        done = true
                        target.stopLoading()
                        target.post { target.destroy() }
                        if (url.scheme != "https" && url.scheme != "http") return
                        if (!bridge.launchIntent(url)) bridge.webView.loadUrl(url.toString())
                    }
                    override fun shouldOverrideUrlLoading(target: WebView, request: WebResourceRequest): Boolean {
                        handOff(target, request.url)
                        return true
                    }
                    override fun onPageStarted(target: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                        handOff(target, url?.let(Uri::parse))
                    }
                }
                (resultMsg.obj as WebView.WebViewTransport).webView = popup
                resultMsg.sendToTarget()
                return true
            }
        }
    }

    private val courseIdPattern = Regex("[a-z][a-z0-9-]{0,39}")

    fun signIn(course: String = OfflineBooks.LEGACY_COURSE) {
        require(courseIdPattern.matches(course))
        val nonce = UUID.randomUUID().toString().replace("-", "")
        getPreferences(MODE_PRIVATE).edit().putString("pending", nonce)
            .putString("pending-course",course).putLong("started", System.currentTimeMillis()).apply()
        val target = "https://learn.societyofmind.co/c++/android-return.html?state=$nonce"
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://api.societyofmind.co/login?return=" + Uri.encode(target))))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        restoreSignIn(intent)
    }

    private fun restoreSignIn(intent: Intent) {
        val uri = intent.data ?: return
        if (uri.scheme != packageName || uri.host != "signin") return
        val pieces = uri.pathSegments
        val prefs = getPreferences(MODE_PRIVATE)
        if (pieces.size != 2 || pieces[0] != prefs.getString("pending", null) ||
            !pieces[1].matches(Regex("[A-Za-z0-9_-]{32}")) ||
            System.currentTimeMillis() - prefs.getLong("started", 0) !in 0..900000L) return
        val course=prefs.getString("pending-course",null)?.takeIf(courseIdPattern::matches) ?: OfflineBooks.LEGACY_COURSE
        prefs.edit().remove("pending").remove("pending-course").apply()
        // Keep the course from the original intent, never from reply parameters. Force a
        // new document even if sign-in began on the Progress page.
        val scope=if(course==OfflineBooks.LEGACY_COURSE) "" else "&course="+course
        bridge.webView.loadUrl("https://learn.societyofmind.co/c++/index.html?app=" + pieces[0] + scope + "#login=" + pieces[1])
    }
}
