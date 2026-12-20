package co.societyofmind.learn

import java.io.IOException
import okhttp3.Authenticator
import okhttp3.CookieJar
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test

class CourseCatalogClientTest {
    private val json = """{"schemaVersion":1,"courses":[{"title":"Café"}]}"""
    private val mime = "application/json".toMediaType()

    @Test fun usesOneAnonymousPinnedGetWithDedicatedNetworkPolicy() {
        val request = CourseCatalogClient.request()
        assertEquals("GET", request.method)
        assertEquals("https://learn.societyofmind.co/course-catalog/v1.json?cap=optional-read", request.url.toString())
        assertEquals("application/json", request.header("Accept"))
        assertEquals("no-cache", request.header("Cache-Control"))
        for (header in listOf("Authorization", "Cookie", "Proxy-Authorization", "Referer")) {
            assertNull(request.header(header))
        }
        val client = ReadLessonClient.newClient()
        assertSame(CookieJar.NO_COOKIES, client.cookieJar)
        assertSame(Authenticator.NONE, client.authenticator)
        assertSame(Authenticator.NONE, client.proxyAuthenticator)
        assertNull(client.cache)
        assertFalse(client.followRedirects)
        assertFalse(client.followSslRedirects)
        assertFalse(client.retryOnConnectionFailure)
        assertEquals(12000, client.callTimeoutMillis)
    }

    @Test fun returnsUtf8DataWithoutTransformationBeyondBom() {
        assertEquals(json, CourseCatalogClient.read(response(200, json.toResponseBody(mime))))
        assertEquals(json, CourseCatalogClient.read(response(200,
            ("\uFEFF" + json).toResponseBody("application/json; charset=utf-8".toMediaType()))))
    }

    @Test fun rejectsRedirectErrorsWrongMimeEncodingAndOversizeBodies() {
        for (status in listOf(204, 206, 301, 302, 307, 308, 401, 404, 500)) {
            assertThrows(IOException::class.java) {
                CourseCatalogClient.read(response(status, json.toResponseBody(mime)))
            }
        }
        for (value in listOf("text/html", "application/problem+json", "application/json; charset=iso-8859-1")) {
            assertThrows(IOException::class.java) {
                CourseCatalogClient.read(response(200, json.toResponseBody(value.toMediaType())))
            }
        }
        assertThrows(IOException::class.java) {
            CourseCatalogClient.read(response(200, byteArrayOf(0xff.toByte()).toResponseBody(mime)))
        }
        assertThrows(IOException::class.java) {
            CourseCatalogClient.read(response(200, "".toResponseBody(mime)))
        }
        val oversize = ByteArray(CourseCatalogClient.MAX_BYTES + 1) { 32 }
        assertThrows(IOException::class.java) {
            CourseCatalogClient.read(response(200, oversize.toResponseBody(mime)))
        }
        val streaming = object : ResponseBody() {
            override fun contentLength() = -1L
            override fun contentType(): MediaType = mime
            override fun source() = Buffer().write(oversize)
        }
        assertThrows(IOException::class.java) { CourseCatalogClient.read(response(200, streaming)) }
    }

    private fun response(status: Int, body: ResponseBody): Response = Response.Builder()
        .request(CourseCatalogClient.request()).protocol(Protocol.HTTP_1_1).code(status).message("Fixture")
        .header("Location", "https://different.example/").body(body).build()
}
