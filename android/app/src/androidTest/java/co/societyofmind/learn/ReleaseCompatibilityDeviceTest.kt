package co.societyofmind.learn

import android.content.Context
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ReleaseCompatibilityDeviceTest {
    @Test fun durableExactBuildPolicyAndNoRollback() {
        val c=InstrumentationRegistry.getInstrumentation().targetContext
        val prefs=c.getSharedPreferences("learn-release-compatibility-v1",Context.MODE_PRIVATE)
        // Device test only: restore original compatibility preference after test.
        val original=prefs.all.toMap()
        try {
            assertTrue(prefs.edit().clear().commit())
            assertFalse(ReleaseCompatibility.required(c))
            val info=ReleaseCompatibility.info(c)
            val build=info.getLong("versionCode")
            assertTrue(build in 1 until 2100000000L)
            val policy=JSONObject(info.toString()).put("build",build).put("sequence",11L)
                .put("minBuild",build+1).put("availableBuild",build+1)
            assertTrue(ReleaseCompatibility.confirmed(c,policy))
            assertTrue(ReleaseCompatibility.readerRequired(c))
            assertTrue(ReleaseCompatibility.required(c))
            val corrupt=JSONObject(policy.toString()).put("build",build+1)
            assertTrue(runCatching { ReleaseCompatibility.confirmed(c,corrupt) }.isFailure)
            val rollback=JSONObject(policy.toString()).put("sequence",12L).put("minBuild",build)
            assertTrue(runCatching { ReleaseCompatibility.confirmed(c,rollback) }.isFailure)
            assertTrue(ReleaseCompatibility.required(c))
            // Simulate persisted verified compatible minimum as read after process restart;
            // actual minimum rollback remains disallowed.
            assertTrue(prefs.edit().putLong(ReleaseCompatibility.channel()+".minBuild",build).commit())
            assertFalse(ReleaseCompatibility.required(c))
        } finally {
            val editor=prefs.edit().clear()
            for((k,v) in original)if(v is Long)editor.putLong(k,v)
            assertTrue(editor.commit())
            ReleaseCompatibility.resetReaderGateForDeviceTest()
        }
    }
}
