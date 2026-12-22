package co.societyofmind.learn

import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NativeInkOutboxTest {
    // Completed marks include representative coordinates, pressure and native
    // geometry. No private or existing test annotations are used.
    private fun mark(page:Int):JSONObject {
        val points=JSONArray()
        val samples=JSONArray()
        val outlines=JSONArray()
        for(i in 0 until 30){
            points.put(.1+i*.01).put(.2+i*.004)
            samples.put(i*4).put(.7).put(.1).put(.2)
            repeat(if(i==0)1 else 2){
                outlines.put(JSONArray(listOf(.1+i*.01,.2+i*.004,.105+i*.01,.2+i*.004,
                    .104+i*.01,.207+i*.004,.1+i*.01,.205+i*.004)))
            }
        }
        return JSONObject().put("inkId",UUID.randomUUID().toString()).put("page",page)
            .put("created",1).put("brush","pen").put("width",0.003)
            .put("color",JSONArray(listOf(33,75,203))).put("opacity",1)
            .put("points",points).put("samples",samples).put("outlines",outlines)
    }

    @Test fun durableCompressedDeltasSurviveRecreationAndExactAcknowledgement() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val owner=(System.currentTimeMillis()+1_000L).toString()
        val course="ink-native-qa";val book="packet";val doc="b".repeat(64)
        val root=File(context.noBackupFilesDir,"native-ink-v2/$owner")
        try {
            val first=NativeInkOutbox(context,owner,course,book,doc)
            val mark=mark(257)
            val write=JSONObject().put("version",1).put("added",JSONArray().put(mark)).put("removed",JSONArray())
            val erase=JSONObject().put("version",2).put("added",JSONArray())
                .put("removed",JSONArray().put(JSONObject().put("id",mark.getString("inkId")).put("page",257)))
            instrumentation.runOnMainSync {
                // The drawing thread is permitted to enqueue, not perform disk work.
                first.enqueue(write)
                first.enqueue(erase)
                assertTrue(runCatching{first.persist()}.isFailure)
            }
            first.persist()
            assertTrue(NativeInkOutbox.hasPending(context,owner,course,book))
            assertFalse(NativeInkOutbox.hasPending(context,owner,course,"another-book"))
            val gz=root.walkTopDown().filter{it.isFile&&it.extension=="gz"}.toList()
            assertEquals(2,gz.size)
            assertTrue(gz.sumOf{it.length()}<write.toString().length+erase.toString().length)
            // Simulate process recreation before the IndexedDB acknowledgement.
            val reopened=NativeInkOutbox(context,owner,course,book,doc)
            val batch=reopened.batch()
            assertEquals(2,batch.length())
            assertEquals(write.toString(),batch.getJSONObject(0).getJSONObject("delta").toString())
            assertEquals(erase.toString(),batch.getJSONObject(1).getJSONObject("delta").toString())
            val writeToken=batch.getJSONObject(0).getString("token")
            val eraseToken=batch.getJSONObject(1).getString("token")
            // Acknowledging one exact record cannot retire a later erasure.
            assertEquals(0L,reopened.acknowledge(JSONArray().put(writeToken)))
            assertEquals(1,reopened.batch().length())
            assertTrue(runCatching{reopened.acknowledge(JSONArray().put("unrelated"))}.isFailure)
            assertEquals(0L,reopened.acknowledge(JSONArray().put(eraseToken)))
            assertFalse(NativeInkOutbox.hasPending(context,owner,course,book))

            // Same-process acknowledgements advance only the exact version.
            val fresh=JSONObject().put("version",3).put("added",JSONArray().put(mark(5))).put("removed",JSONArray())
            reopened.enqueue(fresh)
            val last=reopened.batch().getJSONObject(0).getString("token")
            assertEquals(3L,reopened.acknowledge(JSONArray().put(last)))
            assertEquals(0,reopened.batch().length())
        } finally { root.deleteRecursively() }
    }

    @Test fun threeHundredAnnotatedPagesKeepOnlyTheRequestedWorkingSet() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val fixture=File.createTempFile("ink-300-pages",".pdf",context.cacheDir)
        val doc=PdfDocument()
        try {
            repeat(300){i->
                val page=doc.startPage(PdfDocument.PageInfo.Builder(612,792,i+1).create())
                page.canvas.drawText("Annotated page "+(i+1),40f,60f,Paint())
                doc.finishPage(page)
            }
            fixture.outputStream().use { doc.writeTo(it) }
        }finally{doc.close()}
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                // Geometry is immutable; reuse 20 templates while giving
                // every page and stroke a distinct ID. The test fixture itself
                // needn't allocate the whole document's numeric arrays.
                val templates=(1..20).map{mark(1)}
                val pages=(1..300).associateWith { p -> JSONArray(templates.mapIndexed { i,t ->
                    val copy=JSONObject()
                    val keys=t.keys()
                    while(keys.hasNext()){val key=keys.next();copy.put(key,t.get(key))}
                    copy.put("page",p).put("inkId",UUID.nameUUIDFromBytes("$p/$i".toByteArray()).toString())
                }) }
                scenario.onActivity { activity ->
                    val pdf=PdfRenderer(ParcelFileDescriptor.open(fixture,ParcelFileDescriptor.MODE_READ_ONLY))
                    val changes=mutableListOf<JSONObject>()
                    val reader=Reader(activity,pdf,"native-300-fixture",1,{_,_,_->},{ delta->if(delta!=null)changes.add(delta) })
                    try {
                        // Exercise arbitrary jumps, then every page. Every page has
                        // 20 full synthetic strokes; no earlier page remains resident.
                        for(p in listOf(250,1,300,150)+(1..300).toList()){
                            val keep=setOf(p-1,p,p+1).filter{it in 1..300}.toSet()
                            reader.retainPages(keep)
                            for(n in keep)reader.loadPage(n,pages.getValue(n))
                            assertTrue(reader.pageLoaded(p))
                            assertTrue(reader.loadedPageCount<=3)
                        }
                        reader.retainPages(setOf(250))
                        reader.loadPage(250,pages.getValue(250))
                        val removed=pages.getValue(250).getJSONObject(0).getString("inkId")
                        reader.remoteInk(JSONArray().put(mark(250)),JSONArray().put(removed))
                        assertEquals(1,reader.loadedPageCount)
                        assertFalse(reader.pageLoaded(249))
                        assertTrue(changes.isEmpty())
                    }finally{reader.paper.close()}
                }
            }
        }finally{fixture.delete()}
    }
}
