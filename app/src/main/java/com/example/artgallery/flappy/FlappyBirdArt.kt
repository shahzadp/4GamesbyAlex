package com.example.artgallery.flappy

import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import kotlin.math.cos
import kotlin.math.sin

private fun bp(color: Int, alpha: Float = 1f, style: Paint.Style = Paint.Style.FILL, width: Float = 1f): Paint =
  Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.color = color
    this.alpha = (alpha * 255).toInt().coerceIn(0, 255)
    this.style = style
    this.strokeWidth = width
  }

private fun Canvas.birdRadial(cx: Float, cy: Float, r: Float, inner: Int, mid: Int, outer: Int, line: Int, lineWidth: Float) {
  val g = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    shader = android.graphics.RadialGradient(cx - r * 0.35f, cy - r * 0.4f, r,
      intArrayOf(inner, mid, outer), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
  }
  drawCircle(cx, cy, r, g)
  drawCircle(cx, cy, r, bp(line, 1f, Paint.Style.STROKE, lineWidth))
}

private fun Canvas.birdEye(x: Float, y: Float, r: Float, pupil: Int = 0xFF0B1220.toInt(),
                           brow: Int? = null, lashes: Int? = null) {
  drawCircle(x, y, r, bp(0xFFFFFFFF.toInt()))
  drawCircle(x + r * 0.28f, y, r * 0.55f, bp(pupil))
  if (brow != null) {
    val p = bp(brow, 1f, Paint.Style.STROKE, r * 0.4f).apply { strokeCap = Paint.Cap.ROUND }
    drawLine(x - r * 0.9f, y - r * 1.1f, x + r * 0.9f, y - r * 1.6f, p)
  }
  if (lashes != null) {
    val p = bp(lashes, 1f, Paint.Style.STROKE, (r * 0.28f).coerceAtLeast(1f)).apply { strokeCap = Paint.Cap.ROUND }
    val ex = x + r * 0.2f
    drawLine(ex, y - r * 0.9f, ex - r * 0.6f, y - r * 1.7f, p)
    drawLine(ex, y - r * 1.4f, ex + r * 0.3f, y - r * 2.1f, p)
  }
}

private fun Canvas.birdWing(angle: Float, fill: Int, stroke: Int, rx: Float, ry: Float, dy: Float) {
  save()
  translate(-5f, dy)
  rotate(Math.toDegrees(angle.toDouble()).toFloat())
  drawOval(-rx, -ry, rx, ry, bp(fill))
  drawOval(-rx, -ry, rx, ry, bp(stroke, 1f, Paint.Style.STROKE, 2f))
  restore()
}

private fun Canvas.birdBeak(beak: Int, stroke: Int) {
  drawPath(Path().apply {
    moveTo(10f, -2f); lineTo(19f, 2f); lineTo(10f, 6f); close()
  }, bp(beak))
  drawPath(Path().apply {
    moveTo(10f, -2f); lineTo(19f, 2f); lineTo(10f, 6f); close()
  }, bp(stroke, 1f, Paint.Style.STROKE, 1.5f))
}

private fun Canvas.heartWing(cx: Float, cy: Float, s: Float, fill: Int, stroke: Int, alpha: Float = 1f) {
  val path = Path().apply {
    moveTo(cx, cy + s * 0.85f)
    cubicTo(cx - s * 1.15f, cy + s * 0.25f, cx - s * 0.78f, cy - s * 0.75f, cx, cy - s * 0.12f)
    cubicTo(cx + s * 0.78f, cy - s * 0.75f, cx + s * 1.15f, cy + s * 0.25f, cx, cy + s * 0.85f)
    close()
  }
  drawPath(path, bp(fill, alpha))
  drawPath(path, bp(stroke, alpha, Paint.Style.STROKE, 1.4f))
}

/** Draws the player's bird with the exact look bundled in the active theme. */
fun Canvas.drawFlappyBird(engine: FlappyEngine, birdY: Float, rotation: Float) {
  val theme = engine.theme
  val r = engine.bird.radius
  val wing = engine.bird.wingAngle
  val bc = theme.effectiveBird

  save()
  translate(engine.bird.x, birdY)
  rotate(Math.toDegrees(rotation.toDouble()).toFloat())

  when (theme.birdStyle) {
    BirdStyle.PHOENIX -> {
      birdRadial(0f, 0f, r, 0xFFFFE68A.toInt(), 0xFFFB923C.toInt(), 0xFFC2410C.toInt(), 0xFF7C2D12.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(0xFFFED7AA.toInt()))
      drawPath(Path().apply {
        moveTo(-7f, -r + 2); lineTo(-15f, -r - 7); lineTo(-5f, -r - 5); lineTo(-2f, -r - 2); close()
      }, bp(0xFFFB923C.toInt()))
      drawPath(Path().apply {
        moveTo(2f, -r); lineTo(-4f, -r - 9); lineTo(8f, -r - 4); close()
      }, bp(0xFFFB923C.toInt()))
      birdEye(6f, -5f, 5f, brow = 0xFF7C2D12.toInt())
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      save()
      translate(-5f, 1f)
      rotate(Math.toDegrees(wing.toDouble()).toFloat())
      val flame = Path().apply {
        moveTo(0f, 0f); lineTo(-6f, 6f); lineTo(-9f, -4f); lineTo(-13f, 3f)
        lineTo(-11f, -7f); lineTo(-7f, 4f); close()
      }
      drawPath(flame, bp(0xFFFB923C.toInt()))
      drawPath(flame, bp(0xFFC2410C.toInt(), 1f, Paint.Style.STROKE, 1.4f))
      restore()
    }
    BirdStyle.MOON -> {
      birdRadial(0f, 0f, r, 0xFFE2E8F0.toInt(), 0xFF94A3B8.toInt(), 0xFF334155.toInt(), 0xFF0F172A.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(0xFFEEF2FB.toInt()))
      drawCircle(-1f, -7f, 4.2f, bp(0xFF0F172A.toInt()))
      drawCircle(0.6f, -7.4f, 3.3f, bp(0xFF334155.toInt()))
      birdEye(6f, -5f, 5f, lashes = 0xFF0F172A.toInt())
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      birdWing(wing, 0xFF94A3B8.toInt(), 0xFF0F172A.toInt(), 7f, 4.6f, 0f)
    }
    BirdStyle.BAT -> {
      birdRadial(0f, 0f, r, 0xFFC4B5FD.toInt(), 0xFF7C3AED.toInt(), 0xFF2E1065.toInt(), 0xFF1E0533.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(0xFFA78BFA.toInt()))
      drawPath(Path().apply {
        moveTo(-7.5f, -r + 2); lineTo(-12f, -r - 6); lineTo(-4f, -r - 1); close()
      }, bp(0xFF4C1D95.toInt()))
      drawPath(Path().apply {
        moveTo(6f, -r + 2); lineTo(10f, -r - 6); lineTo(12f, -r + 1); close()
      }, bp(0xFF4C1D95.toInt()))
      birdEye(6f, -5f, 5f, pupil = 0xFFEF4444.toInt())
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      drawPath(Path().apply {
        moveTo(12.5f, 4f); lineTo(14.5f, 7.5f); lineTo(16.5f, 4f); close()
      }, bp(0xFFFFFFFF.toInt()))
      save()
      translate(-5f, 1f)
      rotate(Math.toDegrees(wing.toDouble()).toFloat())
      val membrane = Path().apply {
        moveTo(0f, 0f)
        quadTo(-6f, -8f, -11f, -5f)
        quadTo(-7f, -2f, -12f, 0f)
        quadTo(-7f, 2f, -10f, 6f)
        quadTo(-5f, 4f, 0f, 3f)
        close()
      }
      drawPath(membrane, bp(0xFF4C1D95.toInt()))
      drawPath(membrane, bp(0xFF1E0533.toInt(), 1f, Paint.Style.STROKE, 1.3f))
      restore()
    }
    BirdStyle.SANTA -> {
      birdRadial(0f, 0f, r, 0xFFF87171.toInt(), 0xFFE11D48.toInt(), 0xFF7F1D1D.toInt(), 0xFF450A0A.toInt(), 2.5f)
      drawCircle(-2f, 3.5f, r - 5.5f, bp(0xFFFFFFFF.toInt()))
      drawRect(-r, 5f, r, 9.5f, bp(0xFF0F172A.toInt()))
      drawRect(-2.5f, 5f, 2.5f, 9.5f, bp(0xFFFBBF24.toInt()))
      drawCircle(-5f, -1f, 2.2f, bp(0x59FFFFFF.toInt()))
      birdEye(6f, -5f, 5f)
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      drawPath(Path().apply {
        moveTo(-r + 3, -r + 1); lineTo(0f, -r - 12); lineTo(r - 3, -r + 1); close()
      }, bp(0xFFE11D48.toInt()))
      drawRect(-r + 1, -r + 1, r - 1, -r + 5, bp(0xFFFFFFFF.toInt()))
      drawCircle(0f, -r - 12, 3.2f, bp(0xFFFFFFFF.toInt()))
      birdWing(wing, 0xFFFFFFFF.toInt(), 0xFF450A0A.toInt(), 7f, 4.8f, -1f)
    }
    BirdStyle.PARTY -> {
      birdRadial(0f, 0f, r, 0xFFFDE68A.toInt(), 0xFFFACC15.toInt(), 0xFFB45309.toInt(), 0xFF422006.toInt(), 2.5f)
      drawCircle(-2f, 4f, r - 5.5f, bp(0xFFFEF9C3.toInt()))
      birdEye(6f, -5f, 5f)
      drawCircle(5.2f, -6.2f, 1.4f, bp(0xD9FFFFFF.toInt()))
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      drawPath(Path().apply {
        moveTo(-r + 1.5f, -r + 2)
        quadTo(-r * 0.45f, -r - 3f, -2f, -r - 10f)
        quadTo(0.5f, -r - 11.5f, 2.2f, -r - 6.5f)
        quadTo(3.5f, -r - 2.5f, r - 1.5f, -r + 2)
        close()
      }, bp(0xFFC81E1E.toInt()))
      val spots = listOf(Triple(-4.2f, -r + 6.2f, 1.6f), Triple(1.2f, -r + 3.2f, 1.9f), Triple(-1.4f, -r - 1.6f, 1.3f))
      spots.forEach { (sx, sy, sr) -> drawOval(sx - sr, sy - sr * 0.85f, sx + sr, sy + sr * 0.85f, bp(0xFFFEF3C7.toInt())) }
      drawCircle(1.8f, -r - 10f, 2.2f, bp(0xFFFBBF24.toInt()))
      drawCircle(0f, -r - 13f, 2.3f, bp(0xFFFBBF24.toInt()))
      birdWing(wing, 0xFFFEF9C3.toInt(), 0xFF422006.toInt(), 7f, 4.8f, 0f)
    }
    BirdStyle.CUPID -> {
      birdRadial(0f, 0f, r, 0xFFFFFFFF.toInt(), 0xFFFBCFE8.toInt(), 0xFFF472B6.toInt(), 0xFF9F1239.toInt(), 2.5f)
      save()
      translate(-3f, 1f); rotate(Math.toDegrees(wing.toDouble()).toFloat())
      heartWing(0f, 0f, 5.5f, 0xFFFB7185.toInt(), 0xFF9F1239.toInt())
      restore()
      drawCircle(-5f, 2f, 2.4f, bp(0xA6FB7185.toInt()))
      birdEye(6f, -5f, 5f)
      drawPath(Path().apply {
        moveTo(11f, 0f); lineTo(15.5f, 2.2f); lineTo(11f, 4.4f); close()
      }, bp(0xFFFB7185.toInt()))
      drawPath(Path().apply {
        moveTo(11f, 0f); lineTo(15.5f, 2.2f); lineTo(11f, 4.4f); close()
      }, bp(0xFF9F1239.toInt(), 1f, Paint.Style.STROKE, 1.2f))
      save()
      translate(-10f, -1f); rotate(Math.toDegrees(-wing * 0.6).toFloat())
      heartWing(0f, 0f, 4.5f, 0xFFFECDD3.toInt(), 0xFF9F1239.toInt(), 0.9f)
      restore()
    }
    BirdStyle.BUNNY -> {
      birdRadial(0f, 0f, r, 0xFFDDD6FE.toInt(), 0xFFA78BFA.toInt(), 0xFF4C1D95.toInt(), 0xFF2E1065.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(0xFFEDE9FE.toInt()))
      listOf(-4.5f, 5.5f).forEach { ex ->
        val tilt = if (ex < 0) 0.08f else -0.08f
        save()
        translate(ex, -r - 4f); rotate(Math.toDegrees(tilt.toDouble()).toFloat())
        drawOval(-3.4f, -7.2f, 3.4f, 7.2f, bp(0xFFA78BFA.toInt()))
        drawOval(-3.4f, -7.2f, 3.4f, 7.2f, bp(0xFF2E1065.toInt(), 1f, Paint.Style.STROKE, 1.6f))
        drawOval(-1.5f, -4.8f, 1.5f, 4.8f, bp(0xFFFDA4AF.toInt()))
        restore()
      }
      drawPath(Path().apply {
        moveTo(11.5f, 1.2f); lineTo(15.5f, 3.4f); lineTo(11.5f, 5.6f); close()
      }, bp(0xFFFB7185.toInt()))
      drawRect(10.5f, 6.2f, 12.5f, 8.8f, bp(0xFFFFFFFF.toInt()))
      drawRect(13.4f, 6.2f, 15.4f, 8.8f, bp(0xFFFFFFFF.toInt()))
      birdEye(6f, -5f, 5f)
      drawCircle(-r + 1.5f, 2f, 3.4f, bp(0xFFFFFFFF.toInt()))
      birdWing(wing, 0xFFDDD6FE.toInt(), 0xFF2E1065.toInt(), 6.4f, 4.4f, 0f)
    }
    BirdStyle.DONUT -> {
      birdRadial(0f, 0f, r, 0xFFF9A8D4.toInt(), 0xFFEC4899.toInt(), 0xFF831843.toInt(), 0xFF3B0524.toInt(), 2.5f)
      drawOval(-5.6f, 2f - 4.4f, 5.6f, 2f + 4.4f, bp(0xFF831843.toInt()))
      drawOval(-3.9f, 1.4f - 3f, 3.9f, 1.4f + 3f, bp(0xFFBE185D.toInt()))
      data class Sprinkle(val x: Float, val y: Float, val color: Int, val rot: Float)
      val sprinkles = listOf(
        Sprinkle(-7f, -6f, 0xFFFDE047.toInt(), 0.4f),
        Sprinkle(1f, -9f, 0xFF38BDF8.toInt(), -0.2f),
        Sprinkle(8f, -6f, 0xFFA78BFA.toInt(), 0.9f),
        Sprinkle(-5f, 6f, 0xFF22C55E.toInt(), -0.7f),
        Sprinkle(6f, 6f, 0xFFFB923C.toInt(), 0.2f)
      )
      sprinkles.forEach { (sx, sy, col, rot) ->
        save()
        translate(sx, sy); rotate(Math.toDegrees(rot.toDouble()).toFloat())
        drawRect(-1.8f, -0.65f, 1.8f, 0.65f, bp(col))
        restore()
      }
      birdEye(6f, -5f, 5f)
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      drawCircle(-5.2f, -6.2f, 2.2f, bp(0x8CFFFFFF.toInt()))
      birdWing(wing, 0xFFFBCFE8.toInt(), 0xFF831843.toInt(), 7f, 4.8f, 0f)
    }
    BirdStyle.TANG -> {
      birdRadial(0f, 0f, r, 0xFF5EEAD4.toInt(), 0xFF2DD4BF.toInt(), 0xFF0F766E.toInt(), 0xFF042F2E.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(0xFFCCFBF1.toInt()))
      val crest = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = LinearGradient(0f, -r - 8f, 0f, -r + 2f,
          intArrayOf(0xFFFDE047.toInt(), 0xFFD9A80B.toInt()), floatArrayOf(0f, 1f), Shader.TileMode.CLAMP)
      }
      val crestPath = Path().apply {
        moveTo(-8f, -r + 2); lineTo(-4f, -r - 7); lineTo(0f, -r + 2)
        lineTo(3f, -r - 7); lineTo(7f, -r + 2); close()
      }
      drawPath(crestPath, crest)
      drawPath(crestPath, bp(0xFF78350F.toInt(), 1f, Paint.Style.STROKE, 1.4f))
      birdEye(6f, -5f, 5f, brow = 0xFF042F2E.toInt())
      drawOval(-8.6f, -4f, -3.4f, 0f, bp(0xFFF97316.toInt()))
      drawOval(10.1f, 1.1f, 14.9f, 4.1f, bp(0xFFFB7185.toInt()))
      drawOval(10.1f, 1.1f, 14.9f, 4.1f, bp(0xFF9F1239.toInt(), 1f, Paint.Style.STROKE, 1f))
      fun fin(sign: Float, alpha: Float) {
        save()
        translate(-5f, 2f); rotate(Math.toDegrees((wing * sign).toDouble()).toFloat())
        val finPath = Path().apply {
          moveTo(0f, 0f)
          quadTo(-7f, 4f, -9f, 11f)
          quadTo(-5f, 9f, -2f, 12f)
          quadTo(0f, 6f, 0f, 0f)
          close()
        }
        drawPath(finPath, bp(0xFF0D9488.toInt(), alpha))
        restore()
      }
      fin(1f, 0.85f)
      fin(-1f, 0.65f)
    }
    BirdStyle.CLASSIC -> {
      birdRadial(0f, 0f, r, 0xFFFDE68A.toInt(), 0xFFFACC15.toInt(), 0xFFCA8A04.toInt(), 0xFF7A4C00.toInt(), 2.5f)
      drawCircle(-2f, 3f, r - 5f, bp(bc.belly.toArgb()))
      birdEye(6f, -5f, 5f)
      birdBeak(bc.beak.toArgb(), bc.beakStroke.toArgb())
      birdWing(wing, 0xFFFFFFFF.toInt(), 0xFFCA8A04.toInt(), 7f, 5f, 0f)
    }
  }
  restore()
}

private fun androidx.compose.ui.graphics.Color.toArgb(): Int =
  (alpha * 255).toInt().shl(24) or
    ((red * 255).toInt().shl(16)) or
    ((green * 255).toInt().shl(8)) or
    (blue * 255).toInt()
