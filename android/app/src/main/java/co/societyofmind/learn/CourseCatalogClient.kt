package co.societyofmind.learn

import java.io.IOException
import java.nio.ByteBuffer
import java.util.concurrent.Semaphore
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Request
import okhttp3.Response

/** Anonymous JSON transport for the one approved catalog URL; no WebView credentials. */
internal object CourseCatalogClient {
    internal const val URL = "https://learn.societyofmind.co/course-catalog/v1.json?cap=optional-read"
    internal const val MAX_BYTES = 2 * 1024 * 1024
    private val client by lazy { ReadLessonClient.newClient() }
    private val slots = Semaphore(2)

    internal fun request(): Request = Request.Builder()
        .url(URL)
        .header("Accept", "application/json")
        .header("Cache-Control", "no-cache")
        .get()
        .build()

    internal fun read(response: Response): String = response.use {
        if (it.code != 200) throw IOException("Catalog unavailable")
        val body = it.body ?: throw IOException("Missing catalog")
        val type = body.contentType()
        if (type?.type != "application" || type.subtype != "json" ||
            type.charset(Charsets.UTF_8) != Charsets.UTF_8
        ) throw IOException("Unexpected catalog format")
        val source = body.source()
        // Also cap unknown-length and decompressed bodies before allocating a full result.
        if (body.contentLength() > MAX_BYTES || source.request(MAX_BYTES.toLong() + 1)) {
            throw IOException("Catalog is too large")
        }
        val bytes = source.readByteArray()
        if (bytes.isEmpty()) throw IOException("Missing catalog")
        Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString().removePrefix("\uFEFF")
    }

    fun fetch(result: (String?) -> Unit) {
        if (!slots.tryAcquire()) {
            result(null)
            return
        }
        try {
            client.newCall(request()).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    slots.release()
                    result(null)
                }

                override fun onResponse(call: Call, response: Response) {
                    val json = try { read(response) }
                    catch (_: IOException) { null }
                    catch (_: RuntimeException) { null }
                    finally { slots.release() }
                    result(json)
                }
            })
        } catch (_: RuntimeException) {
            slots.release()
            result(null)
        }
    }
}
