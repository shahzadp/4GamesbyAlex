package com.example.artgallery.flappy

import androidx.compose.ui.graphics.Color

private fun hex(value: String): Color {
  val clean = value.trim().removePrefix("#")
  return Color(0xFF000000 or clean.toLong(16))
}

data class FlappySky(val top: Color, val mid: Color, val low: Color)
data class FlappyPipePaint(val body: Color, val lip: Color, val edge: Color, val stripes: Boolean = false)
data class FlappyGroundPaint(val grass: Color, val grassEdge: Color, val soil: Color, val soilEdge: Color)
data class FlappyBirdPaint(
  val body: Color,
  val belly: Color,
  val stroke: Color,
  val beak: Color,
  val beakStroke: Color
)

enum class BirdStyle { CLASSIC, PHOENIX, MOON, BAT, SANTA, PARTY, CUPID, BUNNY, DONUT, TANG }
enum class Celestial { SUN_HIGH, SUN, MOON }
enum class DecorKind { NONE, BATS, SNOW, CHRISTMAS_TREE, CONFETTI, HEARTS, RAINBOW, BUBBLES, NEW_YEAR }

data class FlappyTheme(
  val id: String,
  val name: String,
  val swatchSky1: Color,
  val swatchSky2: Color,
  val swatchSun: Color,
  val swatchPipe: Color,
  val swatchBird: Color,
  val swatchGrass: Color,
  val sky: FlappySky,
  val stars: Float,
  val celestial: Celestial,
  val cloudColor: Color,
  val pipe: FlappyPipePaint,
  val ground: FlappyGroundPaint,
  val bird: FlappyBirdPaint?,
  val birdStyle: BirdStyle,
  val decor: DecorKind
) {
  val effectiveBird: FlappyBirdPaint
    get() = bird ?: FlappyBirdPaint(
      hex("#facc15"), hex("#fef08a"), hex("#ca8a04"), hex("#f97316"), hex("#c2410c")
    )
}

/** The ten bundled looks, translated 1:1 from FLAPPY_THEMES in the web build. */
object FlappyThemes {
  val all: List<FlappyTheme> = listOf(
    FlappyTheme(
      id = "classic", name = "Classic Day",
      swatchSky1 = hex("#4ec0ca"), swatchSky2 = hex("#d3f2f4"), swatchSun = hex("#ffe08a"),
      swatchPipe = hex("#73bf2e"), swatchBird = hex("#facc15"), swatchGrass = hex("#73bf2e"),
      sky = FlappySky(hex("#4ec0ca"), hex("#74c9d2"), hex("#d3f2f4")),
      stars = 0f, celestial = Celestial.SUN_HIGH, cloudColor = hex("#ffffff").copy(alpha = 0.92f),
      pipe = FlappyPipePaint(hex("#73bf2e"), hex("#82cf36"), hex("#558022")),
      ground = FlappyGroundPaint(hex("#73bf2e"), hex("#558022"), hex("#ded895"), hex("#cbb868")),
      bird = null, birdStyle = BirdStyle.CLASSIC, decor = DecorKind.NONE
    ),
    FlappyTheme(
      id = "sunset", name = "Sunset Bay",
      swatchSky1 = hex("#2c1e54"), swatchSky2 = hex("#f08344"), swatchSun = hex("#ffd194"),
      swatchPipe = hex("#c2602c"), swatchBird = hex("#fb923c"), swatchGrass = hex("#b06234"),
      sky = FlappySky(hex("#2c1e54"), hex("#8a3b54"), hex("#f08344")),
      stars = 0.12f, celestial = Celestial.SUN, cloudColor = hex("#ffcdb4").copy(alpha = 0.90f),
      pipe = FlappyPipePaint(hex("#c2602c"), hex("#d97b45"), hex("#6e3418")),
      ground = FlappyGroundPaint(hex("#b06234"), hex("#7a3f1e"), hex("#d8b087"), hex("#b9884e")),
      bird = FlappyBirdPaint(hex("#fb923c"), hex("#fed7aa"), hex("#9a3412"), hex("#fbbf24"), hex("#92400e")),
      birdStyle = BirdStyle.PHOENIX, decor = DecorKind.NONE
    ),
    FlappyTheme(
      id = "midnight", name = "Midnight Metro",
      swatchSky1 = hex("#040a1e"), swatchSky2 = hex("#1d3260"), swatchSun = hex("#deebfa"),
      swatchPipe = hex("#3c4a78"), swatchBird = hex("#b8c2d9"), swatchGrass = hex("#25324e"),
      sky = FlappySky(hex("#040a1e"), hex("#0d1d3f"), hex("#1d3260")),
      stars = 1f, celestial = Celestial.MOON, cloudColor = hex("#28345a").copy(alpha = 0.90f),
      pipe = FlappyPipePaint(hex("#7b8fd9"), hex("#a8b8ec"), hex("#1a2340")),
      ground = FlappyGroundPaint(hex("#25324e"), hex("#141c33"), hex("#1c2540"), hex("#0f1527")),
      bird = FlappyBirdPaint(hex("#b8c2d9"), hex("#eef2fb"), hex("#4a5568"), hex("#fbbf24"), hex("#92400e")),
      birdStyle = BirdStyle.MOON, decor = DecorKind.NONE
    ),
    FlappyTheme(
      id = "halloween", name = "Halloween",
      swatchSky1 = hex("#160a26"), swatchSky2 = hex("#b3451b"), swatchSun = hex("#ffab5c"),
      swatchPipe = hex("#4e2a63"), swatchBird = hex("#8b5cf6"), swatchGrass = hex("#33203f"),
      sky = FlappySky(hex("#160a26"), hex("#3d1d4f"), hex("#b3451b")),
      stars = 0.3f, celestial = Celestial.MOON, cloudColor = hex("#46235a").copy(alpha = 0.85f),
      pipe = FlappyPipePaint(hex("#8b5cf6"), hex("#c4b5fd"), hex("#2a1544")),
      ground = FlappyGroundPaint(hex("#33203f"), hex("#1c1025"), hex("#241430"), hex("#120920")),
      bird = FlappyBirdPaint(hex("#8b5cf6"), hex("#c4b5fd"), hex("#4c1d95"), hex("#f97316"), hex("#7c2d12")),
      birdStyle = BirdStyle.BAT, decor = DecorKind.BATS
    ),
    FlappyTheme(
      id = "christmas", name = "Christmas",
      swatchSky1 = hex("#16324f"), swatchSky2 = hex("#86aac9"), swatchSun = hex("#f2f6fb"),
      swatchPipe = hex("#c81e1e"), swatchBird = hex("#e11d48"), swatchGrass = hex("#eef3f8"),
      sky = FlappySky(hex("#16324f"), hex("#27507a"), hex("#86aac9")),
      stars = 0.1f, celestial = Celestial.MOON, cloudColor = hex("#ebf2f8").copy(alpha = 0.92f),
      pipe = FlappyPipePaint(hex("#c81e1e"), hex("#ffffff"), hex("#7f1d1d"), stripes = true),
      ground = FlappyGroundPaint(hex("#eef3f8"), hex("#c3d2e2"), hex("#dfe8f3"), hex("#b6c6d9")),
      bird = FlappyBirdPaint(hex("#e11d48"), hex("#fda4af"), hex("#9f1239"), hex("#fbbf24"), hex("#92400e")),
      birdStyle = BirdStyle.SANTA, decor = DecorKind.CHRISTMAS_TREE
    ),
    FlappyTheme(
      id = "newyear", name = "New Year",
      swatchSky1 = hex("#020919"), swatchSky2 = hex("#233257"), swatchSun = hex("#eef2fb"),
      swatchPipe = hex("#1f2333"), swatchBird = hex("#facc15"), swatchGrass = hex("#141b2e"),
      sky = FlappySky(hex("#020919"), hex("#0d1735"), hex("#233257")),
      stars = 1f, celestial = Celestial.MOON, cloudColor = hex("#232e50").copy(alpha = 0.90f),
      pipe = FlappyPipePaint(hex("#d4a017"), hex("#fbbf24"), hex("#3a2c05")),
      ground = FlappyGroundPaint(hex("#141b2e"), hex("#090d18"), hex("#0c1224"), hex("#060a16")),
      bird = FlappyBirdPaint(hex("#facc15"), hex("#fef9c3"), hex("#a16207"), hex("#f97316"), hex("#7c2d12")),
      birdStyle = BirdStyle.PARTY, decor = DecorKind.NEW_YEAR
    ),
    FlappyTheme(
      id = "valentine", name = "Valentine's",
      swatchSky1 = hex("#3d0a24"), swatchSky2 = hex("#c2537d"), swatchSun = hex("#ffb3c7"),
      swatchPipe = hex("#c81e48"), swatchBird = hex("#fb7185"), swatchGrass = hex("#5c1533"),
      sky = FlappySky(hex("#3d0a24"), hex("#6d1232"), hex("#c2537d")),
      stars = 0.15f, celestial = Celestial.MOON, cloudColor = hex("#782846").copy(alpha = 0.85f),
      pipe = FlappyPipePaint(hex("#c81e48"), hex("#e5537f"), hex("#6e0d29")),
      ground = FlappyGroundPaint(hex("#5c1533"), hex("#2e0818"), hex("#3b0d22"), hex("#1f0511")),
      bird = FlappyBirdPaint(hex("#fb7185"), hex("#ffe4e6"), hex("#9f1239"), hex("#fff7ed"), hex("#9f1239")),
      birdStyle = BirdStyle.CUPID, decor = DecorKind.HEARTS
    ),
    FlappyTheme(
      id = "easter", name = "Easter",
      swatchSky1 = hex("#bfe4ff"), swatchSky2 = hex("#f2e9ff"), swatchSun = hex("#fff3a0"),
      swatchPipe = hex("#34d399"), swatchBird = hex("#c4b5fd"), swatchGrass = hex("#8ff0b3"),
      sky = FlappySky(hex("#bfe4ff"), hex("#d9efff"), hex("#f2e9ff")),
      stars = 0f, celestial = Celestial.SUN, cloudColor = hex("#ffffff").copy(alpha = 0.95f),
      pipe = FlappyPipePaint(hex("#34d399"), hex("#7ce8b5"), hex("#047857")),
      ground = FlappyGroundPaint(hex("#8ff0b3"), hex("#34d399"), hex("#efe0b5"), hex("#d3bd82")),
      bird = FlappyBirdPaint(hex("#c4b5fd"), hex("#ede9fe"), hex("#6d28d9"), hex("#fb923c"), hex("#9a3412")),
      birdStyle = BirdStyle.BUNNY, decor = DecorKind.RAINBOW
    ),
    FlappyTheme(
      id = "candy", name = "Candy Land",
      swatchSky1 = hex("#e879f9"), swatchSky2 = hex("#fbcfe8"), swatchSun = hex("#ffdff0"),
      swatchPipe = hex("#a855f7"), swatchBird = hex("#f472b6"), swatchGrass = hex("#f5a9e4"),
      sky = FlappySky(hex("#e879f9"), hex("#f0abfc"), hex("#fbcfe8")),
      stars = 0f, celestial = Celestial.SUN, cloudColor = hex("#ffdcfa").copy(alpha = 0.90f),
      pipe = FlappyPipePaint(hex("#7c3aed"), hex("#c4b5fd"), hex("#3b0764"), stripes = true),
      ground = FlappyGroundPaint(hex("#f5a9e4"), hex("#c25bb5"), hex("#8e3aa8"), hex("#5c226e")),
      bird = FlappyBirdPaint(hex("#f472b6"), hex("#fdf4ff"), hex("#be185d"), hex("#facc15"), hex("#92400e")),
      birdStyle = BirdStyle.DONUT, decor = DecorKind.NONE
    ),
    FlappyTheme(
      id = "ocean", name = "Coral Lagoon",
      swatchSky1 = hex("#063a54"), swatchSky2 = hex("#22a5ba"), swatchSun = hex("#d9fbff"),
      swatchPipe = hex("#ff7a59"), swatchBird = hex("#2dd4bf"), swatchGrass = hex("#cbbd8f"),
      sky = FlappySky(hex("#063a54"), hex("#126283"), hex("#22a5ba")),
      stars = 0f, celestial = Celestial.SUN, cloudColor = hex("#beebf5").copy(alpha = 0.85f),
      pipe = FlappyPipePaint(hex("#ff7a59"), hex("#ffa07a"), hex("#a23b1e")),
      ground = FlappyGroundPaint(hex("#cbbd8f"), hex("#8a7850"), hex("#e6d49a"), hex("#c4b06e")),
      bird = FlappyBirdPaint(hex("#2dd4bf"), hex("#ccfbf1"), hex("#0f766e"), hex("#fb7185"), hex("#9f1239")),
      birdStyle = BirdStyle.TANG, decor = DecorKind.BUBBLES
    )
  )

  fun byId(id: String?): FlappyTheme = all.firstOrNull { it.id == id } ?: all[0]
}
