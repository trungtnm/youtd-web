// State stream test: the balance bot plays real runs, every slice goes through the
// encoder, JSON and a GameView, and at each slice the view must match the game:
// top-level fields, tower cards, every creep (distance within a step) and the count
// of each event outside the cosmetic budgets. Every message is searched for the
// seed and the random state. Prints traffic (median and worst second) at 1x and 3x
// and the encoder's cost next to the simulation's.
//
//   npm run test:stream            SEEDS=2,3,5 WAVES=40 by default

import { Game } from '../src/sim/game.js';
import { StreamEncoder, topSlow, topFast, towerSlow, towerFast } from '../server/play/encode.js';
import { GameView } from '../src/net/game-view.js';
import { TOP_FIELDS, TOP_FAST, EVENTS, COSMETIC_BUDGET, FAST_EVERY } from '../src/net/schema.js';
import { makeBot } from './bot.js';

const SEEDS = (process.env.SEEDS || '2,3,5').split(',').map(Number);
const WAVES = Number(process.env.WAVES || 40);
const ANSWERS = new Set(['itemSlots', 'trainLocked', 'trainUnlockWave', 'secured', 'hasRevealer']);
const NULLABLE = new Set(['finalWave', 'foodCap']);
let failures = 0;
const fail = (msg) => { failures++; if (failures <= 25) console.log(`FAIL ${msg}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function viewTop(view, k) {
  if (ANSWERS.has(k)) return view.answers[k];
  if (NULLABLE.has(k)) return Number.isFinite(view[k]) ? view[k] : null;
  return view[k];
}

function run(seedIdx, speed) {
  // Large seeds make an accidental match in the traffic search unlikely.
  const seed = 1_000_003 * (seedIdx + 7) + 12_345;
  const g = new Game({ difficulty: 'medium', mode: seedIdx === 2 ? 'random' : 'build', length: 'full', seed, autoWave: false });
  g.on('error', () => {});
  const act = makeBot(g, { focus: [['fire', 'storm'], ['ice', 'darkness'], ['nature', 'astral']][seedIdx % 3], cap: 10 });
  const enc = new StreamEncoder(g);
  enc.speed = speed;
  const view = new GameView();
  const gameCounts = {}, viewCounts = {};
  g.on('*', (type) => { if (EVENTS[type]) gameCounts[type] = (gameCounts[type] || 0) + 1; });
  view.on('*', (type) => { viewCounts[type] = (viewCounts[type] || 0) + 1; });

  const secrets = () => [String(seed), String(g.rng.state())];
  const deliver = (msg) => {
    const json = JSON.stringify(msg);
    for (const s of secrets()) if (new RegExp(`(^|[^0-9])${s}([^0-9]|$)`).test(json)) fail(`seed ${seed}: message at tick ${g.tick} holds secret ${s}`);
    view.receive(JSON.parse(json));
    return json.length;
  };

  deliver(enc.init());
  g.command('wave');
  const bytes = [];
  let simMs = 0, encMs = 0, slices = 0, worstEnc = 0;
  const ticks = 6 * speed;
  while (g.phase === 'running' && g.level <= WAVES) {
    let t0 = performance.now();
    for (let i = 0; i < ticks && g.phase === 'running'; i++) {
      if (g.tick % 60 === 0) { act(); enc.touch(); }
      g.step();
    }
    simMs += performance.now() - t0;
    t0 = performance.now();
    const msg = enc.slice();
    const e = performance.now() - t0;
    encMs += e; worstEnc = Math.max(worstEnc, e);
    bytes.push(deliver(msg));
    view.playTo(msg.t);
    slices++;
    compare(g, enc, view, msg, (slices - 1) % FAST_EVERY === 0);
  }
  // Event counts outside the budgets (impact is made by the view itself).
  for (const k of Object.keys(EVENTS)) {
    if (COSMETIC_BUDGET[k] != null) continue;
    if ((gameCounts[k] || 0) !== (viewCounts[k] || 0)) fail(`seed ${seed}: ${k} events game ${gameCounts[k] || 0} view ${viewCounts[k] || 0}`);
  }
  // Bytes per wall-clock second: ten slices.
  const perSec = [];
  for (let i = 0; i + 10 <= bytes.length; i += 10) perSec.push(bytes.slice(i, i + 10).reduce((a, b) => a + b, 0));
  perSec.sort((a, b) => a - b);
  return {
    seed, speed, wave: g.level, slices, median: perSec[perSec.length >> 1], worst: perSec.at(-1),
    simMs: simMs / slices, encMs: encMs / slices, worstEnc,
  };
}

function compare(g, enc, view, msg, fast) {
  const where = `tick ${msg.t}`;
  const top = topSlow(g, enc);
  for (const k of TOP_FIELDS) if (!same(viewTop(view, k), top[k])) fail(`${where}: top ${k} view ${JSON.stringify(viewTop(view, k)).slice(0, 80)} game ${JSON.stringify(top[k]).slice(0, 80)}`);
  if (fast) {
    const tf = topFast(g);
    for (const k of TOP_FAST) if (!same(view[k], tf[k])) fail(`${where}: top ${k}`);
  }
  if (view.towers.size !== g.towers.size) fail(`${where}: ${view.towers.size} towers in view, ${g.towers.size} in game`);
  for (const t of g.towers.values()) {
    const v = view.towers.get(t.uid);
    if (!v) { fail(`${where}: tower ${t.uid} missing`); continue; }
    if (v.def?.id !== t.def.id) fail(`${where}: tower ${t.uid} def`);
    const slow = towerSlow(g, t);
    for (const [k, val] of Object.entries(slow)) if (!same(v[k], val)) fail(`${where}: tower ${t.uid} ${k} view ${JSON.stringify(v[k]).slice(0, 80)} game ${JSON.stringify(val).slice(0, 80)}`);
    if (fast) {
      const f = towerFast(t);
      for (const [k, val] of Object.entries(f)) {
        const got = k === 'actives' ? v.actives.map((a) => ({ cd: a.cd, auto: a.auto })) : v[k];
        if (!same(got, val)) fail(`${where}: tower ${t.uid} ${k}`);
      }
    }
  }
  const alive = g.creeps.filter((c) => c.alive);
  if (alive.length !== view.creeps.length) fail(`${where}: ${view.creeps.length} creeps in view, ${alive.length} in game`);
  for (const c of alive) {
    const v = view.creepById.get(c.uid);
    if (!v) { fail(`${where}: creep ${c.uid} missing`); continue; }
    if (Math.abs(v.dist - c.dist) > 0.2) fail(`${where}: creep ${c.uid} at ${v.dist.toFixed(2)} in view, ${c.dist.toFixed(2)} in game`);
    if (v.hp !== Math.ceil(c.hp) || v.maxHp !== Math.round(c.maxHp) || v.revealed !== c.revealed) fail(`${where}: creep ${c.uid} status`);
  }
}

// A toggle's event fires before its slice's fields are applied; the HUD redraws from the
// field when the event fires, so the view must already hold the new value then.
{
  const g = new Game({ seed: 1, autoWave: false });
  const enc = new StreamEncoder(g);
  const view = new GameView();
  view.receive(JSON.parse(JSON.stringify(enc.init())));
  const seen = [];
  view.on('autoTransmute', () => seen.push(view.autoTransmute.join()));
  view.on('autoWave', () => seen.push(view.autoWave));
  g.command('autoTransmute', { rarities: ['common', 'rare'] });
  g.command('autoWave', { on: true });
  for (let i = 0; i < 6; i++) g.step();
  view.receive(JSON.parse(JSON.stringify(enc.slice())));
  view.flush();
  if (!same(seen, ['common,rare', true])) fail(`toggle events see stale fields: ${JSON.stringify(seen)}`);
}

const results = [];
SEEDS.forEach((s, i) => { for (const speed of [1, 3]) results.push(run(i, speed)); });
for (const r of results) {
  console.log(`seed ${r.seed} ${r.speed}x to wave ${r.wave}: ${r.slices} slices, traffic median ${(r.median / 1024).toFixed(1)} KB/s worst ${(r.worst / 1024).toFixed(1)} KB/s, `
    + `per slice sim ${r.simMs.toFixed(2)} ms encode ${r.encMs.toFixed(2)} ms (worst ${r.worstEnc.toFixed(1)} ms)`);
}
const worst3x = Math.max(...results.filter((r) => r.speed === 3).map((r) => r.worst));
if (worst3x > 40 * 1024) fail(`worst second at 3x is ${(worst3x / 1024).toFixed(1)} KB, over the 40 KB budget`);
// The capacity case is 3x: at 1x a slice holds only six cheap ticks, so encoding
// costs more than simulating them, but both stay far below a millisecond a slice.
const fast3 = results.filter((r) => r.speed === 3);
const enc = fast3.reduce((a, r) => a + r.encMs, 0), sim = fast3.reduce((a, r) => a + r.simMs, 0);
if (enc > sim) fail(`encoding at 3x (${enc.toFixed(2)} ms) is slower than the simulation (${sim.toFixed(2)} ms)`);
if (failures) { console.log(`${failures} failure(s)`); process.exit(1); }
console.log('stream matches the game');
