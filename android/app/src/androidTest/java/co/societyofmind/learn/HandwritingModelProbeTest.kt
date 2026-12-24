package co.societyofmind.learn

import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Genuine on-device SDK probe. Uses only original synthetic Latin pen vectors;
 * network-dependent first install is explicit here, in a disposable emulator.
 * A blocked model download is a reported skipped measurement, not a pass. */
@RunWith(AndroidJUnit4::class)
class HandwritingModelProbeTest {
    @Test fun recognizeWithActualEnglishModelAndReportScores() {
        val identifier = requireNotNull(DigitalInkRecognitionModelIdentifier.fromLanguageTag("en-US"))
        val model = DigitalInkRecognitionModel.builder(identifier).build()
        val manager = RemoteModelManager.getInstance()
        val ready = try {
            if (!Tasks.await(manager.isModelDownloaded(model), 10, TimeUnit.SECONDS)) {
                Tasks.await(manager.download(model, DownloadConditions.Builder().build()), 75, TimeUnit.SECONDS)
            }
            Tasks.await(manager.isModelDownloaded(model), 10, TimeUnit.SECONDS)
        } catch (error: Exception) {
            Log.i("LayoutRegression", "ML Kit en-US actual model unavailable in emulator: " + error.javaClass.simpleName)
            false
        }
        assumeTrue("Real ML Kit en-US model installation unavailable on this emulator; no OCR claim", ready)
        val glyphs = mapOf(
            'r' to listOf(floatArrayOf(.08f,1f,.04f,.49f),floatArrayOf(.06f,.65f,.22f,.47f,.48f,.54f)),
            'o' to listOf(floatArrayOf(.53f,.49f,.24f,.47f,.02f,.66f,.06f,.9f,.28f,1f,.55f,.84f,.57f,.60f,.53f,.49f)),
            'b' to listOf(floatArrayOf(.04f,.02f,.04f,1f),floatArrayOf(.05f,.57f,.36f,.46f,.56f,.58f,.59f,.84f,.32f,1f,.05f,.93f)),
            't' to listOf(floatArrayOf(.22f,.10f,.20f,.77f,.27f,.96f,.46f,.92f),floatArrayOf(0f,.48f,.54f,.45f)),
            'n' to listOf(floatArrayOf(.04f,1f,.03f,.48f),floatArrayOf(.05f,.66f,.27f,.49f,.55f,.53f,.6f,.99f)),
            'e' to listOf(floatArrayOf(.57f,.7f,.02f,.7f,.11f,.48f,.38f,.45f,.56f,.63f,.48f,.85f,.26f,1f,.04f,.85f,.04f,.68f)),
            's' to listOf(floatArrayOf(.53f,.55f,.32f,.45f,.08f,.51f,.04f,.63f,.34f,.75f,.56f,.85f,.49f,.95f,.18f,1f,.02f,.93f))
        )
        val builder = Ink.builder()
        var x = 20f
        for (letter in "robot notes") {
            if (letter == ' ') { x += 65f; continue }
            for (coordinates in glyphs.getValue(letter)) {
                val stroke = Ink.Stroke.builder()
                for (i in coordinates.indices step 2) {
                    stroke.addPoint(Ink.Point.create(x+coordinates[i]*80f, 20f+coordinates[i+1]*90f))
                }
                builder.addStroke(stroke.build())
            }
            x += 65f
        }
        val recognizer = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build())
        try {
            val result = Tasks.await(recognizer.recognize(builder.build()), 45, TimeUnit.SECONDS)
            val candidates = result.candidates.take(5)
            assertTrue("Installed actual model should return at least one nonempty candidate for synthetic ink", candidates.any { it.text.isNotBlank() })
            val scores = candidates.map { it.score }
            assertTrue("Actual candidate scores must be finite or absent", scores.all { it == null || it.isFinite() })
            // Deliberately don't infer certainty from rank when ML Kit returns no scores.
            Log.i("LayoutRegression", "ML Kit en-US genuine OCR candidates=" + candidates.map { it.text } + " scores=" + scores)
        } finally {
            recognizer.close()
        }
    }
}
