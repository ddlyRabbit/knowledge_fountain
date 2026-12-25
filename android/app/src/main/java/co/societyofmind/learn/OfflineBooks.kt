package co.societyofmind.learn

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import androidx.work.*
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Account-scoped, app-private PDF files and a durable upload queue. Metadata is committed
 * after the new PDF has been flushed. The old generation survives a failed local write.
 */
internal class OfflineBooks(context: Context) {
    private val app = context.applicationContext
    private val root = File(app.noBackupFilesDir, "book-shelf-v1").apply { mkdirs() }
    private val prefs = app.getSharedPreferences("book-sync-session", Context.MODE_PRIVATE)

    data class Session(val owner: String, val token: String?)
    data class Entry(val owner: String, val book: String, val generation: String, val lineage: String,
                     val name: String, val size: Long, val base: Long, val state: String,
                     val course: String = LEGACY_COURSE) {
        fun json() = JSONObject().put("owner",owner).put("book",book).put("generation",generation)
            .put("lineage",lineage).put("name",name).put("size",size).put("base",base).put("state",state)
            .apply { if (course != LEGACY_COURSE) put("course",course) }
    }
    data class Lease(val entry: Entry, val input: FileInputStream)

    companion object {
        private val lock = Any()
        private val active = mutableSetOf<String>()
        private val activeProgress = mutableSetOf<String>()
        private val ids = setOf("emc","tour","ccia","pr","labbe","lav","mr")
        const val LEGACY_COURSE = "cpp"
        private val localId = Regex("[a-z][a-z0-9-]{0,39}")
        const val MAX_CLOUD = 100L * 1024 * 1024
        const val MAX_LOCAL = 512L * 1024 * 1024
        const val CHUNK = 384 * 1024
        const val BINARY_CHUNK = 768 * 1024
        private const val KEY_ALIAS = "society-of-mind-preview-sync-v1"
        private const val WORK = "society-of-mind-book-sync"
        private fun ownerOK(owner: String) = owner == "guest" || owner.matches(Regex("[0-9]{1,20}"))
        private fun randomId() = UUID.randomUUID().toString()
        private fun bookLeaseKey(owner: String, book: String, course: String) = "$owner/$course/$book"
        private fun progressLeaseKey(owner: String, course: String) = "$owner/$course"

        /** Keep the released C++ protocol available during mixed-version rollout. */
        internal fun courseEndpoint(course: String, path: String): String {
            require(localId.matches(course) && path.startsWith("/"))
            return if (course == LEGACY_COURSE) path else "/courses/$course$path"
        }
    }

    private fun aesKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEY_ALIAS,null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    fun setSession(owner: String, token: String?) = synchronized(lock) {
        require(ownerOK(owner))
        if (owner == "guest") {
            require(token == null)
            check(prefs.edit().clear().commit()) { "Could not clear the sync session" }
        } else {
            require(token?.matches(Regex("[A-Za-z0-9_-]{32,128}")) == true)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE,aesKey())
            val data = cipher.doFinal(token!!.toByteArray(Charsets.UTF_8))
            check(prefs.edit().putString("owner",owner)
                .putString("iv",Base64.encodeToString(cipher.iv,Base64.NO_WRAP))
                .putString("token",Base64.encodeToString(data,Base64.NO_WRAP)).commit())
            // Reauthentication re-enables only this account's queued changes.
            for (course in localCourses(owner)) {
                for (id in localBooks(owner,course)) {
                    runCatching { infoInternal(owner,id,course) }.getOrNull()
                        ?.takeIf { it.state == "auth" }?.let { writeMeta(it.copy(state="pending")) }
                }
                runCatching { progressInternal(owner,course) }.getOrNull()
                    ?.takeIf { it.state == "auth" }?.let { writeProgress(it.copy(state="pending")) }
            }
        }
    }

    fun session(): Session = synchronized(lock) {
        val owner = prefs.getString("owner","guest") ?: "guest"
        if (!ownerOK(owner) || owner=="guest") return@synchronized Session("guest",null)
        val token = runCatching {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            val iv = Base64.decode(prefs.getString("iv",null),Base64.NO_WRAP)
            cipher.init(Cipher.DECRYPT_MODE,aesKey(),GCMParameterSpec(128,iv))
            String(cipher.doFinal(Base64.decode(prefs.getString("token",null),Base64.NO_WRAP)),Charsets.UTF_8)
        }.getOrNull()
        Session(owner,token)
    }
    fun inkOwner():String = synchronized(lock) { prefs.getString("owner","guest") ?: "guest" }
    private fun activeOwner(owner: String) {
        // The identity is stored separately from its encrypted network token. Reading
        // local bytes never uses that token; avoid a Keystore decrypt per chunk.
        require(ownerOK(owner) && prefs.getString("owner","guest")==owner) { "The book belongs to a different account" }
    }
    private fun validateScope(owner: String, book: String, course: String) {
        require(ownerOK(owner) && (if (course == LEGACY_COURSE) book in ids else
            localId.matches(course) && localId.matches(book))) { "Invalid course or book ID" }
    }
    private val scopedCourses get() = File(root,"_courses")
    private fun ownerFolder(owner: String, course: String): File {
        require(ownerOK(owner) && localId.matches(course))
        val courseRoot = if (course == LEGACY_COURSE) root else File(scopedCourses,course)
        return File(courseRoot,owner)
    }
    private fun localCourses(owner: String): List<String> {
        require(ownerOK(owner))
        val scoped = scopedCourses.listFiles()?.filter {
            it.isDirectory && it.name != LEGACY_COURSE && localId.matches(it.name) && File(it,owner).isDirectory
        }?.map { it.name }?.sorted().orEmpty()
        return listOf(LEGACY_COURSE) + scoped
    }
    private fun localBooks(owner: String, course: String): List<String> =
        if (course == LEGACY_COURSE) ids.toList() else ownerFolder(owner,course).listFiles()
            ?.filter { it.isDirectory && localId.matches(it.name) }?.map { it.name }?.sorted().orEmpty()

    private fun folder(owner: String, book: String, course: String): File {
        validateScope(owner,book,course)
        return File(ownerFolder(owner,course),book).apply { mkdirs() }
    }
    private fun metadata(owner: String,book: String,course: String) = AtomicFile(File(folder(owner,book,course),"entry.json"))
    private fun pdf(entry: Entry) = File(folder(entry.owner,entry.book,entry.course),entry.generation+".pdf")
    private fun infoInternal(owner: String,book: String,course: String = LEGACY_COURSE): Entry? {
        val m=metadata(owner,book,course)
        if (!m.baseFile.exists()) return null
        val j=JSONObject(String(m.readFully(),Charsets.UTF_8))
        val e=Entry(owner,book,j.getString("generation"),j.getString("lineage"),j.getString("name"),
            j.getLong("size"),j.getLong("base"),j.getString("state"),course)
        if (course != LEGACY_COURSE) {
            require(j.getString("course")==course && j.getString("book")==book &&
                j.getString("owner")==owner) { "Book metadata belongs to a different shelf" }
            require(e.base>=0L && e.state in setOf("local","pending","clean","conflict","auth")) {
                "Invalid PDF synchronization metadata"
            }
        }
        require(e.generation.matches(Regex("[0-9a-f-]{36}")) && e.lineage.matches(Regex("[0-9a-f-]{36}")))
        check(pdf(e).isFile && pdf(e).length()==e.size) { "Book file is missing or incomplete" }
        return e
    }
    fun info(owner: String,book: String,course: String = LEGACY_COURSE): Entry? = synchronized(lock) { activeOwner(owner); infoInternal(owner,book,course) }
    fun syncing(owner:String,book:String,course:String=LEGACY_COURSE):Boolean = synchronized(lock) {
        activeOwner(owner); validateScope(owner,book,course)
        bookLeaseKey(owner,book,course) in active
    }
    private fun writeMeta(entry: Entry) {
        val m=metadata(entry.owner,entry.book,entry.course)
        val out=m.startWrite()
        try { out.write(entry.json().toString().toByteArray(Charsets.UTF_8)); m.finishWrite(out) }
        catch(e: Exception) { m.failWrite(out); throw e }
    }
    private fun journalFile(owner:String,book:String,course:String)=AtomicFile(File(folder(owner,book,course),"ink-journal.json"))
    private fun journalBase(owner:String,book:String,course:String)=File(folder(owner,book,course),"ink-original.base")
    private fun journalInternal(owner:String,book:String,course:String):JSONObject? {
        val f=journalFile(owner,book,course)
        return if(f.baseFile.exists()) JSONObject(String(f.readFully(),Charsets.UTF_8)).also { j ->
            if (course != LEGACY_COURSE) require(j.getString("course")==course &&
                j.getString("book")==book && j.getString("owner")==owner) { "Ink journal belongs to a different shelf" }
        } else null
    }
    private fun writeJournal(owner:String,book:String,course:String,j:JSONObject){
        val f=journalFile(owner,book,course); val out=f.startWrite()
        try{out.write(j.toString().toByteArray(Charsets.UTF_8));f.finishWrite(out)}
        catch(e:Exception){f.failWrite(out);throw e}
    }
    fun journalOpen(owner:String,book:String,generation:String,course:String=LEGACY_COURSE):JSONObject=synchronized(lock){
        activeOwner(owner)
        val e=infoInternal(owner,book,course)?:error("Book not stored")
        require(e.generation==generation)
        val existing=journalInternal(owner,book,course)
        if(existing!=null){
            check(existing.getString("lineage")==e.lineage && journalBase(owner,book,course).isFile){"Pending ink belongs to another PDF revision; your edits are retained."}
            return@synchronized existing
        }
        val base=journalBase(owner,book,course)
        base.delete()
        try{android.system.Os.link(pdf(e).absolutePath,base.absolutePath)}
        catch(err:Exception){FileOutputStream(base).use{out->pdf(e).inputStream().use{it.copyTo(out)};out.fd.sync()}}
        val j=JSONObject().put("lineage",e.lineage).put("size",base.length()).put("delta",JSONObject.NULL)
            .apply { if (course != LEGACY_COURSE) put("course",course).put("book",book).put("owner",owner).put("baseGeneration",e.generation) }
        writeJournal(owner,book,course,j)
        j
    }
    fun journalStage(owner:String,book:String,delta:JSONObject,course:String=LEGACY_COURSE)=synchronized(lock){
        // Completion is bound to the reader's original verified account, never
        // the currently signed-in account's file. Refuse changes after sign-out.
        activeOwner(owner)
        val j=journalInternal(owner,book,course)?:error("Ink journal missing")
        check(infoInternal(owner,book,course)?.lineage==j.getString("lineage"))
        require(delta.toString().length<16*1024*1024){"Ink journal is too large"}
        writeJournal(owner,book,course,j.put("delta",delta))
    }
    fun journalPart(owner:String,book:String,offset:Long,course:String=LEGACY_COURSE):ByteArray=synchronized(lock){
        activeOwner(owner);check(journalInternal(owner,book,course)!=null)
        val f=journalBase(owner,book,course);require(offset>=0 && offset<f.length())
        RandomAccessFile(f,"r").use{r->ByteArray(minOf(CHUNK.toLong(),f.length()-offset).toInt()).also{r.seek(offset);r.readFully(it)}}
    }
    fun journalClear(owner:String,book:String,course:String=LEGACY_COURSE)=synchronized(lock){
        activeOwner(owner)
        journalFile(owner,book,course).delete()
        journalBase(owner,book,course).delete()
    }
    fun journalPending(owner:String,book:String,course:String=LEGACY_COURSE):Boolean=synchronized(lock){
        activeOwner(owner); journalInternal(owner,book,course)!=null
    }
    private fun cleanUp(entry: Entry) {
        folder(entry.owner,entry.book,entry.course).listFiles()?.filter { it.name.endsWith(".pdf") && it.name!=entry.generation+".pdf" }
            ?.forEach { it.delete() }
    }
    fun store(owner: String,book: String,source: File,name: String,base: Long,mode: String,expected: String?,moveSource:Boolean=false,course:String=LEGACY_COURSE): Entry = synchronized(lock) {
        activeOwner(owner); require(base>=0 && source.isFile && source.length() in 1..MAX_LOCAL)
        val old=infoInternal(owner,book,course)
        require(old?.generation==expected) { "This book changed on the tablet. Reopen before saving; your existing copy is safe." }
        require(mode in setOf("cache","local","annotate","replaceCloud"))
        if(course != LEGACY_COURSE && (mode=="cache" || mode=="replaceCloud")) require(owner!="guest")
        if(mode!="annotate")check(journalInternal(owner,book,course)==null){"Open and finish pending ink before replacing this PDF."}
        if (mode=="cache" && old!=null && old.state!="clean") error("Local PDF has unsynced changes")
        if (mode=="local" && old!=null && old.state in setOf("pending","auth","conflict"))
            error("Resolve the unsynced PDF before replacing it.")
        if (mode=="replaceCloud") check(bookLeaseKey(owner,book,course) !in active) { "Book is syncing; try again in a moment" }
        val newBase=if (mode=="annotate") old?.base ?: base else base
        val state=when {
            mode=="cache" || mode=="replaceCloud" -> "clean"
            owner=="guest" || source.length()>MAX_CLOUD || mode=="local" -> "local"
            old?.state=="conflict" -> "conflict"
            else -> "pending"
        }
        val entry=Entry(owner,book,randomId(),if(mode=="annotate") old?.lineage ?: randomId() else randomId(),
            name.take(200),source.length(),newBase,state,course)
        val dest=pdf(entry)
        try {
            // Flush staged bytes before moving them in place. Cache and no-backup
            // directories usually share a filesystem; fall back to a flushed copy.
            val moved=if(moveSource) {
                RandomAccessFile(source,"rw").use { it.fd.sync() }
                source.renameTo(dest)
            } else false
            if(!moved) FileOutputStream(dest).use { out -> source.inputStream().use { it.copyTo(out) }; out.fd.sync() }
            check(dest.length()==entry.size)
            writeMeta(entry)
        } catch (e:Exception) { dest.delete(); throw e }
        cleanUp(entry)
        entry
    }

    /** Rebase only after explicit selection of the current server revision by the owner. */
    fun queue(owner: String,book: String,expected: String,base: Long,course:String=LEGACY_COURSE): Entry = synchronized(lock) {
        activeOwner(owner); require(owner!="guest" && base>=0)
        val old=infoInternal(owner,book,course) ?: error("Book not stored")
        require(old.generation==expected && old.size<=MAX_CLOUD)
        check(journalInternal(owner,book,course)==null){"Open and finish pending ink first."}
        check(bookLeaseKey(owner,book,course) !in active) { "Book is syncing; try again in a moment" }
        val next=old.copy(base=base,state="pending",lineage=randomId())
        writeMeta(next); next
    }
    fun useCloud(owner: String,book: String,expected: String,course:String=LEGACY_COURSE): Unit = synchronized(lock) {
        activeOwner(owner)
        val old=infoInternal(owner,book,course) ?: return@synchronized
        require(old.generation==expected)
        check(journalInternal(owner,book,course)==null){"Open and finish pending ink first."}
        check(bookLeaseKey(owner,book,course) !in active) { "Book is syncing; try again in a moment" }
        metadata(owner,book,course).delete()
        folder(owner,book,course).listFiles()?.filter { it.name.endsWith(".pdf") }?.forEach{it.delete()}
    }
    fun removeLocal(owner:String,book:String,expected:String,course:String):Unit = synchronized(lock) {
        activeOwner(owner)
        require(course!=LEGACY_COURSE)
        val old=infoInternal(owner,book,course) ?: return@synchronized
        require(old.generation==expected) { "Book changed. Reopen it." }
        check(old.state=="local")
        check(journalInternal(owner,book,course)==null) { "Open and finish pending ink first." }
        val meta=metadata(owner,book,course)
        meta.delete()
        check(!meta.baseFile.exists()) { "Could not remove PDF metadata" }
        folder(owner,book,course).listFiles()?.filter { it.name.endsWith(".pdf") }?.forEach { it.delete() }
    }
    fun input(owner: String,book: String,generation: String,course:String=LEGACY_COURSE): File = synchronized(lock) {
        val e=info(owner,book,course) ?: error("Book not stored")
        require(e.generation==generation) { "Book changed. Reopen it." }
        pdf(e)
    }
    fun part(owner: String,book: String,generation: String,offset: Long,chunk:Int=CHUNK,course:String=LEGACY_COURSE): ByteArray = synchronized(lock) {
        val f=input(owner,book,generation,course)
        require(offset>=0 && offset<f.length() && chunk in 1..BINARY_CHUNK)
        val n=minOf(chunk.toLong(),f.length()-offset).toInt()
        RandomAccessFile(f,"r").use { r -> ByteArray(n).also { r.seek(offset);r.readFully(it) } }
    }
    fun pending(owner: String): List<Entry> = synchronized(lock) {
        if (session().owner!=owner) return@synchronized emptyList()
        localCourses(owner).flatMap { course ->
            localBooks(owner,course).mapNotNull { runCatching { infoInternal(owner,it,course) }.getOrNull() }
                .filter { it.state=="pending" }
        }
    }
    fun begin(e: Entry): Lease? = synchronized(lock) {
        if (session().owner!=e.owner) return@synchronized null
        val now=infoInternal(e.owner,e.book,e.course) ?: return@synchronized null
        val key=bookLeaseKey(e.owner,e.book,e.course)
        if (now!=e || !active.add(key)) return@synchronized null
        try { Lease(e,FileInputStream(pdf(e))) }
        catch(err:Exception) { active.remove(key); throw err }
    }
    fun finish(e: Entry,remoteRevision: Long?=null,errorState: String?=null) = synchronized(lock) {
        try {
            val current=infoInternal(e.owner,e.book,e.course) ?: return@synchronized
            // A newer local save derived from this same PDF contains the previous ink, too.
            if (current.lineage!=e.lineage || current.base!=e.base) return@synchronized
            if (remoteRevision!=null) {
                writeMeta(current.copy(base=remoteRevision,
                    state=if(current.generation==e.generation) "clean" else "pending"))
            } else if(errorState!=null && current.state=="pending") {
                writeMeta(current.copy(state=errorState))
            }
        } finally { active.remove(bookLeaseKey(e.owner,e.book,e.course)) }
    }

    data class Progress(val owner:String,val generation:String,val base:Long,val payload:JSONObject,val state:String,
                        val basePayload:JSONObject?=null,val uiBase:Long=base,val uiPayload:JSONObject=payload,
                        val lastSync:Long=0,val course:String=LEGACY_COURSE) {
        fun json()=JSONObject().put("generation",generation).put("base",base).put("payload",payload).put("state",state)
            .put("basePayload",basePayload).put("uiBase",uiBase).put("uiPayload",uiPayload).put("lastSync",lastSync)
            .apply { if(course!=LEGACY_COURSE) put("course",course).put("owner",owner) }
    }
    private fun progressFile(owner:String,course:String,create:Boolean):AtomicFile {
        require(ownerOK(owner) && owner!="guest")
        val dir=ownerFolder(owner,course)
        if(create) dir.mkdirs()
        return AtomicFile(File(dir,"progress.json"))
    }
    private fun progressInternal(owner:String,course:String):Progress? {
        if(owner=="guest")return null
        val f=progressFile(owner,course,false)
        if(!f.baseFile.exists() && !File(f.baseFile.path+".bak").exists())return null
        val j=JSONObject(String(f.readFully(),Charsets.UTF_8))
        if(course!=LEGACY_COURSE) require(j.getString("course")==course && j.getString("owner")==owner)
        val payload=j.getJSONObject("payload")
        return Progress(owner,j.getString("generation"),j.getLong("base"),payload,j.getString("state"),
            j.optJSONObject("basePayload"),j.optLong("uiBase",j.getLong("base")),j.optJSONObject("uiPayload")?:payload,j.optLong("lastSync",0),course)
    }
    fun progress(owner:String,course:String=LEGACY_COURSE):Progress?=synchronized(lock){activeOwner(owner);progressInternal(owner,course)}
    fun pendingProgress(owner:String):List<Progress> = synchronized(lock) {
        if(session().owner!=owner)return@synchronized emptyList()
        localCourses(owner).mapNotNull { runCatching { progressInternal(owner,it) }.getOrNull() }.filter { it.state=="pending" }
    }
    fun progressInfo(owner:String,course:String=LEGACY_COURSE):JSONObject=synchronized(lock){
        activeOwner(owner)
        val p=progressInternal(owner,course)
        JSONObject().put("state",if(progressLeaseKey(owner,course) in activeProgress)"syncing" else p?.state?:"none")
            .put("base",p?.base?:0).put("lastSync",p?.lastSync?:0)
    }
    private fun writeProgress(p:Progress){
        val f=progressFile(p.owner,p.course,true);val out=f.startWrite()
        try{out.write(p.json().toString().toByteArray(Charsets.UTF_8));f.finishWrite(out)}
        catch(e:Exception){f.failWrite(out);throw e}
    }
    fun stageProgress(owner:String,base:Long,payload:JSONObject,basePayload:JSONObject?=null,course:String=LEGACY_COURSE):Progress=synchronized(lock){
        activeOwner(owner);require(owner!="guest" && base>=0 && payload.toString().length<256*1024)
        require(basePayload==null || basePayload.toString().length<256*1024)
        val old=progressInternal(owner,course)
        // The WebView may retain an older baseline while background writes commit.
        // Apply only the new UI delta to the durable snapshot, preserving remote edits.
        val matching=old!=null && old.uiBase==base
        val stale=old!=null && base<old.base
        val next=when{
            stale && old?.state=="conflict" && basePayload!=null -> ProgressMerge.merge(basePayload,payload,old!!.payload)
            stale && old?.state=="conflict" -> old!!.payload
            matching -> ProgressMerge.merge(old!!.uiPayload,payload,old.payload)
            stale && basePayload!=null -> ProgressMerge.merge(basePayload,payload,old!!.payload)
            stale -> old!!.payload // keep both durable snapshot and new UI snapshot for foreground
            else -> payload
        }
        val revision=maxOf(base,old?.base?:0)
        val baseline=if(old!=null && revision==old.base)old.basePayload?:if(base==revision)basePayload else null else basePayload
        val state=when{
            stale && basePayload==null && (!matching || old?.state=="conflict") -> "conflict"
            baseline!=null && ProgressMerge.equal(next,baseline) -> "clean"
            else -> "pending"
        }
        if(old!=null && old.base==revision && old.state==state && ProgressMerge.equal(old.payload,next) &&
            old.uiBase==base && ProgressMerge.equal(old.uiPayload,payload) && ProgressMerge.equal(old.basePayload,baseline))return@synchronized old
        val p=Progress(owner,randomId(),revision,next,state,baseline,base,payload,old?.lastSync?:0,course)
        writeProgress(p);p
    }
    fun beginProgress(owner:String,course:String=LEGACY_COURSE):Progress?=synchronized(lock){
        if(session().owner!=owner)return@synchronized null
        val p=progressInternal(owner,course)?.takeIf{it.state=="pending"}?:return@synchronized null
        if(!activeProgress.add(progressLeaseKey(owner,course)))return@synchronized null
        p
    }
    fun endProgress(owner:String,course:String=LEGACY_COURSE)=synchronized(lock){activeProgress.remove(progressLeaseKey(owner,course))}
    fun finishProgress(p:Progress,revision:Long?,status:String?,committed:JSONObject=p.payload)=synchronized(lock){
        val current=progressInternal(p.owner,p.course)?:return@synchronized
        if(current.base!=p.base)return@synchronized
        if(revision!=null && revision>=current.base){
            val next=if(current.generation==p.generation)committed else ProgressMerge.merge(p.payload,current.payload,committed)
            writeProgress(current.copy(base=revision,basePayload=committed,payload=next,
                state=if(ProgressMerge.equal(next,committed))"clean" else "pending",lastSync=System.currentTimeMillis()))
        }else if(status!=null && current.generation==p.generation)writeProgress(current.copy(state=status))
    }
    fun acknowledgeProgress(owner:String,payload:JSONObject,revision:Long,submitted:JSONObject=payload,course:String=LEGACY_COURSE)=synchronized(lock){
        activeOwner(owner);require(owner!="guest" && revision>=0)
        val current=progressInternal(owner,course)
        if(current==null){
            writeProgress(Progress(owner,randomId(),revision,payload,"clean",payload,revision,payload,System.currentTimeMillis(),course))
            return@synchronized
        }
        if(revision<current.base)return@synchronized
        val next=if(ProgressMerge.equal(submitted,current.uiPayload) || ProgressMerge.equal(payload,current.payload))payload
            else ProgressMerge.merge(submitted,current.uiPayload,payload)
        writeProgress(current.copy(base=revision,basePayload=payload,payload=next,
            state=if(ProgressMerge.equal(next,payload))"clean" else "pending",
            uiBase=if(ProgressMerge.equal(next,payload))revision else current.uiBase,
            uiPayload=if(ProgressMerge.equal(next,payload))payload else current.uiPayload,lastSync=System.currentTimeMillis()))
    }

    fun schedule() {
        if (CourseCatalogFixture.suppressSync(app) || ReleaseCompatibility.required(app) || session().token==null) return
        val request=OneTimeWorkRequestBuilder<BookSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
        WorkManager.getInstance(app).enqueueUniqueWork(WORK,ExistingWorkPolicy.APPEND_OR_REPLACE,request)
    }
}

/** Background upload without a WebView, using the current account's encrypted session. */
class BookSyncWorker(context: Context, params: WorkerParameters): Worker(context,params) {
    private val shelf=OfflineBooks(applicationContext)
    private val api="https://api.societyofmind.co"
    private fun connection(path:String, token:String, method:String):HttpURLConnection =
        (URL(api+path).openConnection() as HttpURLConnection).apply {
            requestMethod=method; instanceFollowRedirects=false;connectTimeout=15000;readTimeout=120000
            setRequestProperty("Authorization","Bearer $token")
        }
    override fun doWork(): Result {
        if (CourseCatalogFixture.suppressSync(applicationContext) || ReleaseCompatibility.required(applicationContext)) return Result.success()
        val session=shelf.session()
        val token=session.token ?: return Result.success()
        if (shelf.pending(session.owner).isEmpty() && shelf.pendingProgress(session.owner).isEmpty()) return Result.success()
        // Ensure the credential belongs to the owner recorded in the queue.
        if (ReleaseCompatibility.required(applicationContext)) return Result.success()
        val me=connection("/me",token,"GET")
        try {
            val response=me.responseCode
            if(ReleaseCompatibility.required(applicationContext))return Result.success()
            when(response) {
                401,403 -> {
                    shelf.pending(session.owner).forEach { shelf.finish(it,errorState="auth") }
                    shelf.pendingProgress(session.owner).forEach { shelf.finishProgress(it,null,"auth") }
                    return Result.success()
                }
                200 -> {
                    val uid=JSONObject(me.inputStream.bufferedReader().use{it.readText()}).getJSONObject("user").getLong("id").toString()
                    if(uid!=session.owner) return Result.success()
                }
                else -> return Result.retry()
            }
        } catch(e:Exception){return if(ReleaseCompatibility.required(applicationContext))Result.success() else Result.retry()} finally{me.disconnect()}
        var retry=false
        for (entry in shelf.pending(session.owner)) {
            if(isStopped || shelf.session()!=session || ReleaseCompatibility.required(applicationContext)) break
            val lease=shelf.begin(entry) ?: continue
            if(ReleaseCompatibility.required(applicationContext)){runCatching{lease.input.close()};shelf.finish(entry);break}
            var revision:Long?=null
            var errorState:String?=null
            val conn=connection(OfflineBooks.courseEndpoint(entry.course,"/books/${entry.book}?base=${entry.base}"),token,"PUT")
            try {
                conn.doOutput=true;conn.setFixedLengthStreamingMode(entry.size)
                conn.setRequestProperty("Content-Type","application/pdf")
                conn.setRequestProperty("X-Book-Name",URLEncoder.encode(entry.name,"UTF-8"))
                lease.input.use{input->conn.outputStream.use{out->input.copyTo(out)}}
                when(val code=conn.responseCode){
                    in 200..299 -> revision=JSONObject(conn.inputStream.bufferedReader().use{it.readText()}).getLong("updated")
                    409 -> errorState="conflict"
                    401,403 -> errorState="auth"
                    413,507 -> errorState="local"
                    else -> if(code>=500 || code==429 || code==408) retry=true else errorState="conflict"
                }
            } catch(e:Exception){retry=true}
            finally{
                runCatching{lease.input.close()}
                conn.disconnect()
                shelf.finish(entry,revision,errorState)
            }
        }
        for (pending in shelf.pendingProgress(session.owner)) {
            if(isStopped || shelf.session()!=session || ReleaseCompatibility.required(applicationContext))break
            val p=shelf.beginProgress(session.owner,pending.course)?:continue
            val path=OfflineBooks.courseEndpoint(p.course,"/state")
            try{
                // A CAS retry always recomputes the edit from the original baseline.
                // A legacy queue lacking that snapshot can submit only its exact revision.
                var completed=false
                for(attempt in 0 until 3){
                    if(isStopped || shelf.session()!=session || ReleaseCompatibility.required(applicationContext))break
                    val get=connection(path,token,"GET")
                    val head:JSONObject
                    try{
                        val response=get.responseCode
                        if(ReleaseCompatibility.required(applicationContext))break
                        when(response){
                            200 -> head=JSONObject(get.inputStream.bufferedReader().use{it.readText()})
                            401,403 -> {shelf.finishProgress(p,null,"auth");completed=true;break}
                            404 -> if(p.course!=OfflineBooks.LEGACY_COURSE) {
                                shelf.finishProgress(p,null,"foreground");completed=true;break
                            } else { retry=true;break }
                            else -> {retry=true;break}
                        }
                    }finally{get.disconnect()}
                    if(!head.optBoolean("conditional",false)){shelf.finishProgress(p,null,"foreground");completed=true;break}
                    val revision=head.getLong("updated")
                    val remote=head.optJSONObject("data")?:JSONObject()
                    if(revision!=p.base && p.basePayload==null){shelf.finishProgress(p,null,"conflict");completed=true;break}
                    val merged=if(revision==p.base)p.payload else ProgressMerge.merge(p.basePayload!!,p.payload,remote)
                    if(ProgressMerge.equal(merged,remote)){
                        shelf.finishProgress(p,revision,null,merged);completed=true;break
                    }
                    if(isStopped || shelf.session()!=session || ReleaseCompatibility.required(applicationContext))break
                    val conn=connection("$path?base=$revision",token,"PUT")
                    try{
                        val bytes=JSONObject().put("data",merged).toString().toByteArray(Charsets.UTF_8)
                        conn.doOutput=true;conn.setFixedLengthStreamingMode(bytes.size)
                        conn.setRequestProperty("Content-Type","application/json")
                        conn.outputStream.use{it.write(bytes)}
                        when(val code=conn.responseCode){
                            in 200..299 -> {
                                shelf.finishProgress(p,JSONObject(conn.inputStream.bufferedReader().use{it.readText()}).getLong("updated"),null,merged)
                                completed=true;break
                            }
                            409 -> continue
                            401,403 -> {shelf.finishProgress(p,null,"auth");completed=true;break}
                            else -> {
                                if(code>=500||code==429||code==408)retry=true
                                else {shelf.finishProgress(p,null,"foreground");completed=true}
                                break
                            }
                        }
                    }finally{conn.disconnect()}
                }
                if(!completed && !isStopped && shelf.session()==session && !ReleaseCompatibility.required(applicationContext))retry=true
            }catch(e:Exception){retry=true}finally{shelf.endProgress(p.owner,p.course)}
        }
        return if(retry && !ReleaseCompatibility.required(applicationContext)) Result.retry() else Result.success()
    }
}
