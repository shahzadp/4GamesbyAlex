package com.example.artgallery.flappy

import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

/** Mutable ambient decor state kept in sync with the web build's decorState/newYearState. */
class FlappyDecorState(
  private val engine: FlappyEngine
) {
  data class Bat(var x: Float, var y: Float, val size: Float, val phase: Float, val speed: Float)
  data class Flake(var x: Float, var y: Float, val r: Float, val speed: Float, val phase: Float)
  data class Bit(
    var x: Float, var y: Float, val w: Float, val h: Float,
    val color: Long, var rot: Float, val spin: Float, val speed: Float
  )
  data class Heart(var x: Float, var y: Float, val size: Float, val phase: Float, val speed: Float)
  data class Balloon(val x: Float, val y: Float, val size: Float, val color: Long, val phase: Float, val speed: Float)
  data class Bunting(val x: Float, val y: Float, val color: Long)
  data class Rocket(var x: Float, var y: Float, var vy: Float, val color: Long)
  data class Spark(var x: Float, var y: Float, var vx: Float, var vy: Float, var life: Float, val color: Long)
  data class Bulb(val x: Float, val y: Float, val color: Long)

  val bats = mutableListOf<Bat>()
  val flakes = mutableListOf<Flake>()
  val bits = mutableListOf<Bit>()
  val hearts = mutableListOf<Heart>()
  val balloons = mutableListOf<Balloon>()
  val bunting = mutableListOf<Bunting>()
  val rockets = mutableListOf<Rocket>()
  val sparks = mutableListOf<Spark>()
  val bulbs = mutableListOf<Bulb>()

  var kind: DecorKind = DecorKind.NONE
  var nextRocket: Double = 0.0
  private val colors = listOf(0xFFFDE047L, 0xFFFB7185L, 0xFF60A5FAL, 0xFFA78BFAL, 0xFF4ADE80L, 0xFFF472B6L, 0xFFFB923CL)

  init {
    build(engine.theme.decor)
  }

  fun ensure(kind: DecorKind) {
    if (this.kind != kind) build(kind)
  }

  private fun build(kind: DecorKind) {
    this.kind = kind
    bats.clear(); flakes.clear(); bits.clear(); hearts.clear()
    balloons.clear(); bunting.clear(); rockets.clear(); sparks.clear()
    val rand = FlappyEngine.decorRng(20260725)
    val w = engine.width
    val h = engine.height

    if (kind == DecorKind.BATS) {
      repeat(5) {
        bats.add(Bat(rand() * w, h * (0.12f + rand() * 0.35f), 6f + rand() * 4f,
          rand() * (2 * PI).toFloat(), 1.1f + rand() * 0.5f))
      }
    } else if (kind == DecorKind.SNOW || kind == DecorKind.BUBBLES) {
      val count = if (kind == DecorKind.SNOW) 46 else 18
      repeat(count) {
        flakes.add(Flake(rand() * w, rand() * h,
          if (kind == DecorKind.SNOW) 0.9f + rand() * 1.7f else 2f + rand() * 4f,
          if (kind == DecorKind.SNOW) 0.5f + rand() * 0.7f else 0.4f + rand() * 0.6f,
          rand() * (2 * PI).toFloat()))
      }
    } else if (kind == DecorKind.CONFETTI) {
      val hues = listOf(0xFFF43F5EL, 0xFFFACC15L, 0xFF22C55EL, 0xFF38BDF8L, 0xFFA855F7L, 0xFFFB923CL)
      repeat(40) {
        bits.add(Bit(rand() * w, rand() * h, 3f + rand() * 3f, 4f + rand() * 3f,
          hues[(rand() * hues.size).toInt().coerceIn(0, hues.lastIndex)],
          rand() * (2 * PI).toFloat(), (rand() - 0.5f) * 0.06f, 0.6f + rand() * 0.8f))
      }
    } else if (kind == DecorKind.HEARTS) {
      repeat(12) {
        hearts.add(Heart(rand() * w, rand() * h, 5f + rand() * 6f,
          rand() * (2 * PI).toFloat(), 0.25f + rand() * 0.35f))
      }
    } else if (kind == DecorKind.NEW_YEAR) {
      val nyRand = FlappyEngine.decorRng(31337)
      val balloonColors = listOf(0xFFF43F5EL, 0xFFFDE047L, 0xFF22C55EL, 0xFF38BDF8L, 0xFFA78BFAL)
      repeat(5) {
        balloons.add(Balloon(30f + nyRand() * 300f, 40f + nyRand() * 160f,
          6.5f + nyRand() * 4f, balloonColors[(nyRand() * 5).toInt().coerceIn(0, 4)],
          nyRand() * (2 * PI).toFloat(), 0.35f + nyRand() * 0.25f))
      }
      repeat(7) { i ->
        bunting.add(Bunting((10 + i * 56).toFloat(), if (i % 2 == 0) 14f else 22f,
          colors[i % colors.size]))
      }
    }
  }

  /**
   * Builds the Christmas tree's 20 fixed light positions (5+6+5+3+1).
   *
   * Every garland row is placed ON one of the three triangular foliage tiers:
   * the row height is a fraction up the tier and its horizontal spread is
   * derived from that tier's actual triangle half-width at the same height,
   * then inset, so the outer bulbs never float outside the tree silhouette.
   * Geometry mirrors Canvas.drawChristmasTree() in FlappyArt.kt.
   */
  fun christmasBulbs(groundY: Float, height: Float): List<Bulb> {
    if (bulbs.isEmpty()) {
      val scale = height / 520f
      val cx = 360f * 0.84f
      val baseY = groundY + 2f
      val lampColors = listOf(0xFFFDE047L, 0xFFFB7185L, 0xFF60A5FAL, 0xFFA78BFAL, 0xFFFB923CL, 0xFF4ADE80L)
      // Tier geometry, identical to drawChristmasTree: base y, height, base width.
      val tw = floatArrayOf(78f * scale, 58f * scale, 40f * scale)
      val th = floatArrayOf(58f * scale, 48f * scale, 38f * scale)
      val ty = floatArrayOf(baseY - 12f * scale, baseY - 52f * scale, baseY - 88f * scale)

      // (tier index, fraction up from the tier base, bulb count) per row.
      val rows = listOf(
        Triple(0, 0.18f, 5),
        Triple(0, 0.40f, 6),
        Triple(1, 0.20f, 5),
        Triple(1, 0.48f, 3),
        Triple(2, 0.45f, 1),
      )
      var ri = 0
      for ((tier, up, count) in rows) {
        val rowY = ty[tier] - up * th[tier]
        // Triangle half-width at this height (linear taper base -> apex).
        val foliageHalf = (tw[tier] / 2f) * (1f - up)
        // Keep bulbs comfortably inside the foliage edge.
        val span = foliageHalf * 0.80f
        for (i in 0 until count) {
          val t = if (count == 1) 0.5f else (i + 0.5f) / count
          val x = cx + (t * 2f - 1f) * span
          bulbs.add(Bulb(x, rowY, lampColors[(i + ri * 2) % lampColors.size]))
        }
        ri++
      }
    }
    return bulbs
  }

  /** Advances ambient decor one render frame, matching drawDecor / drawNewYearDecor. */
  fun advance(nowSec: Double) {
    val w = engine.width
    val h = engine.height
    when (kind) {
      DecorKind.BATS -> bats.forEach { b ->
        b.x -= b.speed * 0.9f
        if (b.x < -30f) {
          b.x = w + 20f + Random.nextFloat() * 140f
          b.y = h * (0.1f + Random.nextFloat() * 0.35f)
        }
      }
      DecorKind.SNOW, DecorKind.BUBBLES -> flakes.forEach { f ->
        f.y += f.speed
        f.x += (sin(nowSec * 1.1 + f.phase) * 0.35).toFloat()
        if (f.y > h + 6f) { f.y = -6f; f.x = Random.nextFloat() * w }
        if (f.x > w + 6f) f.x = -6f
        if (f.x < -6f) f.x = w + 6f
      }
      DecorKind.CONFETTI -> bits.forEach { b ->
        b.y += b.speed
        b.rot += b.spin
        if (b.y > h + 8f) { b.y = -8f; b.x = Random.nextFloat() * w }
      }
      DecorKind.HEARTS -> hearts.forEach { hrt ->
        hrt.y -= hrt.speed
        hrt.x += (sin(nowSec + hrt.phase) * 0.3).toFloat()
        if (hrt.y < -16f) { hrt.y = h + 8f; hrt.x = Random.nextFloat() * w }
      }
      DecorKind.NEW_YEAR -> advanceNewYear(nowSec)
      else -> Unit
    }
  }

  private fun advanceNewYear(nowSec: Double) {
    val h = engine.height
    if (nowSec >= nextRocket) {
      val rand = FlappyEngine.decorRng((System.currentTimeMillis() and 0xffff).toInt())
      rockets.add(Rocket(
        40f + rand() * (engine.width - 80f), h + 10f,
        -(3.6f + rand() * 1.4f), colors[(rand() * colors.size).toInt().coerceIn(0, colors.lastIndex)]
      ))
      nextRocket = nowSec + 2.2 + rand() * 1.6
    }
    val it = rockets.iterator()
    while (it.hasNext()) {
      val r = it.next()
      r.y += r.vy
      r.vy += 0.03f
      if (Random.nextFloat() < 0.5f) {
        sparks.add(Spark(r.x + (Random.nextFloat() - 0.5f) * 3f, r.y + 5f,
          (Random.nextFloat() - 0.5f) * 0.7f, 0.6f + Random.nextFloat() * 0.8f,
          0.9f, 0xFFFFFFE8L))
      }
      if (r.vy > -0.6f) {
        for (i in 0 until 26) {
          val angle = (2 * PI * i) / 26 + Random.nextFloat() * 0.2
          val v = 1.6f + Random.nextFloat() * 1.6f
          sparks.add(Spark(r.x, r.y, (kotlin.math.cos(angle) * v).toFloat(),
            (kotlin.math.sin(angle) * v).toFloat(), 1f, r.color))
        }
        it.remove()
      } else if (r.y <= -20f) it.remove()
    }
    val sit = sparks.iterator()
    while (sit.hasNext()) {
      val s = sit.next()
      s.x += s.vx; s.y += s.vy; s.vy += 0.028f; s.life -= 0.018f
      if (s.life <= 0f) sit.remove()
    }
  }
}
