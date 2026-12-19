package co.societyofmind.learn

import androidx.test.platform.app.InstrumentationRegistry

/** The production-shaped regression fixture is an instrumentation APK asset, never an app asset. */
internal object CatalogTestData {
    private val test get() = InstrumentationRegistry.getInstrumentation()
    fun json():String = test.context.assets.open("course-catalog-fixture.json").bufferedReader().use { it.readText() }
    fun install(value:String?=json()) = CourseCatalogFixture.setForTest(test.targetContext,value)
}
