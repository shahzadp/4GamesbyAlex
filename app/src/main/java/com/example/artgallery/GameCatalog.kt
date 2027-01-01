package com.example.artgallery

/**
 * The four games the launcher offers and how each one is hosted.
 *
 * Flappy Bird and Virtual Pet are native Jetpack Compose games (the Pet uses
 * Filament). Chess is the remaining bundled web build: it loads from
 * `assets/index.html` and is handed to [GameWebViewActivity]. Starling is the
 * forked Rust client: its engine and Java bridge ship inside this APK and run
 * in their own process.
 */
enum class GameKind {
  /** Runs inside [GameWebViewActivity] from the bundled web build. */
  Web,

  /** Native Jetpack Compose game ([FlappyActivity]); no WebView. */
  NativeFlappy,

  /** Native Compose + Filament virtual pet ([com.example.artgallery.pet.PetActivity]). */
  NativePet,

  /** Starts the forked Starling client in its own process. */
  NativeStarling,
}

/**
 * @param id the stable game id; Chess is also passed as the web build's URL
 *   hash (`#chess`) so the WebView opens that page directly.
 * @param accent the card's accent colour, taken from the same palette as the
 *   web launcher's `--accent-*` variables.
 */
data class GameEntry(
  val id: String,
  val title: String,
  val tagline: String,
  val accent: Long,
  val kind: GameKind,
)

object GameCatalog {
  const val EXTRA_GAME_ID = "com.example.artgallery.extra.GAME_ID"

  val games: List<GameEntry> =
    listOf(
      GameEntry(
        id = "flappy",
        title = "Flappy Bird",
        tagline = "Tap to fly",
        accent = 0xFF38ADFF,
        kind = GameKind.NativeFlappy,
      ),
      GameEntry(
        id = "chess",
        title = "Chess",
        tagline = "Make your move",
        accent = 0xFF6366F1,
        kind = GameKind.Web,
      ),
      GameEntry(
        id = "pet",
        title = "Virtual Pet",
        tagline = "Your little friend",
        accent = 0xFF10B981,
        kind = GameKind.NativePet,
      ),
      GameEntry(
        id = "starling",
        title = "Starling",
        tagline = "Tap to play",
        accent = 0xFF8B5CF6,
        kind = GameKind.NativeStarling,
      ),
    )

  fun byId(id: String?): GameEntry? = games.firstOrNull { it.id == id }
}
