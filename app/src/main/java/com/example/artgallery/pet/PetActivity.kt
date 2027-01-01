package com.example.artgallery.pet

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import com.example.artgallery.MainActivity
import com.example.artgallery.R
import com.example.artgallery.theme.LauncherTheme

/**
 * Virtual Pet, a native Compose + Filament activity.
 *
 * Runs in its own `:pet` process (see AndroidManifest) so a Filament/GPU crash
 * cannot take down the Compose launcher. The activity is deliberately NOT
 * finished when the player goes back to the launcher: [navigateHome] reorders
 * the existing [MainActivity] to the front and leaves this screen (and its
 * Filament engine/model) stopped but alive, so reopening is instant and shows
 * the cached render. The process/engine are reclaimed by Android under memory
 * pressure; the heavy Filament teardown is intentionally never run on the UI
 * thread because Engine.destroy() blocks for seconds on this device.
 */
class PetActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    PetDiagnostics.mark(applicationContext, "PetActivity onCreate (pid=${android.os.Process.myPid()})")
    PetCrashLog.install(this)
    enableEdgeToEdge()
    WindowCompat.setDecorFitsSystemWindows(window, false)
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.TRANSPARENT
    setContent {
      LauncherTheme {
        PetScreen(onExit = { navigateHome() })
      }
    }
  }

  /** Back arrow and system back both keep the pet cached and show the launcher. */
  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    navigateHome()
  }

  private fun navigateHome() {
    PetDiagnostics.mark(applicationContext, "PetActivity navigateHome (keep pet cached)")
    val intent = Intent(this, MainActivity::class.java).apply {
      // Same task (we have an Activity context): bring the existing launcher
      // instance forward instead of creating a new one, leaving Pet stopped
      // but alive underneath so its render stays cached.
      addFlags(
        Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or
          Intent.FLAG_ACTIVITY_SINGLE_TOP,
      )
    }
    startActivity(intent)
    @Suppress("DEPRECATION")
    overridePendingTransition(R.anim.pet_launcher_enter, R.anim.pet_exit)
  }

  override fun onDestroy() {
    PetDiagnostics.mark(applicationContext, "PetActivity onDestroy finishing=$isFinishing")
    super.onDestroy()
  }
}
