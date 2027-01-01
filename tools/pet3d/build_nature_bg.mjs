/**
 * Stylised low-poly nature diorama GLB for the Pet stage background (v2):
 * grass + irregular mossy clearing, soft banded contact shadow, distant
 * hills, camera-safe rings of cone/round trees and fuller bushes, rocks,
 * grass tufts, proper petal flowers, mushrooms, clouds and a sun.
 *
 * Tall elements sit well outside the orbit camera (~4 units).
 *   node tools/pet3d/build_nature_bg.mjs -> app/src/main/assets/models/nature_bg.glb
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, '..', '..', 'app', 'src', 'main', 'assets', 'models', 'nature_bg.glb');

/* ---------------- geometry ---------------- */

function cone(seg = 10) {
  const p = [], n = [], idx = [];
  const apex = [0, 1, 0];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * 6.2831853, a1 = ((i + 1) / seg) * 6.2831853;
    const p0 = [Math.cos(a0), 0, Math.sin(a0)], p1 = [Math.cos(a1), 0, Math.sin(a1)];
    const e1 = [p1[0], p1[1] - 1, p1[2]], e2 = [p0[0], p0[1] - 1, p0[2]];
    let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...nn) || 1; nn = nn.map(v => v / l);
    const b = p.length / 3;
    [apex, p1, p0].forEach(v => { p.push(...v); n.push(...nn); });
    idx.push(b, b + 1, b + 2);
  }
  return { p, n, i: idx };
}

function cylinder(seg = 8) {
  const p = [], n = [], idx = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * 6.2831853, a1 = ((i + 1) / seg) * 6.2831853;
    const c0 = [Math.cos(a0), 0, Math.sin(a0)], c1 = [Math.cos(a1), 0, Math.sin(a1)];
    const t0 = [c0[0], 1, c0[2]], t1 = [c1[0], 1, c1[2]];
    const mx = (c0[0] + c1[0]) / 2, mz = (c0[2] + c1[2]) / 2, l = Math.hypot(mx, mz) || 1;
    const nn = [mx / l, 0, mz / l];
    const b = p.length / 3;
    [c0, c1, t1, c0, t1, t0].forEach(v => { p.push(...v); n.push(...nn); });
    idx.push(b, b + 1, b + 2, b + 3, b + 4, b + 5);
  }
  return { p, n, i: idx };
}

function sphere(lat = 6, lon = 9) {
  const p = [], n = [], idx = [];
  for (let y = 0; y <= lat; y++) {
    const phi = (y / lat) * Math.PI;
    for (let x = 0; x <= lon; x++) {
      const th = (x / lon) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      p.push(nx, ny, nz); n.push(nx, ny, nz);
    }
  }
  for (let y = 0; y < lat; y++) for (let x = 0; x < lon; x++) {
    const a = y * (lon + 1) + x, b = a + lon + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { p, n, i: idx };
}

function disc(seg = 56) {
  const p = [0, 0, 0], n = [0, 1, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    p.push(Math.cos(a), 0, Math.sin(a)); n.push(0, 1, 0);
  }
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  return { p, n, i: idx };
}

// Irregular low-poly clearing with a deterministic wobbly edge.
function irregularDisc(seg = 36) {
  const p = [0, 0, 0], n = [0, 1, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const wob = 1 + 0.14 * Math.sin(i * 2.3 + 0.6) + 0.08 * Math.sin(i * 5.1 + 1.7);
    p.push(Math.cos(a) * wob, 0, Math.sin(a) * wob); n.push(0, 1, 0);
  }
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  return { p, n, i: idx };
}

/* ---------------- materials (order = index) ---------------- */

const materials = [
  { name: 'grass', c: [0.30, 0.55, 0.22, 1] },
  { name: 'clearing', c: [0.37, 0.43, 0.25, 1] },
  { name: 'foliage-dark', c: [0.12, 0.32, 0.15, 1] },
  { name: 'foliage-mid', c: [0.18, 0.44, 0.21, 1] },
  { name: 'foliage-light', c: [0.28, 0.57, 0.27, 1] },
  { name: 'trunk', c: [0.36, 0.22, 0.12, 1], rough: 0.9 },
  { name: 'bush', c: [0.20, 0.47, 0.24, 1] },
  { name: 'canopy', c: [0.24, 0.52, 0.26, 1] },
  { name: 'rock', c: [0.52, 0.53, 0.55, 1] },
  { name: 'cloud', c: [0.96, 0.97, 1.0, 1] },
  { name: 'flower-pink', c: [0.98, 0.45, 0.65, 1], rough: 0.7 },
  { name: 'flower-yellow', c: [1.0, 0.83, 0.25, 1], rough: 0.7 },
  { name: 'flower-purple', c: [0.66, 0.5, 0.95, 1], rough: 0.7 },
  { name: 'stem', c: [0.22, 0.5, 0.2, 1] },
  { name: 'sun', c: [1.0, 0.85, 0.3, 1], emissive: [1.0, 0.68, 0.18] },
  { name: 'hill', c: [0.45, 0.66, 0.55, 1] },
  { name: 'mushroom-cap', c: [0.82, 0.22, 0.18, 1], rough: 0.7 },
  // Soft contact-shadow bands, outer(18) -> inner(24).
  { name: 'shadow-outer', c: [0, 0, 0, 0.02] },
  { name: 'shadow-1', c: [0, 0, 0, 0.03] },
  { name: 'shadow-2', c: [0, 0, 0, 0.045] },
  { name: 'shadow-3', c: [0, 0, 0, 0.06] },
  { name: 'shadow-4', c: [0, 0, 0, 0.085] },
  { name: 'shadow-5', c: [0, 0, 0, 0.11] },
  { name: 'shadow-inner', c: [0, 0, 0, 0.16] },
];
const MAT = Object.fromEntries(materials.map((m, i) => [m.name.toUpperCase().replace(/-/g, '_'), i]));
// Friendly aliases used by placement code.
const M = {
  grass: 0, clearing: 1, coneD: 2, coneM: 3, coneL: 4, trunk: 5, bush: 6, canopy: 7,
  rock: 8, cloud: 9, flowerP: 10, flowerY: 11, flowerV: 12, stem: 13, leaf: 13,
  sun: 14, hill: 15, cap: 16,
  shadow: [17, 18, 19, 20, 21, 22, 23],
};

/* ---------------- parts (geometry + material) ---------------- */

const parts = [];
const addPart = (geo, mat) => { parts.push({ geo, mat }); return parts.length - 1; };

const coneGeo = cone(10), cylGeo = cylinder(8), sphGeo = sphere(6, 9), discGeo = disc(64), clearGeo = irregularDisc(38);

const P = {
  coneD: addPart(coneGeo, 2), coneM: addPart(coneGeo, 3), coneL: addPart(coneGeo, 4),
  trunk: addPart(cylGeo, 5),
  bush: addPart(sphGeo, 6), canopy: addPart(sphGeo, 7), rock: addPart(sphGeo, 8),
  cloud: addPart(sphGeo, 9),
  flowerP: addPart(sphGeo, 10), flowerY: addPart(sphGeo, 11), flowerV: addPart(sphGeo, 12),
  stem: addPart(cylGeo, 13), leaf: addPart(sphGeo, 13),
  sun: addPart(sphGeo, 14), hill: addPart(coneGeo, 15), cap: addPart(sphGeo, 16),
  grass: addPart(discGeo, 0), clearing: addPart(clearGeo, 1),
  shadow: M.shadow.map(mi => addPart(discGeo, mi)),
};

/* ---------------- placement ---------------- */

let seed = 20240607;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const rr = (a, b) => a + (b - a) * rnd();
const yRot = a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

const nodes = [];
function node(mesh, t = [0, 0, 0], s = [1, 1, 1], rot = null, name) {
  const n = { mesh, name, translation: t, scale: s };
  if (rot) n.rotation = rot;
  nodes.push(n);
}

// Ground + irregular mossy clearing.
node(P.grass, [0, 0, 0], [30, 1, 30], null, 'ground');
node(P.clearing, [0, 0.012, 0], [2.7, 1, 2.3], null, 'clearing');

// Soft banded contact shadow (outer -> inner, slightly raised inward).
const shadowRadii = [1.4, 1.18, 0.97, 0.77, 0.58, 0.4, 0.23];
shadowRadii.forEach((r, i) => {
  node(P.shadow[i], [0, 0.02 + i * 0.0016, 0], [r, 1, r * 0.82], null, 'shadow-band');
});

// Distant hills.
node(P.hill, [-9, 0, -21], [6.4, 3.4, 6.4], yRot(0.3), 'hill-l');
node(P.hill, [7.5, 0, -23], [7.6, 4.1, 7.6], yRot(-0.2), 'hill-r');
node(P.hill, [0, 0, -25], [8.6, 4.6, 8.6], null, 'hill-c');

// Trees well outside the orbit camera.
const TREE_COUNT = 18;
for (let k = 0; k < TREE_COUNT; k++) {
  const a = 0.62 + (Math.PI * 2 - 1.24) * (k / (TREE_COUNT - 1)) + rr(-0.1, 0.1);
  const r = rr(11.5, 17.5);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const s = rr(1.15, 2.0);
  const rot = yRot(rr(0, 6.28));
  node(P.trunk, [x, 0, z], [0.2 * s, 1.5 * s, 0.2 * s], rot, 'trunk');
  if (k % 4 === 3) {
    node(P.canopy, [x, 2.5 * s, z], [1.7 * s, 1.45 * s, 1.7 * s], rot, 'round-canopy');
    node(P.canopy, [x + 0.7 * s, 2.1 * s, z + 0.3 * s], [1.1 * s, 0.95 * s, 1.1 * s], rot, 'round-canopy-side');
  } else {
    const coneA = [P.coneD, P.coneM, P.coneL][k % 3];
    node(coneA, [x, 1.1 * s, z], [1.4 * s, 2.5 * s, 1.4 * s], rot, 'foliage-low');
    node(k % 2 ? P.coneM : P.coneL, [x, 2.55 * s, z], [1.02 * s, 2.05 * s, 1.02 * s], rot, 'foliage-mid');
    if (s > 1.45) node(P.coneL, [x, 3.9 * s, z], [0.68 * s, 1.5 * s, 0.68 * s], rot, 'foliage-top');
  }
}

// Fuller bushes: main puff + two side puffs.
for (let k = 0; k < 22; k++) {
  const a = rr(0.6, Math.PI * 2 - 0.6);
  const r = rr(8.0, 11.5);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const s = rr(0.9, 1.5);
  node(P.bush, [x, 0.75 * s, z], [1.15 * s, 0.85 * s, 1.05 * s], yRot(rr(0, 6.28)), 'bush-main');
  node(P.bush, [x + 0.85 * s, 0.55 * s, z + 0.25 * s], [0.75 * s, 0.6 * s, 0.7 * s], null, 'bush-puff');
  node(P.bush, [x - 0.8 * s, 0.5 * s, z - 0.2 * s], [0.7 * s, 0.55 * s, 0.65 * s], null, 'bush-puff');
}

// Rocks kept clear of the pet's clearing/shadow.
for (let k = 0; k < 10; k++) {
  const a = rr(0.5, Math.PI * 2 - 0.5);
  const r = rr(3.1, 6.5);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const s = rr(0.2, 0.5);
  node(P.rock, [x, s * 0.7, z], [s * 1.25, s * 0.8, s], yRot(rr(0, 6.28)), 'rock');
}

// Grass tufts around the clearing edge and beyond.
for (let k = 0; k < 40; k++) {
  const a = rr(0, Math.PI * 2);
  const r = rr(2.3, 8.5);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const s = rr(0.5, 1.05);
  node(P.coneL, [x, 0, z], [0.16 * s, 0.42 * s, 0.16 * s], yRot(rr(0, 6.28)), 'grass-tuft');
}

// Proper flowers: thin stem, two leaves, five petals around a centre.
const petalMats = [P.flowerP, P.flowerY, P.flowerV];
for (let k = 0; k < 22; k++) {
  const a = rr(0.4, Math.PI * 2 - 0.4);
  const r = rr(1.9, 4.0);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const h = rr(0.26, 0.36);
  node(P.stem, [x, 0, z], [0.018, h, 0.018], null, 'stem');
  node(P.leaf, [x + 0.05, h * 0.55, z], [0.1, 0.028, 0.05], yRot(0.6), 'leaf');
  node(P.leaf, [x - 0.05, h * 0.42, z + 0.02], [0.1, 0.028, 0.05], yRot(-0.7), 'leaf');
  const hy = h + 0.03;
  const petal = petalMats[k % 3];
  for (let p = 0; p < 5; p++) {
    const pa = (p / 5) * Math.PI * 2;
    node(petal, [x + Math.cos(pa) * 0.085, hy, z + Math.sin(pa) * 0.085],
      [0.052, 0.038, 0.052], null, 'petal');
  }
  node(P.flowerY, [x, hy, z], [0.045, 0.045, 0.045], null, 'flower-centre');
}

// Mushrooms.
for (let k = 0; k < 8; k++) {
  const a = rr(0.5, Math.PI * 2 - 0.5);
  const r = rr(2.2, 4.8);
  const x = Math.sin(a) * r, z = Math.cos(a) * r;
  const s = rr(0.7, 1.15);
  node(P.stem, [x, 0, z], [0.05 * s, 0.2 * s, 0.05 * s], null, 'mush-stem');
  node(P.cap, [x, 0.22 * s, z], [0.17 * s, 0.1 * s, 0.17 * s], null, 'mush-cap');
}

// Cloud clusters.
for (let c = 0; c < 8; c++) {
  const cx = rr(-11, 11), cy = rr(4.2, 7.6), cz = rr(-12, -20);
  const puffs = 3 + Math.floor(rnd() * 3);
  for (let j = 0; j < puffs; j++) {
    const sx = rr(0.6, 1.3), sy = rr(0.36, 0.62), sz = rr(0.55, 1.0);
    node(P.cloud, [cx + rr(-1.1, 1.1), cy + rr(-0.25, 0.3), cz + rr(-0.5, 0.5)],
      [sx, sy, sz], null, 'cloud');
  }
}

// Sun.
node(P.sun, [-7.5, 8.2, -21], [0.95, 0.95, 0.95], null, 'sun');

/* ---------------- pack ---------------- */

const bufferViews = [], accessors = [], meshes = [], chunks = [];
let binLen = 0;
function padTo(n) { const pad = (n - (binLen % n)) % n; if (pad) { chunks.push(new Uint8Array(pad)); binLen += pad; } }
function appendBytes(bytes, align = 4) { padTo(align); const off = binLen; chunks.push(bytes); binLen += bytes.byteLength; return off; }
const f32 = a => new Uint8Array(new Float32Array(a).buffer);
const u16 = a => new Uint8Array(new Uint16Array(a).buffer);

for (const part of parts) {
  const g = part.geo;
  const posOff = appendBytes(f32(g.p));
  const nrmOff = appendBytes(f32(g.n));
  const idxOff = appendBytes(u16(g.i), 2);
  const posBV = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset: posOff, byteLength: g.p.length * 4, target: 34962 });
  const nrmBV = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset: nrmOff, byteLength: g.n.length * 4, target: 34962 });
  const idxBV = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset: idxOff, byteLength: g.i.length * 2, target: 34963 });
  const xs = g.p.filter((_, k) => k % 3 === 0), ys = g.p.filter((_, k) => k % 3 === 1), zs = g.p.filter((_, k) => k % 3 === 2);
  const posAcc = accessors.length;
  accessors.push({ bufferView: posBV, componentType: 5126, count: g.p.length / 3, type: 'VEC3', min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] });
  const nrmAcc = accessors.length;
  accessors.push({ bufferView: nrmBV, componentType: 5126, count: g.n.length / 3, type: 'VEC3' });
  const idxAcc = accessors.length;
  accessors.push({ bufferView: idxBV, componentType: 5123, count: g.i.length, type: 'SCALAR' });
  meshes.push({ primitives: [{ attributes: { POSITION: posAcc, NORMAL: nrmAcc }, indices: idxAcc, material: part.mat }] });
}

// Convert compact colour descriptors into valid glTF 2.0 material objects.
const gltfMaterials = materials.map(m => {
  const mat = {
    name: m.name,
    pbrMetallicRoughness: {
      baseColorFactor: m.c,
      roughnessFactor: m.rough ?? 1,
      metallicFactor: 0,
    },
    doubleSided: true,
  };
  if (m.emissive) mat.emissiveFactor = m.emissive;
  if (m.c[3] < 1) mat.alphaMode = 'BLEND';
  return mat;
});

const gltf = {
  asset: { version: '2.0', generator: 'pet-nature-bg' },
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes, meshes, materials: gltfMaterials, accessors, bufferViews,
  buffers: [{ byteLength: binLen }],
};

const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
const jsonChunk = new Uint8Array(jsonBytes.length + jsonPad);
jsonChunk.set(jsonBytes); jsonChunk.fill(0x20, jsonBytes.length);

const bin = new Uint8Array(binLen);
let o = 0;
for (const c of chunks) { bin.set(c, o); o += c.byteLength; }

const total = 12 + 8 + jsonChunk.length + 8 + bin.length;
const glb = new ArrayBuffer(total);
const dv = new DataView(glb), u8 = new Uint8Array(glb);
dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
dv.setUint32(12, jsonChunk.length, true); dv.setUint32(16, 0x4E4F534A, true);
u8.set(jsonChunk, 20);
dv.setUint32(20 + jsonChunk.length, bin.length, true);
dv.setUint32(24 + jsonChunk.length, 0x004E4942, true);
u8.set(bin, 28 + jsonChunk.length);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, Buffer.from(glb));
console.log(`wrote ${outPath}`);
console.log(`meshes=${meshes.length} nodes=${nodes.length} materials=${materials.length} bytes=${total}`);
