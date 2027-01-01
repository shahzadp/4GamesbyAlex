package com.example.artgallery.pet

import android.content.Context
import android.speech.tts.TextToSpeech
import android.util.Log
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.util.Locale
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject

private const val TAG = "PetServices"
private const val MODEL = "openai/gpt-4o-mini"

/**
 * Shared native services for Virtual Pet: encrypted OpenRouter key, language
 * preference, text-to-speech and chat requests. Kept in the same preferences
 * and AndroidKeyStore alias as the WebView bridge so saved keys and language
 * carry straight over to the Compose pet.
 */
object PetServices {
  private const val KEY_ALIAS = "virtual_pet_openrouter_key"
  private const val KEY_PREFS = "pet_secure_store"
  private const val KEY_IV = "openrouter_key_iv"
  private const val KEY_VALUE = "openrouter_key_encrypted"
  private const val LANG_PREFS = "pet_preferences"
  private const val LANG_KEY = "pet_language"

  fun saveApiKey(context: Context, apiKey: String): Boolean {
    if (apiKey.isBlank() || apiKey.length > 512) return false
    return runCatching {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, encryptionKey())
      val encrypted = cipher.doFinal(apiKey.toByteArray(Charsets.UTF_8))
      context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE).edit()
        .putString(KEY_IV, Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
        .putString(KEY_VALUE, Base64.encodeToString(encrypted, Base64.NO_WRAP))
        .commit()
    }.getOrDefault(false)
  }

  fun loadApiKey(context: Context): String? = runCatching {
    val prefs = context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE)
    val iv = prefs.getString(KEY_IV, null) ?: return null
    val encrypted = prefs.getString(KEY_VALUE, null) ?: return null
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      Cipher.DECRYPT_MODE,
      encryptionKey(),
      GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP))
    )
    String(cipher.doFinal(Base64.decode(encrypted, Base64.NO_WRAP)), Charsets.UTF_8)
  }.getOrNull()

  fun hasApiKey(context: Context): Boolean = !loadApiKey(context).isNullOrBlank()

  fun removeApiKey(context: Context): Boolean =
    context.getSharedPreferences(KEY_PREFS, Context.MODE_PRIVATE).edit()
      .remove(KEY_IV)
      .remove(KEY_VALUE)
      .commit()

  fun language(context: Context): String =
    context.getSharedPreferences(LANG_PREFS, Context.MODE_PRIVATE)
      .getString(LANG_KEY, "en")
      .orEmpty()
      .let { if (it == "ur") "ur" else "en" }

  fun setLanguage(context: Context, language: String) {
    val normalized = if (language == "ur") "ur" else "en"
    context.getSharedPreferences(LANG_PREFS, Context.MODE_PRIVATE).edit()
      .putString(LANG_KEY, normalized)
      .apply()
  }

  private fun encryptionKey(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(
      KeyGenParameterSpec.Builder(
        KEY_ALIAS,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setRandomizedEncryptionRequired(true)
        .build()
    )
    return generator.generateKey()
  }

  /** One background thread for OpenRouter calls, shared by the app process. */
  private val apiExecutor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "pet-openrouter").apply { isDaemon = true }
  }

  fun ask(
    context: Context,
    messages: List<Pair<String, String>>,
    onResult: (reply: String?, error: String?) -> Unit,
  ) {
    val apiKey = loadApiKey(context)
    if (apiKey.isNullOrBlank()) {
      onResult(null, "Check the saved API key and model, then try again.")
      return
    }
    apiExecutor.execute {
      var connection: HttpURLConnection? = null
      try {
        val body = JSONObject()
          .put("model", MODEL)
          .put("messages", JSONArray().apply {
            messages.forEach { (role, content) ->
              put(JSONObject().put("role", role).put("content", content))
            }
          })
          .put("max_tokens", 1500)
        connection = URL("https://openrouter.ai/api/v1/chat/completions").openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 15000
        connection.readTimeout = 60000
        connection.doOutput = true
        connection.setRequestProperty("Authorization", "Bearer $apiKey")
        connection.setRequestProperty("Content-Type", "application/json")
        connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }

        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val response = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        if (code !in 200..299) {
          val apiMessage = runCatching {
            JSONObject(response).optJSONObject("error")?.optString("message")
          }.getOrNull()?.takeIf { it.isNotBlank() }
          onResult(null, apiMessage?.take(240) ?: "OpenRouter returned HTTP $code.")
          return@execute
        }
        val reply = JSONObject(response)
          .optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")
          ?.optString("content")?.trim().orEmpty()
        onResult(
          reply.ifBlank { "I am here with you. What else would you like to know?" },
          null
        )
      } catch (e: Exception) {
        Log.w(TAG, "OpenRouter request failed", e)
        onResult(null, "Could not reach OpenRouter. Check your connection, key, and model.")
      } finally {
        connection?.disconnect()
      }
    }
  }
}

/**
 * TextToSpeech wrapper. The engine is created when the pet screen opens
 * ([warmUp]) rather than on the first reply, so the (often noticeable) service
 * bind/init latency is paid up front. The language is only re-applied when it
 * actually changes.
 */
class PetVoice(private val context: Context) {
  private var tts: TextToSpeech? = null
  private var ready = false
  private var pending: String? = null
  private var appliedLanguage: String? = null

  init {
    warmUp()
  }

  /** Creates the TTS engine early; safe to call more than once. */
  fun warmUp() {
    if (tts != null) return
    tts = TextToSpeech(context.applicationContext) { result ->
      if (result == TextToSpeech.SUCCESS) {
        ready = true
        applyLanguage(PetServices.language(context))
        pending?.let { queued ->
          tts?.speak(queued, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
        }
        pending = null
      }
    }
  }

  private fun localeFor(language: String): Locale =
    if (language == "ur") Locale.forLanguageTag("ur-PK") else Locale.US

  private fun applyLanguage(language: String) {
    if (appliedLanguage == language) return
    appliedLanguage = language
    runCatching { tts?.language = localeFor(language) }
  }

  fun speak(text: String) {
    val trimmed = text.take(1200)
    val language = PetServices.language(context)
    val engine = tts
    if (engine != null && ready) {
      applyLanguage(language)
      engine.speak(trimmed, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
      return
    }
    // Engine still binding: remember the latest utterance and play it on init.
    pending = trimmed
    if (engine == null) warmUp()
  }

  fun stop() {
    runCatching { tts?.stop() }
  }

  fun release() {
    runCatching { tts?.stop() }
    runCatching { tts?.shutdown() }
    tts = null
    ready = false
    pending = null
    appliedLanguage = null
  }

  private companion object {
    const val UTTERANCE_ID = "virtual-pet"
  }
}
