package com.example.artgallery.pet

import android.content.Context
import android.view.Choreographer
import android.view.MotionEvent
import android.view.SurfaceView
import android.view.View
import com.google.android.filament.Camera
import com.google.android.filament.EntityManager
import com.google.android.filament.LightManager
import com.google.android.filament.gltfio.FilamentAsset
import com.google.android.filament.utils.Manipulator
import com.google.android.filament.utils.ModelViewer
import com.google.android.filament.utils.Utils
import org.json.JSONObject
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Native Filament stage for the Virtual Pet dog.
 *
 * Loads assets/models/virtual_pet.glb through gltfio (via [ModelViewer]),
 * lights it with the same key/fill/rim setup as the three.js stage, drives
 * the rig through [PetRig], and forwards taps/drags. Drags orbit the model
 * through the Filament [Manipulator]; a quick, still lift is a tap and is
 * ray-projected onto one of the five reaction zones.
 */
class PetStage(
  context: Context,
  private val callbacks: Callbacks,
) {
  interface Callbacks {
    fun onReady()
    fun onFailure(message: String)
  }

  /** Set by the UI after construction; invoked for a confirmed tap. */
  var onTap: ((PetZone, Float) -> Unit)? = null

  companion object {
    const val GLB_ASSET = "models/virtual_pet.glb"
    const val NATURE_ASSET = "models/nature_bg.glb"
    const val NODES_ASSET = "pet_stage_nodes.json"
    const val IBL_ASSET = "envs/default_env_ibl.ktx"
    private const val TAP_SLOP_DP = 8f
    private const val TAP_MAX_MS = 650L

    init {
      // Loads libfilament-jni / libfilament-utils-jni once per process.
      runCatching { Utils.init() }
    }
  }

  val surfaceView: SurfaceView = SurfaceView(context)

  private val appContext: Context = context.applicationContext
  private var viewer: ModelViewer? = null
  private var rig: PetRig? = null
  private var outlines: PetOutlines? = null
  private val lightEntities = mutableListOf<Int>()
  private var headlightEntity: Int = 0

  private var choreographer: Choreographer? = null
  private var framePosted = false
  private var firstFrameLogged = false
  private var active = true
  private var destroyed = false
  private var engineReleased = false

  // tap vs drag state
  private var downX = 0f
  private var downY = 0f
  private var lastX = 0f
  private var lastY = 0f
  private var dragDistance = 0f
  private var hadDrag = false
  private var downTime = 0L
  private val slopPx = TAP_SLOP_DP * context.resources.displayMetrics.density

  init {
    PetDiagnostics.mark(appContext, "PetStage init start")
    try {
      setupViewer()
      loadModel()
      PetDiagnostics.mark(appContext, "PetStage init OK")
    } catch (e: Throwable) {
      PetDiagnostics.mark(appContext, "PetStage init FAIL: ${e.javaClass.simpleName}: ${e.message}")
      callbacks.onFailure("stage init failed: ${e.message}")
      // Release a partially-built Engine so a reopen does not collide with a
      // leaked Filament instance.
      runCatching { stop(); releaseEngine() }
    }
  }

  private fun setupViewer() {
    PetDiagnostics.mark(appContext, "setupViewer: creating Manipulator/ModelViewer")
    // Camera matches the web stage: 34 deg vertical FOV, eye at y=1.03 z=3.9
    // looking at (0, 1.03, 0). The orbit manipulator owns the camera after
    // construction, so the home/target positions are set on it directly.
    val manipulator = Manipulator.Builder()
      .targetPosition(0f, 1.03f, 0f)
      .orbitHomePosition(0f, 1.03f, 3.9f)
      .upVector(0f, 1f, 0f)
      .fovDegrees(34f)
      .viewport(8, 8)
      .build(Manipulator.Mode.ORBIT)
    // Make sure the first frame uses the authored home camera, not a default.
    runCatching { manipulator.jumpToBookmark(manipulator.homeBookmark) }

    val mv = ModelViewer(surfaceView, manipulator = manipulator)
    viewer = mv
    PetDiagnostics.mark(appContext, "setupViewer: ModelViewer+Engine created")

    // Dark card background matching .pet-world's #262a2e -> #1a1d20 gradient.
    runCatching {
      val clear = mv.renderer.clearOptions
      // Sky-blue linear clear behind the nature diorama (gaps above the hills).
      clear.setClearColor(0.27, 0.53, 0.82, 1.0)
      clear.clear = true
      mv.renderer.clearOptions = clear
    }

    // Lighting uses the Filament model-viewer recipe: the built-in sun plus an
    // image-based light (see setupLights), with the default tone mapping.
    setupLights(mv)
    loadNatureBackground(mv)
  }

  /** Loads the procedural low-poly nature diorama as a second gltfio asset. */
  private var natureAsset: FilamentAsset? = null
  private var natureLoader: com.google.android.filament.gltfio.AssetLoader? = null
  private var natureResources: com.google.android.filament.gltfio.ResourceLoader? = null
  private var natureMaterials: com.google.android.filament.gltfio.UbershaderProvider? = null

  private fun loadNatureBackground(mv: ModelViewer) {
    runCatching {
      val engine = mv.engine
      val materials = com.google.android.filament.gltfio.UbershaderProvider(engine)
      val loader = com.google.android.filament.gltfio.AssetLoader(
        engine, materials, EntityManager.get(),
      )
      val resources = com.google.android.filament.gltfio.ResourceLoader(engine)
      val bytes = appContext.assets.open(NATURE_ASSET).use { it.readBytes() }
      val asset = loader.createAsset(ByteBuffer.wrap(bytes))
        ?: error("nature asset creation returned null")
      resources.loadResources(asset)
      mv.scene.addEntities(asset.entities)
      natureAsset = asset
      natureLoader = loader
      natureResources = resources
      natureMaterials = materials
      PetDiagnostics.mark(appContext, "nature bg loaded: ${asset.entities.size} entities")
    }.onFailure {
      PetDiagnostics.mark(appContext, "nature bg FAIL: ${it.javaClass.simpleName}: ${it.message}")
    }
  }

  private fun setupLights(mv: ModelViewer) {
    val engine = mv.engine
    val lm = engine.lightManager

    // ModelViewer adds a 100k lux sun pointing straight down. Keep it as the
    // key but aim it from a warm front-left-top angle to match the web rig.
    runCatching {
      val sun = lm.getInstance(mv.light)
      if (sun != 0) {
        val (r, g, b) = srgbToLinear(0xFFF0D8)
        lm.setColor(sun, r, g, b)
        lm.setIntensity(sun, 80_000f)
        val px = -2.2f; val py = 3.2f; val pz = 3.2f
        val dx = -px; val dy = -py; val dz = -pz
        val len = sqrt(dx * dx + dy * dy + dz * dz)
        lm.setDirection(sun, dx / len, dy / len, dz / len)
      }
    }

    data class LightSpec(
      val hex: Long,
      val intensity: Float,
      val px: Float, val py: Float, val pz: Float,
    )

    // Direction is from the light's position toward the origin (-position).
    val specs = listOf(
      // Front hemisphere (default camera side, +z)
      LightSpec(0xFFF0D8, 120_000f, -2.2f, 3.0f, 3.2f),  // key warm front-left-top
      LightSpec(0xCFE4FF, 72_000f, 2.8f, 1.8f, 2.6f),    // fill front-right
      LightSpec(0xFFF6E8, 45_000f, 0.0f, 2.2f, 3.6f),    // front-centre soft
      // Rear hemisphere (seen when the dog is turned around)
      LightSpec(0xFFFFFF, 88_000f, 1.2f, 2.2f, -2.8f),   // rim back-right
      LightSpec(0xDCE8FF, 72_000f, -1.8f, 2.0f, -2.6f),  // rear fill back-left
      LightSpec(0xFFFFFF, 60_000f, 0.0f, 2.4f, -3.2f),   // back-centre
      // Top lift for the whole body
      LightSpec(0xFFF6E8, 48_000f, 0.2f, 4.2f, 0.6f),    // soft top ambient
    )

    // Image-based ambient from ALL directions (the role the three.js
    // HemisphereLight played): without it the side opposite the key light
    // renders near-black as the dog is orbited.
    runCatching {
      val ktx = appContext.assets.open(IBL_ASSET).use { it.readBytes() }
      val bundle = com.google.android.filament.utils.KTX1Loader
        .createIndirectLight(engine, ByteBuffer.wrap(ktx))
      val ibl = bundle.indirectLight ?: error("IBL bundle had no indirect light")
      // Scale IBL + sun together (~0.73x) to dim the whole frame uniformly
      // while preserving the even front/back ratio the user approved.
      ibl.intensity = 22_000f
      mv.scene.indirectLight = ibl
      // Retain the cubemap on the viewer so its native texture is not reclaimed.
      mv.indirectLightCubemap = bundle.cubemap
      PetDiagnostics.mark(appContext, "IBL loaded")
    }.onFailure {
      PetDiagnostics.mark(appContext, "IBL FAIL: ${it.javaClass.simpleName}: ${it.message}")
    }
  }

  /** Re-aims the headlight from the camera so the viewed side stays lit. */
  private fun updateHeadlight(mv: ModelViewer) {
    if (headlightEntity == 0) return
    val fwd = FloatArray(3)
    mv.camera.getForwardVector(fwd)
    val lm = mv.engine.lightManager
    val inst = lm.getInstance(headlightEntity)
    if (inst != 0) lm.setDirection(inst, fwd[0], fwd[1], fwd[2])
  }

  private fun srgbToLinear(hex: Long): Triple<Float, Float, Float> {
    val r = ((hex shr 16) and 0xFF) / 255.0
    val g = ((hex shr 8) and 0xFF) / 255.0
    val b = (hex and 0xFF) / 255.0
    fun lin(c: Double) = if (c <= 0.04045) c / 12.92 else Math.pow((c + 0.055) / 1.055, 2.4)
    return Triple(lin(r).toFloat(), lin(g).toFloat(), lin(b).toFloat())
  }

  private fun loadModel() {
    val mv = viewer ?: return
    PetDiagnostics.mark(appContext, "loadModel: reading GLB")
    val bytes = appContext.assets.open(GLB_ASSET).use { it.readBytes() }
    mv.loadModelGlb(ByteBuffer.wrap(bytes))
    val asset = mv.asset
    if (asset == null) {
      PetDiagnostics.mark(appContext, "loadModel: asset null")
      callbacks.onFailure("model load returned no asset")
      return
    }
    PetDiagnostics.mark(appContext, "loadModel: GLB parsed, building rig")

    val (positions, scales) = loadRestTransforms()
    rig = PetRig(asset, mv.engine.transformManager, positions, scales)
    rig?.applyIdleVisibility()

    // Inverted-hull toon outline shell (best-effort; never blocks the dog).
    runCatching {
      // Outline shell disabled for the lighting/stability build (its custom
      // material read as a dark skin on the real GPU). PetOutlines stays in
      // the tree for a later device-verified pass.
      Unit
    }.onFailure {
      PetDiagnostics.mark(appContext, "outlines disabled: ${it.javaClass.simpleName}: ${it.message}")
    }

    callbacks.onReady()
    // The Choreographer loop is started by [start] AFTER the constructor
    // finishes: starting it here (from the init block) would touch the
    // frameCallback property declared later, whose delegate/backing field is
    // still null during construction.
  }

  /** Starts the Choreographer frame loop. Call once after construction. */
  fun start() {
    if (!destroyed) startLoop()
  }

  private fun loadRestTransforms(): Pair<Map<String, FloatArray>, Map<String, FloatArray>> {
    val positions = HashMap<String, FloatArray>()
    val scales = HashMap<String, FloatArray>()
    runCatching {
      val raw = appContext.assets.open(NODES_ASSET).use { it.readBytes() }
      val root = JSONObject(String(raw, Charsets.UTF_8)).getJSONObject("nodes")
      val keys = root.keys()
      while (keys.hasNext()) {
        val name = keys.next()
        val node = root.getJSONObject(name)
        val p = node.optJSONArray("position")
        if (p != null && p.length() >= 3) {
          positions[name] = floatArrayOf(p.getDouble(0).toFloat(), p.getDouble(1).toFloat(), p.getDouble(2).toFloat())
        }
        val s = node.optJSONArray("scale")
        if (s != null && s.length() >= 3) {
          scales[name] = floatArrayOf(s.getDouble(0).toFloat(), s.getDouble(1).toFloat(), s.getDouble(2).toFloat())
        }
      }
    }
    return positions to scales
  }

  /* ---------------- frame loop ---------------- */

  // Lazy so the callback exists when the init block's startLoop() ->
  // postFrame() runs: this property is declared after that init block, so a
  // normal initializer would still be null during construction and
  // Choreographer would throw "callback must not be null".
  private val frameCallback: Choreographer.FrameCallback by lazy {
    object : Choreographer.FrameCallback {
      override fun doFrame(frameTimeNanos: Long) {
      framePosted = false
      if (destroyed) return
      // While paused (screen covered) keep the frame cadence alive but skip
      // GL work, so returning to the screen renders on the next vsync with no
      // loop-restart hitch.
      if (!active) { postFrame(); return }
      try {
        val mv = viewer ?: return
        // render() no-ops (returns false) until the SurfaceView's surface is ready.
        val view = mv.view
        val vp = view.viewport
        if (vp.width > 0 && vp.height > 0) {
          // The web camera used a 34 deg vertical FOV; ModelViewer's default
          // lens projection is 28 mm, so set the FOV explicitly every frame
          // (lookAt is applied internally by render(); projection is not).
          runCatching {
            mv.camera.setProjection(
              34.0,
              vp.width.toDouble() / vp.height.toDouble(),
              0.1,
              140.0,
              Camera.Fov.VERTICAL,
            )
          }
        }
        updateHeadlight(mv)
        rig?.update(frameTimeNanos)
        mv.render(frameTimeNanos)
        if (!firstFrameLogged) {
          firstFrameLogged = true
          PetDiagnostics.mark(appContext, "frame: first frame rendered")
        }
      } catch (t: Throwable) {
        // A failure after construction (e.g. a Filament object used after
        // teardown on a reopened activity) must not crash the app: stop the
        // loop and let the Compose layer show the emoji fallback.
        PetDiagnostics.mark(appContext, "FRAME FAIL: ${t.javaClass.simpleName}: ${t.message}")
        active = false
        runCatching { callbacks.onFailure("render error: ${t.message}") }
        return
      }
      postFrame()
    }
    }
  }

  private fun postFrame() {
    if (destroyed || !active || framePosted) return
    framePosted = true
    val ch = choreographer ?: Choreographer.getInstance().also { choreographer = it }
    ch.postFrameCallback(frameCallback)
  }

  private fun startLoop() {
    if (destroyed) return
    active = true
    postFrame()
  }

  /** Pauses/resumes rendering when the pet screen is left/returned to. */
  fun setActive(value: Boolean) {
    if (destroyed) return
    active = value
    if (value) postFrame()
  }

  /** Starts one of the five touch reactions on the rig. */
  fun react(name: String) {
    rig?.startReaction(name, System.nanoTime())
  }

  /* ---------------- touch: tap vs drag ---------------- */

  private val touchListener = View.OnTouchListener { v, event ->
    val mv = viewer
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x; downY = event.y
        lastX = event.x; lastY = event.y
        dragDistance = 0f
        hadDrag = false
        downTime = System.currentTimeMillis()
        mv?.onTouchEvent(event)
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = event.x - lastX
        val dy = event.y - lastY
        lastX = event.x; lastY = event.y
        dragDistance += abs(dx) + abs(dy)
        if (!hadDrag && dragDistance > slopPx) hadDrag = true
        mv?.onTouchEvent(event)
      }
      MotionEvent.ACTION_UP -> {
        mv?.onTouchEvent(event)
        val elapsed = System.currentTimeMillis() - downTime
        val isTap = !hadDrag && dragDistance <= slopPx && elapsed <= TAP_MAX_MS
        if (isTap && mv != null) {
          val vp = mv.view.viewport
          val zone = rig?.pickZone(mv.camera, vp.width, vp.height, event.x, event.y)
          if (zone != null) {
            val relX = (event.x / v.width.toFloat()).coerceIn(0f, 1f)
            onTap?.invoke(zone, relX)
          }
        }
      }
      MotionEvent.ACTION_CANCEL -> mv?.onTouchEvent(event)
    }
    true
  }.also { surfaceView.setOnTouchListener(it) }

  /**
   * Fast UI-thread stop: removes the frame callback and halts rendering.
   * Deliberately does NOT tear down the Filament engine: that blocks the main
   * thread for seconds on this device, which made a quick reopen miss the
   * first tap and show an ANR. Call [releaseEngine] from an idle/delayed task
   * after the activity transition, or let the cached `:pet` process reclaim
   * it on death.
   */
  fun stop() {
    if (destroyed) return
    destroyed = true
    PetDiagnostics.mark(appContext, "stop: removing frame callback")
    runCatching { choreographer?.removeFrameCallback(frameCallback) }
    framePosted = false
    active = false
    PetDiagnostics.mark(appContext, "stop: done")
  }

  /** Heavy GPU/engine teardown; safe to call once, off the navigation path. */
  fun releaseEngine() {
    if (engineReleased) return
    engineReleased = true
    val mv = viewer ?: return
    PetDiagnostics.mark(appContext, "releaseEngine: start")
    runCatching { outlines?.destroy() }
    outlines = null
    runCatching {
      for (entity in lightEntities) mv.engine.destroyEntity(entity)
      lightEntities.clear()
    }
    runCatching { mv.destroy() }
    viewer = null
    rig = null
    PetDiagnostics.mark(appContext, "releaseEngine: done")
  }
}
