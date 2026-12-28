package com.example.artgallery.flappy

import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

/**
 * The Flappy Bird simulation, translated 1:1 from the web build's flappyGame.
 * Pure Kotlin with no Android or Compose dependency: fixed 1/60 s steps,
 * interpolation state for smooth drawing, and the same physics and difficulty
 * ramp so the game plays identically to the original.
 */
class FlappyEngine(
  var highScore: Int = 0,
  var themeId: String = "classic"
) {
  enum class State { IDLE, PLAYING, GAMEOVER }

  data class Bird(
    var x: Float = 80f,
    var y: Float = 220f,
    val radius: Float = 14f,
    var velocity: Float = 0f,
    val gravity: Float = 0.4f,
    val jumpPower: Float = -5.9f,
    val maxFallSpeed: Float = 9.5f,
    val hitInset: Float = 5f,
    var rotation: Float = 0f,
    var wingAngle: Float = 0f
  )

  data class Pipe(
    var x: Float,
    var prevX: Float,
    var topHeight: Float,
    var bottomY: Float,
    var passed: Boolean = false
  )

  data class Cloud(var x: Float, var y: Float, val scale: Float)
  data class Star(val x: Float, val y: Float, val r: Float, val phase: Float, val speed: Float)

  var width: Float = 360f
  var height: Float = 520f
  val groundHeight: Float = 65f
  var groundY: Float = height - groundHeight

  var state: State = State.IDLE
  var score: Int = 0
  var scoreFlashAt: Long = 0L
  var newBest: Boolean = false

  val bird = Bird()
  var prevBirdY: Float = bird.y
  var prevBirdRotation: Float = bird.rotation

  val pipes = mutableListOf<Pipe>()
  var pipeTimer: Int = 0
  val pipeWidth = 54f
  val pipeSpacing = 96
  var speed: Float = BASE_SPEED
  var groundOffset: Float = 0f

  val clouds = mutableListOf(
    Cloud(30f, 50f, 1f),
    Cloud(190f, 110f, 0.75f),
    Cloud(290f, 70f, 0.9f)
  )
  val stars: List<Star> = makeStars()

  var onFlap: (() -> Unit)? = null
  var onScore: (() -> Unit)? = null
  var onHit: (() -> Unit)? = null

  val theme: FlappyTheme
    get() = FlappyThemes.byId(themeId)

  fun currentSpeed(): Float = min(BASE_SPEED + score * SPEED_RAMP, SPEED_MAX)
  fun currentGap(): Float = max(GAP_MIN, BASE_GAP - score * GAP_RAMP)

  fun setTheme(id: String) {
    if (FlappyThemes.all.any { it.id == id }) {
      themeId = id
    }
  }

  /** Keeps the world's aspect ratio without squashing, clamped to a playable height. */
  fun resize(worldHeight: Float) {
    val nextHeight = max(MIN_WORLD_HEIGHT, worldHeight)
    val scale = nextHeight / height
    height = nextHeight
    groundY = height - groundHeight
    bird.y *= scale
    pipes.forEach { pipe ->
      pipe.topHeight *= scale
      pipe.bottomY *= scale
      pipe.prevX = pipe.x
    }
    clouds.forEach { it.y *= scale }
    if (state == State.IDLE) bird.y = height * 0.42f
    prevBirdY = bird.y
    prevBirdRotation = bird.rotation
  }

  fun reset() {
    state = State.IDLE
    score = 0
    newBest = false
    scoreFlashAt = 0L
    bird.x = 80f
    bird.y = height * 0.42f
    bird.velocity = 0f
    bird.rotation = 0f
    pipes.clear()
    pipeTimer = 0
    speed = BASE_SPEED
    prevBirdY = bird.y
    prevBirdRotation = bird.rotation
  }

  fun start() {
    state = State.PLAYING
  }

  fun jump(nowMs: Long = System.currentTimeMillis()) {
    if (state != State.PLAYING) return
    bird.velocity = bird.jumpPower
    prevBirdY = bird.y
    prevBirdRotation = bird.rotation
    onFlap?.invoke()
  }

  fun step(nowMs: Long) {
    prevBirdY = bird.y
    prevBirdRotation = bird.rotation

    clouds.forEach { cloud ->
      cloud.x -= 0.4f * cloud.scale
      if (cloud.x < -80f) cloud.x = width + 40f
    }

    speed = currentSpeed()
    groundOffset = (groundOffset + speed) % 18f

    if (state == State.IDLE) {
      bird.y = height * 0.42f + sin(nowMs / 200.0).toFloat() * 8f
      bird.rotation = 0f
      bird.wingAngle = sin(nowMs / 100.0).toFloat() * 0.4f
      prevBirdY = bird.y
      prevBirdRotation = bird.rotation
      return
    }

    if (state == State.GAMEOVER) {
      if (bird.y + bird.radius < groundY) {
        bird.velocity += bird.gravity * 1.5f
        bird.y += bird.velocity
        bird.rotation = min(PI.toFloat() / 2f, bird.rotation + 0.1f)
      }
      pipes.forEach { it.prevX = it.x }
      return
    }

    bird.velocity += bird.gravity
    if (bird.velocity > bird.maxFallSpeed) bird.velocity = bird.maxFallSpeed
    bird.y += bird.velocity
    bird.wingAngle = sin(nowMs / 60.0).toFloat() * 0.5f

    bird.rotation = if (bird.velocity < 0) -0.38f
    else min(PI.toFloat() / 2.2f, bird.rotation + 0.05f)

    if (bird.y + bird.radius >= groundY) {
      bird.y = groundY - bird.radius
      gameOver()
      return
    }
    if (bird.y - bird.radius <= 0f) {
      bird.y = bird.radius
      bird.velocity = 0f
    }

    pipeTimer++
    if (pipeTimer >= pipeSpacing) {
      pipeTimer = 0
      spawnPipe()
    }

    val inset = bird.hitInset
    val left = bird.x - bird.radius + inset
    val right = bird.x + bird.radius - inset
    val top = bird.y - bird.radius + inset
    val bottom = bird.y + bird.radius - inset

    for (i in pipes.indices.reversed()) {
      val pipe = pipes[i]
      pipe.prevX = pipe.x
      pipe.x -= speed

      if (!pipe.passed && pipe.x + pipeWidth < bird.x) {
        pipe.passed = true
        score++
        scoreFlashAt = nowMs
        onScore?.invoke()
      }

      if (right > pipe.x && left < pipe.x + pipeWidth &&
        (top < pipe.topHeight || bottom > pipe.bottomY)
      ) {
        gameOver()
        return
      }

      if (pipe.x + pipeWidth < -10f) pipes.removeAt(i)
    }
  }

  private fun spawnPipe() {
    val minHeight = 50f
    val wanted = currentGap()
    val minGap = max(56f, kotlin.math.round(wanted * MIN_GAP_RATIO))
    val gap = max(minGap, wanted)
    val maxHeight = groundY - gap - minHeight
    var topHeight = (Random.nextFloat() * (maxHeight - minHeight + 1)).toInt() + minHeight

    // Keep the next window reachable from the last one.
    val last = pipes.lastOrNull()
    if (last != null) {
      val lastGap = last.bottomY - last.topHeight
      val lastCenter = last.topHeight + lastGap / 2f
      val maxDelta = max(130f, currentGap() * 1.6f)
      val lo = max(minHeight, lastCenter - maxDelta - gap / 2f)
      val hi = min(maxHeight, lastCenter + maxDelta - gap / 2f)
      topHeight = max(lo, min(hi, topHeight))
    }
    pipes.add(Pipe(width, width, topHeight, topHeight + gap))
  }

  private fun gameOver() {
    state = State.GAMEOVER
    newBest = score > highScore
    if (newBest) highScore = score
    onHit?.invoke()
  }

  companion object {
    const val STEP = 1.0 / 60.0
    const val MIN_WORLD_HEIGHT = 360f
    const val BASE_SPEED = 2.9f
    const val SPEED_RAMP = 0.03f
    const val SPEED_MAX = 3.6f
    const val BASE_GAP = 126f
    const val GAP_RAMP = 0.55f
    const val GAP_MIN = 112f
    const val MIN_GAP_RATIO = 0.86f

    fun makeStars(): List<Star> {
      var seed = 1337
      fun rand(): Float {
        seed = (seed * 1103515245 + 12345) and 0x7fffffff
        return seed / 0x7fffffff.toFloat()
      }
      return List(46) {
        Star(
          x = rand() * 360f,
          y = rand() * (520f - 65f) * 0.74f,
          r = 0.7f + rand() * 1.5f,
          phase = rand() * (2 * PI).toFloat(),
          speed = 0.6f + rand() * 1.6f
        )
      }
    }

    /** Deterministic LCG matching the web build's decorRng(seed). */
    fun decorRng(seed: Int): () -> Float {
      var s = seed.toLong() and 0xffffffffL
      return {
        s = (s * 1664525L + 1013904223L) and 0xffffffffL
        (s / 4294967296.0).toFloat()
      }
    }
  }
}
