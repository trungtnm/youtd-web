// What the client knows about the game: names, colours, costs, shown stats and
// description text, generated from src/data by tools/make-catalog.mjs. View code
// imports from here, never from src/sim or src/data (the build fails if it does).

import { CATALOG, CATALOG_ID } from './generated.js';

export { CATALOG_ID };
export const {
  ELEMENTS, RARITIES, ATTACK_TYPES, ARMOR_TYPES, DAMAGE_MATRIX, RACES, SIZES, DIFFICULTIES, MODES, MODIFIERS,
  ENDLESS_GOAL, ECON, TOWER_MAX_LEVEL, FAMILIES, TOWERS, ITEMS, PERKS, PERK_LEVELS, SPECIALS,
  ACHIEVEMENT_CATEGORIES, ACHIEVEMENTS, UNLOCKS, AUTO_TRANSMUTE_RARITIES,
} = CATALOG;

export const ELEMENT_IDS = Object.keys(ELEMENTS);
export const RARITY_IDS = Object.keys(RARITIES);
export const RACE_IDS = Object.keys(RACES);
// Endless runs have no last wave.
export const LENGTHS = Object.fromEntries(Object.entries(CATALOG.LENGTHS).map(([k, l]) => [k, { ...l, waves: l.waves ?? Infinity }]));

// Experience needed to go from level n to n+1.
export const xpForLevel = (lvl) => CATALOG.XP[lvl] ?? CATALOG.XP[CATALOG.XP.length - 1];

// Shop order: by rarity, then cost, then tier.
export const TOWER_LIST = CATALOG.TOWER_ORDER.map((id) => TOWERS[id]);
export const nextTier = (towerId) => {
  const t = TOWERS[towerId];
  const f = FAMILIES[t.family];
  return t.tier + 1 < f.tiers.length ? TOWERS[f.tiers[t.tier + 1]] : null;
};
export const revealsInvisible = (def) => def.reveal != null;
export const REVEAL_FAMILIES = Object.keys(FAMILIES).filter((fid) => revealsInvisible(TOWERS[FAMILIES[fid].tiers[0]]));

// Boss reward text for an offered value.
export const spoilText = (type, value) => SPOILS[type].desc.split('{v}').join(String(value));
export const SPOILS = CATALOG.SPOILS;

export const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
