package co.societyofmind.learn

import androidx.test.platform.app.InstrumentationRegistry

/** The production-shaped regression fixture is an instrumentation APK asset, never an app asset. */
internal object CatalogTestData {
    private val test get() = InstrumentationRegistry.getInstrumentation()
    fun json():String = test.context.assets.open("course-catalog-fixture.json").bufferedReader().use { it.readText() }
    fun install(value:String?=json()) = CourseCatalogFixture.setForTest(test.targetContext,value)
    /** Days in a course of the packaged fixture, so tests follow the published course instead of a fixed count. */
    fun days(course:String):Int {
        val courses=org.json.JSONObject(json()).getJSONArray("courses")
        return (0 until courses.length()).map(courses::getJSONObject).first { it.getString("id")==course }
            .getJSONObject("plan").getJSONArray("days").length()
    }
}
