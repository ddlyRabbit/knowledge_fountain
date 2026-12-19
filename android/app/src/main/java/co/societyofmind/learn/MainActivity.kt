package co.societyofmind.learn

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import androidx.activity.addCallback
import androidx.core.view.WindowCompat
import com.getcapacitor.BridgeActivity
import java.util.UUID

class MainActivity : BridgeActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        // Capacitor 8's SystemBars inset workaround is disabled in package-site.mjs.
        // Pad the common WebView/native reader parent exactly once, including IME.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val content = findViewById<View>(android.R.id.content)
        content.setOnApplyWindowInsetsListener { view, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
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
        super.load()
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
