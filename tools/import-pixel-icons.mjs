// Builds the pixel-art tower and item icon atlas from the curated sprites in
// src/data/pixel-icon-map.js. The sprites come from the Pixel Art Atlas dataset
// (https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m, CC0 1.0).
//
//   curl -LO https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m/resolve/main/pixel-art-16x16-1.4m.zip
//   unzip pixel-art-16x16-1.4m.zip -d /tmp/pixel-atlas
//   PIXEL_ATLAS_DIR=/tmp/pixel-atlas npm run import:pixel-icons
//
// Writes public/icons/pixel/atlas.png, src/data/pixel-icons.js (tower and item
// cells), src/pixel-icons.css (one .pxi-<key> class per interface icon) and
// docs/pixel-icon-credits.md. Every sprite is refined the same way: centred in
// its cell, given a dark outline where its own edge is light (so it reads on
// the dark HUD), and upscaled with nearest neighbour so the browser only ever
// scales it down, which keeps pixels even at any UI scale.

import { openSync, readSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { PIXEL_TOWER_MAP, PIXEL_ITEM_MAP, PIXEL_UI_MAP } from '../src/data/pixel-icon-map.js';
import { YT_TOWERS, YT_ITEMS } from '../src/data/youtd/generated.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.env.PIXEL_ATLAS_DIR;
const SPRITE = 16; // native sprite size
const CELL = 20; // sprite + outline + a transparent gutter so filtering never bleeds between cells
const SCALE = 4; // nearest-neighbour upscale baked into the atlas
const COLS = 24;
const OUTLINE = [13, 10, 8];
const DATASET = 'https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m';

if (!SRC || !existsSync(join(SRC, 'tokens.npy'))) {
  console.error('Set PIXEL_ATLAS_DIR to the extracted pixel-art-16x16-1.4m.zip (tokens.npy, palette.npy, captions.json)');
  process.exit(1);
}

// Minimal .npy reader: a magic string, a little-endian header length, a Python
// dict header, then raw row-major data.
function npyHeader(fd) {
  const head = Buffer.alloc(12);
  readSync(fd, head, 0, 12, 0);
  const major = head[6];
  const len = major === 1 ? head.readUInt16LE(8) : head.readUInt32LE(8);
  const start = major === 1 ? 10 : 12;
  const dict = Buffer.alloc(len);
  readSync(fd, dict, 0, len, start);
  return { offset: start + len, dict: dict.toString('latin1') };
}

// Every family (keyed by its first tier's name) and every item needs a sprite.
const heads = new Map();
for (const row of YT_TOWERS) if (!heads.has(row.family) || row.tier < heads.get(row.family).tier) heads.set(row.family, row);
const missing = [
  ...[...heads.values()].filter((r) => PIXEL_TOWER_MAP[r.name] == null).map((r) => `tower family "${r.name}"`),
  ...YT_ITEMS.filter((r) => PIXEL_ITEM_MAP[r.name] == null).map((r) => `item "${r.name}"`),
];
if (missing.length) {
  for (const m of missing) console.error(`missing pixel icon for ${m}`);
  process.exit(1);
}

const tokFd = openSync(join(SRC, 'tokens.npy'), 'r');
const tokHead = npyHeader(tokFd);
if (!tokHead.dict.includes("'<u2'")) throw new Error(`unexpected tokens.npy dtype: ${tokHead.dict}`);
const palFd = openSync(join(SRC, 'palette.npy'), 'r');
const palHead = npyHeader(palFd);
const palette = readFileSync(join(SRC, 'palette.npy')).subarray(palHead.offset);
const captions = JSON.parse(readFileSync(join(SRC, 'captions.json'), 'utf8'));

// Returns a 16x16 RGBA sprite for a dataset row (palette index 0 is transparent).
function sprite(row) {
  const buf = Buffer.alloc(SPRITE * SPRITE * 2);
  readSync(tokFd, buf, 0, buf.length, tokHead.offset + row * buf.length);
  const px = new Uint8Array(SPRITE * SPRITE * 4);
  for (let i = 0; i < SPRITE * SPRITE; i++) {
    const t = buf.readUInt16LE(i * 2);
    if (!t) continue;
    px.set([palette[t * 3], palette[t * 3 + 1], palette[t * 3 + 2], 255], i * 4);
  }
  return px;
}

// Centres the sprite's opaque bounds in a CELL x CELL tile and outlines it.
function refine(src) {
  let x0 = SPRITE, y0 = SPRITE, x1 = -1, y1 = -1;
  for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
    if (src[(y * SPRITE + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  const tile = new Uint8Array(CELL * CELL * 4);
  const ox = Math.floor((CELL - (x1 - x0 + 1)) / 2) - x0;
  const oy = Math.floor((CELL - (y1 - y0 + 1)) / 2) - y0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const s = (y * SPRITE + x) * 4;
    if (src[s + 3]) tile.set(src.subarray(s, s + 4), ((y + oy) * CELL + x + ox) * 4);
  }
  // Outline transparent pixels touching a light edge pixel. Edges that are
  // already dark keep their own outline instead of getting a doubled one.
  const at = (x, y) => (x < 0 || y < 0 || x >= CELL || y >= CELL ? -1 : (y * CELL + x) * 4);
  const light = (i) => i >= 0 && tile[i + 3] && tile[i] * 0.3 + tile[i + 1] * 0.59 + tile[i + 2] * 0.11 > 56;
  const add = [];
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    if (tile[at(x, y) + 3]) continue;
    if (light(at(x - 1, y)) || light(at(x + 1, y)) || light(at(x, y - 1)) || light(at(x, y + 1))) add.push(at(x, y));
  }
  for (const i of add) tile.set([...OUTLINE, 255], i);
  return tile;
}

// PNG encoder for an RGBA image. Rows repeated by the upscale use the Up filter
// and compress to almost nothing.
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = rgba.subarray(y * stride, (y + 1) * stride);
    const same = y > 0 && Buffer.compare(row, rgba.subarray((y - 1) * stride, y * stride)) === 0;
    raw[y * (stride + 1)] = same ? 2 : 0;
    if (!same) Buffer.from(row).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Identical sprites share one cell.
const rows = [...new Set([...Object.values(PIXEL_TOWER_MAP), ...Object.values(PIXEL_ITEM_MAP), ...Object.values(PIXEL_UI_MAP)])].sort((a, b) => a - b);
const cellOf = new Map(rows.map((r, i) => [r, i]));
const ROWS = Math.ceil(rows.length / COLS);
const W = COLS * CELL * SCALE, H = ROWS * CELL * SCALE;
const atlas = new Uint8Array(W * H * 4);
for (const [i, row] of rows.entries()) {
  const tile = refine(sprite(row));
  const cx = (i % COLS) * CELL * SCALE, cy = Math.floor(i / COLS) * CELL * SCALE;
  for (let y = 0; y < CELL * SCALE; y++) for (let x = 0; x < CELL * SCALE; x++) {
    const s = (Math.floor(y / SCALE) * CELL + Math.floor(x / SCALE)) * 4;
    atlas.set(tile.subarray(s, s + 4), ((cy + y) * W + cx + x) * 4);
  }
}
mkdirSync(join(ROOT, 'public/icons/pixel'), { recursive: true });
writeFileSync(join(ROOT, 'public/icons/pixel/atlas.png'), png(W, H, atlas));

const cells = (map) => Object.keys(map).sort().map((n) => `  ${JSON.stringify(n)}: ${cellOf.get(map[n])},`).join('\n');
writeFileSync(join(ROOT, 'src/data/pixel-icons.js'), `// Generated by tools/import-pixel-icons.mjs from src/data/pixel-icon-map.js; do not edit.
// Cell of each tower family (first tier name) and item in public/icons/pixel/atlas.png.

export const PIXEL_ATLAS = { url: '/icons/pixel/atlas.png', cols: ${COLS}, rows: ${ROWS} };

export const PIXEL_TOWER_CELLS = {
${cells(PIXEL_TOWER_MAP)}
};

export const PIXEL_ITEM_CELLS = {
${cells(PIXEL_ITEM_MAP)}
};

// Interface icon keys that have a .pxi-<key> class in src/pixel-icons.css.
export const PIXEL_UI_KEYS = new Set(${JSON.stringify(Object.keys(PIXEL_UI_MAP).sort())});
`);

// Interface icons become CSS classes so static HTML can use them too.
const pos = (cell) => `${(((cell % COLS) / (COLS - 1)) * 100).toFixed(3)}% ${((Math.floor(cell / COLS) / Math.max(1, ROWS - 1)) * 100).toFixed(3)}%`;
writeFileSync(join(ROOT, 'src/pixel-icons.css'), `/* Generated by tools/import-pixel-icons.mjs from PIXEL_UI_MAP in src/data/pixel-icon-map.js; do not edit. */
.pxi { --pxs: ${COLS * 100}% ${ROWS * 100}%; }
${Object.keys(PIXEL_UI_MAP).sort().map((k) => `.pxi-${k} { --px: ${pos(cellOf.get(PIXEL_UI_MAP[k]))}; }`).join('\n')}
`);

const used = [
  ...Object.entries(PIXEL_TOWER_MAP).map(([n, r]) => [`${n} (tower)`, r]),
  ...Object.entries(PIXEL_ITEM_MAP),
  ...Object.entries(PIXEL_UI_MAP).map(([k, r]) => [`${k} (interface)`, r]),
].sort((a, b) => a[0].localeCompare(b[0]));
const credit = used.map(([n, r]) => `| ${n} | ${r} | ${captions[r]} |`);
writeFileSync(join(ROOT, 'docs/pixel-icon-credits.md'), `# Pixel Icon Credits

The pixel-art tower and item icons in \`public/icons/pixel/atlas.png\` come from
the [Pixel Art Atlas](${DATASET}) dataset by Angais, released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The sprites are
AI-generated with Krea 2 Turbo and a pixel-art LoRA; see the dataset card for
provenance and the Krea 2 Community License notes. No attribution is required;
it is given here and in the in-game Credits anyway.

Modifications: each 16x16 sprite is centred in its cell, outlined in dark
brown where its edge is light, and upscaled 4x with nearest neighbour.

The sprite chosen for each tower family and item is curated in
\`src/data/pixel-icon-map.js\` (dataset row index). This file, the atlas and
\`src/data/pixel-icons.js\` and \`src/pixel-icons.css\` are generated by
\`npm run import:pixel-icons\` (see \`tools/import-pixel-icons.mjs\`); do not edit
them by hand. Besides towers and items, the atlas covers interface icons:
elements, resources, perks, boss rewards, active abilities, achievements and
creep sizes. Players can switch back to the game-icons.net glyphs
(\`docs/icon-credits.md\`) and the original symbols in Settings.

${rows.length} sprites for ${used.length} tower families, items and interface icons.

| Used by | Dataset row | Caption |
|---|---|---|
${credit.join('\n')}
`);
console.log(`wrote ${rows.length} sprites (${W}x${H}) to public/icons/pixel/atlas.png, src/data/pixel-icons.js, src/pixel-icons.css and docs/pixel-icon-credits.md`);
