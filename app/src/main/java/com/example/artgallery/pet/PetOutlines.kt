package com.example.artgallery.pet

import android.content.Context
import com.google.android.filament.EntityManager
import com.google.android.filament.IndexBuffer
import com.google.android.filament.Material
import com.google.android.filament.MaterialInstance
import com.google.android.filament.RenderableManager
import com.google.android.filament.VertexBuffer
import com.google.android.filament.gltfio.FilamentAsset
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Builds the inverted-hull toon outline for the dog.
 *
 * The GLB's outline-eligible meshes (everything except the thin eye decals)
 * are re-uploaded as Filament geometry and rendered with the compiled
 * `materials/pet_outline.matc`. That material pushes each vertex out along its
 * world normal in the vertex shader; the material instance culls front faces,
 * so only the dark back-face shell shows around the silhouette — the same
 * effect as three.js `buildOutlines()` with OUTLINE_WIDTH 0.0075 and colour
 * #4a2a14.
 *
 * Each outline entity is parented to the same glTF node as its source mesh, so
 * it follows every rig transform/reaction automatically.
 *
 * Everything here is best-effort: a failure on one mesh is skipped, and a
 * total failure leaves the plain GLB dog rendering.
 */
class PetOutlines(
  private val context: Context,
  private val engine: com.google.android.filament.Engine,
  private val scene: com.google.android.filament.Scene,
  private val asset: FilamentAsset,
) {
  private val entities = mutableListOf<Int>()
  private val vertexBuffers = mutableListOf<VertexBuffer>()
  private val indexBuffers = mutableListOf<IndexBuffer>()
  private val materialInstances = mutableListOf<MaterialInstance>()
  private var material: Material? = null

  fun build() {
    val meshes = try {
      val bytes = context.assets.open(PetStage.GLB_ASSET).use { it.readBytes() }
      PetGlb.outlineMeshes(ByteBuffer.wrap(bytes))
    } catch (e: Throwable) {
      return
    }
    if (meshes.isEmpty()) return

    val mat = try {
      val bytes = context.assets.open(MATERIAL_ASSET).use { it.readBytes() }
      Material.Builder().payload(ByteBuffer.wrap(bytes)).build(engine)
    } catch (e: Throwable) {
      // Compiled material is missing/incompatible with this backend: skip
      // outlines rather than failing the whole stage.
      return
    }
    material = mat

    val tm = engine.transformManager
    val em = EntityManager.get()

    for (mesh in meshes) {
      runCatching {
        val vertexCount = mesh.positions.size / 3
        if (vertexCount <= 0 || mesh.indices.isEmpty()) return@runCatching

        val positions = directFloats(mesh.positions)
        val tangents = directFloats(normalsToTangentQuats(mesh.normals))
        val indices = directShorts(mesh.indices)

        val vb = VertexBuffer.Builder()
          .vertexCount(vertexCount)
          .bufferCount(2)
          .attribute(
            VertexBuffer.VertexAttribute.POSITION, 0,
            VertexBuffer.AttributeType.FLOAT3, 12, 0,
          )
          .attribute(
            VertexBuffer.VertexAttribute.TANGENTS, 1,
            VertexBuffer.AttributeType.FLOAT4, 16, 0,
          )
          .build(engine)
        vb.setBufferAt(engine, 0, positions)
        vb.setBufferAt(engine, 1, tangents)
        vertexBuffers.add(vb)

        val ib = IndexBuffer.Builder()
          .indexCount(mesh.indices.size)
          .bufferType(IndexBuffer.Builder.IndexType.USHORT)
          .build(engine)
        ib.setBuffer(engine, indices)
        indexBuffers.add(ib)

        val instance = mat.createInstance()
        // Inverted hull: draw the shell's back faces only.
        instance.setCullingMode(Material.CullingMode.FRONT)
        materialInstances.add(instance)

        val entity = em.create()
        RenderableManager.Builder(1)
          .geometry(0, RenderableManager.PrimitiveType.TRIANGLES, vb, ib)
          .material(0, instance)
          .culling(false) // authored bounds are not available for the copy
          .castShadows(false)
          .receiveShadows(false)
          .build(engine, entity)

        tm.create(entity)
        val parent = asset.getFirstEntityByName(mesh.nodeName)
        if (parent >= 0) {
          tm.setParent(tm.getInstance(entity), parent)
        }
        scene.addEntity(entity)
        entities.add(entity)
      }
    }
  }

  fun destroy() {
    val em = EntityManager.get()
    for (entity in entities) runCatching {
      scene.remove(entity)
      engine.destroyEntity(entity)
      em.destroy(entity)
    }
    entities.clear()
    materialInstances.forEach { runCatching { engine.destroyMaterialInstance(it) } }
    materialInstances.clear()
    indexBuffers.forEach { runCatching { engine.destroyIndexBuffer(it) } }
    indexBuffers.clear()
    vertexBuffers.forEach { runCatching { engine.destroyVertexBuffer(it) } }
    vertexBuffers.clear()
    material?.let { runCatching { engine.destroyMaterial(it) } }
    material = null
  }

  private fun directFloats(values: FloatArray): ByteBuffer {
    val buffer = ByteBuffer.allocateDirect(values.size * 4).order(ByteOrder.nativeOrder())
    buffer.asFloatBuffer().put(values)
    buffer.rewind()
    return buffer
  }

  /**
   * Builds one tangent-frame quaternion (xyzw) per normal. Filament encodes
   * the vertex normal in the TANGENTS attribute as a quaternion that rotates
   * the tangent-space +Z axis onto the mesh normal, so this shortest-arc
   * rotation reproduces the authored normals for the outline shader.
   */
  private fun normalsToTangentQuats(normals: FloatArray): FloatArray {
    val out = FloatArray((normals.size / 3) * 4)
    var o = 0
    var i = 0
    while (i + 2 < normals.size) {
      val nx = normals[i]
      val ny = normals[i + 1]
      val nz = normals[i + 2]
      val len = kotlin.math.sqrt(nx * nx + ny * ny + nz * nz)
      val x = if (len > 1e-6f) nx / len else 0f
      val y = if (len > 1e-6f) ny / len else 0f
      val z = if (len > 1e-6f) nz / len else 1f

      // Rotation from (0,0,1) to (x,y,z).
      var qx = -y
      var qy = x
      var qz = 0f
      var qw = 1f + z
      if (qw < 1e-6f) {
        // Antipodal: rotate 180 deg about the X axis.
        qx = 1f; qy = 0f; qz = 0f; qw = 0f
      }
      val ql = kotlin.math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw)
      out[o++] = qx / ql
      out[o++] = qy / ql
      out[o++] = qz / ql
      out[o++] = qw / ql
      i += 3
    }
    return out
  }

  private fun directShorts(values: ShortArray): ByteBuffer {
    val buffer = ByteBuffer.allocateDirect(values.size * 2).order(ByteOrder.nativeOrder())
    buffer.asShortBuffer().put(values)
    buffer.rewind()
    return buffer
  }

  private companion object {
    const val MATERIAL_ASSET = "materials/pet_outline.matc"
  }
}
