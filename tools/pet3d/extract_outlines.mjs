/**
 * Extracts the inverted-hull outline geometry from the Virtual Pet GLB,
 * mirroring buildOutlines() from the old web Pet renderer
 * (tools/pet3d/src/pet3d.js in Git tag v1.44):
 *   - every vertex is pushed along its normal by OUTLINE_WIDTH (0.0075)
 *   - the eye decal meshes (gz:eyeWhite*, gz:pupilMesh*, gz:sparkle*) are skipped
 *
 * Output: app/src/main/assets/pet_stage_outlines.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');
const glbPath = resolve(repo, 'app/src/main/assets/models/virtual_pet.glb');
const OUTLINE_WIDTH = 0.0075;
const EYE_DECAL = /^gz:(eyeWhite|pupilMesh|sparkle)/;

const b = readFileSync(glbPath);
const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
const jsonLen = dv.getInt32(12, true);
const doc = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));

// binary chunk
let bin = null;
{
  let off = 20 + jsonLen;
  while (off + 8 <= b.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (type === 0x4e4f534a) break; // JSON
    if (type === 0x004e4942) {
      bin = b.subarray(off + 8, off + 8 + len);
      break;
    }
    off += 8 + len + (len % 4);
  }
}

function readAccessor(acc) {
  const view = doc.bufferViews[acc.bufferView];
  const start = view.byteOffset + acc.byteOffset;
  const compSize = acc.componentType === 5126 ? 4 : 2;
  const count = acc.count;
  const out = new Float64Array(count * (acc.type === 5126 ? 3 : 1));
  for (let i = 0; i < count; i++) {
    const o = start + i * (view.byteStride || compSize);
    if (acc.type === 5126) {
      for (let c = 0; c < 3; c++) out[i * 3 + c] = dv.getFloat64(o + c * 4, true);
    } else {
      out[i] = dv.getInt16(o, true);
    }
  }
  return out;
}

function readFloats(index) {
  const acc = doc.accessors[index];
  return readAccessor(acc);
}

function readIndices(index) {
  const acc = doc.accessors[index];
  return readAccessor(acc);
}

const eyeNode = /^gz:(eyeWhite|pupilMesh|sparkle)/;
const result = [];
for (const node of doc.nodes) {
  if (!node.mesh) continue;
  if (eyeNode.test(node.name)) continue;
  const mesh = doc.meshes[node.mesh];
  for (const prim of mesh.primitives) {
    const pos = readFloats(prim.attributes.POSITION);
    const nrm = readFloats(prim.attributes.NORMAL);
    const idx = prim.indices ? readIndices(prim.indices) : [];
    // push each vertex along its normal by OUTLINE_WIDTH
    const pos2 = pos.slice();
    for (let i = 0; i < pos.length; i += 3) {
      const len = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      if (len > 1e-4) {
        pos2[i] += (nrm[i] / len) * OUTLINE_WIDTH;
        pos2[i + 1] += (nrm[i + 1] / len) * OUTLINE_WIDTH;
        pos2[i + 2] += (nrm[i + 2] / len) * OUTLINE_WIDTH;
      }
    }
    result.push({
      node: node.name,
      positions: Array.from(pos2),
      indices: idx.slice(),
    });
  }
}

const outPath = resolve(repo, 'app/src/main/assets/pet_stage_outlines.json');
writeFileSync(outPath, JSON.stringify(result));
console.log('wrote ' + outPath + ' with ' + result.length + ' outline primitives');
