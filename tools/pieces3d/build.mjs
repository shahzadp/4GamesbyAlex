/**
 * Bundles the coach's 3D pieces runtime into the app's assets.
 *
 *   node tools/pieces3d/build.mjs
 *
 * Output:
 *   app/src/main/assets/pieces3d/pieces3d.js
 *
 * three.js is resolved from tools/pet3d/node_modules, the copy the pet's
 * bundle already uses, so there is only one vendored version in the project.
 */

import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');

const outfile = resolve(repo, 'app/src/main/assets/pieces3d/pieces3d.js');

await build({
  entryPoints: [resolve(here, 'src/entry.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2018'],
  legalComments: 'none',
  outfile,
  logLevel: 'info',
  nodePaths: [resolve(here, '..', 'pet3d', 'node_modules')],
  banner: {
    js: '/* Coach 3D pieces - built from tools/pieces3d (three.js vendored). */'
  }
});

console.log('wrote', outfile);
