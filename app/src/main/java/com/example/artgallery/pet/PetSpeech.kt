package com.example.artgallery.pet

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.util.Locale

/**
 * Native speech-to-text for the pet's microphone button, replacing the
 * Web Speech API / AndroidBridge.listenForPet path.
 */
class PetSpeech(private val context: Context) {
  private var recognizer: SpeechRecognizer? = null

  val isAvailable: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

  fun listen(language: String, onResult: (String?) -> Unit, onError: (String) -> Unit) {
    if (!SpeechRecognizer.isRecognitionAvailable(context)) {
      onError("Voice input is not available on this device.")
      return
    }
    runCatching { recognizer?.destroy() }
    val sr = SpeechRecognizer.createSpeechRecognizer(context)
    recognizer = sr
    sr.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {}
      override fun onBeginningOfSpeech() {}
      override fun onRmsChanged(rmsdB: Float) {}
      override fun onBufferReceived(buffer: ByteArray?) {}
      override fun onEndOfSpeech() {}
      override fun onPartialResults(partialResults: Bundle?) {}
      override fun onEvent(eventType: Int, params: Bundle?) {}

      override fun onError(error: Int) {
        onError("Voice input failed. Try again or type your question.")
      }

      override fun onResults(results: Bundle?) {
        val text = results
          ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
          ?.firstOrNull()
          ?.trim()
          ?.takeIf { it.isNotEmpty() }
        onResult(text)
      }
    })

    val locale = if (language == "ur") "ur-PK" else Locale.US.toLanguageTag()
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    }
    sr.startListening(intent)
  }

  fun destroy() {
    runCatching { recognizer?.stopListening() }
    runCatching { recognizer?.cancel() }
    runCatching { recognizer?.destroy() }
    recognizer = null
  }
}
