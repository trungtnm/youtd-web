// Turns a running Game into stream messages (src/net/schema.js): one `init` with
// the whole visible state, then a `slice` per step of the server clock with what
// changed and the events of those ticks. Every message is built from explicit field
// lists, never by serialising simulation objects, so seeds, the random state, waves
// past the preview, drop tables and hidden creep fields never leave the server.

import {
  TOP_FIELDS, TOP_FAST, TOWER_FIELDS, TOWER_FAST, EVENTS, EVENT_CODE, COSMETIC_BUDGET, FAST_EVERY,
  CREEP_DRIFT, CREEP_SPEED_SHARE, CREEP_RESYNC_TICKS, TICK_HZ,
} from '../../src/net/schema.js';
import { ELEMENT_IDS } from '../../src/data/constants.js';
import { nextTier, describeAbility } from '../../src/data/towers.js';
import { describeSkill, describeEffect } from '../../src/data/tower-skills.js';
import { nowValues } from './ability-now.js';

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
const roundObj = (o) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r4(v)])) : o);
const finite = (v) => (Number.isFinite(v) ? v : null);

// The run settings the client may know: no seeds.
export const publicCfg = (cfg) => ({ difficulty: cfg.difficulty, mode: cfg.mode, length: cfg.length, modifiers: [...cfg.modifiers], god: !!cfg.god });
// The summary shown at the end, with the settings stripped of seeds.
export const publicSummary = (sum) => ({ ...sum, cfg: publicCfg(sum.cfg) });

export const itemView = (it) => {
  const v = { uid: it.uid, id: it.id };
  if (it.bound) v.bound = roundObj(it.bound);
  if (it.state?.charges != null) v.state = { charges: it.state.charges };
  return v;
};

export const waveView = (w) => ({
  level: w.level, size: w.size, race: w.race, armor: w.armor, list: w.list, specials: w.specials, challenge: w.challenge,
  hp: Math.round(w.hp), armorValue: r1(w.armorValue),
});

const optionView = (o) => {
  const v = { type: o.type };
  if (o.value !== undefined) v.value = o.value;
  if (o.item) v.item = itemView(o.item);
  return v;
};
const offerView = (o) => ({ level: o.level, challenge: o.challenge, options: o.options.map(optionView) });

const STAT_KEYS = ['levelMult', 'damageMult', 'flatDamage', 'dmgMin', 'dmgMax', 'dps', 'cd', 'range', 'crit', 'critMult', 'spell',
  'spellCrit', 'spellCritMult', 'multicrit', 'targets', 'trigger', 'cdr', 'manaRegen', 'buffDur', 'bounty', 'itemFind', 'xp',
  'vsBoss', 'vsChampion', 'vsMass', 'vsAir', 'attackType', 'maxMana'];

// Values the HUD shows for one tower; `fast` holds the counters that tick constantly.
export function towerSlow(g, t) {
  const now = nowValues(t);
  const next = nextTier(t.def.id);
  return {
    id: t.def.id, c: t.c, r: t.r, x: r2(t.x), z: r2(t.z), level: t.level, invested: t.invested,
    items: t.items.map((it) => (it ? itemView(it) : null)),
    oil: roundObj(t.oil), perks: [...t.perks], perkOffer: t.perkOffer ? [...t.perkOffer] : null, priority: t.priority,
    stats: Object.fromEntries(STAT_KEYS.filter((k) => t.stats[k] !== undefined).map((k) => [k, r4(t.stats[k])])),
    maxMana: r2(t.maxMana || 0), manaRegen: r4(t.manaRegen || 0), auraMods: roundObj(t.auraMods || {}),
    buffs: (t.buffs || []).map((b) => ({ key: b.key, label: b.label || null, t: Math.ceil(b.t), mods: roundObj(b.mods) })),
    beam: t.beam || null, beamRamp: t.beamRamp ? r1(t.beamRamp) : null, growth: roundObj(t.growth || {}),
    upErr: next ? g.upgradeCheck(t) : 'Max tier',
    trainCost: g.trainCost(t),
    itemActs: g.itemActives(t).map((a) => ({
      item: itemView(a.item),
      proc: { name: a.proc.name, icon: a.proc.icon || null, pxi: a.proc.pxi || null, icd: a.proc.icd || 0, desc: describeSkill(a.proc) },
      cd: Math.ceil(a.cd * 4) / 4, auto: !!a.auto,
    })),
    abil: t.def.abilities.map((a) => describeAbility(a, now)),
    // The current numbers of each active ability, for its button's tooltip.
    actNow: t.actives.map((a) => [...describeEffect(a.def.effect || {}, now).matchAll(/\[\[(.+?)\]\]/g)].map((m) => m[1])),
  };
}

export function towerFast(t) {
  return {
    xp: Math.floor(t.xp), kills: t.kills, damageDealt: Math.round(t.damageDealt), mana: r1(t.mana || 0),
    actives: t.actives.map((a) => ({ cd: Math.max(0, Math.ceil(a.cd * 4) / 4), auto: !!a.auto })),
    dmgSplit: roundObj(t.dmgSplit), dmgBySize: roundObj(t.dmgBySize),
  };
}

export function topSlow(g, enc) {
  return {
    gold: Math.floor(g.gold), tomes: g.tomes, lives: r2(g.lives), maxLives: g.maxLives, level: g.level,
    finalWave: finite(g.finalWave), phase: g.phase, score: g.score, scoreMult: g.scoreMult, autoWave: g.autoWave,
    autoTransmute: [...g.autoTransmute], research: { ...g.research },
    researchCosts: Object.fromEntries(ELEMENT_IDS.map((e) => [e, g.researchCost(e)])),
    stash: g.stash.map(itemView), towerStash: [...g.towerStash], spoils: g.spoils.map(offerView),
    activeWaves: g.activeWaves.map((w) => ({ def: waveView(w.def), alive: w.alive })),
    preview: g.wavePreview(6).map(waveView), food: g.food, foodCap: finite(g.foodCap),
    itemSlots: g.itemSlots(), trainLocked: g.trainLocked(), trainUnlockWave: g.trainUnlockWave(),
    secured: g.secured(), hasRevealer: g.hasRevealer(), speed: enc.speed, paused: enc.paused,
  };
}

export const topFast = (g) => ({
  stats: { kills: g.stats.kills, damage: Math.round(g.stats.damage), groups: g.stats.groups },
  nextWaveTimer: r1(g.nextWaveTimer), time: r1(g.time),
});

// Status of a creep as the view draws it.
export function creepState(g, c) {
  let dots = 0, burn = 0;
  for (const d of c.dots) { dots++; if (d.src?.def?.element === 'fire') burn = 1; }
  return {
    h: c.hp > 0 ? Math.ceil(c.hp) : 0, s: Math.ceil(c.shield), mh: Math.round(c.maxHp), ms: Math.round(c.maxShield || 0),
    sl: Math.round(Math.max(c.slow, c.auraSlow) * 100), st: c.stun > 0 ? 1 : 0, cu: Math.round(c.curse * 100),
    ac: Math.round((c.auraCurse || 0) * 100), rv: c.revealed ? 1 : 0, ar: Math.round(g.effectiveArmor(c) * 10), dt: dots * 2 + burn,
  };
}

// Everything the view needs to create a creep.
function creepSpawn(g, c) {
  return {
    u: c.uid, lv: c.level, sz: c.size, ra: c.race, at: c.armorType, air: c.air ? 1 : 0, sp: Math.round(c.speed * 100),
    sx: c.specials, iv: c.invisible ? 1 : 0, d: Math.round(c.dist * 100),
    // A first estimate of its speed; the next slice corrects it from measured movement.
    v: c.stun > 0 ? 0 : Math.round(c.speed * (1 - Math.min(0.8, Math.max(c.slow, c.auraSlow))) * 100),
    ...creepState(g, c),
  };
}

function encArg(name, v, p) {
  switch (name) {
    case 'tower': case 'creep': case 'target': case 'killer': return v ? v.uid : 0;
    case 'item': return v ? [v.uid, v.id] : 0;
    case 'x': case 'z': case 'y': case 'radius': case 'delay': case 'dur': return typeof v === 'number' ? r2(v) : null;
    case 'points': return v.map((q) => [r2(q.x), r2(q.z), q.y == null ? null : r2(q.y)]);
    case 'from': return [r2(v.x), r2(v.z)];
    case 'dist': return Math.round(p.creep.dist * 100);
    case 'active': return [v.name, v.effect?.fx ?? null];
    case 'projectile': return v ? [v.uid, r2(v.y), r2(v.speed), v.arc ? 1 : 0] : 0;
    case 'amount': return typeof v === 'number' ? Math.round(v) : v;
    default: return v === undefined ? null : v;
  }
}

function encValue(type, p) {
  switch (type) {
    case 'waveStart': return waveView(p);
    case 'spoilsReady': return offerView(p);
    case 'spoilChosen': return optionView(p);
    case 'victory': case 'defeat': return p ? publicSummary(p) : null;
    case 'draft': case 'autoTransmute': return [...p];
    default: return p;
  }
}

export class StreamEncoder {
  constructor(game) {
    this.g = game;
    this.speed = 1;
    this.paused = false;
    this.events = [];
    this.top = new Map();      // field -> last sent JSON
    this.cards = new Map();    // uid -> Map(field -> last sent JSON)
    this.creeps = new Map();   // uid -> last sent wire state and movement anchor
    this.slices = 0;
    this.touched = false;
    this.off = game.on('*', (type, p) => this.onEvent(type, p));
  }

  close() { this.off?.(); }

  // A command was applied: the next slice also refreshes the fast tower fields.
  touch() { this.touched = true; }

  onEvent(type, p) {
    const spec = EVENTS[type];
    if (!spec) return;
    const ev = [this.g.tick, EVENT_CODE[type]];
    if (spec.of === 'obj') for (const a of spec.args) ev.push(encArg(a, p?.[a], p));
    else if (spec.of === 'tower' || spec.of === 'creep') {
      ev.push(p.uid);
      if (type === 'creepSpawned') { const s = creepSpawn(this.g, p); ev.push(s); this.anchor(p, s); }
    } else if (spec.of === 'value') ev.push(encValue(type, p));
    this.events.push(ev);
  }

  // Remembers what the view was told about a creep's movement.
  anchor(c, sent) {
    this.creeps.set(c.uid, { sent: { ...sent }, d0: c.dist, v: sent.v / 100, t0: this.g.tick, seenD: c.dist, seenT: this.g.tick });
  }

  diffTop(fields, values) {
    const out = {};
    for (const k of fields) {
      const json = JSON.stringify(values[k]);
      if (this.top.get(k) !== json) { this.top.set(k, json); out[k] = values[k]; }
    }
    return out;
  }

  diffTower(t, fast) {
    let last = this.cards.get(t.uid);
    if (!last) { last = new Map(); this.cards.set(t.uid, last); }
    const vals = { ...towerSlow(this.g, t), ...(fast ? towerFast(t) : {}) };
    const out = {};
    for (const [k, v] of Object.entries(vals)) {
      const json = JSON.stringify(v);
      if (last.get(k) !== json) { last.set(k, json); out[k] = v; }
    }
    return out;
  }

  // Creep block: per creep only what changed; movement when the view's estimate drifts.
  creepBlock() {
    const g = this.g;
    const out = [];
    const alive = new Set();
    for (const c of g.creeps) {
      if (!c.alive) continue;
      alive.add(c.uid);
      let m = this.creeps.get(c.uid);
      if (!m) { this.anchor(c, creepSpawn(g, c)); m = this.creeps.get(c.uid); out.push({ ...m.sent, new: 1 }); continue; }
      const st = creepState(g, c);
      const diff = { u: c.uid };
      let any = false;
      for (const [k, v] of Object.entries(st)) if (m.sent[k] !== v) { diff[k] = v; m.sent[k] = v; any = true; }
      // Measured speed over the last slice; stuns, slows and frenzy all show up in it.
      const dt = (g.tick - m.seenT) / TICK_HZ;
      const v = dt > 0 ? (c.dist - m.seenD) / dt : m.v;
      m.seenD = c.dist; m.seenT = g.tick;
      const predicted = m.d0 + m.v * (g.tick - m.t0) / TICK_HZ;
      const moved = Math.abs(predicted - c.dist) > CREEP_DRIFT
        || Math.abs(v - m.v) > Math.max(0.05, Math.abs(m.v) * CREEP_SPEED_SHARE)
        || g.tick - m.t0 >= CREEP_RESYNC_TICKS;
      if (moved) {
        const vq = Math.round(v * 100);
        diff.d = Math.round(c.dist * 100); diff.v = vq;
        m.d0 = c.dist; m.v = vq / 100; m.t0 = g.tick;
        any = true;
      }
      if (any) out.push(diff);
    }
    const gone = [];
    for (const uid of this.creeps.keys()) if (!alive.has(uid)) { gone.push(uid); this.creeps.delete(uid); }
    return { cr: out, x: gone };
  }

  // Events of the slice within the cosmetic budgets; the largest damage numbers stay.
  takeEvents() {
    const evs = this.events;
    this.events = [];
    const scale = Math.max(1, this.speed);
    const counts = {};
    const texts = [];
    for (const e of evs) if (e[1] === EVENT_CODE.damageText) texts.push(e);
    let keepText = null;
    if (texts.length > COSMETIC_BUDGET.damageText * scale) {
      // [tick, code, x, z, amount, crit, spell]: crits first, then by amount.
      const rank = (e) => (e[5] ? 1e15 : 0) + (e[4] || 0);
      keepText = new Set(texts.sort((a, b) => rank(b) - rank(a)).slice(0, COSMETIC_BUDGET.damageText * scale));
    }
    const names = Object.keys(EVENT_CODE);
    return evs.filter((e) => {
      const name = names[e[1]];
      if (name === 'damageText') return !keepText || keepText.has(e);
      const cap = COSMETIC_BUDGET[name];
      if (cap == null) return true;
      counts[name] = (counts[name] || 0) + 1;
      return counts[name] <= cap * scale;
    });
  }

  init() {
    const g = this.g;
    this.top.clear(); this.cards.clear(); this.creeps.clear();
    const top = { ...this.diffTop(TOP_FIELDS, topSlow(g, this)), ...this.diffTop(TOP_FAST, topFast(g)) };
    const tw = {};
    for (const t of g.towers.values()) tw[t.uid] = this.diffTower(t, true);
    const cr = [];
    for (const c of g.creeps) if (c.alive) { const s = creepSpawn(g, c); this.anchor(c, s); cr.push(s); }
    this.events = [];
    return { type: 'init', t: g.tick, cfg: publicCfg(g.cfg), top, tw, cr };
  }

  slice() {
    const g = this.g;
    const fast = this.slices++ % FAST_EVERY === 0;
    const s = this.diffTop(TOP_FIELDS, topSlow(g, this));
    if (fast) Object.assign(s, this.diffTop(TOP_FAST, topFast(g)));
    const tw = {};
    const towerFastNow = fast || this.touched;
    this.touched = false;
    for (const t of g.towers.values()) {
      const d = this.diffTower(t, towerFastNow);
      if (Object.keys(d).length) tw[t.uid] = d;
    }
    for (const uid of [...this.cards.keys()]) if (!g.towers.has(uid)) { tw[uid] = null; this.cards.delete(uid); }
    const { cr, x } = this.creepBlock();
    const msg = { type: 'slice', t: g.tick, s, tw, cr, ev: this.takeEvents() };
    if (x.length) msg.x = x;
    return msg;
  }
}
