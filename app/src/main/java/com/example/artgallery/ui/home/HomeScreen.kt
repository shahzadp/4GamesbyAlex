package com.example.artgallery.ui.home

import android.view.HapticFeedbackConstants
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.artgallery.GameCatalog
import com.example.artgallery.GameEntry
import com.example.artgallery.R
import com.example.artgallery.theme.LauncherTheme

private val Background = Color(0xFF111215)
private val TitleColor = Color(0xFFF2F3F5)
private val SubtitleColor = Color(0xFF9A9EA8)
private val TileText = Color(0xFFF4F5F7)
private val TileShape = RoundedCornerShape(24.dp)

/**
 * The launcher home screen.
 *
 * Asymmetric bento layout: a wide Flappy Bird hero tile above a tall Chess tile
 * and two stacked Virtual Pet / Starling tiles, matching the 390x844 home screen
 * design. The fourth card is dimmed on devices without Starling's arm64 libraries.
 *
 * @param starlingSupported whether the device can run Starling's arm64 build.
 * @param companionName the name the player gave the virtual pet companion, or
 *   empty to fall back to "Virtual Pet".
 */
@Composable
fun HomeScreen(
  starlingSupported: Boolean,
  companionName: String,
  onOpen: (GameEntry) -> Unit,
  modifier: Modifier = Modifier,
) {
  val view = LocalView.current
  val games = remember { GameCatalog.games.associateBy { it.id } }
  val flappy = games.getValue("flappy")
  val chess = games.getValue("chess")
  val pet = games.getValue("pet")
  val starling = games.getValue("starling")
  fun open(game: GameEntry) {
    view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    onOpen(game)
  }

  Box(modifier = modifier.fillMaxSize().background(Background)) {
    Column(
      modifier = Modifier
        .fillMaxSize()
        .windowInsetsPadding(WindowInsets.safeDrawing)
        .padding(start = 20.dp, top = 12.dp, end = 20.dp, bottom = 20.dp),
      verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
      Header()

      Column(
        modifier = Modifier.fillMaxWidth().weight(1f),
        verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        GameTile(
          game = flappy,
          title = flappy.title,
          art = R.drawable.home_flappy,
          designHeight = 232f,
          designTop = 42f,
          designArtSize = 120f,
          modifier = Modifier.fillMaxWidth().weight(232f),
          enabled = true,
          onClick = { open(flappy) },
        )

        Row(
          modifier = Modifier.fillMaxWidth().weight(414f),
          horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
          GameTile(
            game = chess,
            title = chess.title,
            art = R.drawable.home_chess,
            designHeight = 414f,
            designTop = 129f,
            designArtSize = 128f,
            modifier = Modifier.weight(1f).fillMaxHeight(),
            enabled = true,
            onClick = { open(chess) },
          )

          Column(
            modifier = Modifier.weight(1f).fillMaxHeight(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            GameTile(
              game = pet,
              title = if (companionName.isNotBlank()) companionName else pet.title,
              art = R.drawable.home_pet,
              designHeight = 201f,
              designTop = 38.5f,
              designArtSize = 96f,
              modifier = Modifier.fillMaxWidth().weight(201f),
              enabled = true,
              onClick = { open(pet) },
            )
            GameTile(
              game = starling,
              title = starling.title,
              art = R.drawable.home_starling,
              designHeight = 201f,
              designTop = 38.5f,
              designArtSize = 96f,
              modifier = Modifier.fillMaxWidth().weight(201f),
              enabled = starlingSupported,
              onClick = { open(starling) },
            )
          }
        }
      }
    }
  }
}

@Composable
private fun Header() {
  Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
    Text(
      text = "Games",
      color = TitleColor,
      fontSize = 34.sp,
      fontWeight = FontWeight.Bold,
      letterSpacing = (-0.68).sp,
      maxLines = 1,
    )
    Spacer(Modifier.height(4.dp))
    Text(
      text = "by Alex",
      color = SubtitleColor,
      fontSize = 15.sp,
      maxLines = 1,
    )
  }
}

@Composable
private fun GameTile(
  game: GameEntry,
  title: String,
  @DrawableRes art: Int,
  designHeight: Float,
  designTop: Float,
  designArtSize: Float,
  modifier: Modifier = Modifier,
  enabled: Boolean,
  onClick: () -> Unit,
) {
  val colors = tileColors(game.id)
  val interaction = remember { MutableInteractionSource() }
  val pressed by interaction.collectIsPressedAsState()

  Box(
    modifier = modifier
      .clip(TileShape)
      .background(colors.background)
      .border(1.dp, colors.border, TileShape)
      .then(
        if (enabled) {
          Modifier.clickable(interactionSource = interaction, indication = null) {
            onClick()
          }
        } else Modifier
      ),
  ) {
    Image(
      painter = painterResource(art),
      contentDescription = null,
      modifier = Modifier
        .alpha(if (enabled) (if (pressed) 0.85f else 1f) else 0.42f)
        .centeredArt(designHeight, designTop, designArtSize),
    )
    Text(
      text = title,
      color = TileText.copy(alpha = if (enabled) 1f else 0.42f),
      fontSize = 16.sp,
      fontWeight = FontWeight.SemiBold,
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
      modifier = Modifier
        .align(Alignment.BottomStart)
        .padding(start = 16.dp, bottom = 16.dp, end = 12.dp),
    )
  }
}

private data class TileColors(val background: Color, val border: Color)

private fun tileColors(gameId: String): TileColors = when (gameId) {
  "flappy" -> TileColors(Color(0xFF182738), Color(0xFF29415A))
  "chess" -> TileColors(Color(0xFF221F33), Color(0xFF39345A))
  "pet" -> TileColors(Color(0xFF152A23), Color(0xFF25463A))
  "starling" -> TileColors(Color(0xFF2B2418), Color(0xFF4A3D26))
  else -> TileColors(Color(0xFF182738), Color(0xFF29415A))
}

/**
 * Scales the artwork and its top offset with the tile's height so the 390x844
 * artboard proportions hold on any screen size.
 */
private fun Modifier.centeredArt(
  designHeight: Float,
  designTop: Float,
  designArtSize: Float,
): Modifier = layout { measurable, constraints ->
  val scale = constraints.maxHeight / designHeight
  val size = (designArtSize * scale).toInt().coerceAtLeast(1)
  val placeable = measurable.measure(
    constraints.copy(minWidth = size, maxWidth = size, minHeight = size, maxHeight = size)
  )
  layout(constraints.maxWidth, constraints.maxHeight) {
    placeable.placeRelative(
      x = (constraints.maxWidth - placeable.width) / 2,
      y = (designTop * scale).toInt(),
    )
  }
}

@Preview(showBackground = true, backgroundColor = 0xFF111215, widthDp = 390, heightDp = 844)
@Composable
private fun HomeScreenPreview() {
  LauncherTheme { HomeScreen(starlingSupported = true, companionName = "Nora", onOpen = {}) }
}

@Preview(showBackground = true, backgroundColor = 0xFF111215, widthDp = 390, heightDp = 844)
@Composable
private fun HomeScreenNoStarlingPreview() {
  LauncherTheme { HomeScreen(starlingSupported = false, companionName = "", onOpen = {}) }
}
