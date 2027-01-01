package com.example.artgallery.pet

import android.content.Context
import com.example.artgallery.LauncherStore
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native store for all Virtual Pet data, using the same key names as the old
 * WebView localStorage so [mirrorFromWebView] can carry everything across.
 */
object PetPrefs {
  private const val PREFS = "pet_state"
  private const val KEY_CARE = "pet_care_state"
  private const val KEY_AFFECTION = "pet_affection"
  private const val KEY_MEMORIES = "pet_memories_v1"
  private const val KEY_NAME = "pet_companion_name"

  const val DEFAULT_NAME = "Doggo"

  data class Care(
    var fullness: Int = 72,
    var energy: Int = 78,
    var joy: Int = 68,
    var bond: Int = 0,
  )

  data class Memory(
    val id: String,
    val text: String,
    val createdAt: Long = System.currentTimeMillis(),
  )

  fun care(context: Context): Care {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val bond = prefs.getInt(KEY_AFFECTION, 0)
    val raw = prefs.getString(KEY_CARE, null) ?: return Care(bond = maxOf(0, bond))
    return runCatching {
      val json = JSONObject(raw)
      Care(
        fullness = clampNeed(json.optInt("fullness", 72)),
        energy = clampNeed(json.optInt("energy", 78)),
        joy = clampNeed(json.optInt("joy", 68)),
        bond = maxOf(maxOf(0, bond), maxOf(0, json.optInt("bond", 0))),
      )
    }.getOrDefault(Care(bond = maxOf(0, bond)))
  }

  fun saveCare(context: Context, care: Care) {
    val json = JSONObject()
      .put("fullness", care.fullness)
      .put("energy", care.energy)
      .put("joy", care.joy)
      .put("bond", care.bond)
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString(KEY_CARE, json.toString())
      .putInt(KEY_AFFECTION, care.bond)
      .apply()
  }

  fun memories(context: Context): List<Memory> {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY_MEMORIES, null) ?: return emptyList()
    return runCatching {
      val array = JSONArray(raw)
      val result = mutableListOf<Memory>()
      for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val text = clean(item.optString("text")) ?: continue
        result.add(
          Memory(
            id = item.optString("id").ifBlank { newId() },
            text = text,
            createdAt = item.optLong("createdAt", System.currentTimeMillis()),
          )
        )
      }
      result
    }.getOrDefault(emptyList())
  }

  fun saveMemories(context: Context, memories: List<Memory>) {
    val array = JSONArray()
    memories.forEach { m ->
      array.put(JSONObject().put("id", m.id).put("text", m.text).put("createdAt", m.createdAt))
    }
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString(KEY_MEMORIES, array.toString())
      .apply()
  }

  fun companionName(context: Context): String {
    val stored = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY_NAME, null)
      ?.trim()
      ?.take(24)
      ?.ifEmpty { null }
    if (stored != null) return stored
    // The old WebView bridge mirrored renames into LauncherStore; use that as
    // the migration source before falling back to the default.
    val legacy = runCatching { LauncherStore.readCompanionName(context) }
      .getOrNull()
      ?.trim()
      ?.take(24)
      ?.ifEmpty { null }
    if (legacy != null) {
      saveCompanionName(context, legacy)
      return legacy
    }
    return DEFAULT_NAME
  }

  fun saveCompanionName(context: Context, raw: String) {
    val name = raw.trim().take(24).ifEmpty { DEFAULT_NAME }
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString(KEY_NAME, name)
      .apply()
    LauncherStore.saveCompanionName(context, name)
  }

  /** One-shot migration from the old WebView localStorage before pet JS is removed. */
  fun mirrorFromWebView(
    context: Context,
    careJson: String,
    affection: Int,
    memoriesJson: String,
    companionName: String,
    language: String,
  ) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val nativeCare = care(context)
    val webCare = runCatching {
      val json = JSONObject(careJson)
      Care(
        fullness = clampNeed(json.optInt("fullness", 72)),
        energy = clampNeed(json.optInt("energy", 78)),
        joy = clampNeed(json.optInt("joy", 68)),
        bond = maxOf(0, json.optInt("bond", 0)),
      )
    }.getOrNull()
    val merged = if (webCare == null || prefs.contains(KEY_CARE)) {
      nativeCare.copy(bond = maxOf(nativeCare.bond, webCare?.bond ?: 0, maxOf(0, affection)))
    } else {
      nativeCare.copy(
        fullness = webCare.fullness,
        energy = webCare.energy,
        joy = webCare.joy,
        bond = maxOf(nativeCare.bond, webCare.bond, maxOf(0, affection)),
      )
    }
    saveCare(context, merged)

    val webMemories = runCatching {
      val array = JSONArray(memoriesJson)
      val list = mutableListOf<Memory>()
      for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val text = clean(item.optString("text")) ?: continue
        list.add(
          Memory(
            id = item.optString("id").ifBlank { newId() },
            text = text,
            createdAt = item.optLong("createdAt", System.currentTimeMillis()),
          )
        )
      }
      list
    }.getOrDefault(emptyList())
    val seen = memories(context).map { it.text.lowercase() }.toMutableSet()
    val mergedMemories = memories(context).toMutableList()
    webMemories.forEach { m ->
      if (seen.add(m.text.lowercase())) mergedMemories.add(m)
    }
    saveMemories(context, mergedMemories)

    if (!prefs.contains(KEY_NAME) && companionName.isNotBlank()) {
      saveCompanionName(context, companionName)
    }
    if (PetServices.language(context) == "en" && language == "ur") {
      PetServices.setLanguage(context, language)
    }
  }

  fun clampNeed(value: Int): Int = value.coerceIn(0, 100)

  fun clean(raw: String?): String? =
    raw?.replace(Regex("\\s+"), " ")?.trim()?.take(280)?.ifEmpty { null }

  fun newId(): String = "m-${System.currentTimeMillis().toString(36)}-" +
    ( kotlin.random.Random.nextInt(0, 36 * 36 * 36 * 36 * 36) ).toString(36).padStart(5, '0')
}
