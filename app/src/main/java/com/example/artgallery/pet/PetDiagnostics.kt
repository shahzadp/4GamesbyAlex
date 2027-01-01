package com.example.artgallery.pet

import android.content.Context
import java.io.File

/**
 * Tiny append-only breadcrumb log for the native Pet screen.
 *
 * Filament/EGL crashes on activity reopen can be native (SIGSEGV), which the
 * Java uncaught-exception handler cannot capture. Every [mark] is flushed to
 * disk immediately, so the last breadcrumb before a native abort localises the
 * failing step. The Settings screen shows and shares this log.
 */
object PetDiagnostics {
  private const val FILE_NAME = "pet_diagnostics.log"
  private const val MAX_CHARS = 24_000
  private val lock = Any()

  fun mark(context: Context, message: String) {
    runCatching {
      val line = "${System.currentTimeMillis()}  $message\n"
      synchronized(lock) {
        val file = File(context.filesDir, FILE_NAME)
        file.appendText(line, Charsets.UTF_8)
        if (file.length() > 48_000) {
          val tail = file.readText(Charsets.UTF_8).takeLast(MAX_CHARS)
          file.writeText(tail, Charsets.UTF_8)
        }
      }
    }
  }

  fun read(context: Context): String = runCatching {
    val file = File(context.filesDir, FILE_NAME)
    if (file.exists()) file.readText(Charsets.UTF_8).takeLast(MAX_CHARS)
    else "(no diagnostics recorded yet)"
  }.getOrDefault("(diagnostics unreadable)")

  fun clear(context: Context) {
    runCatching {
      synchronized(lock) {
        File(context.filesDir, FILE_NAME).delete()
      }
    }
  }
}
