// What the browser knows about a run: a read-only copy of the visible game state,
// rebuilt from the server's stream (src/net/schema.js). It keeps the field, method
// and event names of the simulation's Game, so the HUD and the world read it the
// same way. It plays the stream a little behind the newest slice, moves creeps
// along their routes between updates and flies tower shots locally.

import { Emitter } from '../shared/emitter.js';
import { GROUND_ROUTE, AIR_ROUTE, sampleRoute, isBuildable, LEAK_ZONE } from '../shared/map-layout.js';
import { TOWERS, ECON } from '../catalog/index.js';
import { EVENTS, EVENT_NAMES, COSMETIC_BUDGET, TICK_HZ, SLICE_MS, VIEW_DELAY_MS, VIEW_DELAY_MAX_MS, TOP_FIELDS, TOP_FAST } from './schema.js';

const OVER = new Set(['won', 'lost', 'abandoned']);
// Game methods whose answers arrive as fields.
const ANSWERS = new Set(['itemSlots', 'trainLocked', 'trainUnlockWave', 'secured', 'hasRevealer']);
// Events older than this many ticks when played are skipped if purely cosmetic
// (after a stall the view catches up without a burst of effects).
const STALE_TICKS = 30;
// A gap this long between slices is a pause or a hidden tab, not network jitter.
const PAUSE_GAP_MS = 1000;

export class GameView extends Emitter {
  constructor({ send = () => {} } = {}) {
    super();
    this.send = send;
    this.started = false;
    this.cfg = null;
    this.tick = 0;          // playback tick (fractional)
    this.latest = 0;        // newest tick received
    this.queue = [];        // received slices not fully played
    this.evAt = 0;          // next event of queue[0] to play
    this.jitter = 0;        // how unevenly slices arrive (ms, smoothed)
    this.arrivedAt = 0;     // wall time of the last slice
    this.delayMs = VIEW_DELAY_MS;
    this.lagS = 0;          // smoothed distance behind the playback target (ticks)
    this.towers = new Map();
    this.towerGrid = new Map();
    this.creeps = [];
    this.creepById = new Map();
    this.projectiles = [];
    this.answers = {};
    this.researchCosts = {};
    this.preview = [];
    this.activeWaves = [];
    this.stash = []; this.towerStash = []; this.spoils = []; this.autoTransmute = []; this.research = {};
    this.stats = { kills: 0, damage: 0, groups: { size: {}, armor: {}, race: {} } };
    this.speed = 1; this.paused = false;
    this.gold = 0; this.tomes = 0; this.lives = 0; this.maxLives = 100; this.level = 0; this.phase = 'prep';
    this.score = 0; this.scoreMult = 1; this.finalWave = Infinity; this.nextWaveTimer = 0; this.time = 0; this.food = 0; this.foodCap = Infinity;
    this.lastSummary = null;
  }

  // ---------------------------------------------------------------- stream input

  receive(msg) {
    if (msg.type === 'init') this.load(msg);
    else if (msg.type === 'slice') { this.queue.push(msg); this.latest = msg.t; this.noteArrival(performance.now()); }
  }

  // Slices leave the server every SLICE_MS; a late one would leave the view with nothing
  // to play (creeps stop, then rush). The delay follows the measured unevenness: it
  // rises at once after a late slice and relaxes slowly.
  noteArrival(now) {
    const gap = now - this.arrivedAt;
    this.arrivedAt = now;
    if (gap > PAUSE_GAP_MS || this.paused) return;
    const off = Math.abs(gap - SLICE_MS);
    this.jitter = off > this.jitter ? (this.jitter + off) / 2 : this.jitter + (off - this.jitter) / 64;
    this.delayMs = Math.min(VIEW_DELAY_MAX_MS, VIEW_DELAY_MS + 2 * this.jitter);
  }

  load(msg) {
    this.cfg = msg.cfg;
    this.towers.clear(); this.towerGrid.clear(); this.creeps = []; this.creepById.clear(); this.projectiles = [];
    this.queue = []; this.evAt = 0;
    this.applyTop(msg.top);
    for (const [uid, card] of Object.entries(msg.tw)) this.applyCard(Number(uid), card);
    for (const s of msg.cr) this.addCreep(s, msg.t);
    this.tick = this.latest = msg.t;
    this.started = true;
    this.placeCreeps();
  }

  applyTop(s) {
    for (const [k, v] of Object.entries(s)) {
      if (ANSWERS.has(k)) this.answers[k] = v;
      else if (k === 'finalWave' || k === 'foodCap') this[k] = v ?? Infinity;
      else this[k] = v;
    }
  }

  applyCard(uid, card) {
    if (card === null) {
      const t = this.towers.get(uid);
      if (t) { this.towers.delete(uid); if (this.towerGrid.get(`${t.c},${t.r}`) === t) this.towerGrid.delete(`${t.c},${t.r}`); }
      return;
    }
    let t = this.towers.get(uid);
    if (!t) { t = { uid, aim: 0, actives: [], buffs: [], items: [], perks: [], oil: {}, dmgSplit: {}, dmgBySize: {}, xp: 0, kills: 0, damageDealt: 0, mana: 0 }; this.towers.set(uid, t); }
    const { actives, ...rest } = card;
    if (t.c !== undefined && (rest.c !== undefined || rest.r !== undefined)) this.towerGrid.delete(`${t.c},${t.r}`);
    Object.assign(t, rest);
    if (rest.id) t.def = TOWERS[rest.id];
    if (actives) t.cds = actives;
    if (actives || rest.id) t.actives = (t.def.actives || []).map((d, i) => ({ def: d, cd: t.cds?.[i]?.cd || 0, auto: !!t.cds?.[i]?.auto }));
    this.towerGrid.set(`${t.c},${t.r}`, t);
  }

  addCreep(s, tick) {
    const air = !!s.air;
    const c = {
      uid: s.u, level: s.lv, size: s.sz, race: s.ra, armorType: s.at, air, route: air ? AIR_ROUTE : GROUND_ROUTE,
      speed: s.sp / 100, specials: s.sx, invisible: !!s.iv, alive: true, auraSlow: 0, dots: [],
      d0: s.d / 100, v: s.v / 100, t0: tick, x: 0, z: 0, dx: 1, dz: 0,
    };
    this.applyCreep(c, s, tick);
    sampleRoute(c.route, c.d0, c);
    c.px = c.x; c.pz = c.z;
    this.creeps.push(c);
    this.creepById.set(c.uid, c);
    return c;
  }

  applyCreep(c, s, tick) {
    if (s.h !== undefined) c.hp = s.h;
    if (s.s !== undefined) c.shield = s.s;
    if (s.mh !== undefined) c.maxHp = s.mh;
    if (s.ms !== undefined) c.maxShield = s.ms;
    if (s.sl !== undefined) c.slow = s.sl / 100;
    if (s.st !== undefined) c.stun = s.st;
    if (s.cu !== undefined) c.curse = s.cu / 100;
    if (s.ac !== undefined) c.auraCurse = s.ac / 100;
    if (s.rv !== undefined) c.revealed = !!s.rv;
    if (s.ar !== undefined) c.effArmor = s.ar / 10;
    if (s.dt !== undefined) {
      // fx-status draws poison from the dot count and a burn from a fire source.
      const n = s.dt >> 1, burn = s.dt & 1;
      c.dots = Array.from({ length: n }, (_, i) => ({ src: { def: { element: burn && i === 0 ? 'fire' : '' } } }));
    }
    if (s.d !== undefined) { c.d0 = s.d / 100; c.v = s.v / 100; c.t0 = tick; }
  }

  removeCreep(c) {
    c.alive = false;
    this.creepById.delete(c.uid);
    const i = this.creeps.indexOf(c);
    if (i >= 0) this.creeps.splice(i, 1);
  }

  // ---------------------------------------------------------------- playback

  // Moves playback on by `dt` seconds of wall time at the run's speed, staying
  // `delayMs` behind the newest slice.
  advance(dt) {
    if (!this.started) return;
    // Paused, the view stays still, but it always plays toward data it already holds
    // (the slice that ends a pause comes after it).
    const rate = this.paused && this.latest <= this.tick ? 0 : this.speed || 1;
    const target = this.latest - (this.delayMs / 1000) * TICK_HZ * Math.max(rate, 1);
    const lag = target - this.tick;
    // The target steps forward with each slice, so the lag is smoothed before it steers.
    // Behind: play up to 15% faster (or jump when far behind); ahead: up to 15% slower,
    // which the eye reads as steady movement where 0.5x-2x reads as stutter.
    this.lagS += (lag - this.lagS) * Math.min(1, dt * 4);
    let p;
    if (lag > TICK_HZ * 3) { p = target; this.lagS = 0; }
    else p = this.tick + dt * TICK_HZ * rate * Math.max(0.85, Math.min(1.15, 1 + this.lagS / (TICK_HZ * Math.max(rate, 1))));
    this.playTo(Math.min(p, this.latest));
  }

  // Plays everything received up to tick `p`.
  playTo(p) {
    const from = this.tick;
    while (this.queue.length) {
      const sl = this.queue[0];
      while (this.evAt < sl.ev.length && sl.ev[this.evAt][0] <= p) { this.enterSlice(sl); this.dispatch(sl.ev[this.evAt++], sl, p); }
      if (p < sl.t) break;
      this.applySlice(sl);
      this.queue.shift();
      this.evAt = 0;
    }
    this.tick = Math.max(this.tick, p);
    this.moveProjectiles((this.tick - from) / TICK_HZ);
    this.placeCreeps();
  }

  // Plays every slice received (tests, and catching up at once).
  flush() { this.playTo(this.latest); }

  // A slice's top-level fields apply before its first event: listeners redraw from the
  // fields (the spoils left after a choice, the auto transmute rarities), so they must
  // not see the values from before the slice. Fields lead their events by under a slice.
  enterSlice(sl) {
    if (sl.entered) return;
    sl.entered = true;
    this.applyTop(sl.s);
  }

  applySlice(sl) {
    this.enterSlice(sl);
    for (const [uid, card] of Object.entries(sl.tw)) this.applyCard(Number(uid), card);
    for (const s of sl.cr) {
      const c = this.creepById.get(s.u);
      if (c) this.applyCreep(c, s, sl.t);
      else if (s.new) this.addCreep(s, sl.t);
    }
    for (const uid of sl.x || []) { const c = this.creepById.get(uid); if (c) this.removeCreep(c); }
  }

  placeCreeps() {
    for (const c of this.creeps) {
      const end = c.route.length - LEAK_ZONE;
      c.dist = Math.min(end, c.d0 + c.v * Math.max(0, this.tick - c.t0) / TICK_HZ);
      c.px = c.x; c.pz = c.z;
      sampleRoute(c.route, c.dist, c);
    }
  }

  creepRef(uid) { return this.creepById.get(uid) || { uid, x: 0, z: 0, alive: false, air: false, size: 'normal', race: 'brute' }; }

  // A tower named by an event; a tower built or changed in this slice takes its card now.
  towerRef(uid, sl) {
    const card = sl?.tw[uid];
    if (card) { this.applyCard(uid, card); delete sl.tw[uid]; }
    return this.towers.get(uid) || null;
  }

  dispatch(ev, sl, p) {
    const [tick, code, ...a] = ev;
    const name = EVENT_NAMES[code];
    const spec = EVENTS[name];
    if (COSMETIC_BUDGET[name] != null && p - tick > STALE_TICKS) return;
    let payload;
    if (spec.of === 'tower') {
      payload = this.towerRef(a[0], sl);
      if (!payload) return;
    } else if (spec.of === 'creep') {
      payload = name === 'creepSpawned' ? this.addCreep(a[1], tick) : this.creepRef(a[0]);
    } else if (spec.of === 'value') payload = a[0];
    else if (spec.of === 'obj') {
      payload = {};
      spec.args.forEach((k, i) => { payload[k] = this.decArg(k, a[i], sl); });
    }
    if (name === 'blink') { const c = payload.creep; c.d0 = payload.dist / 100; c.t0 = tick; delete payload.dist; }
    if (name === 'attack') this.onAttack(payload);
    if (name === 'victory' || name === 'defeat') this.lastSummary = payload;
    if (name === 'towerSold' && !payload.tower) return;
    this.emit(name, payload);
    if (name === 'creepDied') this.removeCreep(payload.creep);
    else if (name === 'creepLeaked') this.removeCreep(payload);
  }

  decArg(k, v, sl) {
    switch (k) {
      case 'tower': return v ? this.towerRef(v, sl) : null;
      case 'creep': case 'target': return this.creepRef(v);
      case 'killer': return v ? this.towers.get(v) || null : null;
      case 'item': return v ? { uid: v[0], id: v[1] } : null;
      case 'points': return v.map(([x, z, y]) => (y == null ? { x, z } : { x, z, y }));
      case 'from': return { x: v[0], z: v[1] };
      case 'active': return { name: v[0], effect: { fx: v[1] } };
      case 'projectile': return v || null;
      default: return v ?? undefined;
    }
  }

  // ---------------------------------------------------------------- shots

  onAttack(e) {
    const t = e.tower, target = e.target;
    if (!t) return;
    t.aim = Math.atan2(target.x - t.x, target.z - t.z);
    if (!e.projectile) return;
    const [uid, y, speed, arc] = e.projectile;
    const p = {
      uid, tower: t, target, kind: e.kind, x: t.x, y, z: t.z, sx: t.x, sz: t.z, tx: target.x, tz: target.z,
      speed, arc: !!arc, t: 0,
    };
    p.total = Math.hypot(p.tx - p.x, p.tz - p.z);
    p.px = p.x; p.pz = p.z;
    this.projectiles.push(p);
    e.projectile = p;
  }

  // Flies shots toward their target's drawn position; a shot that arrives shows its impact.
  moveProjectiles(dt) {
    if (!this.projectiles.length) return;
    const keep = [];
    for (const p of this.projectiles) {
      p.px = p.x; p.pz = p.z;
      if (p.target.alive) { p.tx = p.target.x; p.tz = p.target.z; }
      const dx = p.tx - p.x, dz = p.tz - p.z;
      const d = Math.hypot(dx, dz);
      const step = p.speed * dt;
      if (d <= step + 0.3) { p.x = p.tx; p.z = p.tz; this.emit('impact', p); continue; }
      if (step > 0) { p.x += (dx / d) * step; p.z += (dz / d) * step; }
      p.t = 1 - d / Math.max(p.total, 0.01);
      keep.push(p);
    }
    this.projectiles = keep;
  }

  // ---------------------------------------------------------------- the Game interface the view reads

  wavePreview(n = 5) { return this.preview.slice(0, n); }
  researchCost(el) { return this.researchCosts[el]; }
  isOver() { return OVER.has(this.phase); }
  secured() { return !!this.answers.secured; }
  hasRevealer() { return !!this.answers.hasRevealer; }
  itemSlots() { return this.answers.itemSlots ?? 1; }
  slotUnlockWave(slot) { return slot * ECON.itemSlotEvery; }
  trainLocked() { return this.answers.trainLocked !== false; }
  trainUnlockWave() { return this.answers.trainUnlockWave; }
  trainCost(t) { return t.trainCost; }
  upgradeCheck(t) { return t.upErr ?? null; }
  itemActives(t) { return t.itemActs || []; }
  effectiveArmor(c) { return c.effArmor ?? 0; }
  summary() { return this.lastSummary; }

  // Instant feedback for the placement preview from what the player can see; the
  // server decides, and a refusal comes back as an error event.
  buildCheck(towerId, c, r) {
    const def = Object.hasOwn(TOWERS, towerId) ? TOWERS[towerId] : null;
    if (!def) return 'Unknown tower';
    if (this.isOver()) return 'Game over';
    if (!isBuildable(c, r)) return 'Cannot build here';
    if (this.towerGrid.has(`${c},${r}`)) return 'Tile occupied';
    if (this.cfg.mode === 'random' && !this.towerStash.includes(towerId)) return 'Not in your draft';
    if (this.cfg.mode === 'build' && def.tier > 0) return 'Build the first tier, then upgrade it';
    if (this.cfg.mode === 'build' && !this.cfg.god && this.research[def.element] < def.reqLevel) return `Requires ${def.element} level ${def.reqLevel}`;
    if (this.gold < def.totalCost) return 'Not enough gold';
    if (this.tomes < def.tomeCost) return 'Not enough tomes';
    return null;
  }

  // Sends a player command; its effects arrive with the following slices.
  command(op, args = {}) {
    this.send({ type: 'cmd', op, args });
    return null;
  }

  callNextWave() { this.command('wave'); }

  // Asks for a run speed: 1-3, or 0 to pause. `speed` and `paused` follow the server.
  setSpeed(n) { this.send({ type: 'speed', n }); }
}

// Fields the view rebuilds from the stream, for tests that compare it with a Game.
export const VIEW_TOP_FIELDS = [...TOP_FIELDS, ...TOP_FAST];
