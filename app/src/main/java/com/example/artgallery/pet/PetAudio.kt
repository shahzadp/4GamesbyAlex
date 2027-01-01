package com.example.artgallery.pet

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.sin

/**
 * Bark and tap tones, generated as short PCM WAVs like the web build's Web
 * Audio tones: playBarkSound() (square, 680→340 Hz over 90 ms) and
 * playTone(freq, 'sine', 0.14, 0.07) for tap pitches.
 */
class PetAudio(private val context: Context) {
  private val soundPool: SoundPool
  private val barkId: Int
  private val tapIds = mutableMapOf<Int, Int>()
  private val enabled = AtomicBoolean(true)

  init {
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_GAME)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    soundPool = SoundPool.Builder().setMaxStreams(6).setAudioAttributes(attrs).build()

    val dir = File(context.filesDir, "pet_sounds")
    dir.mkdirs()
    val bark = File(dir, "bark.wav")
    // Square 680 -> 340 Hz over 90 ms with the Web-Audio gain envelope
    // (0.10 -> ~0.0001) plus a 4 ms attack, so it is a soft "woof" rather
    // than a full-scale click/buzz.
    writeTone(bark, 0.09) { t, d ->
      val freq = 680.0 * exp((t / d) * ln(340.0 / 680.0))
      val square = if (((freq * t) % 1.0) < 0.5) 1.0 else -1.0
      val attack = (t / 0.004).coerceAtMost(1.0)
      square * expGain(t, d, 0.10) * attack
    }
    barkId = soundPool.load(bark.absolutePath, 1)
  }

  /** Master switch, mirroring state.soundEnabled in the web build. */
  fun setEnabled(value: Boolean) {
    enabled.set(value)
  }

  fun bark() {
    if (!enabled.get()) return
    soundPool.play(barkId, 1f, 1f, 0, 0, 1f)
  }

  /** pitch matches playTone(freq, 'sine', 0.14, 0.07) in app.js. */
  fun tap(freq: Int) {
    val id = tapIds.getOrPut(freq) {
      val file = File(File(context.filesDir, "pet_sounds"), "tap_$freq.wav")
      writeTone(file, 0.14) { t, d ->
        sin(2 * PI * freq * t) * expGain(t, d, 0.07)
      }
      soundPool.load(file.absolutePath, 1)
    }
    if (!enabled.get()) return
    soundPool.play(id, 1f, 1f, 0, 0, 1f)
  }

  fun release() {
    soundPool.release()
  }

  private companion object {
    const val RATE = 22050
    fun expGain(t: Double, d: Double, start: Double): Double =
      start * exp((t / d) * ln(0.0001 / start))

    fun writeTone(file: File, duration: Double, sample: (Double, Double) -> Double) {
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
        writeLE(raf, 16, 4)
        writeLE(raf, 1, 2)
        writeLE(raf, 1, 2)
        writeLE(raf, RATE, 4)
        writeLE(raf, RATE * 2, 4)
        writeLE(raf, 2, 2)
        writeLE(raf, 16, 2)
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
