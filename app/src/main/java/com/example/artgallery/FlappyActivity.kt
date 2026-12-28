package com.example.artgallery

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.example.artgallery.flappy.FlappyScreen
import com.example.artgallery.theme.LauncherTheme

/**
 * Flappy Bird, now a native Compose activity rather than a WebView page.
 * Fullscreen matches the web build's AndroidBridge.enterFullscreen(); leaving
 * with the system back button returns to the Compose launcher.
 */
class FlappyActivity : ComponentActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    WindowCompat.setDecorFitsSystemWindows(window, false)
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.TRANSPARENT
    setContent {
      LauncherTheme {
        FlappyScreen()
      }
    }
  }

  override fun onResume() {
    super.onResume()
    WindowInsetsControllerCompat(window, window.decorView).hide(
      WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    )
  }

  override fun onPause() {
    WindowInsetsControllerCompat(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
    super.onPause()
  }
}
