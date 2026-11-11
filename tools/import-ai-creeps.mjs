// Copies the reviewed AI creep models (concept image by an OpenAI image model, 3D by
// TRELLIS, one model per race and size category) into public/models/ai/creeps/ with
// a triangle budget per category, and regenerates src/world/ai-creep-models.js and
// docs/ai-creep-credits.md.
//
//   npm run import:ai-creeps
//   AI_CREEPS_MANIFEST=... AI_CREEPS_DIR=... npm run import:ai-creeps
//
// The manifest (default plans/261111-0719-creep-model-pipeline/manifest.json) lists
// one item per slot: id, race, slot (mass, normal, champion, air, boss), gait (biped,
// quad, flap, buzz, hover), raid ('melee' or { bolt, shot }), image and model status,
// and optionally yaw (degrees that turn the model to face +Z; default CREEP_YAW).
// Items with an approved image and a done model are imported from
// <AI_CREEPS_DIR>/<id>.glb (default public/models/trial/ai-creeps).

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { RACE_IDS } from '../src/data/constants.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = resolve(ROOT, process.env.AI_CREEPS_MANIFEST || 'plans/261111-0719-creep-model-pipeline/manifest.json');
const SRC = resolve(ROOT, process.env.AI_CREEPS_DIR || 'public/models/trial/ai-creeps');
const OUT = join(ROOT, 'public/models/ai/creeps');

const CATEGORIES = ['mass', 'normal', 'champion', 'air', 'boss'];
const GAITS = ['biped', 'quad', 'flap', 'buzz', 'hover'];
// Triangles per model: a creep is a few dozen pixels tall at the game camera and
// waves draw dozens at once (plus the shadow pass), so models are thinned hard;
// mass waves draw the most copies, bosses are few and big on screen.
const BUDGET = { mass: 2500, normal: 4000, champion: 5000, air: 4000, boss: 8000 };
// TRELLIS turns a front-facing concept into a model that already faces +Z.
const CREEP_YAW = 0;

// Triangle count of a GLB, read from its JSON chunk (index accessors; meshopt
// compression keeps the counts).
function triangles(file) {
  const buf = readFileSync(file);
  const len = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  let n = 0;
  for (const mesh of gltf.meshes || []) {
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      n += (p.indices != null ? gltf.accessors[p.indices].count : gltf.accessors[p.attributes.POSITION].count) / 3;
    }
  }
  return n;
}

const items = JSON.parse(readFileSync(MANIFEST, 'utf8')).items
  .filter((i) => i.kind === 'creep' && i.image === 'approved' && i.model === 'done');

const problems = [];
const seen = new Set();
for (const i of items) {
  const slot = `${i.race}-${i.slot}`;
  if (!RACE_IDS.includes(i.race)) problems.push(`${i.id}: unknown race "${i.race}"`);
  if (!CATEGORIES.includes(i.slot)) problems.push(`${i.id}: unknown category "${i.slot}"`);
  if (!GAITS.includes(i.gait)) problems.push(`${i.id}: unknown gait "${i.gait}"`);
  if ((i.slot === 'air') !== ['flap', 'buzz', 'hover'].includes(i.gait)) problems.push(`${i.id}: gait "${i.gait}" does not fit category "${i.slot}"`);
  if (i.raid !== 'melee' && !(i.raid && Number.isFinite(i.raid.bolt) && ['gun', 'magic'].includes(i.raid.shot))) problems.push(`${i.id}: raid must be 'melee' or { bolt, shot: gun|magic }`);
  if (!existsSync(join(SRC, i.id + '.glb'))) problems.push(`${i.id}: missing ${join(SRC, i.id + '.glb')}`);
  if (seen.has(slot)) problems.push(`two models for ${slot}`);
  seen.add(slot);
}
// Mass and champion fall back to the race's normal model in game; the others are needed.
for (const race of RACE_IDS) {
  for (const cat of ['normal', 'air', 'boss']) if (!seen.has(`${race}-${cat}`)) problems.push(`slot ${race}-${cat} has no approved, done model`);
}
if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`\n${MANIFEST}: ${problems.length} problem(s); nothing imported`);
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const models = {}, attack = {}, rows = [];
for (const i of items) {
  const from = join(SRC, i.id + '.glb'), to = join(OUT, i.id + '.glb');
  const tris = triangles(from);
  const ratio = Math.min(1, BUDGET[i.slot] / tris);
  if (ratio < 1) {
    execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'optimize', from, to, '--compress', 'meshopt',
      '--texture-compress', 'webp', '--texture-size', '512', '--simplify-ratio', ratio.toFixed(3), '--simplify-error', '0.05'], { stdio: ['ignore', 'ignore', 'inherit'] });
  } else copyFileSync(from, to);
  const after = triangles(to);
  const entry = { id: `ai/creeps/${i.id}`, gait: i.gait, yaw: +(((i.yaw ?? CREEP_YAW) * Math.PI) / 180).toFixed(4) };
  // Bats beat their wings faster than dragons.
  if (i.gait === 'flap') entry.beat = /\bbat\b/i.test(i.subject || '') ? 11 : 9;
  (models[i.race] ||= {})[i.slot] = entry;
  (attack[i.race] ||= {})[i.slot] = i.raid;
  rows.push({ i, tris, after, kb: Math.round(statSync(to).size / 1024) });
  console.log(`${i.id}: ${tris} -> ${after} triangles, ${Math.round(statSync(to).size / 1024)} KB`);
}
// Stable order: races as the game lists them, categories small to large.
const ordered = (map) => Object.fromEntries(RACE_IDS.filter((r) => map[r])
  .map((r) => [r, Object.fromEntries(CATEGORIES.filter((c) => c in map[r]).map((c) => [c, map[r][c]]))]));

const json = (v) => JSON.stringify(v, null, 2);
writeFileSync(join(ROOT, 'src/world/ai-creep-models.js'), `// Generated by tools/import-ai-creeps.mjs. Do not edit by hand.
// The AI creep model set (public/models/ai/creeps/), used for every creep.
// These models have no skeleton or clips; they move as rigid bodies (see poseRigid
// in glb-models.js). A missing mass or champion model falls back to
// the race's normal model.

// Race -> category (mass, normal, champion, air, boss) -> { id: model path under
// public/models/ without ".glb", gait: biped|quad|flap|buzz|hover, yaw: turn in
// radians that makes the model face +Z, beat: wingbeat rate for flap }.
export const AI_CREEP_MODELS = ${json(ordered(models))};

// Race -> category -> how the creep attacks the crystal, as CREEP_ATTACK_STYLE.
export const AI_CREEP_ATTACK_STYLE = ${json(ordered(attack))};
`);

writeFileSync(join(ROOT, 'docs/ai-creep-credits.md'), `# AI Creep Model Credits

The AI creep model set lives in \`public/models/ai/creeps/\` and is shown, with the AI
tower set ([ai-model-credits.md](ai-model-credits.md)), for every creep in the game. This file, \`src/world/ai-creep-models.js\` and the folder are
generated by \`npm run import:ai-creeps\` (see \`tools/import-ai-creeps.mjs\`).

All ${items.length} models were made for this project; no third-party art is included:

- Concept images: generated for this project with an OpenAI image model
  (\`gpt-image-2\`), from prompts written per race and size category.
- 3D: [TRELLIS](https://github.com/microsoft/TRELLIS) (MIT licence, Microsoft) image-to-3D,
  run locally, then compressed with glTF-Transform (meshopt, WebP textures at most
  512 px); mass, normal and champion models are simplified to a triangle budget.
- Motion: the models have no skeleton; the game moves them as rigid bodies.

Challenge bosses use their race's boss model (gilded), challenge swarms and splitter
children the mass model.

| Model | Race | Category | Gait | Triangles |
|---|---|---|---|---|
${rows.map(({ i, after }) => `| ${i.id} | ${i.race} | ${i.slot} | ${i.gait} | ${after} |`).join('\n')}
`);

const fallbacks = RACE_IDS.flatMap((r) => ['mass', 'champion'].filter((c) => !models[r]?.[c]).map((c) => `${r}-${c}`));
console.log(`${items.length} creep models copied to public/models/ai/creeps/`);
if (fallbacks.length) console.log(`${fallbacks.length} slots use their race's normal model: ${fallbacks.join(', ')}`);
