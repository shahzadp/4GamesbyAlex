package com.example.artgallery

import android.content.Context
import java.io.File

/**
 * A tiny two-way bridge between the games and the Compose launcher.
 *
 * The games keep their own state, and the launcher only needs one value: the
 * companion's name. The Virtual Pet runs in its own `:pet` process, and
 * SharedPreferences with MODE_PRIVATE is cached per process, so a rename made
 * in `:pet` would not be visible to the launcher's cached SharedPreferences
 * even after onResume(). The current name therefore lives in a small atomic
 * app-private file as well; both processes read that file directly. The old
 * `launcher` preference is still written for backwards compatibility and as a
 * migration source for existing installs.
 */
object LauncherStore {
  private const val PREFS = "launcher"
  private const val KEY_COMPANION_NAME = "companion_name"
  private const val FILE_NAME = "launcher_companion_name.txt"
  private const val MAX_NAME_CHARS = 24

  /** Called whenever the companion is renamed, from any process. */
  fun saveCompanionName(context: Context, name: String) {
    val safe = sanitize(name)
    writeCrossProcessName(context, safe)
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_COMPANION_NAME, safe)
      .apply()
  }

  /** Empty string when the player has never named the companion. */
  fun readCompanionName(context: Context): String {
    val sharedFile = File(context.filesDir, FILE_NAME)
    if (sharedFile.isFile) {
      return runCatching { sanitize(sharedFile.readText(Charsets.UTF_8)) }
        .getOrDefault("")
    }
    val legacy = sanitize(
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .getString(KEY_COMPANION_NAME, "")
        .orEmpty()
    )
    if (legacy.isNotEmpty()) writeCrossProcessName(context, legacy)
    return legacy
  }

  private fun sanitize(raw: String): String = raw.trim().take(MAX_NAME_CHARS)

  /** Atomic rename keeps the other process from ever seeing a half-written name. */
  private fun writeCrossProcessName(context: Context, safe: String) {
    val dir = context.filesDir
    val target = File(dir, FILE_NAME)
    val tmp = File(dir, "$FILE_NAME.tmp")
    runCatching {
      tmp.writeText(safe, Charsets.UTF_8)
      if (!tmp.renameTo(target)) {
        target.writeText(safe, Charsets.UTF_8)
        tmp.delete()
      }
    }.onFailure {
      runCatching { target.writeText(safe, Charsets.UTF_8) }
      runCatching { tmp.delete() }
    }
  }
}
