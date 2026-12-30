package expo.modules.bergamottranslator

import android.icu.text.BreakIterator
import android.icu.util.ULocale
import android.net.Uri
import androidx.core.net.toFile
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

class ExpoBergamotTranslatorModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("ExpoBergamotTranslator")

      Constant("isAvailable") { BergamotEngine.isAvailable }

      Function("splitSentences") { text: String, language: String ->
        val iterator = BreakIterator.getSentenceInstance(ULocale.forLanguageTag(language))
        iterator.setText(text)
        val sentences = mutableListOf<String>()
        var start = iterator.first()
        var end = iterator.next()
        while (end != BreakIterator.DONE) {
          sentences.add(text.substring(start, end))
          start = end
          end = iterator.next()
        }
        sentences
      }

      AsyncFunction("sha256Async") Coroutine { uri: String ->
        withContext(Dispatchers.IO) { sha256(Uri.parse(uri).toFile()) }
      }

      AsyncFunction("translateAsync") Coroutine { route: List<ModelFiles>, sentences: List<String> ->
        withContext(Dispatchers.Default) {
          BergamotEngine.translate(route.flatMap { it.paths() }, sentences)
        }
      }

      AsyncFunction("unloadAsync") Coroutine { ->
        withContext(Dispatchers.Default) { BergamotEngine.unload() }
      }
    }

  private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        digest.update(buffer, 0, count)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}

/** `file://` URIs of one language direction's files. */
class ModelFiles : Record {
  @Field
  val model: String = ""

  @Field
  val lex: String = ""

  @Field
  val sourceVocab: String = ""

  @Field
  val targetVocab: String = ""

  fun paths() = listOf(model, lex, sourceVocab, targetVocab).map { Uri.parse(it).toFile().path }
}
