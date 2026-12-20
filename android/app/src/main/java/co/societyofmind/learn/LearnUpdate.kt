package co.societyofmind.learn

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.work.*
import com.getcapacitor.JSObject
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

class LearnUpdate(context: Context, params: WorkerParameters) : Worker(context,params) {
    companion object {
        private const val repo = "ddlyRabbit/knowledge_fountain"
        private const val periodic = "learn-release-daily"
        private const val limit = 100L * 1024 * 1024
        private val client = OkHttpClient.Builder().callTimeout(3,TimeUnit.MINUTES).build()
        private fun prefs(c:Context) = c.getSharedPreferences("learn-update", Context.MODE_PRIVATE)
        private fun file(c:Context,n:Long) = File(c.cacheDir,"learn-updates/Learn-0.1.$n.apk")
        private fun installed(c:Context) = c.packageManager.getPackageInfo(c.packageName,PackageManager.GET_SIGNING_CERTIFICATES)
        private fun verified(c:Context,f:File,n:Long):Boolean {
            val candidate=c.packageManager.getPackageArchiveInfo(f.path,PackageManager.GET_SIGNING_CERTIFICATES) ?: return false
            val local=installed(c)
            val signers=local.signingInfo?.apkContentsSigners ?: return false
            return n>local.longVersionCode && candidate.longVersionCode==n &&
                candidate.packageName==c.packageName && signers.isNotEmpty() &&
                signers.contentEquals(candidate.signingInfo?.apkContentsSigners)
        }
        fun schedule(c:Context){
            val p=prefs(c)
            val manager=WorkManager.getInstance(c)
            if(!p.getBoolean("check",true)){
                manager.cancelUniqueWork(periodic)
                return
            }
            val work=PeriodicWorkRequestBuilder<LearnUpdate>(24,TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            manager.enqueueUniquePeriodicWork(periodic,ExistingPeriodicWorkPolicy.KEEP,work)
        }
        fun state(c:Context):JSObject {
            val p=prefs(c)
            val n=p.getLong("version",0)
            val available=n>installed(c).longVersionCode
            return JSObject().apply {
                put("check",p.getBoolean("check",true))
                put("download",p.getBoolean("download",true))
                put("mobile",p.getBoolean("mobile",false))
                put("version",if(available)n else 0)
                put("ready",available && file(c,n).isFile)
                put("notes",if(available)p.getString("notes","") else "")
                put("status",p.getString("status",""))
            }
        }
        fun configure(c:Context,values:JSONObject){
            val edit=prefs(c).edit()
            for(key in listOf("check","download","mobile"))if(values.has(key))edit.putBoolean(key,values.getBoolean(key))
            edit.apply()
            schedule(c)
        }
        fun checkNow(c:Context,download:Boolean){
            val work=OneTimeWorkRequestBuilder<LearnUpdate>()
                .setInputData(workDataOf("manual" to true,"download" to download)).build()
            WorkManager.getInstance(c).enqueueUniqueWork("learn-check-now",ExistingWorkPolicy.KEEP,work)
        }
        fun installer(c:Context):Intent {
            val n=prefs(c).getLong("version",0)
            val apk=file(c,n)
            check(apk.isFile && verified(c,apk,n)){"Update unavailable or signature mismatch."}
            if(!c.packageManager.canRequestPackageInstalls())
                return Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+c.packageName))
            val uri=FileProvider.getUriForFile(c,c.packageName+".updates",apk)
            return Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        private val lock=Any()
    }

    private val c=applicationContext
    private val p=prefs(c)
    private fun report(s:String){ p.edit().putString("status",s).apply() }
    private fun permitted():Boolean {
        val manager=c.getSystemService(ConnectivityManager::class.java)
        val caps=manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
        return p.getBoolean("mobile",false) || caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
    }
    override fun doWork():Result = synchronized(lock) {
        val manual=inputData.getBoolean("manual",false)
        if(!manual && !p.getBoolean("check",true))return@synchronized Result.success()
        try {
            report("Checking for updates…")
            val release=client.newCall(Request.Builder().url("https://api.github.com/repos/$repo/releases/latest").build()).execute().use {
                if(it.code==404){report("No published releases yet.");return@synchronized Result.success()}
                check(it.isSuccessful)
                JSONObject(it.body!!.string())
            }
            val tag=release.getString("tag_name")
            val match=Regex("""learn-android-0\.1\.([1-9][0-9]{0,8})""").matchEntire(tag)
            if(match==null || release.getBoolean("draft") || release.getBoolean("prerelease")){
                report("No stable Android release found.")
                return@synchronized Result.success()
            }
            val n=match.groupValues[1].toLong()
            val apk=file(c,n)
            if(n<=installed(c).longVersionCode){
                apk.delete()
                report("Up to date.")
                return@synchronized Result.success()
            }
            val url="https://github.com/$repo/releases/download/$tag/${apk.name}"
            val assets=release.getJSONArray("assets")
            val asset=(0 until assets.length()).map{assets.getJSONObject(it)}.first{it.getString("browser_download_url")==url}
            val size=asset.getLong("size")
            require(size in 1..limit)
            p.edit().putLong("version",n).putString("notes",release.optString("body").take(1500)).apply()
            if(apk.exists() && verified(c,apk,n)){report("Ready to install.");return@synchronized Result.success()}
            apk.delete()
            if(!inputData.getBoolean("download",false) && !p.getBoolean("download",true)){
                report("Update available.");return@synchronized Result.success()
            }
            if(!permitted()){
                report("Waiting for Wi-Fi.")
                return@synchronized Result.retry()
            }
            report("Downloading Learn 0.1.$n…")
            val folder=apk.parentFile!!
            folder.mkdirs()
            val part=File(folder,"pending.apk")
            try {
                client.newCall(Request.Builder().url(url).build()).execute().use { response ->
                    check(response.isSuccessful && response.request.url.isHttps)
                    val stream=response.body!!.byteStream()
                    part.outputStream().use { out ->
                        val buffer=ByteArray(65536)
                        var total=0L
                        while(true){
                            val count=stream.read(buffer)
                            if(count<0)break
                            total+=count
                            check(!isStopped && total<=size && permitted())
                            out.write(buffer,0,count)
                        }
                        check(total==size)
                    }
                }
                check(verified(c,part,n) && part.renameTo(apk))
                folder.listFiles()?.filter{it!=apk}?.forEach{it.delete()}
                report("Ready to install.")
            } finally { part.delete() }
            Result.success()
        }catch(e:Exception){
            report("Could not verify or download the update. Try again later.")
            if(!manual && runAttemptCount<3)Result.retry() else Result.failure()
        }
    }
}
