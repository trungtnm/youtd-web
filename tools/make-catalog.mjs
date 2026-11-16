// Writes src/catalog/generated.js: what the client shows about towers, items,
// creeps and the run setup, taken from src/data/. Only display values and ready
// text go in; effect definitions, drop and wave tables and formulas stay on the
// server. CATALOG_ID (a hash of the file) tells the server which catalog a page
// was built with. Runs before dev and build (npm pre-scripts); `--check` fails
// when the file is stale.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ELEMENTS, RARITIES, ATTACK_TYPES, ARMOR_TYPES, DAMAGE_MATRIX, RACES, SIZES, DIFFICULTIES, LENGTHS, MODES, MODIFIERS,
  ECON, TOWER_MAX_LEVEL, ENDLESS_GOAL, xpForLevel,
} from '../src/data/constants.js';
import { TOWERS, TOWER_LIST, FAMILIES, describeAbility, describeTowerMods } from '../src/data/towers.js';
import { ITEMS, describeItem } from '../src/data/items.js';
import { PERKS, PERK_LEVELS } from '../src/data/tower-perks.js';
import { SPOILS } from '../src/data/boss-spoils.js';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, UNLOCKS } from '../src/data/achievements.js';
import { SPECIALS } from '../src/sim/waves.js';
import { AUTO_TRANSMUTE_RARITIES } from '../src/sim/game.js';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'src/catalog/generated.js');

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const mapObj = (o, fn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v, k)]));

// Whether an effect deals spell damage; the panel shows spell stats for such towers.
const casts = (e) => !!e && (e.kind === 'multi' ? !!e.effects?.some(casts)
  : (['spellDamage', 'chainSpell', 'zone'].includes(e.kind) || (e.kind === 'bolts' && !e.attack) || !!e.dot) && !!(e.flat || e.mult || e.dot));

function towerEntry(d) {
  const reveal = d.abilities.find((a) => a.type === 'reveal');
  // The ring drawn around a selected tower besides its range: reveal, aura or nova radius.
  const ringAb = d.abilities.find((a) => a.type === 'reveal' || a.type === 'aura' || a.type === 'creepAura' || a.type === 'nova');
  const auras = d.abilities.filter((a) => a.type === 'aura');
  return {
    ...pick(d, ['id', 'family', 'tier', 'tierCount', 'name', 'author', 'element', 'rarity', 'attack', 'cost', 'totalCost',
      'reqLevel', 'tomeCost', 'food', 'slots', 'damage', 'cd', 'range', 'pending', 'targets', 'projectile', 'arc', 'shot', 'model', 'pixel']),
    range: +d.range.toFixed(3),
    modLines: describeTowerMods(d),
    abilLines: d.abilities.map((a) => describeAbility(a)),
    actives: (d.actives || []).map((a) => ({ ...pick(a, ['id', 'name', 'icon', 'mana', 'cd', 'desc']), fx: a.effect?.fx })),
    reveal: reveal ? +reveal.radius.toFixed(3) : null,
    ring: ringAb && ringAb.radius != null ? { radius: +(+ringAb.radius).toFixed(3), kind: ringAb.type === 'reveal' ? 'reveal' : 'aura' } : null,
    selfStats: auras.filter((a) => a.selfOnly).map((a) => a.stat),
    castsAura: auras.some((a) => !a.selfOnly && a.radius > 0),
    spell: d.abilities.some((a) => casts(a.effect)) || (d.actives || []).some((a) => casts(a.effect)),
  };
}

const itemEntry = (d) => ({ ...pick(d, ['id', 'name', 'rarity', 'kind', 'author', 'pixel']), lines: describeItem(d) });

// Spoil texts become templates; the client fills in the offered value.
const MARK = '\u0001';
const spoilEntry = (s) => ({ name: s.name, icon: s.icon, desc: s.desc(MARK).split(MARK).join('{v}') });

const achievementEntry = (a) => ({
  ...pick(a, ['id', 'cat', 'icon', 'name', 'desc', 'target', 'reward']),
  ...(a.counter ? { counter: true } : a.collect ? { collect: true } : {}),
});

const catalog = {
  ELEMENTS, RARITIES, ATTACK_TYPES, ARMOR_TYPES,
  // Shown in the armor tooltip and the scoreboard, so it is part of the interface.
  DAMAGE_MATRIX,
  RACES,
  SIZES: mapObj(SIZES, (s) => pick(s, ['id', 'name', 'hp', 'leak', 'scale'])),
  DIFFICULTIES: mapObj(DIFFICULTIES, (d) => pick(d, ['id', 'name', 'desc'])),
  // Endless has no last wave; JSON has no Infinity, so it is written as null.
  LENGTHS: mapObj(LENGTHS, (l) => ({ ...l, waves: Number.isFinite(l.waves) ? l.waves : null })),
  MODES, MODIFIERS, ENDLESS_GOAL,
  ECON: pick(ECON, ['waveGap', 'clearGap', 'rollCount', 'rerollCost', 'maxElementLevel', 'stashSize', 'trainXpPct', 'sellRefund', 'itemSlotEvery']),
  TOWER_MAX_LEVEL,
  XP: Array.from({ length: TOWER_MAX_LEVEL }, (_, l) => xpForLevel(l)),
  FAMILIES: mapObj(FAMILIES, (f) => pick(f, ['id', 'element', 'rarity', 'tiers', 'names'])),
  TOWERS: mapObj(TOWERS, towerEntry),
  TOWER_ORDER: TOWER_LIST.map((t) => t.id),
  ITEMS: mapObj(ITEMS, itemEntry),
  PERKS: mapObj(PERKS, (p) => pick(p, ['name', 'icon', 'desc'])),
  PERK_LEVELS,
  SPOILS: mapObj(SPOILS, spoilEntry),
  SPECIALS: mapObj(SPECIALS, (s) => pick(s, ['id', 'name', 'css', 'desc'])),
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENTS: ACHIEVEMENTS.map(achievementEntry),
  UNLOCKS,
  AUTO_TRANSMUTE_RARITIES,
};

const body = `export const CATALOG = ${JSON.stringify(catalog)};\n`;
const id = createHash('sha256').update(body).digest('hex').slice(0, 12);
const text = `// Generated by tools/make-catalog.mjs from src/data; do not edit.\nexport const CATALOG_ID = '${id}';\n${body}`;

if (process.argv.includes('--check')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== text) { console.error('src/catalog/generated.js is stale: run npm run make:catalog'); process.exit(1); }
} else if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== text) {
  writeFileSync(OUT, text);
  console.log(`catalog ${id} (${(text.length / 1024).toFixed(0)} KB)`);
}
