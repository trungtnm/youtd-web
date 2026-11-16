// Values a tower's abilities have right now: the data describes base numbers plus
// per-level growth; these are worked out for this tower's level, growth and
// bonuses. describeAbility/describeEffect print them right after the text they refine.

import { effectBase } from '../../src/sim/abilities.js';
import { describeStatMod } from '../../src/shared/mod-text.js';

const SPELL_KINDS = new Set(['spellDamage', 'chainSpell', 'zone']);
const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`);
const pct = (v) => `${+(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0)}%`;
// The signed number of a stat mod without its name ("+134%", "+0.4").
const modValue = (stat, v) => describeStatMod(stat, v).split(' ')[0];

// Returns now(x) for describeAbility: x is an ability or an effect of this tower.
// Damage is per hit, before the target's armor and bonuses.
export function nowValues(t) {
  const s = t.stats;
  return (x) => {
    const v = {};
    if (x.type === 'proc' && x.chancePerLevel) v.chance = pct(Math.min(1, (x.chance ?? 1) + x.chancePerLevel * t.level));
    if (x.type === 'aura' && x.valuePerLevel) v.value = modValue(x.stat, x.value + x.valuePerLevel * t.level);
    const spell = SPELL_KINDS.has(x.kind) || (x.kind === 'bolts' && !x.attack);
    if ((x.flat || (x.flat == null && x.mult)) && (spell || x.kind === 'attackDamage' || x.kind === 'bolts')) {
      v.dmg = `${fmt(effectBase(t, x) * (spell ? 1 + s.spell : 1))}${x.scaleBy ? ' before scaling' : ''}`;
    }
    if (x.dot?.dps) v.dot = fmt((x.dot.dps + (x.dot.dpsPerLevel || 0) * t.level) * (1 + s.spell));
    if (x.kind === 'growSelf') v.grown = modValue(x.stat, t.growth?.[x.stat] || 0);
    return v;
  };
}
