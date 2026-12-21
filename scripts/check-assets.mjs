// CI smoke check: every asset the app loads must exist in public/assets.
import { existsSync, readFileSync } from 'node:fs';
import { ASSETS, ASSET_DIR, HIRES } from '../src/assets/loader.js';

const missing = [];
const check = (rel) => { if (!existsSync(new URL(`../public/${rel}`, import.meta.url))) missing.push(rel); };

Object.values(ASSETS).forEach((f) => check(ASSET_DIR + f));
Object.values(HIRES).forEach((f) => check(ASSET_DIR + f));

// Media referenced by path in source files
for (const file of ['../src/app.js', '../src/audio/engine.js', '../src/audio/foley.js', '../src/render/christmas.js', '../src/render/december.js', '../src/render/sign-video.js']) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8');
  for (const m of src.matchAll(/'(assets\/[^']+\.(?:mp4|mp3|wav|webp|png))'/g)) check(m[1]);
}

if (missing.length) {
  console.error('Missing assets:\n  ' + missing.join('\n  '));
  process.exit(1);
}
console.log(`All ${Object.keys(ASSETS).length} images and referenced media found.`);
