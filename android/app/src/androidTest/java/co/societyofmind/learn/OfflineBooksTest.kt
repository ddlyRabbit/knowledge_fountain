package co.societyofmind.learn

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class OfflineBooksTest {
    @Test fun immutableLocalGenerationsAndConflictSafeQueue() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val shelf = OfflineBooks(context)
        val owner = System.currentTimeMillis().toString()
        val token = "A".repeat(43) // synthetic credential; this test never starts the network worker
        val source = File.createTempFile("offline-test", ".pdf", context.cacheDir)
        source.writeText("%PDF-1.4 synthetic local generation")
        try {
            shelf.setSession(owner,token)
            var entry = shelf.store(owner,"emc",source,"sample.pdf",12,"cache",null)
            assertEquals("clean",entry.state)
            assertArrayEquals(source.readBytes(),shelf.part(owner,"emc",entry.generation,0))
            val first = entry
            source.appendText(" pen stroke")
            entry = shelf.store(owner,"emc",source,"sample.pdf",12,"annotate",entry.generation)
            assertEquals("pending",entry.state)
            assertTrue(runCatching{shelf.store(owner,"emc",source,"sample.pdf",12,"annotate",first.generation)}.isFailure)
            val snapshot=shelf.begin(entry)!!
            source.appendText(" another stroke")
            val later=shelf.store(owner,"emc",source,"sample.pdf",12,"annotate",entry.generation)
            // An already-open upload snapshot must not mutate when a newer PDF is saved.
            assertFalse(snapshot.input.bufferedReader().use{it.readText()}.contains("another stroke"))
            shelf.finish(entry,13,null)
            val rebased=shelf.info(owner,"emc")!!
            assertEquals(later.generation,rebased.generation)
            assertEquals(13L,rebased.base)
            assertEquals("pending",rebased.state)
            shelf.begin(rebased)!!.input.close()
            shelf.finish(rebased,null,"conflict")
            assertEquals("conflict",shelf.info(owner,"emc")!!.state)
            assertArrayEquals(source.readBytes(),shelf.part(owner,"emc",rebased.generation,0))
            val replaced=shelf.queue(owner,"emc",rebased.generation,14)
            assertEquals("pending",replaced.state)
            assertEquals(14L,replaced.base)
            // Session switch denies any direct read of the previous account.
            shelf.setSession("guest",null)
            assertTrue(runCatching{shelf.info(owner,"emc")}.isFailure)
            shelf.setSession(owner,token)
            shelf.useCloud(owner,"emc",replaced.generation)
            assertNull(shelf.info(owner,"emc"))
        } finally { shelf.setSession("guest",null);source.delete() }
    }

    private fun snapshot(checks:String,notes:String="{}",start:String="",off:String="[]",books:String="{}")=
        JSONObject().put("progress",JSONObject().put("checks",JSONObject(checks)).put("notes",JSONObject(notes))
            .put("start",start).put("off",org.json.JSONArray(off))).put("books",JSONObject(books))

    @Test fun progressMergeMatchesSharedThreeWaySemantics() {
        val base=snapshot("""{"done":1,"toggle":1}""","""{"old":"text","same":"base"}""","2026-01-01","""["2026-01-02"]""","""{"emc":{"name":"old"}}""")
        val local=snapshot("""{"done":1,"own":1,"toggle":0}""","""{"same":"local"}""","2026-01-01","[]","""{"emc":{"name":"old"}}""")
        val remote=snapshot("""{"done":1,"toggle":1,"other":1}""","""{"old":"edited","same":"remote","new":"note"}""","2026-01-03","""["2026-01-02","2026-01-04"]""","""{"emc":{"name":"new"}}""")
        val expected=snapshot("""{"done":1,"own":1,"toggle":0,"other":1}""","""{"same":"local","new":"note"}""","2026-01-03","""["2026-01-04"]""","""{"emc":{"name":"new"}}""")
        assertTrue(ProgressMerge.equal(expected,ProgressMerge.merge(base,local,remote)))
    }

    @Test fun legacyDepthAggregateCannotResurrectAnExplicitUntick() {
        val base=snapshot("""{"d1-depth-0":1,"d1-depth-emc:item:1":1,"d1-depth-emc:item:2":1}""")
        val local=snapshot("""{"d1-depth-0":0,"d1-depth-emc:item:1":0,"d1-depth-emc:item:2":1}""")
        val remote=snapshot("""{"d1-depth-0":1,"other":1}""")
        val expected=snapshot("""{"d1-depth-0":0,"d1-depth-emc:item:1":0,"d1-depth-emc:item:2":1,"other":1}""")
        assertTrue(ProgressMerge.equal(expected,ProgressMerge.merge(base,local,remote)))
    }

    @Test fun olderClientCannotDeleteModernExplicitChecks() {
        val base=snapshot("""{"course-schema-v2":1,"concept-6-2":0,"dv2-2-depth-tour:chapter:2":0,"dv2-2-depth-0":0,"dv2-1-problems-leetcode-1":1,"oldDone":1}""","""{"note":"old"}""")
        val local=base
        val remote=snapshot("""{"d2-videos-1":1,"other":1}""","{}")
        val expected=snapshot("""{"course-schema-v2":1,"concept-6-2":0,"dv2-2-depth-tour:chapter:2":0,"dv2-2-depth-0":0,"dv2-1-problems-leetcode-1":1,"d2-videos-1":1,"other":1}""","{}")
        assertTrue(ProgressMerge.equal(expected,ProgressMerge.merge(base,local,remote)))
    }

    @Test fun modernDepthUnassignedSiblingStaysAbsent() {
        val base=snapshot("""{"course-schema-v2":1,"dv2-2-depth-tour:chapter:2":1}""")
        val local=snapshot("""{"course-schema-v2":1,"dv2-2-depth-tour:chapter:2":0}""")
        val remote=snapshot("""{"course-schema-v2":1,"dv2-2-depth-tour:chapter:2":1,"dv2-2-depth-tour:chapter:5":1}""")
        val expected=snapshot("""{"course-schema-v2":1,"dv2-2-depth-tour:chapter:2":0,"dv2-2-depth-tour:chapter:5":1,"dv2-2-depth-0":0}""")
        assertTrue(ProgressMerge.equal(expected,ProgressMerge.merge(base,local,remote)))
    }

    @Test fun progressSnapshotDoesNotClearNewerEdits() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val shelf=OfflineBooks(context)
        val owner=(System.currentTimeMillis()+1).toString()
        try {
            shelf.setSession(owner,"B".repeat(43))
            val base=snapshot("{}")
            val old=shelf.stageProgress(owner,20,snapshot("""{"x":1}"""),base)
            val newer=shelf.stageProgress(owner,20,snapshot("""{"x":1,"y":1}"""),base)
            val committed=snapshot("""{"x":1,"remote":1}""")
            shelf.finishProgress(old,21,null,committed)
            val record=shelf.progress(owner)!!
            assertEquals(newer.generation,record.generation)
            assertEquals(21L,record.base)
            assertEquals("pending",record.state)
            assertTrue(ProgressMerge.equal(committed,record.basePayload))
            assertTrue(ProgressMerge.equal(snapshot("""{"x":1,"y":1,"remote":1}"""),record.payload))
            // Still-stale WebView unticks x; the background-merged remote item survives.
            val latest=shelf.stageProgress(owner,20,snapshot("""{"x":0,"y":1}"""),base)
            assertTrue(ProgressMerge.equal(snapshot("""{"x":0,"y":1,"remote":1}"""),latest.payload))
            assertEquals(21L,latest.base)
            shelf.finishProgress(latest,22,null,latest.payload)
            assertEquals("clean",shelf.progress(owner)!!.state)
            assertEquals(22L,shelf.progressInfo(owner).getLong("base"))
            assertTrue(shelf.progressInfo(owner).getLong("lastSync")>0)
            shelf.setSession("guest",null)
            assertTrue(runCatching{shelf.progressInfo(owner)}.isFailure)
        } finally { shelf.setSession("guest",null) }
    }
    @Test fun inkJournalSurvivesNewGenerationAndReopen() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val shelf=OfflineBooks(context)
        val owner=(System.currentTimeMillis()+7).toString()
        val source=File.createTempFile("ink-test",".pdf",context.cacheDir)
        source.writeText("%PDF original")
        try {
            shelf.setSession(owner,"B".repeat(43))
            val first=shelf.store(owner,"emc",source,"sample.pdf",1,"cache",null)
            shelf.journalOpen(owner,"emc",first.generation)
            val delta=JSONObject().put("marks",org.json.JSONArray()).put("deleted",org.json.JSONArray()).put("version",1)
            shelf.journalStage(owner,"emc",delta)
            source.appendText(" edit")
            val second=shelf.store(owner,"emc",source,"sample.pdf",1,"annotate",first.generation)
            val reopened=OfflineBooks(context)
            assertEquals(delta.toString(),reopened.journalOpen(owner,"emc",second.generation).getJSONObject("delta").toString())
            assertEquals("%PDF original",String(reopened.journalPart(owner,"emc",0)))
            assertTrue(runCatching{reopened.store(owner,"emc",source,"sample.pdf",2,"cache",second.generation)}.isFailure)
            assertTrue(runCatching{reopened.useCloud(owner,"emc",second.generation)}.isFailure)
            reopened.journalClear(owner,"emc")
            assertFalse(reopened.journalPending(owner,"emc"))
        }finally{source.delete();shelf.setSession("guest",null)}
    }
    @Test fun hostedCoursesIsolateSameBookGenerationJournalAndCloudQueue() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val shelf=OfflineBooks(context)
        val owner=System.currentTimeMillis().toString()
        val nextOwner=(System.currentTimeMillis()+1_000_000).toString()
        val suffix=java.util.UUID.randomUUID().toString().take(8)
        val courseA="fixture-a-$suffix"
        val courseB="fixture-b-$suffix"
        val source=File.createTempFile("course-isolation",".pdf",context.cacheDir)
        val root=File(context.noBackupFilesDir,"book-shelf-v1")
        try {
            shelf.setSession(owner,"A".repeat(43))
            source.writeText("%PDF legacy")
            val legacy=shelf.store(owner,"emc",source,"legacy.pdf",7,"cache",null)
            assertEquals(OfflineBooks.LEGACY_COURSE,legacy.course)
            assertFalse(legacy.json().has("course"))
            assertEquals(File(root,"$owner/emc").canonicalFile,
                shelf.input(owner,"emc",legacy.generation).parentFile!!.canonicalFile)

            source.writeText("%PDF A")
            val a=shelf.store(owner,"emc",source,"a.pdf",0,"local",null,course=courseA)
            source.writeText("%PDF B")
            val b=shelf.store(owner,"emc",source,"b.pdf",0,"local",null,course=courseB)
            assertEquals(courseA,a.json().getString("course"))
            assertEquals(courseB,b.course)
            assertEquals(File(root,"_courses/$courseA/$owner/emc").canonicalFile,
                shelf.input(owner,"emc",a.generation,course=courseA).parentFile!!.canonicalFile)
            assertArrayEquals("%PDF B".toByteArray(),shelf.part(owner,"emc",b.generation,0,course=courseB))
            assertTrue(runCatching{shelf.part(owner,"emc",a.generation,0,course=courseB)}.isFailure)
            assertTrue(runCatching{shelf.store(owner,"emc",source,"stale.pdf",0,"annotate",b.generation,course=courseA)}.isFailure)
            assertTrue(runCatching{shelf.info(owner,"../emc",course=courseA)}.isFailure)
            assertTrue(runCatching{shelf.info(owner,"emc",course="../bad")}.isFailure)

            val opened=shelf.journalOpen(owner,"emc",a.generation,course=courseA)
            assertEquals(courseA,opened.getString("course"))
            assertEquals("emc",opened.getString("book"))
            assertEquals(a.generation,opened.getString("baseGeneration"))
            assertFalse(shelf.journalPending(owner,"emc",course=courseB))
            assertFalse(shelf.journalPending(owner,"emc"))
            val delta=JSONObject().put("version",1)
            shelf.journalStage(owner,"emc",delta,course=courseA)
            source.writeText("%PDF A with ink")
            val annotated=shelf.store(owner,"emc",source,"a.pdf",0,"annotate",a.generation,course=courseA)
            assertEquals("pending",annotated.state)
            assertEquals(0L,annotated.base)
            assertEquals(a.lineage,annotated.lineage)
            val reopened=OfflineBooks(context)
            assertEquals(delta.toString(),reopened.journalOpen(owner,"emc",annotated.generation,course=courseA).getJSONObject("delta").toString())
            assertArrayEquals("%PDF A".toByteArray(),reopened.journalPart(owner,"emc",0,course=courseA))
            assertFalse(reopened.syncing(owner,"emc",course=courseA))
            assertEquals(listOf(annotated),reopened.pending(owner))
            assertTrue(runCatching{reopened.queue(owner,"emc",annotated.generation,1,course=courseA)}.isFailure)
            assertTrue(runCatching{reopened.useCloud(owner,"emc",annotated.generation,course=courseA)}.isFailure)
            assertTrue(runCatching{reopened.removeLocal(owner,"emc",annotated.generation,courseA)}.isFailure)
            val queuedB=reopened.queue(owner,"emc",b.generation,3,course=courseB)
            val leaseA=reopened.begin(annotated)!!
            assertTrue(reopened.syncing(owner,"emc",course=courseA))
            assertFalse(reopened.syncing(owner,"emc",course=courseB))
            val leaseB=reopened.begin(queuedB)!!
            assertArrayEquals("%PDF A with ink".toByteArray(),leaseA.input.use{it.readBytes()})
            assertArrayEquals("%PDF B".toByteArray(),leaseB.input.use{it.readBytes()})
            reopened.finish(annotated,89)
            reopened.finish(queuedB,5)
            assertEquals(89L,reopened.info(owner,"emc",course=courseA)!!.base)
            assertEquals(5L,reopened.info(owner,"emc",course=courseB)!!.base)
            assertEquals(7L,reopened.info(owner,"emc")!!.base)
            assertEquals("clean",reopened.info(owner,"emc",course=courseA)!!.state)
            assertTrue(reopened.pending(owner).isEmpty())
            reopened.journalClear(owner,"emc",courseA)
            assertTrue(runCatching{reopened.useCloud(owner,"emc",a.generation,course=courseA)}.isFailure)
            reopened.useCloud(owner,"emc",annotated.generation,courseA)
            assertNull(reopened.info(owner,"emc",course=courseA))
            assertNotNull(reopened.info(owner,"emc",course=courseB))
            assertNotNull(reopened.info(owner,"emc"))

            assertTrue(runCatching{reopened.store(owner,"emc",source,"cloud.pdf",1,"cache",annotated.generation,course=courseA)}.isFailure)

            shelf.setSession(nextOwner,"B".repeat(43))
            assertNull(shelf.info(nextOwner,"emc",course=courseA))
            assertTrue(runCatching{shelf.info(owner,"emc",course=courseA)}.isFailure)
            shelf.setSession("guest",null)
            assertNull(shelf.info("guest","emc",course=courseA))
            assertTrue(runCatching{shelf.journalPart(owner,"emc",0,course=courseA)}.isFailure)
            source.writeText("%PDF guest")
            val guest=shelf.store("guest","emc",source,"guest.pdf",0,"local",null,course=courseA)
            assertArrayEquals(source.readBytes(),shelf.part("guest","emc",guest.generation,0,course=courseA))
            shelf.setSession(owner,"A".repeat(43))
            assertNull(shelf.info(owner,"emc",course=courseA))
            assertNotNull(shelf.info(owner,"emc",course=courseB))
            assertTrue(runCatching{shelf.info("guest","emc",course=courseA)}.isFailure)
            assertEquals(legacy.generation,shelf.info(owner,"emc")!!.generation)
            shelf.journalClear(owner,"emc",course=courseA)
            assertFalse(shelf.journalPending(owner,"emc",course=courseA))
        } finally {
            shelf.setSession("guest",null)
            source.delete()
            File(root,owner).deleteRecursively()
            File(root,"_courses/$courseA").deleteRecursively()
            File(root,"_courses/$courseB").deleteRecursively()
        }
    }
    @Test fun hostedCourseProgressUsesIndependentRevisionsAndLegacyFile() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val shelf=OfflineBooks(context)
        val owner=System.currentTimeMillis().toString()
        val root=File(context.noBackupFilesDir,"book-shelf-v1")
        val suffix=java.util.UUID.randomUUID().toString().take(8)
        val courseA="state-a-$suffix"
        val courseB="state-b-$suffix"
        val empty=snapshot("{}")
        try {
            shelf.setSession(owner,"A".repeat(43))
            val legacy=shelf.stageProgress(owner,7,snapshot("""{"same":1}"""),empty)
            val first=shelf.stageProgress(owner,0,snapshot("""{"same":1}"""),empty,courseA)
            val second=shelf.stageProgress(owner,0,snapshot("""{"same":0}"""),empty,courseB)
            assertEquals(setOf(OfflineBooks.LEGACY_COURSE,courseA,courseB),shelf.pendingProgress(owner).map { it.course }.toSet())
            val originalFile=File(root,"$owner/progress.json")
            assertTrue(originalFile.isFile)
            assertFalse(JSONObject(originalFile.readText()).has("course"))
            assertTrue(File(root,"_courses/$courseA/$owner/progress.json").isFile)

            val a=shelf.beginProgress(owner,courseA)!!
            val b=shelf.beginProgress(owner,courseB)!!
            assertEquals(first.generation,a.generation)
            assertEquals(second.generation,b.generation)
            assertEquals("syncing",shelf.progressInfo(owner,courseA).getString("state"))
            assertEquals("syncing",shelf.progressInfo(owner,courseB).getString("state"))
            assertEquals("pending",shelf.progressInfo(owner).getString("state"))
            shelf.finishProgress(a,11,null)
            shelf.finishProgress(b,null,"auth")
            shelf.endProgress(owner,courseA)
            shelf.endProgress(owner,courseB)
            assertEquals(11L,shelf.progress(owner,courseA)!!.base)
            assertEquals("auth",shelf.progress(owner,courseB)!!.state)
            assertEquals(legacy.generation,shelf.progress(owner)!!.generation)
            assertEquals(7L,shelf.progress(owner)!!.base)
            assertTrue(ProgressMerge.equal(snapshot("""{"same":0}"""),shelf.progress(owner,courseB)!!.payload))

            shelf.setSession("guest",null)
            assertTrue(runCatching{shelf.progress(owner,courseB)}.isFailure)
            assertTrue(shelf.pendingProgress(owner).isEmpty())
            shelf.setSession(owner,"B".repeat(43))
            assertEquals("pending",shelf.progress(owner,courseB)!!.state)
            val reopened=OfflineBooks(context)
            assertEquals("clean",reopened.progress(owner,courseA)!!.state)
            reopened.acknowledgeProgress(owner,second.payload,3,course=courseB)
            assertEquals(3L,reopened.progress(owner,courseB)!!.base)
            assertEquals(11L,reopened.progress(owner,courseA)!!.base)
            assertEquals(7L,reopened.progress(owner)!!.base)
            assertEquals("/state",OfflineBooks.courseEndpoint("cpp","/state"))
            assertEquals("/courses/$courseA/state",OfflineBooks.courseEndpoint(courseA,"/state"))
            assertEquals("/courses/$courseB/books/emc?base=3",OfflineBooks.courseEndpoint(courseB,"/books/emc?base=3"))
            assertTrue(runCatching{shelf.stageProgress(owner,0,empty,course="../bad")}.isFailure)
        } finally {
            shelf.setSession("guest",null)
            File(root,owner).deleteRecursively()
            File(root,"_courses/$courseA").deleteRecursively()
            File(root,"_courses/$courseB").deleteRecursively()
        }
    }

}
