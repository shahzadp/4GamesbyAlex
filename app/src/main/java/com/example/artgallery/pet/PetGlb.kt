package com.example.artgallery.pet

import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

private const val GLB_MAGIC = 0x46546C67 // "glTF"
private const val CHUNK_JSON = 0x4E4F534A // "JSON"
private const val CHUNK_BIN = 0x004E4942 // "BIN\0"
private const val OUTLINE_WIDTH = 0.0075f
private val EYE_DECAL = Regex("^gz:(eyeWhite|pupilMesh|sparkle)")

data class OutlineMesh(
  val nodeName: String,
  val positions: FloatArray,
  val normals: FloatArray,
  val indices: ShortArray,
)

/**
 * Extracts inverted-hull outline geometry from virtual_pet.glb for Filament.
 * Mirrors buildOutlines() from the old web Pet renderer
 * (tools/pet3d/src/pet3d.js in Git tag v1.44): push each vertex along its
 * normal by 0.0075 world units, cull front faces (on the material instance),
 * and skip the thin eye decals so they do not slide over the pupils.
 */
object PetGlb {
  fun outlineMeshes(glb: ByteBuffer): List<OutlineMesh> {
    val buf = glb.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    require(buf.int == GLB_MAGIC) { "Not a GLB" }
    buf.int // version
    buf.int // total length

    var json: JSONObject? = null
    var bin: ByteBuffer? = null
    while (buf.remaining() >= 8) {
      val length = buf.int
      val type = buf.int
      val slice = slice(buf, length)
      when (type) {
        CHUNK_JSON -> json = JSONObject(String(slice.array(), slice.arrayOffset(), length, Charsets.UTF_8))
        CHUNK_BIN -> bin = slice
      }
      // slice() already advanced the position by `length`.
    }
    val doc = json ?: return emptyList()
    val binary = bin ?: return emptyList()
    val accessors = doc.getJSONArray("accessors")
    val views = doc.getJSONArray("bufferViews")
    val meshes = doc.getJSONArray("meshes")
    val nodes = doc.getJSONArray("nodes")

    val result = mutableListOf<OutlineMesh>()
    for (i in 0 until nodes.length()) {
      val node = nodes.getJSONObject(i)
      if (!node.has("mesh")) continue
      val nodeName = canonicalName(node.optString("name"))
      val mesh = meshes.getJSONObject(node.getInt("mesh"))
      val primitives = mesh.getJSONArray("primitives")
      for (p in 0 until primitives.length()) {
        val prim = primitives.getJSONObject(p)
        val attrs = prim.getJSONObject("attributes")
        if (!attrs.has("POSITION") || !attrs.has("NORMAL")) continue
        val posAcc = readFloats(accessors, views, binary, attrs.getInt("POSITION"), 3) ?: continue
        val nrmAcc = readFloats(accessors, views, binary, attrs.getInt("NORMAL"), 3) ?: continue
        if (posAcc.size != nrmAcc.size) continue
        val idx = if (prim.has("indices")) {
          readIndices(accessors, views, binary, prim.getInt("indices")) ?: continue
        } else {
          ShortArray(posAcc.size / 3) { it.toShort() }
        }
        val meshName = canonicalName(mesh.optString("name"))
        if (EYE_DECAL.containsMatchIn(meshName) || EYE_DECAL.containsMatchIn(nodeName)) continue

        // The outline material (pet_outline.matc) extrudes along the normal in
        // its vertex shader, so upload the original positions/normals.
        result.add(OutlineMesh(nodeName, posAcc, nrmAcc, idx))
      }
    }
    return result
  }

  /** glTF node names keep ':' in the GLB; some loaders sanitize them. */
  fun canonicalName(name: String): String =
    if (name.startsWith("gz") && !name.startsWith("gz:")) "gz:" + name.removePrefix("gz") else name

  private fun slice(buf: ByteBuffer, length: Int): ByteBuffer {
    val out = ByteArray(length)
    buf.get(out)
    return ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN)
  }

  private fun accessorBytes(
    accessors: JSONArray,
    views: JSONArray,
    binary: ByteBuffer,
    index: Int,
    components: Int,
  ): Pair<ByteBuffer, Int>? {
    val acc = accessors.optJSONObject(index) ?: return null
    if (acc.optInt("type", 0) == 0) return null
    val view = views.optJSONObject(acc.getInt("bufferView")) ?: return null
    val offset = acc.optInt("byteOffset", 0) + view.optInt("byteOffset", 0)
    val stride = view.optInt("byteStride", 0)
    val componentSize = when (acc.getInt("componentType")) {
      5126 -> 4
      5123 -> 2
      5125 -> 4
      else -> return null
    }
    val count = acc.getInt("count")
    if (stride == 0 || stride == componentSize * components) {
      val data = ByteArray(count * stride)
      val dup = binary.duplicate().order(ByteOrder.LITTLE_ENDIAN)
      dup.position(offset)
      dup.get(data)
      return ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN) to count
    }
    val data = ByteArray(count * stride)
    val dup = binary.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    dup.position(offset)
    dup.get(data)
    val packed = ByteBuffer.allocate(count * componentSize * components).order(ByteOrder.LITTLE_ENDIAN)
    var i = 0
    while (i < count) {
      packed.put(data, i * stride, componentSize * components)
      i++
    }
    packed.flip()
    return packed to count
  }

  private fun readFloats(
    accessors: JSONArray,
    views: JSONArray,
    binary: ByteBuffer,
    index: Int,
    components: Int,
  ): FloatArray? {
    val (bytes, count) = accessorBytes(accessors, views, binary, index, components) ?: return null
    val result = FloatArray(count * components)
    for (i in result.indices) result[i] = bytes.float
    return result
  }

  private fun readIndices(
    accessors: JSONArray,
    views: JSONArray,
    binary: ByteBuffer,
    index: Int,
  ): ShortArray? {
    val acc = accessors.optJSONObject(index) ?: return null
    val (bytes, count) = accessorBytes(accessors, views, binary, index, 1) ?: return null
    if (acc.getInt("componentType") != 5123) return null
    val result = ShortArray(count)
    for (i in result.indices) result[i] = bytes.short
    return result
  }
}
