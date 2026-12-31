package co.societyofmind.learn

import android.content.ContentValues
import android.content.Intent
import android.app.Activity
import androidx.activity.result.ActivityResult
import com.getcapacitor.annotation.ActivityCallback
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.util.Base64
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebMessageCompat
import java.nio.ByteBuffer
import org.json.JSONObject
import com.getcapacitor.JSObject
import java.io.File
import kotlin.math.roundToInt
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "Tablet")
class Tablet : Plugin() {
    @PluginMethod
    fun releaseUpdate(call:PluginCall) {
        try {
            when(call.getString("action")){
                "configure" -> LearnUpdate.configure(context,call.data)
                "check" -> LearnUpdate.checkNow(context,false)
                "download" -> LearnUpdate.checkNow(context,true)
                "install" -> {
                    val intent=LearnUpdate.installer(context)
                    activity.runOnUiThread {
                        try { activity.startActivity(intent);call.resolve() }
                        catch(e:Exception){call.reject("Unable to open Android installer.",e)}
                    }
                    return
                }
            }
            call.resolve(LearnUpdate.state(context))
        } catch(e:Exception){call.reject("Unable to prepare update.",e)}
    }

    @PluginMethod
    fun setBarSurfaces(call: PluginCall) {
        val top = call.getInt("top") ?: return call.reject("Missing top color")
        val bottom = call.getInt("bottom") ?: return call.reject("Missing bottom color")
        activity.runOnUiThread {
            (activity as MainActivity).setBarSurfaces(top, bottom)
            call.resolve()
        }
    }

    /** Returns public HTML as data only. The bundled UI owns inert sanitization and display. */
    @PluginMethod
    fun fetchReadLesson(call: PluginCall) {
        val accepted = ReadLessonClient.fetch(call.data.opt("slug") as? String,call.data.opt("coursePath") as? String) { html ->
            if (html == null) call.reject(
                "Could not load this reading. Connect to the internet and try again.",
                "READ_LESSON_UNAVAILABLE"
            )
            else call.resolve(JSObject().put("html", html))
        }
        if (!accepted) call.reject("That reading is not available.", "READ_LESSON_INVALID")
    }

    private data class CatalogTransfer(val bytes:ByteArray,val expiry:Long,var next:Int=0)
    private val catalogs=linkedMapOf<String,CatalogTransfer>()
    private fun prepareCatalog(json:String):JSObject {
        val bytes=json.toByteArray(Charsets.UTF_8)
        require(bytes.isNotEmpty() && bytes.size<=CourseCatalogClient.MAX_BYTES)
        val id=java.util.UUID.randomUUID().toString()
        synchronized(catalogs){
            if(catalogs.size>=2)catalogs.remove(catalogs.keys.first())
            catalogs[id]=CatalogTransfer(bytes,android.os.SystemClock.elapsedRealtime()+20_000L)
        }
        return JSObject().put("id",id).put("size",bytes.size)
    }

    /** Returns a bounded transfer handle, not one potentially huge bridge message. */
    @PluginMethod
    fun fetchCourseCatalog(call: PluginCall) {
        val finish: (String?) -> Unit = { json ->
            if (json == null) call.reject(
                "Could not load the course catalog. Connect to the internet and try again.",
                "COURSE_CATALOG_UNAVAILABLE"
            )
            else try { call.resolve(prepareCatalog(json)) }catch(e:Exception){call.reject(e.message,e)}
        }
        val fixture = CourseCatalogFixture.read(context)
        if (fixture != null) finish(fixture) else CourseCatalogClient.fetch(finish)
    }

    @PluginMethod
    fun courseCatalogPart(call:PluginCall) {
        try{
            val id=call.getString("id")?:error("Missing catalog handle")
            val offset=call.getInt("offset")?:error("Missing offset")
            val part=synchronized(catalogs){
                val transfer=catalogs[id]?:error("Catalog transfer expired")
                if(android.os.SystemClock.elapsedRealtime()>transfer.expiry){
                    catalogs.remove(id);error("Catalog transfer expired")
                }
                val bytes=transfer.bytes
                require(offset==transfer.next && offset in bytes.indices) { "Unexpected catalog offset" }
                val end=minOf(offset+32*1024,bytes.size)
                val slice=bytes.copyOfRange(offset,end)
                transfer.next=end
                if(end==bytes.size)catalogs.remove(id)
                slice
            }
            call.resolve(JSObject().put("offset",offset).put("data",Base64.encodeToString(part,Base64.NO_WRAP)))
        }catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun cancelCourseCatalog(call:PluginCall) {
        val id=call.getString("id")
        if(id!=null)synchronized(catalogs){catalogs.remove(id)}
        call.resolve()
    }

    @PluginMethod
    fun login(call: PluginCall) {
        activity.runOnUiThread {
            try {
                (activity as MainActivity).signIn(course(call),call.getBoolean("google",false)==true,call.getBoolean("requestDrive",true)==true,call.getBoolean("apple",false)==true,call.getString("linkProof"))
                call.resolve()
            } catch (e: Exception) { call.reject("Open a browser to sign in.", e) }
        }
    }

    @PluginMethod
    fun versionInfo(call: PluginCall) {
        try {
            val info = context.packageManager.getPackageInfo(context.packageName,0)
            call.resolve(JSObject().put("versionCode",info.longVersionCode)
                .put("versionName",info.versionName).put("packageName",context.packageName))
        } catch (e: Exception) { call.reject("Installed version unavailable",e) }
    }

    @PluginMethod
    fun openPreviewArtifact(call: PluginCall) {
        try {
            val run = call.getString("runId")?.toLongOrNull() ?: error("Invalid run")
            val artifact = call.getString("artifactId")?.toLongOrNull() ?: error("Invalid artifact")
            require(run > 0 && artifact > 0)
            require(context.packageName == "co.societyofmind.learn.preview")
            val uri = android.net.Uri.parse("https://github.com/ddlyRabbit/knowledge_fountain/actions/runs/$run/artifacts/$artifact")
            activity.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,uri))
            call.resolve()
        } catch (e: Exception) { call.reject("Could not open the GitHub download",e) }
    }

    private val shelf by lazy { OfflineBooks(context) }
    private var reader: Reader? = null
    @Volatile private var inkOutbox:NativeInkOutbox?=null
    private val inkIO=java.util.concurrent.Executors.newSingleThreadExecutor { task ->
        Thread({
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND)
            task.run()
        },"learn-native-ink-io")
    }
    private fun pendingInk(owner:String,book:String,course:String):Boolean {
        val current=inkOutbox
        return (current!=null && current.owner==owner && current.book==book && current.course==course && current.hasQueued()) ||
            NativeInkOutbox.hasPending(context,owner,course,book)
    }
    private fun course(call:PluginCall)=call.getString("course") ?: OfflineBooks.LEGACY_COURSE
    private val incoming get() = File(context.cacheDir, "incoming.tmp")

    // Binary chunks avoid base64 encoding, JSON strings and per-byte JavaScript decoding.
    // Only the bundled course's top-level origin can use this channel. All book
    // reads still check the current owner and exact generation through shelf.part.
    override fun load() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)) return
        WebViewCompat.addWebMessageListener(bridge.webView,"tabletBinary",setOf("https://learn.societyofmind.co")) {
            _, message, origin, mainFrame, reply ->
            if (!mainFrame || origin.scheme!="https" || origin.host!="learn.societyofmind.co") return@addWebMessageListener
            // Capture the payload while on the WebView thread; perform disk I/O off it.
            val bytes=if(message.type==WebMessageCompat.TYPE_ARRAY_BUFFER) message.arrayBuffer else null
            val command=if(message.type==WebMessageCompat.TYPE_STRING) message.data else null
            bridge.execute {
                try {
                    if(bytes!=null) {
                        require(bytes.size in 5..(OfflineBooks.BINARY_CHUNK+4))
                        val buffer=ByteBuffer.wrap(bytes)
                        val offset=buffer.int
                        val size=buffer.remaining()
                        stage(offset,bytes,4,size,OfflineBooks.BINARY_CHUNK)
                        activity.runOnUiThread { reply.postMessage("ok") }
                    } else {
                        val request=JSONObject(command ?: error("Missing read request"))
                        val data=shelf.part(request.getString("owner"),request.getString("book"),
                            request.getString("generation"),request.getLong("offset"),OfflineBooks.BINARY_CHUNK,request.optString("course",OfflineBooks.LEGACY_COURSE))
                        activity.runOnUiThread { reply.postMessage(data) }
                    }
                } catch(e:Exception) {
                    activity.runOnUiThread { reply.postMessage("error:"+(e.message ?: "File transfer failed")) }
                }
            }
        }
    }

    private fun stage(offset:Int,bytes:ByteArray,start:Int,length:Int,max:Int) {
        require(offset>=0 && length in 1..max && offset.toLong()+length<=OfflineBooks.MAX_LOCAL)
        if(offset==0) incoming.delete()
        require(offset.toLong()==incoming.length())
        java.io.FileOutputStream(incoming,true).use { it.write(bytes,start,length) }
    }

    // Chunked transfers keep large books out of a single WebView bridge message.
    @PluginMethod
    fun chunk(call: PluginCall) {
        try {
            val offset = call.getInt("offset") ?: error("Missing offset")
            val bytes = Base64.decode(call.getString("data"),Base64.DEFAULT)
            stage(offset,bytes,0,bytes.size,OfflineBooks.CHUNK)
            call.resolve()
        } catch (e: Exception) { call.reject("Could not stage file",e) }
    }

    @PluginMethod
    fun download(call: PluginCall) {
        val resolver = context.contentResolver
        val json = call.getBoolean("json",false) == true
        val templateKind = call.getString("templateKind")
        if (templateKind != null && (json || templateKind !in listOf("zip", "schema") || !incoming.isFile || incoming.length() !in 1L..(1024L*1024L))) {
            incoming.delete(); call.reject("Invalid course template"); return
        }
        val values = ContentValues().apply {
            val supplied = call.getString("name")?.replace(Regex("[^\\p{L}\\p{N}._ -]"), "_")?.take(160)
            val scope=course(call).takeIf { it.matches(Regex("[a-z][a-z0-9-]{0,39}")) } ?: OfflineBooks.LEGACY_COURSE
            put(MediaStore.MediaColumns.DISPLAY_NAME, if (templateKind == "zip") "Learn-example-course.zip" else if (templateKind == "schema") "Learn-course-schema-v1.json" else if (json) {
                if(scope==OfflineBooks.LEGACY_COURSE) "cpp-refresh-progress.json" else "$scope-progress.json"
            } else (supplied?.takeIf { it.endsWith(".pdf", true) } ?: "Annotated book.pdf"))
            put(MediaStore.MediaColumns.MIME_TYPE, if (templateKind == "zip") "application/zip" else if (templateKind == "schema" || json) "application/json" else "application/pdf")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        try {
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values) ?: error("Downloads unavailable")
            try {
                resolver.openOutputStream(uri)!!.use { output -> incoming.inputStream().use { it.copyTo(output) } }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING,0)
                resolver.update(uri,values,null,null)
                call.resolve()
            } catch (e: Exception) {
                resolver.delete(uri,null,null)
                throw e
            }
        } catch (e: Exception) { call.reject("Download failed",e) }
        finally { incoming.delete() }
    }

    private val exportIO=java.util.concurrent.Executors.newSingleThreadExecutor()
    private var pendingExportSave:NativeExports.Export?=null
    private data class PreparedExport(val export:NativeExports.Export,val expiry:Long,val epoch:Long)
    private val preparedExports=java.util.concurrent.ConcurrentHashMap<String,PreparedExport>()
    @Volatile private var exportDestroyed=false
    private val exportEpoch=java.util.concurrent.atomic.AtomicLong()
    private fun invalidatePreparedExports(){
        exportEpoch.incrementAndGet()
        for((token,entry) in preparedExports.entries)if(preparedExports.remove(token,entry))NativeExports.discard(entry.export)
    }

    @PluginMethod
    fun prepareExport(call:PluginCall){
        if(exportDestroyed){call.reject("Export unavailable");return}
        val epoch=exportEpoch.get()
        exportIO.execute{
            var export:NativeExports.Export?=null
            try{
                val now=android.os.SystemClock.elapsedRealtime()
                for((token,entry) in preparedExports.entries)if(now>entry.expiry&&preparedExports.remove(token,entry))NativeExports.discard(entry.export)
                check(preparedExports.size<2){"Another export is pending"}
                val prepared=NativeExports.prepare(context,incoming,call.getString("mimeType")?:"application/pdf",call.getString("name")?:"document")
                export=prepared
                incoming.delete() // before resolution can start another staged transfer
                val token=java.util.UUID.randomUUID().toString()
                val entry=PreparedExport(prepared,android.os.SystemClock.elapsedRealtime()+60_000L,epoch)
                preparedExports[token]=entry
                if(exportDestroyed||epoch!=exportEpoch.get()){if(preparedExports.remove(token,entry))NativeExports.discard(prepared);throw IllegalStateException("Export unavailable")}
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({if(preparedExports.remove(token,entry))NativeExports.discard(prepared)},60_000L)
                call.resolve(JSObject().put("token",token))
            }catch(e:Exception){incoming.delete();export?.let(NativeExports::discard);call.reject("Could not prepare export",e)}
        }
    }
    @PluginMethod
    fun discardIncomingExport(call:PluginCall){
        // JS calls this only after its serialized staging operation completes
        // or aborts. No book/annotation/user data is touched.
        incoming.delete();call.resolve()
    }
    @PluginMethod
    fun discardPreparedExport(call:PluginCall){
        call.getString("token")?.let{preparedExports.remove(it)?.let{entry->NativeExports.discard(entry.export)}}
        call.resolve()
    }
    @PluginMethod
    fun presentPreparedExport(call:PluginCall){
        val token=call.getString("token")?:return call.reject("Missing export token")
        val mode=call.getString("mode")?:"share"
        if(mode!="share"&&mode!="save"){preparedExports.remove(token)?.let{NativeExports.discard(it.export)};call.reject("Invalid export action");return}
        activity.runOnUiThread{
            // Consume the token only at actual presentation; a discard racing
            // while this runnable was queued prevents the chooser entirely.
            val entry=preparedExports.remove(token)
            if(entry==null){call.reject("Export expired");return@runOnUiThread}
            val prepared=entry.export
            if(exportDestroyed||entry.epoch!=exportEpoch.get()||android.os.SystemClock.elapsedRealtime()>entry.expiry){NativeExports.discard(prepared);call.reject("Export expired");return@runOnUiThread}
            try{
                if(mode=="save"){
                    check(pendingExportSave==null){"Save picker already open"}
                    pendingExportSave=prepared
                    startActivityForResult(call,NativeExports.saveIntent(prepared),"finishExportSave")
                }else{
                    activity.startActivity(Intent.createChooser(NativeExports.shareIntent(context,prepared),"Share file"))
                    call.resolve(JSObject().put("presented",true))
                }
            }catch(e:Exception){
                if(pendingExportSave==prepared)pendingExportSave=null
                NativeExports.discard(prepared);call.reject("Export picker unavailable",e)
            }
        }
    }
    @ActivityCallback
    fun finishExportSave(call:PluginCall,result:ActivityResult){
        val export=pendingExportSave;pendingExportSave=null
        if(export==null){call.reject("Export expired");return}
        val uri=result.data?.data
        if(result.resultCode!=Activity.RESULT_OK||uri==null){NativeExports.discard(export);call.resolve(JSObject().put("cancelled",true));return}
        exportIO.execute{
            try{
                require(uri.scheme=="content")
                context.contentResolver.openOutputStream(uri,"wt")!!.use{output->export.file.inputStream().use{it.copyTo(output)}}
                call.resolve(JSObject().put("saved",true))
            }catch(e:Exception){call.reject("Could not save export",e)}
            finally{NativeExports.discard(export)}
        }
    }

    @PluginMethod
    fun offlineSession(call: PluginCall) {
        try {
            val owner=call.getString("owner") ?: "guest"
            shelf.setSession(owner,call.getString("token"))
            if(owner!="guest") shelf.schedule()
            call.resolve()
        } catch(e:Exception){call.reject("Could not establish offline session",e)}
    }

    @PluginMethod
    fun offlineInfo(call: PluginCall) {
        try {
            val entry=shelf.info(call.getString("owner")!!,call.getString("book")!!,course(call))
            val response=JSObject()
            response.put("entry", entry?.let { it.json().put("syncing",shelf.syncing(it.owner,it.book,it.course)).put("inkJournal",shelf.journalPending(it.owner,it.book,it.course) || pendingInk(it.owner,it.book,it.course)) } ?: org.json.JSONObject.NULL)
            call.resolve(response)
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlinePut(call: PluginCall) {
        try {
            val owner=call.getString("owner")!!;val book=call.getString("book")!!
            check(!pendingInk(owner,book,course(call))){"Open and finish pending ink before replacing this PDF"}
            val entry=shelf.store(owner,book,incoming,
                call.getString("name") ?: "Book.pdf",(call.data.opt("base") as? Number)?.toLong() ?: error("Missing revision"),
                call.getString("mode")!!,call.getString("expected"),moveSource=true,course=course(call))
            if(entry.state=="pending") shelf.schedule()
            call.resolve(JSObject().put("entry",entry.json()))
        } catch(e:Exception){ call.reject(e.message,e) }
        finally { incoming.delete() }
    }

    @PluginMethod
    fun inkDigest(call: PluginCall) {
        bridge.execute {
            try {
                val file=shelf.input(call.getString("owner")!!,call.getString("book")!!,
                    call.getString("generation")!!,course(call))
                val hash=java.security.MessageDigest.getInstance("SHA-256")
                file.inputStream().use { input ->
                    val buffer=ByteArray(65536)
                    while(true) {
                        val n=input.read(buffer)
                        if(n<0) break
                        hash.update(buffer,0,n)
                    }
                }
                call.resolve(JSObject().put("digest",hash.digest().joinToString("") { "%02x".format(it) }))
            } catch(e:Exception){call.reject(e.message,e)}
        }
    }

    @PluginMethod
    fun offlinePart(call: PluginCall) {
        try {
            val bytes=shelf.part(call.getString("owner")!!,call.getString("book")!!,
                call.getString("generation")!!,(call.data.opt("offset") as? Number)?.toLong() ?: error("Missing offset"),course=course(call))
            call.resolve(JSObject().put("data",Base64.encodeToString(bytes,Base64.NO_WRAP)))
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineQueue(call: PluginCall) {
        try {
            val entry=shelf.queue(call.getString("owner")!!,call.getString("book")!!,
                call.getString("generation")!!,(call.data.opt("base") as? Number)?.toLong() ?: error("Missing revision"),course(call))
            shelf.schedule()
            call.resolve(JSObject().put("entry",entry.json()))
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineDiscard(call: PluginCall) {
        try {
            val owner=call.getString("owner")!!;val book=call.getString("book")!!
            val generation=call.getString("generation")!!;val scope=course(call)
            check(!pendingInk(owner,book,scope)){"Open and finish pending ink before removing this PDF"}
            if(scope==OfflineBooks.LEGACY_COURSE || shelf.info(owner,book,scope)?.state=="clean")
                shelf.useCloud(owner,book,generation,scope)
            else shelf.removeLocal(owner,book,generation,scope)
            call.resolve()
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineProgress(call:PluginCall) {
        try {
            val owner=call.getString("owner")!!
            val base=(call.data.opt("base") as? Number)?.toLong() ?: error("Missing revision")
            val payload=call.getObject("payload") ?: error("Missing progress")
            val record=shelf.stageProgress(owner,base,payload,call.getObject("basePayload"),course(call))
            if(record.state=="pending")shelf.schedule()
            call.resolve()
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineProgressAck(call:PluginCall) {
        try {
            shelf.acknowledgeProgress(call.getString("owner")!!,call.getObject("payload")!!,
                (call.data.opt("base") as? Number)?.toLong() ?: error("Missing revision"),
                call.getObject("submitted") ?: call.getObject("payload")!!,course(call))
            if(shelf.progress(call.getString("owner")!!,course(call))?.state=="pending")shelf.schedule()
            call.resolve()
        } catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineProgressInfo(call:PluginCall) {
        try {
            val info=shelf.progressInfo(call.getString("owner")!!,course(call))
            call.resolve(JSObject().put("state",info.getString("state")).put("base",info.getLong("base")).put("lastSync",info.getLong("lastSync")))
        }catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun offlineRetry(call: PluginCall) {
        try { shelf.schedule(); call.resolve() }
        catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun journalPart(call:PluginCall) {
        try{val bytes=shelf.journalPart(call.getString("owner")!!,call.getString("book")!!,
            (call.data.opt("offset") as? Number)?.toLong()?:error("Offset required"),course(call))
            call.resolve(JSObject().put("data",Base64.encodeToString(bytes,Base64.NO_WRAP)))
        }catch(e:Exception){call.reject(e.message,e)}
    }

    @PluginMethod
    fun open(call: PluginCall) {
        try {
            val owner=shelf.inkOwner();val book=call.getString("book")!!;val c=course(call)
            val outbox=NativeInkOutbox(context,owner,c,book,call.getString("doc")!!)
            openPdf(call,incoming,true,outbox)
        } catch(e:Exception) { incoming.delete();call.reject(e.message,e) }
    }

    @PluginMethod
    fun openStored(call:PluginCall) {
        try {
            val owner=call.getString("owner")!!;val book=call.getString("book")!!;val generation=call.getString("generation")!!
            val c=course(call)
            val file=shelf.input(owner,book,generation,c)
            // V1 marks are disposable test data. Clear only the old ink journal
            // for this owner/book on first use; keep the original PDF untouched.
            if(shelf.journalPending(owner,book,c))shelf.journalClear(owner,book,c)
            val outbox=NativeInkOutbox(context,owner,c,book,call.getString("doc")!!)
            openPdf(call,file,false,outbox)
        } catch(e:Exception){call.reject(e.message,e)}
    }

    private fun openPdf(call:PluginCall,file:File,temporary:Boolean,outbox:NativeInkOutbox) {
        val pdf = try {
            val fd = ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY)
            try { PdfRenderer(fd) } catch (e: Exception) { fd.close(); throw e }
        } catch (e: Exception) { call.reject("Android could not read this PDF",e); return }
        finally { if(temporary) incoming.delete() }
        activity.runOnUiThread {
            var view: Reader? = null
            try {
                check(reader == null && pdf.pageCount > 0)
                val created = Reader(activity,pdf,call.getString("key")!!,call.getInt("page") ?: 0,
                    { page, percent, pages -> notifyListeners("position",JSObject().put("page",page)
                        .put("percent",percent).put("pages",org.json.JSONArray(pages))) },
                    { delta ->
                        val current=reader
                        if(delta==null) {
                            notifyListeners("edits",JSObject().put("dirty",current?.dirty==true))
                        } else {
                            // Queue the immutable change immediately. Compression,
                            // disk I/O and the JSON serialization happen off UI.
                            outbox.enqueue(delta)
                            inkIO.execute {
                                val error=runCatching{outbox.persist()}.exceptionOrNull()
                                activity.runOnUiThread {
                                    if(reader===current) {
                                        val event=JSObject().put("dirty",current?.dirty==true)
                                        if(error!=null)event.put("journalError",error.message ?: "Could not retain ink")
                                        notifyListeners("edits",event)
                                    }
                                }
                            }
                        }
                    },
                    { drawing -> notifyListeners("inkGesture",JSObject().put("drawing",drawing)) },call.getBoolean("readOnly",false)==true,
                    { page,mark,aspect -> editText(page,mark,aspect.toDouble()) })
                view = created
                place(created,call)
                val parent = activity.findViewById<FrameLayout>(android.R.id.content)
                reader = created
                inkOutbox = outbox
                parent.addView(created,created.layoutParams)
                call.resolve(JSObject().put("count",pdf.pageCount).put("continuous",created.paper.continuous))
            } catch (e: Exception) {
                if (view != null) {
                    (view.parent as? ViewGroup)?.removeView(view)
                    view.paper.close()
                    if (reader === view) { reader = null; inkOutbox=null }
                } else pdf.close()
                call.reject("Cannot display PDF",e)
            }
        }
    }

    private fun place(view: Reader, call: PluginCall) {
        val web = bridge.webView
        val scale = web.width / (call.getFloat("viewport") ?: 1f)
        fun px(name: String) = ((call.getFloat(name) ?: 0f)*scale).roundToInt()
        val params = FrameLayout.LayoutParams(px("width").coerceAtLeast(1),px("height").coerceAtLeast(1))
        params.leftMargin = px("x")
        params.topMargin = px("y")
        view.layoutParams = params
        // No visibility mutation for the historical ordinary PDF payload.
        // Only actual Study Mode geometry transitions explicitly vote hide/show.
        call.getBoolean("studyHidden")?.let { hidden->
            val desired=if(hidden)android.view.View.INVISIBLE else android.view.View.VISIBLE
            if(view.visibility!=desired)view.visibility=desired
        }
    }

    @PluginMethod
    fun control(call: PluginCall) {
        activity.runOnUiThread {
            val view = reader
            val outbox = inkOutbox
            if (view == null || outbox == null) { call.reject("Reader closed"); return@runOnUiThread }
            try {
                val action = call.getString("action")
                if(view.readOnly && action in setOf("beginCleanup","insertCleanup","editText","replaceText","pen","finger","undo","redo"))error("This reader opened in read-only mode")
                if (view.busy && action !in setOf("resize","pendingInk","ackInk")) error("Finish the stroke first")
                if (view.frozen && action !in setOf("resume", "resize","pendingInk","ackInk")) error("PDF save is in progress")
                if(view.cleaning && action !in setOf("resize","pendingInk","ackInk","insertCleanup","endCleanup"))error("Finish handwriting cleanup first")
                when (action) {
                    "beginCleanup" -> {
                        val aspect=view.beginCleanup(call.getInt("page")!!)
                        call.resolve(JSObject().put("aspect",aspect.toDouble()));return@runOnUiThread
                    }
                    "insertCleanup" -> view.insertCleanup(call.getInt("page")!!,call.getArray("marks")!!,call.getArray("remove")!!)
                    "endCleanup" -> view.finishCleanup()
                    "replaceText" -> view.replaceText(call.getInt("page")!!,call.getObject("mark")!!,call.getString("remove")!!)
                    // Reopen the editor with the learner's wording when it could not be used.
                    "editText" -> {
                        val page=call.getInt("page")!!
                        val mark=view.textBox(page,call.getString("id")!!) ?: error("This text box changed on another device")
                        editText(page,mark,view.paper.measuredAspect(page).toDouble(),call.getString("text"),call.getString("error"))
                    }
                    "resize" -> place(view,call)
                    "finger" -> view.fingerDrawing = call.getBoolean("enabled",false) == true
                    "continuous" -> {
                        view.stopFling()
                        view.paper.setContinuousMode(call.getBoolean("enabled",false) == true)
                    }
                    "lockX" -> {
                        view.stopFling()
                        view.paper.horizontalLocked = call.getBoolean("enabled",false) == true
                    }
                    "jump" -> {
                        view.stopFling()
                        view.paper.jump(call.getInt("page")!!)
                    }
                    "fit" -> view.paper.scaleBy(.1f,0f,0f)
                    "pen" -> view.configure(call.getString("tool")!!,call.getString("color")!!,call.getFloat("size")!!)
                    "undo" -> view.undo()
                    "redo" -> view.redo()
                    "remoteInk" -> view.remoteInk(call.getArray("marks")!!,call.getArray("removed")!!)
                    "loadPage" -> view.loadPage(call.getInt("page")!!,call.getArray("marks")!!)
                    "retainPages" -> {
                        val pages=call.getArray("pages")!!
                        val keep=(0 until pages.length()).map{pages.getInt(it)}.toSet()
                        val evicted=view.retainPages(keep)
                        call.resolve(JSObject().put("evicted",org.json.JSONArray(evicted)));return@runOnUiThread
                    }
                    "pendingInk" -> {
                        inkIO.execute {
                            try {
                                check(shelf.inkOwner()==outbox.owner){"Account changed"}
                                val batch=outbox.batch()
                                call.resolve(JSObject().put("entries",batch))
                            }catch(e:Exception){call.reject(e.message,e)}
                        }
                        return@runOnUiThread
                    }
                    "ackInk" -> {
                        val tokens=call.getArray("tokens")!!
                        inkIO.execute {
                            try {
                                check(shelf.inkOwner()==outbox.owner){"Account changed"}
                                val revision=outbox.acknowledge(tokens)
                                activity.runOnUiThread {
                                    if(reader===view && revision>0)view.saved(revision)
                                    call.resolve(JSObject().put("dirty",reader===view && view.dirty))
                                }
                            }catch(e:Exception){call.reject(e.message,e)}
                        }
                        return@runOnUiThread
                    }
                    "freeze" -> { check(!view.dirty){"Pending ink is not saved yet"};view.frozen=true }
                    "resume" -> view.frozen=false
                    "close" -> {
                        check(!view.dirty){"Pending ink is not saved yet"}
                        // UI may close only after the v2 outbox handoff finished.
                        check(!outbox.hasQueued()){"Pending ink is not saved yet"}
                        dismiss()
                    }
                    else -> error("Unsupported reader action")
                }
                call.resolve()
            } catch (e: Exception) { call.reject(e.message,e) }
        }
    }

    // Native dialog: the PDF surface sits above the web page, so a web dialog
    // would be hidden. The web layer turns the new wording into lettering.
    internal var textDialog:android.app.AlertDialog?=null
        private set
    internal var textField:android.widget.EditText?=null
        private set
    private fun editText(page:Int,mark:JSONObject,aspect:Double,draft:String?=null,problem:String?=null) {
        if(textDialog?.isShowing==true)return
        val field=android.widget.EditText(activity).apply {
            setSingleLine()
            inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            filters=arrayOf(android.text.InputFilter.LengthFilter(400))
            contentDescription="Text"
            setText(draft ?: mark.getString("text"));setSelection(text.length);error=problem
        }
        val space=(20*activity.resources.displayMetrics.density).roundToInt()
        val box=FrameLayout(activity).apply { setPadding(space,space/2,space,0);addView(field) }
        textField=field
        textDialog=android.app.AlertDialog.Builder(activity).setTitle("Edit text box").setView(box)
            .setNegativeButton("Cancel",null)
            .setPositiveButton("Save") { _,_ ->
                val text=field.text.toString()
                if(text.trim()!=mark.getString("text"))
                    notifyListeners("textEdit",JSObject().put("page",page).put("aspect",aspect).put("text",text).put("mark",mark))
            }
            .setOnDismissListener { if(textDialog===it){textDialog=null;textField=null} }
            .show()
        textDialog?.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        field.requestFocus()
    }

    private fun dismiss() {
        textDialog?.dismiss()
        reader?.let {
            (it.parent as? ViewGroup)?.removeView(it)
            it.paper.close()
        }
        reader = null
        inkOutbox=null
    }
    override fun handleOnPause() { invalidatePreparedExports();reader?.paper?.persist();notifyListeners("inkPause",JSObject()) }
    override fun handleOnDestroy() { exportDestroyed=true; dismiss(); inkIO.shutdown(); exportIO.shutdown();invalidatePreparedExports();pendingExportSave?.let(NativeExports::discard);pendingExportSave=null; incoming.delete() }
}
