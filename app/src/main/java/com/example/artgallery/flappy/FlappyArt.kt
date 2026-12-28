package com.example.artgallery.flappy

import android.graphics.Canvas
import android.graphics.Color as AColor
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private fun paint(color: Int, alpha: Float = 1f, style: Paint.Style = Paint.Style.FILL, width: Float = 1f): Paint =
  Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.color = color
    this.alpha = (alpha * 255).toInt().coerceIn(0, 255)
    this.style = style
    this.strokeWidth = width
  }

private fun Paint.gradientRadial(cx: Float, cy: Float, r: Float, stops: FloatArray, colors: IntArray) {
  shader = RadialGradient(cx, cy, r, colors, stops, Shader.TileMode.CLAMP)
}

private fun Canvas.arcPath(cx: Float, cy: Float, r: Float, startDeg: Float, sweepDeg: Float, p: Paint) {
  val rect = android.graphics.RectF(cx - r, cy - r, cx + r, cy + r)
  drawArc(rect, startDeg, sweepDeg, false, p)
}

private fun Canvas.heartPath(cx: Float, cy: Float, s: Float, p: Paint, stroke: Paint? = null) {
  val path = Path().apply {
    moveTo(cx, cy + s * 0.85f)
    cubicTo(cx - s * 1.15f, cy + s * 0.25f, cx - s * 0.78f, cy - s * 0.75f, cx, cy - s * 0.12f)
    cubicTo(cx + s * 0.78f, cy - s * 0.75f, cx + s * 1.15f, cy + s * 0.25f, cx, cy + s * 0.85f)
    close()
  }
  drawPath(path, p)
  if (stroke != null) drawPath(path, stroke)
}

private fun Canvas.star(cx: Float, cy: Float, r: Float, fill: Int, glow: Boolean) {
  save()
  translate(cx, cy)
  if (glow) {
    val aura = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      gradientRadial(0f, 0f, r * 3.2f, floatArrayOf(0f, 1f),
        intArrayOf(AColor.argb(140, 253, 224, 71), AColor.TRANSPARENT))
    }
    drawRect(-r * 4, -r * 4, r * 4, r * 4, aura)
  }
  val path = Path()
  for (i in 0 until 10) {
    val radius = if (i % 2 == 0) r else r * 0.45f
    val angle = (PI / 5 * i - PI / 2).toFloat()
    val x = cos(angle) * radius
    val y = sin(angle) * radius
    if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
  }
  path.close()
  drawPath(path, paint(fill))
  restore()
}

private fun Canvas.themedSun(x: Float, y: Float, r: Float, rgb: Int) {
  val halo = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    gradientRadial(x, y, r * 3.4f, floatArrayOf(0f, 0.3f, 1f),
      intArrayOf(argb(82, rgb), argb(36, rgb), argb(0, rgb)))
  }
  drawCircle(x, y, r * 3.4f, halo)
  val body = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    gradientRadial(x, y, r, floatArrayOf(0f, 0.62f, 1f),
      intArrayOf(argb(242, rgb), argb(217, rgb), argb(0, rgb)))
  }
  drawCircle(x, y, r, body)
}

private fun argb(a: Int, rgb: Int): Int =
  AColor.argb(a, AColor.red(rgb), AColor.green(rgb), AColor.blue(rgb))

private fun Canvas.celestial(canvas: Canvas, theme: FlappyTheme, groundY: Float, width: Float) {
  when (theme.celestial) {
    Celestial.MOON -> {
      val x = width * 0.28f; val y = groundY * 0.32f; val r = 17f
      themedSun(x, y, r, AColor.rgb(222, 232, 250))
      drawCircle(x - 5, y - 3, 3f, paint(0x52B0BACE.toInt()))
      drawCircle(x + 4.5f, y + 3, 2.2f, paint(0x52B0BACE.toInt()))
    }
    Celestial.SUN -> themedSun(width * 0.72f, groundY * 0.55f, 23f, AColor.rgb(255, 212, 130))
    Celestial.SUN_HIGH -> themedSun(width * 0.72f, groundY * 0.32f, 21f, AColor.rgb(255, 236, 170))
  }
}

/** Ambient decor behind the pipes, translated from drawDecor. */
fun Canvas.drawFlappyDecor(
  engine: FlappyEngine,
  decor: FlappyDecorState,
  nowSec: Double,
  groundY: Float
) {
  val w = engine.width
  val h = engine.height
  when (decor.kind) {
    DecorKind.NONE, DecorKind.CHRISTMAS_TREE, DecorKind.NEW_YEAR -> Unit
    DecorKind.RAINBOW -> {
      val colors = intArrayOf(0xFFF43F5E.toInt(), 0xFFFB923C.toInt(), 0xFFFDE047.toInt(),
        0xFF34D399.toInt(), 0xFF38BDF8.toInt(), 0xFFA78BFA.toInt())
      val arcPaint = paint(0xFFFFFFFF.toInt(), 0.78f, Paint.Style.STROKE, 8f).apply {
        strokeCap = Paint.Cap.ROUND
      }
      for (i in colors.indices) {
        arcPaint.color = colors[i]
        arcPath(w * 0.78f, groundY + 30f, 130f - i * 8f, 180f, 180f, arcPaint)
      }
      val cloud = paint(0xD9FFFFFF.toInt())
      listOf(0.55f, 0.78f, 1.01f).forEach { fx ->
        val cx = w * fx
        drawCircle(cx - 10, groundY, 8f, cloud)
        drawCircle(cx, groundY - 4, 11f, cloud)
        drawCircle(cx + 10, groundY, 8f, cloud)
      }
    }
    DecorKind.BATS -> {
      val p = paint(0xFF0E0517.toInt())
      decor.bats.forEach { b ->
        val flap = sin(nowSec * 9 + b.phase).toFloat() * 0.55f
        val s = b.size
        val path = Path().apply {
          moveTo(b.x - s, b.y)
          quadTo(b.x - s * 0.55f, b.y - s * (0.4f + flap * 0.4f), b.x, b.y - s * 0.18f)
          quadTo(b.x + s * 0.55f, b.y - s * (0.4f + flap * 0.4f), b.x + s, b.y)
          quadTo(b.x + s * 0.45f, b.y + s * 0.3f, b.x, b.y + s * 0.15f)
          quadTo(b.x - s * 0.45f, b.y + s * 0.3f, b.x - s, b.y)
          close()
        }
        drawPath(path, p)
      }
    }
    DecorKind.SNOW, DecorKind.BUBBLES -> {
      decor.flakes.forEach { f ->
        if (decor.kind == DecorKind.SNOW) {
          val a = (0.55f + 0.35f * sin(f.phase + nowSec).toFloat()).coerceIn(0f, 1f)
          drawCircle(f.x, f.y, f.r, paint(0xFFFFFFFF.toInt(), a))
        } else {
          val a = (0.5f + 0.3f * sin(f.phase + nowSec * 2).toFloat()).coerceIn(0f, 1f)
          drawCircle(f.x, f.y, f.r, paint(0xFFDCF0FF.toInt(), a, Paint.Style.STROKE, 1.4f))
        }
      }
    }
    DecorKind.CONFETTI -> {
      decor.bits.forEach { b ->
        save()
        translate(b.x, b.y)
        rotate(Math.toDegrees(b.rot.toDouble()).toFloat())
        drawRect(-b.w / 2, -b.h / 2, b.w / 2, b.h / 2, paint(b.color.toInt(), 0.92f))
        restore()
      }
    }
    DecorKind.HEARTS -> {
      decor.hearts.forEach { hrt ->
        val s = hrt.size * (0.85f + 0.3f * sin(nowSec * 1.6 + hrt.phase).toFloat())
        val a = (0.5f + 0.3f * sin(nowSec * 2 + hrt.phase).toFloat()).coerceIn(0f, 1f)
        heartPath(hrt.x, hrt.y, s, paint(0xFFFF7A9C.toInt(), a))
      }
    }
  }
}

/** Christmas tree with 20 score-lit bulbs, translated from drawChristmasTree. */
fun Canvas.drawChristmasTree(engine: FlappyEngine, decor: FlappyDecorState, groundY: Float, height: Float) {
  val scale = height / 520f
  val cx = 360f * 0.84f
  val baseY = groundY + 2f
  val tw = floatArrayOf(78f * scale, 58f * scale, 40f * scale)
  val th = floatArrayOf(58f * scale, 48f * scale, 38f * scale)
  val ty = floatArrayOf(baseY - 12f * scale, baseY - 52f * scale, baseY - 88f * scale)
  val greens = intArrayOf(0xFF16301C.toInt(), 0xFF1B3B22.toInt(), 0xFF214A2B.toInt())

  drawRect(cx - 7f * scale, baseY - 10f * scale, cx + 7f * scale, baseY, paint(0xFF3A1F0E.toInt()))
  for (i in 0..2) {
    drawPath(Path().apply {
      moveTo(cx - tw[i] / 2, ty[i])
      lineTo(cx, ty[i] - th[i])
      lineTo(cx + tw[i] / 2, ty[i])
      close()
    }, paint(greens[i]))
    val snow = paint(0xB8F0F8FF.toInt())
    listOf(-1f, 1f).forEach { side ->
      drawPath(Path().apply {
        moveTo(cx + side * tw[i] / 2, ty[i])
        lineTo(cx + side * tw[i] * 0.32f, ty[i] - th[i] * 0.28f)
        lineTo(cx + side * tw[i] * 0.32f, ty[i])
        close()
      }, snow)
    }
  }

  val lightCount = engine.score.coerceAtMost(20)
  val apex = ty[2] - th[2] - 1
  star(cx, apex, 4.6f * scale, if (lightCount >= 18) 0xFFFDE047.toInt() else 0xFF8F9B87.toInt(), lightCount >= 18)

  decor.christmasBulbs(groundY, height).forEachIndexed { i, bulb ->
    val lit = i < lightCount
    if (lit) {
      val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        gradientRadial(bulb.x, bulb.y, 9f * scale, floatArrayOf(0f, 0.45f, 1f),
          intArrayOf(bulb.color.toInt(), argb(140, bulb.color.toInt()), AColor.TRANSPARENT))
      }
      drawCircle(bulb.x, bulb.y, 9f * scale, glow)
    }
    drawCircle(bulb.x, bulb.y, (if (lit) 2.2f else 1.6f) * scale,
      paint(if (lit) bulb.color.toInt() else 0xFF1C2A1C.toInt()))
  }
}

/** New Year bunting, balloons, rockets and sparks, translated from drawNewYearDecor. */
fun Canvas.drawNewYearDecor(decor: FlappyDecorState, nowSec: Double, width: Float) {
  val line = paint(0x8CFFFFFF.toInt(), 1f, Paint.Style.STROKE, 1.4f)
  val swag = Path().apply {
    moveTo(6f, 8f)
    quadTo(width / 2, 28f, width - 6f, 8f)
  }
  drawPath(swag, line)
  decor.bunting.forEach { b ->
    val onMid = if (b.x < width * 0.5f) b.y + (1f - b.x / (width * 0.5f)) * 10f
    else 8f + ((b.x - width * 0.5f) / (width * 0.5f)) * 10f
    drawPath(Path().apply {
      moveTo(b.x, onMid); lineTo(b.x + 9f, onMid); lineTo(b.x + 4.5f, onMid + 12f); close()
    }, paint(b.color.toInt()))
  }
  decor.balloons.forEach { b ->
    val y = b.y + sin(nowSec * 1.4 + b.phase).toFloat() * 3f
    drawLine(b.x, y + b.size + 1, b.x, y + b.size + 5, paint(0x73FFFFFF.toInt(), 1f, Paint.Style.STROKE, 0.8f))
    drawOval(b.x - b.size * 0.82f, y - b.size, b.x + b.size * 0.82f, y + b.size, paint(b.color.toInt()))
    drawOval(b.x - b.size * 0.5f, y - b.size * 0.64f, b.x - b.size * 0.06f, y + b.size * 0.04f,
      paint(0x8CFFFFFF.toInt()))
  }
  decor.rockets.forEach { r ->
    drawRect(r.x - 1, r.y, r.x + 1, r.y + 5, paint(0xE6FFFFEB.toInt()))
    drawRect(r.x - 0.8f, r.y + 4, r.x + 0.8f, r.y + 6.2f, paint(r.color.toInt()))
  }
  decor.sparks.forEach { s ->
    drawCircle(s.x, s.y, 1.6f, paint(s.color.toInt(), s.life.coerceIn(0f, 1f)))
  }
}

fun Canvas.drawCelestialAndClouds(engine: FlappyEngine, groundY: Float) {
  val theme = engine.theme
  celestial(this, theme, groundY, engine.width)
  val cloud = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = theme.cloudColor.toArgb() }
  engine.clouds.forEach { c ->
    drawCircle(c.x, c.y, 20f * c.scale, cloud)
    drawCircle(c.x + 22f * c.scale, c.y - 6f * c.scale, 24f * c.scale, cloud)
    drawCircle(c.x + 46f * c.scale, c.y, 18f * c.scale, cloud)
  }
}

private fun androidx.compose.ui.graphics.Color.toArgb(): Int =
  (alpha * 255).toInt().shl(24) or
    ((red * 255).toInt().shl(16)) or
    ((green * 255).toInt().shl(8)) or
    (blue * 255).toInt()
