package com.example.artgallery

import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat
import com.example.artgallery.theme.LauncherTheme
import com.example.artgallery.ui.home.HomeScreen
import io.github.juanluci.starling.LauncherActivity

/**
 * The launcher.
 *
 * This used to be a WebView pointed at `assets/index.html`, which meant the home
 * screen was HTML and every game was a page inside it. It is Compose now:
 * Flappy Bird runs natively in [FlappyActivity], Chess opens in
 * [GameWebViewActivity] at `#chess`, Virtual Pet runs natively through
 * [com.example.artgallery.pet.PetActivity], and Starling runs in its own
 * process so a native crash cannot take this launcher down.
 *
 * The web bundle's own launcher page is still in the APK. It is not reachable
 * from here on purpose; see [GameWebViewActivity] for how leaving a game comes
 * back to this screen rather than that one.
 *
 * The companion name the player picks in the pet game shows up here on the pet
 * card as soon as they come back: [LauncherStore] mirrors it into a
 * cross-process file on every change, and [onResume] re-reads it.
 */
class MainActivity : ComponentActivity() {

  private var companionName by mutableStateOf("")

  /** Starling ships only arm64 libraries; the Compose and WebView games are universal. */
  private val starlingSupported: Boolean
    get() = Build.SUPPORTED_ABIS.any { it.equals("arm64-v8a", ignoreCase = true) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    // Edge-to-edge dark shell, matching the launcher's background so there is
    // no white flash between the splash and the first Compose frame.
    WindowCompat.setDecorFitsSystemWindows(window, false)
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.TRANSPARENT

    companionName = LauncherStore.readCompanionName(this)
    AppUpdater.check(this)
    // Remove stale Starling module/update/cache data left by older installs.
    AppMaintenance.onLaunch(this)

    setContent {
      LauncherTheme {
        Surface(modifier = Modifier.fillMaxSize()) {
          HomeScreen(
            companionName = companionName,
            starlingSupported = starlingSupported,
            onOpen = ::openGame,
          )
        }
      }
    }
  }

  override fun onResume() {
    super.onResume()
    // Coming back from a game: the player may have renamed the companion.
    companionName = LauncherStore.readCompanionName(this)
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    // The cached Pet screen can sit underneath the launcher in this task;
    // popping the launcher would reveal it. Minimize the whole task instead,
    // which keeps every game's state and returns to the phone home screen.
    moveTaskToBack(true)
  }

  private fun openGame(game: GameEntry) {
    when (game.kind) {
      GameKind.Web ->
        startActivity(
          Intent(this, GameWebViewActivity::class.java)
            .putExtra(GameCatalog.EXTRA_GAME_ID, game.id)
        )

      GameKind.NativeFlappy ->
        startActivity(Intent(this, FlappyActivity::class.java))

      GameKind.NativePet -> {
        // If the pet screen is still alive (Back keeps it cached), reorder the
        // existing instance forward instead of creating a second engine.
        startActivity(
          Intent(this, com.example.artgallery.pet.PetActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
        @Suppress("DEPRECATION")
        overridePendingTransition(R.anim.pet_enter, R.anim.pet_launcher_exit)
      }

      GameKind.NativeStarling ->
        // The card is disabled without arm64; this is a belt-and-braces guard.
        if (starlingSupported) {
          // The launcher copies anything opened with Starling into its import
          // inbox, then starts the game in the :starling process.
          startActivity(Intent(this, LauncherActivity::class.java))
        }
    }
  }
}
