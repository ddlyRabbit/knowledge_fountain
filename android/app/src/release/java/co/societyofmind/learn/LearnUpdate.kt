package co.societyofmind.learn

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.getcapacitor.JSObject
import org.json.JSONObject

// Store builds cannot download or install APKs. Keep a no-op Worker solely
// to safely complete any legacy direct-update task left after a channel change.
class LearnUpdate(context:Context,params:WorkerParameters):Worker(context,params) {
    override fun doWork():Result=Result.success()
    companion object {
        fun schedule(c:Context) {
            WorkManager.getInstance(c).apply {
                cancelUniqueWork("learn-release-daily")
                cancelUniqueWork("learn-check-now")
            }
        }
        fun configure(c:Context,values:JSONObject) { schedule(c) }
        fun checkNow(c:Context,download:Boolean) { schedule(c) }
        fun state(c:Context)=JSObject().apply {
            put("channel","play");put("check",false);put("download",false);put("mobile",false)
            put("version",0);put("ready",false);put("notes","")
            put("status","Check Google Play for updates.")
        }
        fun installer(c:Context):Intent {
            val market=Intent(Intent.ACTION_VIEW,Uri.parse("market://details?id="+c.packageName))
            return if(market.resolveActivity(c.packageManager)!=null)market else Intent(Intent.ACTION_VIEW,Uri.parse("https://play.google.com/store/apps/details?id="+c.packageName))
        }
    }
}
