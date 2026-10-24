package menutranslator.app

import android.content.Context
import android.net.Uri
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import kotlinx.coroutines.tasks.await
import menutranslator.core.CurrencyConverter
import menutranslator.core.MenuParser
import menutranslator.core.TextLine

data class MenuRow(val original: String, val translated: String, val originalPrice: String, val converted: String?, val doubtful: Boolean)

/** Tahap 1: foto menu Jepang -> Inggris -> AUD. Kurs di sini tetap (contoh) sampai RateRepository dibuat. */
class MenuReader(private val context: Context) {
    private val recognizer = TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build())
    private val translator = Translation.getClient(
        TranslatorOptions.Builder()
            .setSourceLanguage(TranslateLanguage.JAPANESE)
            .setTargetLanguage(TranslateLanguage.ENGLISH)
            .build(),
    )
    private val converter = CurrencyConverter(mapOf("JPY" to 0.0102), "AUD")

    suspend fun read(uri: Uri): List<MenuRow> {
        translator.downloadModelIfNeeded().await()
        val result = recognizer.process(InputImage.fromFilePath(context, uri)).await()
        val lines = result.textBlocks.flatMap { it.lines }.mapNotNull { l ->
            l.boundingBox?.let { TextLine(l.text, it.left, it.top, it.right, it.bottom) }
        }
        return MenuParser("JPY").parse(lines).map {
            MenuRow(
                original = it.name.text,
                translated = translator.translate(it.name.text).await(),
                originalPrice = it.price.raw,
                converted = converter.format(it),
                doubtful = it.doubtful,
            )
        }
    }
}
