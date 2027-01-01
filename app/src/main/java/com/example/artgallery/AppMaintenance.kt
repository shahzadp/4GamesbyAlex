package com.example.artgallery

import android.content.Context
import android.util.Log
import java.io.File

/**
 * Reclaims space that otherwise accumulates around the bundled Starling game
 * across app updates, without touching anything the player created.
 *
 * Android replaces the APK and its native libraries on update but keeps the
 * app's data directory. Starling then leaves behind versioned, now-invalid
 * module artifacts:
 *  - `files/native/<KEY>/`  downloaded native-mod game libraries, valid only
 *    for the exact APK install stamp + version ([NativeMods] checks both).
 *    After an update every older build is orphaned but its directory (with a
 *    large `.so`) was never removed.
 *  - `files/updates/` APK installers (this app's updater and Starling's).
 *  - `files/performance/starling-diagnostics-*.zip` exported bug reports.
 *  - `files/import-inbox/`  transient import staging.
 *  - the cache directories.
 *
 * Player content is NEVER deleted: `files/starling/` (saves, resource packs,
 * mods, options), the shared `/sdcard/Starling` folder, sign-ins, the
 * `native` control files (`current`, `build-server`, …) and installed GPU
 * drivers (`files/gpu-drivers/`, kept for the next driver pick).
 *
 * Runs once per installed versionCode from the launcher.
 */
object AppMaintenance {
  private const val TAG = "AppMaintenance"
  private const val PREFS = "app_maintenance"
  private const val KEY_DONE_VERSION = "maintained_version_code"

  /** Call from the launcher onCreate. Runs the prune off the UI thread once per update. */
  fun onLaunch(context: Context) {
    val app = context.applicationContext
    val current = try {
      app.packageManager.getPackageInfo(app.packageName, 0).longVersionCode
    } catch (_: Throwable) {
      0L
    }
    if (current <= 0L) return
    val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val done = prefs.getLong(KEY_DONE_VERSION, 0L)
    if (current <= done) return

    Thread({
      var freed = 0L
      try {
        freed = prune(app)
      } catch (t: Throwable) {
        Log.w(TAG, "maintenance failed", t)
      }
      Log.i(TAG, "post-update cleanup freed ~${freed / 1024} KiB for version $current")
      prefs.edit().putLong(KEY_DONE_VERSION, current).apply()
    }, "app-maintenance").start()
  }

  /** Best-effort recursive delete; returns bytes removed. */
  private fun deleteQuietly(file: File): Long {
    if (!file.exists()) return 0L
    var bytes = 0L
    runCatching {
      if (file.isDirectory) {
        file.walkTopDown().filter { it.isFile }.forEach { bytes += it.length() }
      } else if (file.isFile) {
        bytes = file.length()
      }
      file.deleteRecursively()
    }
    return bytes
  }

  private fun prune(context: Context): Long {
    val files = context.filesDir
    var freed = 0L

    // 1) Orphaned native-mod module builds. Each child directory of
    //    files/native is one downloaded build; remove all of them after an APK
    //    update (the new install stamp invalidates them). Plain-file control
    //    markers (current/starts/build-server/notice) are left in place.
    File(files, "native").listFiles()?.forEach { child ->
      if (child.isDirectory) freed += deleteQuietly(child)
    }

    // 2) Downloaded installer APKs are obsolete once the update is installed.
    File(files, "updates").listFiles()?.forEach { f ->
      if (f.isFile && f.name.endsWith(".apk", ignoreCase = true)) freed += deleteQuietly(f)
    }

    // 3) Exported diagnostic bundles: keep the newest, drop the rest.
    File(files, "performance").listFiles()
      ?.filter { it.isFile && it.name.matches(Regex("starling-diagnostics-\\d+\\.zip")) }
      ?.sortedByDescending { it.name }
      ?.drop(1)
      ?.forEach { freed += deleteQuietly(it) }

    // 4) Transient import staging.
    File(files, "import-inbox").listFiles()?.forEach { freed += deleteQuietly(it) }

    // 5) Regenerable caches (never the game folder or user files).
    context.cacheDir?.listFiles()?.forEach { freed += deleteQuietly(it) }
    context.externalCacheDir?.listFiles()?.forEach { freed += deleteQuietly(it) }

    return freed
  }
}
