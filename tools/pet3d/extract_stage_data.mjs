/**
 * Extracts the Virtual Pet GLB's node rest transforms into a JSON asset
 * the native (Filament) stage can read. Run: node tools/pet3d/extract_stage_data.mjs
 *
 * Output: app/src/main/assets/pet_stage_nodes.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');
const glbPath = resolve(repo, 'app/src/main/assets/models/virtual_pet.glb');

const b = readFileSync(glbPath);
const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
const jsonLen = dv.getInt32(12, true);
const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));

const nodes = {};
for (const n of json.nodes) {
  if (!n.name) continue;
  nodes[n.name] = {
    position: n.translation ? n.translation.slice() : [0, 0, 0],
    rotationZ: 0,
    scale: n.scale ? n.scale.slice() : [1, 1, 1],
  };
}

const outPath = resolve(repo, 'app/src/main/assets/pet_stage_nodes.json');
writeFileSync(outPath, JSON.stringify({ nodes }, null, 1));
console.log('wrote ' + outPath + ' with ' + Object.keys(nodes).length + ' nodes');
