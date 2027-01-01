package com.example.artgallery.pet

import android.app.Activity
import android.content.Context
import android.util.Log
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Captures a crash stack for the native Pet screen so it can be shown on the
 * next launch (the test phone is reached over KDE Connect, not adb).
 *
 * The handler writes to private SharedPreferences and then delegates to the
 * previous (default) handler, so normal crash behaviour is unchanged.
 */
object PetCrashLog {
  private const val PREFS = "pet_crash_log"
  private const val KEY_STACK = "last_stack"
  private const val TAG = "PetCrash"

  fun install(activity: Activity) {
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
      runCatching {
        val sw = StringWriter()
        PrintWriter(sw).use { throwable.printStackTrace(it) }
        val stack = "Thread: ${thread.name}\n${sw}"
        Log.e(TAG, "Pet screen crash", throwable)
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
          .edit()
          .putString(KEY_STACK, stack.take(12000))
          .apply()
      }
      previous?.uncaughtException(thread, throwable)
    }
  }

  fun read(context: Context): String? =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY_STACK, null)
      ?.takeIf { it.isNotBlank() }

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().remove(KEY_STACK).apply()
  }
}
