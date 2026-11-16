// Text for stat modifiers (items, potions, buffs, perks). Pure formatting, shared by
// the data tables and the client, which prints the modifier values the server sends.

const LABELS = {
  attackSpeed: 'attack speed', damage: 'damage', dpsAdd: 'DPS', crit: 'crit chance', critMult: 'crit damage',
  multicrit: 'multicrit', spellCrit: 'spell crit chance', spellCritMult: 'spell crit damage', spell: 'spell damage',
  manaFlat: 'mana', manaPct: 'max mana', manaRegenFlat: 'mana per second', manaRegen: 'mana regeneration',
  bounty: 'bounty', xp: 'experience', itemFind: 'item chance', itemQuality: 'item quality', trigger: 'trigger chances',
  buffDur: 'buff duration', debuffDur: 'debuff duration',
  vsUndead: 'damage to undead', vsBrute: 'damage to brutes', vsHumanoid: 'damage to humanoids', vsFeral: 'damage to feral',
  vsArcane: 'damage to arcane creeps', vsMass: 'damage to mass', vsNormal: 'damage to normal', vsAir: 'damage to air',
  vsChampion: 'damage to champions', vsBoss: 'damage to bosses',
};
const FLAT = new Set(['multicrit', 'manaFlat', 'manaRegenFlat', 'dpsAdd']);

export const modLabel = (ch) => LABELS[ch] || ch;
export const isFlatMod = (ch) => FLAT.has(ch);

const fmt = (ch, v) => (FLAT.has(ch) ? `${v >= 0 ? '+' : ''}${+v.toFixed(2)}` : `${v >= 0 ? '+' : ''}${+(v * 100).toFixed(2)}%`);

// Lines for [[channel, base, perLevel]] modifiers.
export function describeLevelMods(mapped) {
  // Upstream tables contain placeholder modifiers of 0 with no growth; skip them.
  return mapped.filter(([, base, add]) => base || add).map(([ch, base, add]) => {
    const per = add ? ` (${fmt(ch, add)} per level)` : '';
    return `${fmt(ch, base)} ${LABELS[ch] || ch}${per}`;
  });
}

// Readable lines for a flat mods object (used by potions on towers and tower buffs).
export function describeMods(mods) {
  return Object.entries(mods).map(([k, v]) => {
    const sign = v >= 0 ? '+' : '';
    // debuffDur on a tower is the duration of debuffs it receives.
    const label = k === 'debuffDur' ? 'duration of debuffs received' : modLabel(k);
    return isFlatMod(k) ? `${sign}${+v.toFixed(2)} ${label}` : `${sign}${+(v * 100).toFixed(1)}% ${label}`;
  });
}

export const STAT_NAMES = { attackSpeed: 'attack speed', damage: 'damage', crit: 'crit chance', xp: 'experience', bounty: 'bounty', spell: 'spell damage', spellCrit: 'spell crit', multishot: 'targets' };
const statName = (k) => STAT_NAMES[k] || modLabel(k);
export const pctText = (v) => `${+(v * 100).toFixed(Math.abs(v) < 0.01 ? 2 : Math.abs(v) < 0.1 ? 1 : 0)}%`;
// Flat channels (multicrit, extra targets, mana...) print as numbers, the rest as percentages.
const sign = (v) => (v >= 0 ? '+' : '-');
export const describeStatMod = (k, v) => k === 'critMult' ? `${sign(v)}x${+Math.abs(v).toFixed(Math.abs(v) < 0.1 ? 3 : 2)} crit damage`
  : k === 'multishot' || isFlatMod(k) ? `${sign(v)}${+Math.abs(v).toFixed(2)} ${statName(k)}`
  : `${v >= 0 ? '+' : ''}${pctText(v)} ${statName(k)}`;
