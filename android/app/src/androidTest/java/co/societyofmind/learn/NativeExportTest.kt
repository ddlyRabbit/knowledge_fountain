package co.societyofmind.learn

import android.content.Intent
import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class NativeExportTest {
    @Test fun exactPrivateExportUriAndPickerContracts(){
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val source=File(context.cacheDir,"native-export-fixture.pdf")
        source.writeText("%PDF-1.4\nfixture")
        var export:NativeExports.Export?=null
        try{
            val prepared=NativeExports.prepare(context,source,"application/pdf","../private.pdf")
            export=prepared
            val share=NativeExports.shareIntent(context,prepared)
            assertEquals(Intent.ACTION_SEND,share.action)
            assertEquals("application/pdf",share.type)
            assertTrue(share.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION!=0)
            assertEquals(0,share.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            val uri=share.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java)!!
            assertEquals(context.packageName+".exports",uri.authority)
            assertEquals(uri,share.clipData!!.getItemAt(0).uri)
            assertArrayEquals(source.readBytes(),context.contentResolver.openInputStream(uri)!!.use{it.readBytes()})
            assertEquals(Intent.ACTION_CHOOSER,Intent.createChooser(share,"Share file").action)
            val picker=NativeExports.saveIntent(prepared)
            assertEquals(Intent.ACTION_CREATE_DOCUMENT,picker.action)
            assertTrue(picker.hasCategory(Intent.CATEGORY_OPENABLE))
            assertEquals(prepared.spec.name,picker.getStringExtra(Intent.EXTRA_TITLE))
            assertFalse(prepared.spec.name.contains("/"))
            assertThrows(IllegalArgumentException::class.java){NativeExports.validate(source,"application/zip","bad.somnb")}
            assertTrue(source.exists())
        }finally{export?.let(NativeExports::discard);source.delete()}
        val archive=File(context.cacheDir,"native-export-fixture.somnb")
        archive.writeBytes(byteArrayOf(0x50,0x4b,0x03,0x04,1))
        try{
            val prepared=NativeExports.prepare(context,archive,"application/zip","notes.somnb")
            try{val send=NativeExports.shareIntent(context,prepared);assertEquals("application/zip",send.type);assertEquals("notes.somnb",prepared.spec.name)}
            finally{NativeExports.discard(prepared)}
        }finally{archive.delete()}
    }
}
