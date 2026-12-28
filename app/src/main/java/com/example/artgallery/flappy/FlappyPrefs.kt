package com.example.artgallery.flappy

import android.content.Context

/** Mirrors the web build's two Flappy preferences so scores and themes survive the port. */
object FlappyPrefs {
  private const val PREFS = "flappy"
  private const val KEY_BEST = "flappy_best_score"
  private const val KEY_THEME = "flappy_theme"

  fun bestScore(context: Context): Int =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getInt(KEY_BEST, 0)

  fun saveBestScore(context: Context, score: Int) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putInt(KEY_BEST, score).apply()
  }

  fun themeId(context: Context): String =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY_THEME, "classic").orEmpty().ifEmpty { "classic" }

  fun saveTheme(context: Context, id: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putString(KEY_THEME, id).apply()
  }

  /** Called once from the WebView bridge before the JS game is removed. */
  fun mirrorFromWebView(context: Context, best: Int, theme: String) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    prefs.edit()
      .putInt(KEY_BEST, maxOf(best, prefs.getInt(KEY_BEST, 0)))
      .putString(KEY_THEME, if (FlappyThemes.all.any { it.id == theme }) theme else prefs.getString(KEY_THEME, "classic"))
      .apply()
  }
}
