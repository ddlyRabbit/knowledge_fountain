package co.societyofmind.learn

import android.content.Context
import org.json.JSONObject

/** Version-bound minimum only. Callers must first verify the signed public policy.
 * No network, credential changes, outbox deletion or updater actions. */
internal object ReleaseCompatibility {
    private const val PREF = "learn-release-compatibility-v1"
    private const val MAX_BUILD = 2100000000L
    private const val MAX_SAFE = 9007199254740991L
    private val lock = Any()
    @Volatile private var readerGate:Boolean? = null

    fun channel(): String = when(BuildConfig.BUILD_TYPE) {
        "sideload" -> "direct"
        "release" -> "play"
        "debug" -> "development"
        else -> error("Unknown Android build channel")
    }
    fun installed(context: Context): Long = context.packageManager.getPackageInfo(context.packageName,0)
        .longVersionCode.also { require(it in 1..MAX_BUILD) }
    fun info(context: Context): JSONObject = JSONObject().put("app","learn").put("platform","android")
        .put("channel",channel()).put("versionCode",installed(context))
    data class Minimum(val sequence:Long,val minBuild:Long,val availableBuild:Long) {
        init { require(sequence in 1..MAX_SAFE && minBuild in 1..MAX_BUILD && availableBuild in minBuild..MAX_BUILD) }
        fun required(installed:Long):Boolean = installed < minBuild
        fun advance(next:Minimum):Minimum {
            require(next.sequence>=sequence && next.minBuild>=minBuild) { "Release policy rollback" }
            require(next.sequence!=sequence || next==this) { "Conflicting release policy sequence" }
            return next
        }
    }
    private fun prefs(context:Context)=context.applicationContext.getSharedPreferences(PREF,Context.MODE_PRIVATE)
    private fun read(context:Context,channel:String):Minimum? {
        val p=prefs(context)
        val sequence=p.getLong("$channel.sequence",0)
        if(sequence==0L)return null
        return Minimum(sequence,p.getLong("$channel.minBuild",0),p.getLong("$channel.availableBuild",0))
    }
    private fun integer(policy:JSONObject,key:String,max:Long):Long {
        // No string/boolean/coercion; JSON integral number only, within JS safe range.
        val raw=policy.get(key)
        require(raw is Number)
        val value=raw.toLong()
        require(value in 1..max && raw.toDouble()==value.toDouble())
        return value
    }
    fun confirmed(context:Context,policy:JSONObject):Boolean = synchronized(lock) {
        val channel=channel();val build=installed(context)
        require(policy.opt("app")=="learn"&&policy.opt("platform")=="android"&&policy.opt("channel")==channel)
        require(integer(policy,"build",MAX_BUILD)==build)
        val next=Minimum(integer(policy,"sequence",MAX_SAFE),integer(policy,"minBuild",MAX_BUILD),
            integer(policy,"availableBuild",MAX_BUILD))
        val accepted=read(context,channel)?.advance(next)?:next
        check(prefs(context).edit().putLong("$channel.sequence",accepted.sequence)
            .putLong("$channel.minBuild",accepted.minBuild).putLong("$channel.availableBuild",accepted.availableBuild).commit())
        accepted.required(build).also { readerGate=it }
    }
    // Fast pointer-path admission: the installed version cannot change without a
    // process restart, and confirmed() updates this volatile gate after durable commit.
    internal fun resetReaderGateForDeviceTest(){check(BuildConfig.DEBUG);synchronized(lock){readerGate=null}}
    fun readerRequired(context:Context):Boolean = readerGate ?: synchronized(lock) {
        readerGate ?: required(context).also { readerGate=it }
    }
    fun required(context:Context):Boolean = synchronized(lock) {
        // An upgraded installed version automatically satisfies the persisted minimum.
        // If no verified minimum was ever accepted, existing supported behavior remains.
        runCatching { read(context,channel())?.required(installed(context))?:false }.getOrDefault(true)
    }
}
