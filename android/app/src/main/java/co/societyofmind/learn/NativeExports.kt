package co.societyofmind.learn

import android.content.ClipData
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File
import java.util.UUID

/** Private copy only. No direct send and no provider grants outside exports/. */
internal object NativeExports {
    data class Spec(val name:String,val mime:String)
    data class Export(val file:File,val spec:Spec)
    fun validate(source:File,mime:String,name:String):Spec {
        require(source.isFile&&source.length() in 1L..OfflineBooks.MAX_LOCAL)
        val ext=when(mime){
            "application/pdf"->{require(source.inputStream().use{it.readNBytes(5)}.contentEquals("%PDF-".toByteArray()));".pdf"}
            "application/zip"->{require(source.length()<=200L*1024*1024&&source.inputStream().use{it.readNBytes(4)}.contentEquals(byteArrayOf(0x50,0x4b,0x03,0x04)));".somnb"}
            else->error("Unsupported export type")
        }
        var safe=name.replace(Regex("[^\\p{L}\\p{N}._ -]"),"_").trim()
        if(safe.isBlank()||safe=="."||safe==".."||safe.length>140)safe="document"
        if(!safe.endsWith(ext,true)&&!(mime=="application/zip"&&safe.endsWith(".zip",true)))safe+=ext
        return Spec(safe,mime)
    }
    fun prepare(context:Context,source:File,mime:String,name:String):Export {
        val spec=validate(source,mime,name)
        val root=File(context.cacheDir,"exports")
        require(root.isDirectory||root.mkdirs())
        // Android recipients can read after the chooser has returned. Do not
        // delete a granted copy immediately; expire private staging copies.
        root.listFiles()?.filter{System.currentTimeMillis()-it.lastModified()>86_400_000L}?.forEach{it.deleteRecursively()}
        val dir=File(root,UUID.randomUUID().toString())
        require(dir.mkdir())
        try{
            val file=File(dir,spec.name)
            source.inputStream().use{input->file.outputStream().use{output->input.copyTo(output)}}
            require(file.length()==source.length())
            return Export(file,spec)
        }catch(e:Exception){dir.deleteRecursively();throw e}
    }
    fun shareIntent(context:Context,export:Export):Intent {
        val uri=FileProvider.getUriForFile(context,context.packageName+".exports",export.file)
        return Intent(Intent.ACTION_SEND).setType(export.spec.mime)
            .putExtra(Intent.EXTRA_STREAM,uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .apply{clipData=ClipData.newRawUri(export.spec.name,uri)}
    }
    fun saveIntent(export:Export):Intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE).setType(export.spec.mime)
        .putExtra(Intent.EXTRA_TITLE,export.spec.name)
    fun discard(export:Export){export.file.parentFile?.deleteRecursively()}
}

/** Separate manifest key/authority from the APK update provider. */
class LearnExportFileProvider:FileProvider()
