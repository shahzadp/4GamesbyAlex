package com.example.artgallery.flappy

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import java.io.File
import java.io.RandomAccessFile
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Re-creates the web build's Web Audio tones as short PCM WAVs played through
 * SoundPool, plus its haptic patterns. No external sound files needed.
 */
class FlappyAudio(context: Context) {
  private val soundPool: SoundPool
  private val flapId: Int
  private val scoreId: Int
  private val hitId: Int
  private val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator

  init {
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_GAME)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    soundPool = SoundPool.Builder().setMaxStreams(4).setAudioAttributes(attrs).build()

    val dir = File(context.filesDir, "flappy_sounds").apply { mkdirs() }
    val flap = File(dir, "flap.wav")
    val score = File(dir, "score.wav")
    val hit = File(dir, "hit.wav")
    writeTone(flap, 0.12, 0.12f) { t, d ->
      val freq = 400.0 * exp(t / d * ln(700.0 / 400.0))
      triangle(freq, t) * expGain(t, d, 0.12f)
    }
    writeTone(score, 0.28, 0.15f) { t, d ->
      val freq = if (t < 0.08) 987.0 else 1318.0
      sin(2 * PI * freq * t) * expGain(t, d, 0.15f)
    }
    writeTone(hit, 0.25, 0.2f) { t, d ->
      val freq = 260.0 * exp(t / d * ln(70.0 / 260.0))
      sawtooth(freq, t) * expGain(t, d, 0.2f)
    }
    flapId = soundPool.load(flap.absolutePath, 1)
    scoreId = soundPool.load(score.absolutePath, 1)
    hitId = soundPool.load(hit.absolutePath, 1)
  }

  fun flap() = soundPool.play(flapId, 1f, 1f, 0, 0, 1f)
  fun score() {
    soundPool.play(scoreId, 1f, 1f, 0, 0, 1f)
    vibrate(12)
  }
  fun hit() {
    soundPool.play(hitId, 1f, 1f, 0, 0, 1f)
    vibrate(180)
  }
  fun start() = vibrate(18)

  fun vibrate(ms: Long) {
    if (Build.VERSION.SDK_INT >= 26) {
      vibrator?.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
    } else {
      @Suppress("DEPRECATION")
      vibrator?.vibrate(ms)
    }
  }

  fun release() = soundPool.release()

  private companion object {
    const val RATE = 22050
    val ln: (Double) -> Double = { kotlin.math.ln(it) }
    fun expGain(t: Double, d: Double, start: Float): Double =
      start * exp(t / d * ln(0.001 / start))
    fun triangle(freq: Double, t: Double): Double {
      val phase = (freq * t) % 1.0
      return 1.0 - 4.0 * kotlin.math.abs(phase - 0.5)
    }
    fun sawtooth(freq: Double, t: Double): Double {
      val phase = (freq * t) % 1.0
      return 2.0 * phase - 1.0
    }
    fun writeTone(file: File, duration: Double, gain: Float, sample: (Double, Double) -> Double) {
      val count = (RATE * duration).toInt()
      val pcm = ByteArray(count * 2)
      for (i in 0 until count) {
        val t = i / RATE.toDouble()
        val v = (sample(t, duration) * 32767.0).toInt().coerceIn(-32768, 32767)
        pcm[i * 2] = (v and 0xff).toByte()
        pcm[i * 2 + 1] = ((v shr 8) and 0xff).toByte()
      }
      RandomAccessFile(file, "rw").use { raf ->
        raf.setLength(0)
        raf.writeBytes("RIFF")
        writeLE(raf, 36 + pcm.size, 4)
        raf.writeBytes("WAVEfmt ")
        writeLE(raf, 16, 4)          // PCM chunk size
        writeLE(raf, 1, 2)           // PCM format
        writeLE(raf, 1, 2)           // mono
        writeLE(raf, RATE, 4)
        writeLE(raf, RATE * 2, 4)    // byte rate
        writeLE(raf, 2, 2)           // block align
        writeLE(raf, 16, 2)          // bits per sample
        raf.writeBytes("data")
        writeLE(raf, pcm.size, 4)
        raf.write(pcm)
      }
    }
    fun writeLE(raf: RandomAccessFile, value: Int, bytes: Int) {
      for (i in 0 until bytes) raf.write((value shr (i * 8)) and 0xff)
    }
  }
}
