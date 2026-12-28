package com.example.artgallery.flappy

import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.res.ResourcesCompat
import com.example.artgallery.R
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

@Composable
fun FlappyCanvas(
  engine: FlappyEngine,
  decor: FlappyDecorState,
  alpha: Float,
  nowMs: Long,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val font = rememberArcadeFont(context)
  Canvas(modifier = modifier) {
    drawIntoCanvas { scope ->
      val c = scope.nativeCanvas
      val scale = min(size.width / engine.width, size.height / engine.height)
      val offsetX = (size.width - engine.width * scale) / 2f
      val offsetY = (size.height - engine.height * scale) / 2f
      c.save()
      c.drawColor(0xFF000000.toInt())
      c.translate(offsetX, offsetY)
      c.scale(scale, scale)
      drawFlappyScene(c, engine, decor, alpha, nowMs, font)
      c.restore()
    }
  }
}

private val rememberedFontCache: MutableMap<Context, Typeface> = mutableMapOf()

@Composable
private fun rememberArcadeFont(context: Context): Typeface =
  rememberedFontCache.getOrPut(context.applicationContext) {
    ResourcesCompat.getFont(context, R.font.press_start_2p) ?: Typeface.MONOSPACE
  }

private fun fp(color: Int, alpha: Float = 1f, style: Paint.Style = Paint.Style.FILL, width: Float = 1f): Paint =
  Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.color = color
    this.alpha = (alpha * 255).toInt().coerceIn(0, 255)
    this.style = style
    this.strokeWidth = width
  }

private fun drawFlappyScene(
  c: Canvas,
  engine: FlappyEngine,
  decor: FlappyDecorState,
  alpha: Float,
  nowMs: Long,
  font: Typeface
) {
  val w = engine.width
  val h = engine.height
  val groundY = engine.groundY
  val theme = engine.theme
  val nowSec = nowMs / 1000.0

  // Sky gradient: top 0%, mid 70%, low 100% of the playable height.
  val skyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    shader = LinearGradient(0f, 0f, 0f, groundY,
      intArrayOf(theme.sky.top.toArgb(), theme.sky.mid.toArgb(), theme.sky.low.toArgb()),
      floatArrayOf(0f, 0.7f, 1f), Shader.TileMode.CLAMP)
  }
  c.drawRect(0f, 0f, w, h, skyPaint)

  // Twinkling stars, grouped in 6 alpha buckets like the web build.
  if (theme.stars > 0.01f) {
    val buckets = 6
    for (b in 0 until buckets) {
      val low = b.toFloat() / buckets
      val high = (b + 1f) / buckets
      val midAlpha = ((low + high) / 2f * 255).toInt()
      val p = fp(0xFFFFFFFF.toInt(), midAlpha / 255f)
      var any = false
      for (s in engine.stars) {
        val a = theme.stars * (0.55f + 0.45f * sin(nowMs / 420.0 + s.phase * s.speed).toFloat()) * 0.9f
        if (a < low || a >= high) continue
        c.drawCircle(s.x, s.y, s.r, p)
        any = true
      }
      if (!any) continue
    }
  }

  if (theme.decor == DecorKind.CHRISTMAS_TREE) c.drawChristmasTree(engine, decor, groundY, h)
  if (theme.decor == DecorKind.NEW_YEAR) c.drawNewYearDecor(decor, nowSec, w)

  c.drawCelestialAndClouds(engine, groundY)
  decor.ensure(theme.decor)
  c.drawFlappyDecor(engine, decor, nowSec, groundY)

  // Pipes, drawn between the two simulation steps for smooth scrolling.
  val pipeBody = theme.pipe.body.toArgb()
  val pipeLip = theme.pipe.lip.toArgb()
  val pipeEdge = theme.pipe.edge.toArgb()
  val shine = fp(0x40FFFFFF.toInt())
  val bodyPaint = fp(pipeBody)
  val edgePaint = fp(pipeEdge, 1f, Paint.Style.STROKE, 3f)
  val lipPaint = fp(pipeLip)

  engine.pipes.forEach { pipe ->
    val x = pipe.prevX + (pipe.x - pipe.prevX) * alpha
    val topH = pipe.topHeight
    val bottomY = pipe.bottomY
    val bottomH = groundY - bottomY
    val lipH = 20f
    val overlap = 4f

    c.drawRect(x, 0f, x + engine.pipeWidth, topH, bodyPaint)
    c.drawRect(x, -2f, x + engine.pipeWidth, topH, edgePaint)
    c.drawRect(x - overlap, topH - lipH, x + engine.pipeWidth + overlap, topH, lipPaint)
    c.drawRect(x - overlap, topH - lipH, x + engine.pipeWidth + overlap, topH, edgePaint)

    c.drawRect(x, bottomY, x + engine.pipeWidth, bottomY + bottomH, bodyPaint)
    c.drawRect(x, bottomY, x + engine.pipeWidth, bottomY + bottomH, edgePaint)
    c.drawRect(x - overlap, bottomY, x + engine.pipeWidth + overlap, bottomY + lipH, lipPaint)
    c.drawRect(x - overlap, bottomY, x + engine.pipeWidth + overlap, bottomY + lipH, edgePaint)

    c.drawRect(x + 5, 0f, x + 10, topH, shine)
    c.drawRect(x + 5, bottomY, x + 10, bottomY + bottomH, shine)

    if (theme.pipe.stripes) {
      c.save()
      val clip = Path().apply {
        addRect(x, -2f, x + engine.pipeWidth, topH, Path.Direction.CW)
        addRect(x, bottomY, x + engine.pipeWidth, bottomY + bottomH, Path.Direction.CW)
      }
      c.clipPath(clip)
      c.translate(x + engine.pipeWidth / 2f, 0f)
      c.rotate(-0.5f * 180f / kotlin.math.PI.toFloat())
      val stripe = fp(0xD9FFFFFF.toInt())
      val span = h * 2f
      var sx = -span
      while (sx < span) {
        c.drawRect(sx, -span, sx + 10f, span, stripe)
        sx += 24f
      }
      c.restore()
    }
  }

  // Scrolling ground.
  c.drawRect(0f, groundY, w, h, fp(theme.ground.soil.toArgb()))
  c.drawRect(0f, groundY, w, groundY + 12f, fp(theme.ground.grass.toArgb()))
  c.drawRect(0f, groundY + 10f, w, groundY + 13f, fp(theme.ground.grassEdge.toArgb()))
  val soilEdge = fp(theme.ground.soilEdge.toArgb(), 1f, Paint.Style.STROKE, 3f)
  var gx = -20f - engine.groundOffset
  while (gx < w + 20f) {
    c.drawLine(gx, groundY + 14f, gx + 10f, h, soilEdge)
    gx += 16f
  }

  // Bird between steps.
  val birdY = engine.prevBirdY + (engine.bird.y - engine.prevBirdY) * alpha
  val birdRot = engine.prevBirdRotation + (engine.bird.rotation - engine.prevBirdRotation) * alpha
  c.drawFlappyBird(engine, birdY, birdRot)

  // Score drawn on top of the scene: white digits with a black outline so it
  // stays legible on every theme's sky.
  if (engine.state == FlappyEngine.State.PLAYING) {
    val score = engine.score.toString()
    val outline = fp(0xFF000000.toInt(), 1f, Paint.Style.STROKE, 5f).apply {
      typeface = font
      textSize = 26f
      textAlign = Paint.Align.CENTER
      strokeJoin = Paint.Join.ROUND
    }
    val fill = fp(0xFFFFFFFF.toInt()).apply {
      typeface = font
      textSize = 26f
      textAlign = Paint.Align.CENTER
    }
    c.drawText(score, w / 2f, 60f, outline)
    c.drawText(score, w / 2f, 60f, fill)
  }

  // '+1' floater for 700 ms after a pipe is passed.
  if (engine.scoreFlashAt > 0L) {
    val k = (nowMs - engine.scoreFlashAt) / 700f
    if (k >= 1f) {
      engine.scoreFlashAt = 0L
    } else {
      val fade = max(0f, 1f - k)
      val p = fp(0xFFFDE047.toInt(), fade).apply {
        typeface = font
        textSize = 22f
        textAlign = Paint.Align.CENTER
      }
      val stroke = fp(0xFF141004.toInt(), fade * 0.75f, Paint.Style.STROKE, 4f).apply {
        typeface = font
        textSize = 22f
        textAlign = Paint.Align.CENTER
      }
      val y = 96f - k * 36f
      c.drawText("+1", w / 2f, y, stroke)
      c.drawText("+1", w / 2f, y, p)
    }
  }
}

private fun androidx.compose.ui.graphics.Color.toArgb(): Int =
  (alpha * 255).toInt().shl(24) or
    ((red * 255).toInt().shl(16)) or
    ((green * 255).toInt().shl(8)) or
    (blue * 255).toInt()
