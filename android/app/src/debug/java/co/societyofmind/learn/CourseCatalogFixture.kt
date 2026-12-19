package co.societyofmind.learn

import android.content.Context
import android.content.pm.ApplicationInfo

/** Process-local instrumentation fixture; excluded from release builds. */
object CourseCatalogFixture {
    @Volatile private var json: String? = null

    fun setForTest(context: Context, value: String?) {
        check(debuggable(context)) { "Catalog fixtures require a debuggable target" }
        require(value == null || value.toByteArray(Charsets.UTF_8).size <= CourseCatalogClient.MAX_BYTES)
        json = value
    }

    internal fun read(context: Context): String? = if (debuggable(context)) json else null

    private fun debuggable(context: Context): Boolean =
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
}
