package com.example.artgallery.pet

import com.google.android.filament.Camera
import com.google.android.filament.TransformManager
import com.google.android.filament.gltfio.FilamentAsset
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/* ------------------------------------------------------------------ *
 * Keyframe data ported 1:1 from the old web Pet REACTIONS table
 * (tools/pet3d/src/pet3d.js in Git tag v1.44).
 * ------------------------------------------------------------------ */

/** Scalar keyframe: [timePercent, value]. */
data class KF(val t: Double, val v: Double)

/** Vector keyframe: [timePercent, [x, y, z]]. */
data class KFV(val t: Double, val v: FloatArray)

data class Channel(
  val node: String,
  val rot: List<KF>? = null,
  val pos: List<KFV>? = null,
  val scl: List<KFV>? = null,
)

data class MouthDef(
  val open: Boolean = false,
  /** [t0, t1] window used to derive the chomp rate. */
  val chomp: List<Double>? = null,
  val chompCount: Int = 0,
  val sneeze: Boolean = false,
)

data class ReactionDef(
  val durationMs: Long,
  val channels: List<Channel>,
  val eyesHappy: Boolean = false,
  val mouth: MouthDef? = null,
  val hearts: Boolean = false,
)

private fun kf(vararg pairs: Pair<Double, Double>): List<KF> =
  pairs.map { KF(it.first, it.second) }

private fun kfv(vararg pairs: Pair<Double, List<Double>>): List<KFV> =
  pairs.map { KFV(it.first, floatArrayOf(it.second[0].toFloat(), it.second[1].toFloat(), it.second[2].toFloat())) }

/** Samples a scalar keyframe list at percent [pct] (0..100). */
fun sampleScalar(keys: List<KF>, pct: Double): Double {
  if (pct <= keys.first().t) return keys.first().v
  val last = keys.last()
  if (pct >= last.t) return last.v
  for (i in 0 until keys.size - 1) {
    val a = keys[i]
    val b = keys[i + 1]
    if (pct >= a.t && pct <= b.t) {
      val span = b.t - a.t
      val f = if (span <= 0.0) 0.0 else (pct - a.t) / span
      return a.v + (b.v - a.v) * f
    }
  }
  return last.v
}

/** Samples a vector keyframe list at percent [pct] (0..100). */
fun sampleVector(keys: List<KFV>, pct: Double): FloatArray {
  if (pct <= keys.first().t) return keys.first().v.copyOf()
  val last = keys.last()
  if (pct >= last.t) return last.v.copyOf()
  for (i in 0 until keys.size - 1) {
    val a = keys[i]
    val b = keys[i + 1]
    if (pct >= a.t && pct <= b.t) {
      val span = b.t - a.t
      val f = if (span <= 0.0) 0f else ((pct - a.t) / span).toFloat()
      return floatArrayOf(
        a.v[0] + (b.v[0] - a.v[0]) * f,
        a.v[1] + (b.v[1] - a.v[1]) * f,
        a.v[2] + (b.v[2] - a.v[2]) * f,
      )
    }
  }
  return last.v.copyOf()
}

/** The five reactions, identical timings/channels to the web stage. */
val PET_REACTIONS: Map<String, ReactionDef> = mapOf(
  "bark" to ReactionDef(
    durationMs = 1000,
    channels = listOf(
      Channel(
        node = "gz:head",
        rot = kf(0.0 to 0.0, 15.0 to -12.0, 30.0 to 7.0, 45.0 to -9.0, 60.0 to 6.0, 80.0 to 0.0, 100.0 to 0.0),
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          15.0 to listOf(0.0, -0.045, 0.0),
          30.0 to listOf(0.0, 0.03, 0.0),
          45.0 to listOf(0.0, -0.03, 0.0),
          60.0 to listOf(0.0, 0.022, 0.0),
          80.0 to listOf(0.0, 0.0, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
        scl = kfv(
          0.0 to listOf(1.0, 1.0, 1.0),
          30.0 to listOf(1.05, 1.05, 1.05),
          60.0 to listOf(1.05, 1.05, 1.05),
          100.0 to listOf(1.0, 1.0, 1.0),
        ),
      ),
      Channel(
        node = "gz:torso",
        scl = kfv(
          0.0 to listOf(1.0, 1.0, 1.0),
          50.0 to listOf(1.04, 0.96, 1.0),
          100.0 to listOf(1.0, 1.0, 1.0),
        ),
      ),
      Channel(
        node = "gz:brows",
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          15.0 to listOf(0.0, 0.03, 0.0),
          75.0 to listOf(0.0, 0.03, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
      ),
    ),
    mouth = MouthDef(open = true, chomp = listOf(0.0, 20.0, 50.0, 80.0), chompCount = 3),
  ),

  "giggle" to ReactionDef(
    durationMs = 1100,
    channels = listOf(
      Channel(
        node = "gz:dog",
        rot = kf(0.0 to 0.0, 25.0 to -2.2, 75.0 to 2.2, 100.0 to 0.0),
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          25.0 to listOf(-0.03, -0.01, 0.0),
          75.0 to listOf(0.03, 0.0, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
      ),
      Channel(
        node = "gz:head",
        rot = kf(0.0 to 0.0, 25.0 to 2.5, 75.0 to -2.5, 100.0 to 0.0),
      ),
      Channel(
        node = "gz:torso",
        scl = kfv(
          0.0 to listOf(1.0, 1.0, 1.0),
          50.0 to listOf(1.08, 0.91, 1.02),
          100.0 to listOf(1.0, 1.0, 1.0),
        ),
      ),
      Channel(
        node = "gz:brows",
        pos = kfv(
          0.0 to listOf(0.0, 0.026, 0.0),
          100.0 to listOf(0.0, 0.026, 0.0),
        ),
      ),
    ),
    eyesHappy = true,
    mouth = MouthDef(open = true, chomp = listOf(0.0, 25.0, 50.0, 75.0), chompCount = 4),
  ),

  "boop" to ReactionDef(
    durationMs = 1700,
    channels = listOf(
      Channel(
        node = "gz:head",
        rot = kf(0.0 to 0.0, 55.0 to -8.0, 62.0 to 9.0, 80.0 to -1.0, 100.0 to 0.0),
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          10.0 to listOf(0.0, -0.06, 0.0),
          40.0 to listOf(0.0, 0.015, 0.0),
          55.0 to listOf(0.0, 0.065, 0.0),
          62.0 to listOf(0.0, -0.07, 0.0),
          80.0 to listOf(0.0, 0.012, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
        scl = kfv(
          0.0 to listOf(1.0, 1.0, 1.0),
          10.0 to listOf(0.96, 0.96, 0.96),
          62.0 to listOf(1.1, 1.1, 1.1),
          100.0 to listOf(1.0, 1.0, 1.0),
        ),
      ),
      Channel(
        node = "gz:nose",
        scl = kfv(
          0.0 to listOf(1.0, 1.0, 1.0),
          50.0 to listOf(1.5, 1.5, 1.5),
          100.0 to listOf(1.0, 1.0, 1.0),
        ),
      ),
      Channel(
        node = "gz:pupilL",
        pos = kfv(0.0 to listOf(0.03, 0.0, 0.0), 100.0 to listOf(0.03, 0.0, 0.0)),
      ),
      Channel(
        node = "gz:pupilR",
        pos = kfv(0.0 to listOf(-0.03, 0.0, 0.0), 100.0 to listOf(-0.03, 0.0, 0.0)),
      ),
      Channel(
        node = "gz:brows",
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          10.0 to listOf(0.0, -0.02, 0.0),
          55.0 to listOf(0.0, -0.02, 0.0),
          62.0 to listOf(0.0, 0.04, 0.0),
          80.0 to listOf(0.0, 0.04, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
      ),
    ),
    mouth = MouthDef(open = true, sneeze = true),
  ),

  "flap" to ReactionDef(
    durationMs = 1200,
    channels = listOf(
      Channel(node = "gz:earL", rot = kf(0.0 to 0.0, 50.0 to -34.0, 100.0 to 0.0)),
      Channel(node = "gz:earR", rot = kf(0.0 to 0.0, 50.0 to 34.0, 100.0 to 0.0)),
      Channel(node = "gz:head", rot = kf(0.0 to 0.0, 25.0 to -9.0, 75.0 to 9.0, 100.0 to 0.0)),
    ),
  ),

  "wag" to ReactionDef(
    durationMs = 1600,
    channels = listOf(
      Channel(node = "gz:tail", rot = kf(0.0 to -34.0, 50.0 to 34.0, 100.0 to -34.0)),
      Channel(
        node = "gz:dog",
        pos = kfv(
          0.0 to listOf(0.0, 0.0, 0.0),
          50.0 to listOf(0.0, 0.12, 0.0),
          100.0 to listOf(0.0, 0.0, 0.0),
        ),
      ),
    ),
    mouth = MouthDef(open = true, chomp = listOf(0.0, 50.0, 100.0), chompCount = 3),
    hearts = true,
  ),
)

/* ------------------------------------------------------------------ *
 * Matrix helpers. Filament stores float[16] matrices column-major.
 * ------------------------------------------------------------------ */

object PetMat4 {
  /** T * Rz(rotZDeg) * S(sx,sy,sz), column-major. */
  fun trs(
    tx: Float, ty: Float, tz: Float,
    rotZDeg: Float,
    sx: Float, sy: Float, sz: Float,
  ): FloatArray {
    val r = Math.toRadians(rotZDeg.toDouble()).toFloat()
    val c = cos(r)
    val s = sin(r)
    return floatArrayOf(
      c * sx, s * sx, 0f, 0f,
      -s * sy, c * sy, 0f, 0f,
      0f, 0f, sz, 0f,
      tx, ty, tz, 1f,
    )
  }

  /** Column-major double matrix multiply: out = a * b. */
  fun multiply(a: DoubleArray, b: DoubleArray): DoubleArray {
    val out = DoubleArray(16)
    for (col in 0 until 4) {
      for (row in 0 until 4) {
        var sum = 0.0
        for (k in 0 until 4) sum += a[k * 4 + row] * b[col * 4 + k]
        out[col * 4 + row] = sum
      }
    }
    return out
  }

  /** Transforms a point by a column-major matrix; returns [x,y,z,w]. */
  fun transform(m: DoubleArray, x: Double, y: Double, z: Double): DoubleArray =
    doubleArrayOf(
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
      m[3] * x + m[7] * y + m[11] * z + m[15],
    )
}

/* ------------------------------------------------------------------ *
 * Rig controller: finds gz:* entities, applies rest/idle/reaction poses.
 * ------------------------------------------------------------------ */

class PetRig(
  asset: FilamentAsset,
  private val tm: TransformManager,
  private val restPos: Map<String, FloatArray>,
  private val restScl: Map<String, FloatArray>,
) {
  private val entities = HashMap<String, Int>()

  /** Authoritative glTF local pose per entity, captured from Filament. */
  private val restMatrix = HashMap<Int, FloatArray>()

  init {
    for (e in asset.entities) {
      val name = runCatching { asset.getName(e) }.getOrNull()
      if (!name.isNullOrEmpty()) {
        entities[name] = e
        // Some loaders strip the ':' from "gz:head" -> "gzhead"; register the
        // canonical "gz:..." spelling too so channel lookups always match.
        val canonical = canonicalNodeName(name)
        if (canonical != name) entities[canonical] = e
      }
      // Capture the authored local transform in Filament's own layout so reset
      // can restore it exactly (including the one rotated collar-tag node).
      val inst = tm.getInstance(e)
      if (inst != 0) {
        val m = FloatArray(16)
        tm.getTransform(inst, m)
        restMatrix[e] = m
      }
    }
  }

  /** setTransform needs a TransformInstance, not the raw entity id. */
  private fun setLocal(entity: Int, matrix: FloatArray) {
    val inst = tm.getInstance(entity)
    if (inst != 0) tm.setTransform(inst, matrix)
  }

  private fun getWorld(entity: Int, out: FloatArray) {
    val inst = tm.getInstance(entity)
    if (inst != 0) tm.getWorldTransform(inst, out)
  }

  private fun canonicalNodeName(name: String): String =
    if (name.startsWith("gz") && !name.startsWith("gz:")) "gz:" + name.removePrefix("gz") else name

  private var reaction: ReactionDef? = null
  private var reactionStartNanos = 0L

  fun hasNode(name: String): Boolean = entities.containsKey(name)

  fun applyIdleVisibility() {
    setVisible("gz:happy", false)
    setVisible("gz:mouthOpen", false)
    setVisible("gz:mouthClosed", true)
    setVisible("gz:hearts", false)
    setVisible("gz:blink", false)
    setVisible("gz:eyes", true)
  }

  fun startReaction(name: String, startNanos: Long): Boolean {
    val def = PET_REACTIONS[name] ?: return false
    reaction = def
    reactionStartNanos = startNanos
    resetRig()
    applyIdleVisibility()
    if (def.eyesHappy) {
      setVisible("gz:eyes", false)
      setVisible("gz:happy", true)
    }
    if (def.mouth?.open == true) {
      setVisible("gz:mouthOpen", true)
      setVisible("gz:mouthClosed", false)
    }
    if (def.hearts) setVisible("gz:hearts", true)
    return true
  }

  fun isReacting(): Boolean = reaction != null

  fun update(frameNanos: Long) {
    val def = reaction
    if (def != null) {
      val elapsedMs = (frameNanos - reactionStartNanos) / 1_000_000L
      val pct = (elapsedMs.toDouble() / def.durationMs * 100.0).coerceIn(0.0, 100.0)
      for (ch in def.channels) applyChannel(ch, pct)
      applyMouth(def, pct)
      if (def.hearts) applyHearts(pct)
      if (elapsedMs >= def.durationMs) {
        reaction = null
        resetRig()
      }
    } else {
      applyIdle(frameNanos / 1_000_000_000.0)
    }
  }

  /** Restores every node to its exact authored glTF transform. */
  fun resetRig() {
    for ((entity, rest) in restMatrix) {
      setLocal(entity, rest.copyOf())
    }
    applyIdleVisibility()
  }

  fun setVisible(name: String, visible: Boolean) {
    val e = entities[name] ?: return
    val rest = restMatrix[e] ?: return
    if (visible) {
      setLocal(e, rest.copyOf())
    } else {
      // Collapse the rotation/scale block to zero while keeping the node's
      // translation, so the whole subtree becomes degenerate (invisible).
      val hidden = rest.copyOf()
      hidden[0] = 0f; hidden[1] = 0f; hidden[2] = 0f
      hidden[4] = 0f; hidden[5] = 0f; hidden[6] = 0f
      hidden[8] = 0f; hidden[9] = 0f; hidden[10] = 0f
      setLocal(e, hidden)
    }
  }

  private fun applyChannel(ch: Channel, pct: Double) {
    val e = entities[ch.node] ?: return
    val rp = restPos[ch.node] ?: floatArrayOf(0f, 0f, 0f)
    val rs = restScl[ch.node] ?: floatArrayOf(1f, 1f, 1f)
    var px = rp[0]
    var py = rp[1]
    var pz = rp[2]
    var rz = 0f
    var sx = rs[0]
    var sy = rs[1]
    var sz = rs[2]
    ch.rot?.let { rz = sampleScalar(it, pct).toFloat() }
    ch.pos?.let {
      val o = sampleVector(it, pct)
      px += o[0]; py += o[1]; pz += o[2]
    }
    ch.scl?.let {
      val s = sampleVector(it, pct)
      sx *= s[0]; sy *= s[1]; sz *= s[2]
    }
    setLocal(e, PetMat4.trs(px, py, pz, rz, sx, sy, sz))
  }

  private fun applyMouth(def: ReactionDef, pct: Double) {
    val mouth = def.mouth ?: return
    val e = entities["gz:mouthOpen"] ?: return
    val rp = restPos["gz:mouthOpen"] ?: floatArrayOf(0f, 0f, 0f)
    val rs = restScl["gz:mouthOpen"] ?: floatArrayOf(1f, 1f, 1f)
    val yScale = when {
      mouth.chomp != null && mouth.chomp.size >= 2 -> {
        val t0 = mouth.chomp[0]
        val t1 = mouth.chomp[1]
        val phase = ((pct - t0) / max(1.0, t1 - t0)) * mouth.chompCount
        val local = phase % 1.0
        val closed = abs(cos(local * Math.PI))
        val s = 0.2 + (1.0 - 0.2) * closed
        rs[1] * s.toFloat()
      }
      mouth.sneeze -> {
        val open = if (pct > 56 && pct < 78) 1.0 else 0.2
        rs[1] * open.toFloat()
      }
      else -> rs[1]
    }
    setLocal(e, PetMat4.trs(rp[0], rp[1], rp[2], 0f, rs[0], yScale, rs[2]))
  }

  private fun applyHearts(pct: Double) {
    val names = listOf("gz:heart0", "gz:heart1")
    names.forEachIndexed { i, name ->
      val e = entities[name] ?: return@forEachIndexed
      val rp = restPos[name] ?: return@forEachIndexed
      val t = ((pct - i * 10.0) / 80.0).coerceIn(0.0, 1.0)
      val fade = sin(t * Math.PI)
      val y = rp[1] + (0.22 * t).toFloat()
      val sc = max(0.01, fade).toFloat()
      setLocal(e, PetMat4.trs(rp[0], y, rp[2], 0f, sc, sc, sc))
    }
  }

  private fun applyIdle(tSec: Double) {
    // breathing
    entities["gz:torso"]?.let { e ->
      val rp = restPos["gz:torso"] ?: floatArrayOf(0f, 0f, 0f)
      val rs = restScl["gz:torso"] ?: floatArrayOf(1f, 1f, 1f)
      val k = 1.0 + sin(tSec * (Math.PI * 2.0 / 3.0)) * 0.011
      setLocal(e, PetMat4.trs(rp[0], rp[1], rp[2], 0f, rs[0], rs[1] * k.toFloat(), rs[2]))
    }
    // head bob
    entities["gz:head"]?.let { e ->
      val rp = restPos["gz:head"] ?: floatArrayOf(0f, 0f, 0f)
      val rs = restScl["gz:head"] ?: floatArrayOf(1f, 1f, 1f)
      val rz = (sin(tSec * (Math.PI * 2.0 / 4.0)) * 1.5).toFloat()
      setLocal(e, PetMat4.trs(rp[0], rp[1], rp[2], rz, rs[0], rs[1], rs[2]))
    }
    // tail idle wag
    entities["gz:tail"]?.let { e ->
      val rp = restPos["gz:tail"] ?: floatArrayOf(0f, 0f, 0f)
      val rs = restScl["gz:tail"] ?: floatArrayOf(1f, 1f, 1f)
      val rz = (sin(tSec * (Math.PI * 2.0 / 2.4)) * 8.0).toFloat()
      setLocal(e, PetMat4.trs(rp[0], rp[1], rp[2], rz, rs[0], rs[1], rs[2]))
    }
  }

  /* ---------------- hit testing ---------------- */

  private data class Anchor(val x: Float, val y: Float, val z: Float, val zone: PetZone)

  // Model-space centres of the five touch regions. The rig PIVOTS are poor
  // proxies (gz:torso sits at the ground origin, gz:earL at the ear base), so
  // taps on the belly/ear-tip missed their part and nearest-anchor fell
  // through to the tail. These points follow the GLB node world poses. The
  // Filament orbit moves the camera, not the model, so fixed points stay valid
  // from every azimuth.
  private val anchors = listOf(
    Anchor(0.00f, 1.52f, 0.20f, PetZone.BARK),   // head / face
    Anchor(0.00f, 1.47f, 0.50f, PetZone.BOOP),   // nose tip
    Anchor(-0.33f, 1.92f, 0.08f, PetZone.FLAP),  // left ear
    Anchor(0.33f, 1.92f, 0.08f, PetZone.FLAP),   // right ear
    Anchor(0.48f, 0.82f, -0.03f, PetZone.WAG),   // tail
    Anchor(0.00f, 0.60f, 0.27f, PetZone.GIGGLE), // belly
    Anchor(0.00f, 0.88f, 0.02f, PetZone.GIGGLE), // chest / body
  )

  /** Projects the region centres and returns the nearest one to the tap. */
  fun pickZone(camera: Camera, vpWidth: Int, vpHeight: Int, x: Float, y: Float): PetZone? {
    if (vpWidth <= 0 || vpHeight <= 0) {
      return regionFallback(0.5f, (y / 600f).coerceIn(0f, 1f))
    }
    val view = DoubleArray(16)
    val proj = DoubleArray(16)
    camera.getViewMatrix(view)
    camera.getProjectionMatrix(proj)
    val vp = PetMat4.multiply(proj, view)

    var bestZone: PetZone? = null
    var bestDist = Float.MAX_VALUE
    for (a in anchors) {
      val clip = PetMat4.transform(vp, a.x.toDouble(), a.y.toDouble(), a.z.toDouble())
      if (clip[3] <= 0.0001) continue
      val ndcX = clip[0] / clip[3]
      val ndcY = clip[1] / clip[3]
      val sx = ((ndcX * 0.5 + 0.5) * vpWidth).toFloat()
      val sy = ((1.0 - (ndcY * 0.5 + 0.5)) * vpHeight).toFloat()
      val d = hypot(sx - x, sy - y)
      if (d < bestDist) {
        bestDist = d
        bestZone = a.zone
      }
    }
    // The stage card is the dog's touch surface, so always map to the closest
    // region; the SVG viewBox rules remain as a matrix-unavailable fallback.
    return bestZone
      ?: regionFallback((x / vpWidth).coerceIn(0f, 1f), (y / vpHeight).coerceIn(0f, 1f))
  }

  /** Port of resolveTouchZone()'s viewBox-space bounds (400x600). */
  private fun regionFallback(nx: Float, ny: Float): PetZone {
    val x = nx * 400f
    val y = ny * 600f
    return when {
      y >= 330f && x >= 250f -> PetZone.WAG
      y < 270f && abs(x - 200f) < 36f -> PetZone.BOOP
      y < 264f && (x < 150f || x > 250f) -> PetZone.FLAP
      y < 306f -> PetZone.BARK
      else -> PetZone.GIGGLE
    }
  }
}
