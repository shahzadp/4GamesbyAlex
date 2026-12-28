package com.example.artgallery.flappy

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.example.artgallery.R
import kotlin.math.abs
import kotlin.math.min

private val ArcadeFont = FontFamily(Font(R.font.press_start_2p))
private val Gold = Color(0xFFF59E0B)
private val DarkGold = Color(0xFFB45309)
private val CardDark = Color(0xFF141826)
private val PanelText = Color(0xFFEEF1FB)
private val ActiveGreen = Color(0xFF35D99A)

/** Tap target with no Material ripple, matching the web build's canvas. */
@Composable
private fun Modifier.tapClickable(onClick: () -> Unit): Modifier {
  val interactionSource = remember { MutableInteractionSource() }
  return clickable(interactionSource = interactionSource, indication = null, onClick = onClick)
}

@Composable
fun FlappyScreen() {
  val context = LocalContext.current
  val audio = remember { FlappyAudio(context) }
  var highScore by remember { mutableIntStateOf(FlappyPrefs.bestScore(context)) }
  val engine = remember {
    FlappyEngine(
      highScore = FlappyPrefs.bestScore(context),
      themeId = FlappyPrefs.themeId(context)
    )
  }
  val decor = remember { FlappyDecorState(engine) }
  var tick by remember { mutableLongStateOf(0L) }
  var alpha by remember { mutableFloatStateOf(0f) }
  var customizeOpen by remember { mutableStateOf(false) }
  var paused by remember { mutableStateOf(false) }

  DisposableEffect(engine, audio) {
    engine.onFlap = { audio.flap() }
    engine.onScore = {
      audio.score()
      if (engine.score > highScore) {
        highScore = engine.score
        FlappyPrefs.saveBestScore(context, highScore)
      }
    }
    engine.onHit = { audio.hit() }
    onDispose {
      FlappyPrefs.saveBestScore(context, engine.highScore)
      FlappyPrefs.saveTheme(context, engine.themeId)
      audio.release()
    }
  }

  LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { paused = true }
  LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { paused = false }

  LaunchedEffect(paused) {
    if (paused) return@LaunchedEffect
    var last = 0L
    var accumulator = 0.0
    while (true) {
      val frame = withFrameNanos { it }
      val nowMs = frame / 1_000_000L
      if (last == 0L) last = nowMs
      accumulator += min((nowMs - last) / 1000.0, 0.25)
      last = nowMs
      var steps = 0
      while (accumulator >= FlappyEngine.STEP && steps < 15) {
        engine.step(nowMs)
        accumulator -= FlappyEngine.STEP
        steps++
      }
      if (steps >= 15) accumulator = 0.0
      decor.advance(nowMs / 1000.0)
      alpha = (accumulator / FlappyEngine.STEP).toFloat().coerceIn(0f, 1f)
      tick = nowMs
    }
  }

  fun flapOrStart() {
    when (engine.state) {
      FlappyEngine.State.IDLE -> { engine.start(); engine.jump(); audio.start() }
      FlappyEngine.State.PLAYING -> engine.jump()
      FlappyEngine.State.GAMEOVER -> { engine.reset(); engine.start(); engine.jump(); audio.start() }
    }
    tick = System.currentTimeMillis()
  }

  // Fullscreen, matching the web build's fullscreen-active stage: no cabinet
  // chrome, no outer padding, no bottom bar (Customize lives in the overlays).
  // The world height follows the screen aspect ratio so the art fills the
  // display instead of sitting in a 360x520 letterbox.
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color.Black)
      .onSizeChanged { size ->
        if (size.width > 0 && size.height > 0) {
          val wanted = size.height.toFloat() * engine.width / size.width
          if (abs(wanted - engine.height) > 0.5f) {
            engine.resize(wanted)
            tick = System.currentTimeMillis()
          }
        }
      }
  ) {
    // Taps on the canvas are siblings of the overlays, not ancestors, so a tap
    // on an overlay button never also triggers a flap.
    FlappyCanvas(engine, decor, alpha, tick, Modifier.fillMaxSize().tapClickable { flapOrStart() })

    if (engine.state == FlappyEngine.State.IDLE && !customizeOpen) {
      StartOverlay(onPlay = ::flapOrStart, onCustomize = { customizeOpen = true })
    } else if (engine.state == FlappyEngine.State.GAMEOVER && !customizeOpen) {
      GameOverOverlay(
        score = engine.score,
        best = engine.highScore,
        newBest = engine.newBest,
        onAgain = ::flapOrStart,
        onCustomize = { customizeOpen = true }
      )
    }
    if (customizeOpen) {
      CustomizeSheet(
        selected = engine.themeId,
        onSelect = { id ->
          engine.setTheme(id)
          FlappyPrefs.saveTheme(context, id)
          decor.ensure(engine.theme.decor)
          tick = System.currentTimeMillis()
        },
        onClose = { customizeOpen = false }
      )
    }
  }
}

@Composable
private fun StartOverlay(onPlay: () -> Unit, onCustomize: () -> Unit) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color(0xD90A0C13)),
    contentAlignment = Alignment.Center
  ) {
    // Backdrop tap target is a sibling of the button column so pressing a
    // button fires only that button once.
    Box(Modifier.matchParentSize().tapClickable { onPlay() })
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
      Text(
        "FLAPPY BIRD", fontFamily = ArcadeFont, fontSize = 22.sp, color = Color(0xFFFACC15)
      )
      Spacer(Modifier.height(20.dp))
      Text(
        "Tap screen to flap", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFCBD5E1),
        modifier = Modifier
          .background(Color(0x1AFFFFFF), RoundedCornerShape(50))
          .padding(horizontal = 16.dp, vertical = 8.dp)
      )
      Spacer(Modifier.height(24.dp))
      ArcadeButton("TAP TO FLY", onClick = onPlay)
      Spacer(Modifier.height(10.dp))
      GhostButton("Customize", onClick = onCustomize)
    }
  }
}

@Composable
private fun GameOverOverlay(
  score: Int, best: Int, newBest: Boolean,
  onAgain: () -> Unit, onCustomize: () -> Unit
) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color(0xD90A0C13)),
    contentAlignment = Alignment.Center
  ) {
    Box(Modifier.matchParentSize().tapClickable { onAgain() })
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
      Text("GAME OVER", fontFamily = ArcadeFont, fontSize = 23.sp, color = Color(0xFFEF4444))
      if (newBest && score > 0) {
        Spacer(Modifier.height(14.dp))
        Text(
          "NEW BEST!", fontFamily = ArcadeFont, fontSize = 12.sp, color = Color(0xFF3A2400),
          modifier = Modifier
            .background(Brush.linearGradient(listOf(Color(0xFFFEF08A), Gold)), RoundedCornerShape(50))
            .border(2.dp, Color(0xFFFFF7ED), RoundedCornerShape(50))
            .padding(horizontal = 18.dp, vertical = 5.dp)
        )
      }
      Spacer(Modifier.height(20.dp))
      Column(
        modifier = Modifier
          .background(Color(0x14FFFFFF), RoundedCornerShape(10.dp))
          .border(0.5.dp, Color(0x1AFFFFFF), RoundedCornerShape(10.dp))
          .padding(horizontal = 28.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
      ) {
        ScoreRow("SCORE", score.toString())
        ScoreRow("BEST", best.toString())
      }
      Spacer(Modifier.height(24.dp))
      ArcadeButton("PLAY AGAIN", onClick = onAgain)
      Spacer(Modifier.height(10.dp))
      GhostButton("Customize", onClick = onCustomize)
    }
  }
}

@Composable
private fun ScoreRow(label: String, value: String) {
  Row(
    Modifier.width(184.dp),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.CenterVertically
  ) {
    Text(label, fontFamily = ArcadeFont, fontSize = 11.sp, color = Color(0xFF94A3B8))
    Text(value, fontFamily = ArcadeFont, fontSize = 16.sp, color = Color(0xFFFACC15))
  }
}

@Composable
private fun ArcadeButton(label: String, onClick: () -> Unit) {
  Text(
    label, fontFamily = ArcadeFont, fontSize = 13.sp, color = Color.Black,
    modifier = Modifier
      .shadow(4.dp, RoundedCornerShape(8.dp), spotColor = DarkGold)
      .background(Gold, RoundedCornerShape(8.dp))
      .tapClickable { onClick() }
      .padding(horizontal = 26.dp, vertical = 14.dp)
  )
}

@Composable
private fun GhostButton(label: String, onClick: () -> Unit) {
  Text(
    "✦  $label", fontFamily = ArcadeFont, fontSize = 9.sp, color = Color(0xD1FFFFFF),
    modifier = Modifier
      .background(Color(0x17FFFFFF), RoundedCornerShape(50))
      .border(0.5.dp, Color(0x2EFFFFFF), RoundedCornerShape(50))
      .tapClickable { onClick() }
      .padding(horizontal = 18.dp, vertical = 9.dp)
  )
}

@Composable
private fun CustomizeSheet(
  selected: String,
  onSelect: (String) -> Unit,
  onClose: () -> Unit
) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color(0xBD05070E)),
    contentAlignment = Alignment.Center
  ) {
    Box(Modifier.matchParentSize().tapClickable { onClose() })
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .padding(12.dp)
        .background(CardDark, RoundedCornerShape(20.dp))
        .border(0.5.dp, Color(0x1AFFFFFF), RoundedCornerShape(20.dp))
        .padding(12.dp)
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Column {
          Text("Cosmetics", fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, color = Color(0xFFFBBF24))
          Text("Pick your look", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = PanelText)
        }
        Box(
          modifier = Modifier
            .size(32.dp)
            .background(Color(0x14FFFFFF), RoundedCornerShape(9.dp))
            .border(0.5.dp, Color(0x29FFFFFF), RoundedCornerShape(9.dp))
            .tapClickable { onClose() },
          contentAlignment = Alignment.Center
        ) {
          Text("✕", fontSize = 13.sp, color = PanelText)
        }
      }
      Spacer(Modifier.height(6.dp))
      Text(
        "Each set bundles the sky, bird, pipes and ground so the look always matches.",
        fontSize = 10.sp, color = Color(0x8CEEF1FB)
      )
      Spacer(Modifier.height(10.dp))
      LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        verticalArrangement = Arrangement.spacedBy(7.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp)
      ) {
        items(FlappyThemes.all) { theme ->
          ThemeCard(theme, active = theme.id == selected, onClick = { onSelect(theme.id) })
        }
      }
    }
  }
}

@Composable
private fun ThemeCard(theme: FlappyTheme, active: Boolean, onClick: () -> Unit) {
  Column(
    modifier = Modifier
      .clip(RoundedCornerShape(13.dp))
      .background(Color(0x0DFFFFFF))
      .border(
        if (active) 2.dp else 0.5.dp,
        if (active) ActiveGreen else Color(0x1AFFFFFF),
        RoundedCornerShape(13.dp)
      )
      .tapClickable { onClick() }
  ) {
    Box(
      modifier = Modifier
        .fillMaxWidth()
        .height(62.dp)
        .background(Brush.verticalGradient(listOf(theme.swatchSky1, theme.swatchSky2, theme.swatchGrass)))
    ) {
      Box(
        Modifier
          .align(Alignment.TopEnd)
          .padding(top = 10.dp, end = 12.dp)
          .size(15.dp)
          .background(theme.swatchSun, CircleShape)
      )
      Box(
        Modifier
          .align(Alignment.BottomEnd)
          .padding(bottom = 10.dp, end = 12.dp)
          .size(width = 12.dp, height = 40.dp)
          .clip(RoundedCornerShape(topStart = 3.dp, topEnd = 3.dp))
          .background(theme.swatchPipe)
          .border(2.dp, Color(0x38000000))
      )
      Box(
        Modifier
          .align(Alignment.BottomStart)
          .padding(bottom = 10.dp, start = 10.dp)
          .size(22.dp)
          .background(theme.swatchBird, CircleShape)
          .border(2.dp, Color(0x4D000000), CircleShape)
      )
      if (active) {
        Box(
          Modifier
            .align(Alignment.TopEnd)
            .padding(5.dp)
            .size(18.dp)
            .background(ActiveGreen, CircleShape),
          contentAlignment = Alignment.Center
        ) {
          Text("✓", fontSize = 10.sp, fontWeight = FontWeight.Black, color = Color(0xFF052E1F))
        }
      }
    }
    Text(
      theme.name, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = PanelText,
      textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(vertical = 7.dp)
    )
  }
}
