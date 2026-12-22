package co.societyofmind.learn

import android.content.Context
import android.os.Looper
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/**
 * A short-lived native write-ahead log. The compressed IndexedDB layer is the
 * primary document store; this log protects completed strokes from a WebView
 * restart / process death while their native -> IndexedDB handoff is pending.
 * Every entry contains only the changed strokes, never a document snapshot.
 *
 * Except construction/enqueue, all methods run on Tablet's serial I/O executor.
 * enqueue is deliberately cheap and takes ownership of immutable geometry.
 */
internal class NativeInkOutbox(context:Context,val owner:String,val course:String,
                               val book:String,val doc:String) {
    private val directory=directory(context,owner,course,book,doc)
    private val session=UUID.randomUUID().toString()
    private val waiting=ArrayDeque<JSONObject>()
    private val returned=HashMap<String,Long>()
    private var next=0L
    @Volatile private var queued=false

    companion object {
        private val identity=Regex("(guest|[0-9]{1,20})")
        private val scope=Regex("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
        private val hash=Regex("[0-9a-f]{64}")
        private val recordName=Regex("[0-9]{19}\\.gz")
        private const val RECORD_LIMIT=16*1024*1024
        private const val BATCH_LIMIT=256*1024
        private fun base(context:Context,owner:String,course:String,book:String):File {
            require(identity.matches(owner) && scope.matches(course) && scope.matches(book))
            return File(context.noBackupFilesDir,"native-ink-v2/$owner/$course/$book")
        }
        private fun directory(context:Context,owner:String,course:String,book:String,doc:String):File {
            require(hash.matches(doc))
            return File(base(context,owner,course,book),doc)
        }
        /** Call off the main/UI thread. Include interrupted AtomicFile writes. */
        fun hasPending(context:Context,owner:String,course:String,book:String):Boolean =
            base(context,owner,course,book).listFiles()?.any { d ->
                d.isDirectory && hash.matches(d.name) && d.listFiles()?.any { f ->
                    recordName.matches(f.name) || recordName.matches(f.name.removeSuffix(".bak"))
                }==true
            }==true
    }

    fun enqueue(delta:JSONObject) {
        synchronized(waiting) { waiting.addLast(delta); queued=true }
    }

    fun hasQueued():Boolean=queued

    private fun workerOnly() {
        check(Looper.myLooper()!=Looper.getMainLooper()) { "Ink durability must not run on the drawing thread" }
    }

    private fun files():List<File> = directory.listFiles().orEmpty()
        .map{if(it.name.endsWith(".bak"))File(directory,it.name.removeSuffix(".bak")) else it}
        .filter{recordName.matches(it.name)}.distinct().sortedBy{it.name}

    fun persist() {
        workerOnly()
        while(true) {
            val delta=synchronized(waiting){waiting.firstOrNull()} ?: break
            if(next==0L)next=(files().lastOrNull()?.nameWithoutExtension?.toLongOrNull() ?: 0L)+1
            check(directory.isDirectory || directory.mkdirs()){"Cannot create ink journal"}
            val name=next.toString().padStart(19,'0')+".gz"
            val atomic=AtomicFile(File(directory,name))
            val raw=JSONObject().put("session",session).put("delta",delta).toString().toByteArray(Charsets.UTF_8)
            require(raw.size<=RECORD_LIMIT){"Annotation edit exceeds the local journal limit"}
            val buf=ByteArrayOutputStream()
            GZIPOutputStream(buf).use{it.write(raw)}
            val out=atomic.startWrite()
            try{buf.writeTo(out);atomic.finishWrite(out)}
            catch(e:Exception){atomic.failWrite(out);throw e}
            next++
            synchronized(waiting) {
                check(waiting.firstOrNull()===delta)
                waiting.removeFirst()
                queued=waiting.isNotEmpty()
            }
        }
    }

    private fun read(file:File):Pair<JSONObject,Int> {
        val out=ByteArrayOutputStream()
        GZIPInputStream(AtomicFile(file).openRead()).use { input ->
            val buffer=ByteArray(16384)
            while(true) {
                val n=input.read(buffer)
                if(n<0)break
                require(out.size()+n<=RECORD_LIMIT){"Annotation journal record exceeds its limit"}
                out.write(buffer,0,n)
            }
        }
        return JSONObject(out.toString(Charsets.UTF_8.name())) to out.size()
    }

    /** Acknowledgements address exact immutable record IDs. Replay is safe. */
    fun batch():JSONArray {
        workerOnly()
        persist()
        val entries=JSONArray()
        var bytes=0
        for(file in files()) {
            val (record,size)=read(file)
            if(entries.length()>0 && (bytes+size>BATCH_LIMIT || entries.length()>=64))break
            val delta=record.getJSONObject("delta")
            val revision=if(record.getString("session")==session)delta.getLong("version") else 0L
            returned[file.name]=revision
            entries.put(JSONObject().put("token",file.name).put("delta",delta))
            bytes+=size
        }
        return entries
    }

    fun acknowledge(tokens:JSONArray):Long {
        workerOnly()
        var revision=0L
        for(i in 0 until tokens.length()) {
            val token=tokens.getString(i)
            require(recordName.matches(token) && token in returned){"Unknown ink acknowledgement"}
            revision=maxOf(revision,returned.getValue(token))
            val file=AtomicFile(File(directory,token))
            file.delete()
            check(!file.baseFile.exists() && !File(directory,"$token.bak").exists()){"Could not retire durable ink handoff"}
            returned.remove(token)
        }
        return revision
    }
}
