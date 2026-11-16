// Headless balance check: a greedy bot plays the simulation and reports how far it gets.
// Usage: DIFF=medium MODE=random SEED=7 A=fire B=storm node tools/balance.js

import { writeFileSync } from 'node:fs';
import { Game } from '../src/sim/game.js';
import { SIM_BUILD } from '../src/sim/sim-build.js';
import { makeBot } from './bot.js';

const { DIFF: difficulty = 'medium', MODE: mode = 'build', SEED: seed = '7', A: focusA = 'fire', B: focusB = 'storm' } = process.env;
const CAP = Number(process.env.CAP || 999); // max towers the bot builds
const modifiers = (process.env.MODS || '').split(',').filter(Boolean); // e.g. MODS=glass,frugal
const g = new Game({ difficulty, mode, length: 'full', seed: Number(seed), autoWave: process.env.AUTO === '1', modifiers });

const focus = [focusA, focusB];
const act = makeBot(g, { mode, focus, cap: CAP });
let log = [];
const leaks = {};
g.on('creepLeaked', (c) => { leaks[c.level] = (leaks[c.level] || '') + c.size[0]; });
const verbose = process.env.V;
g.on('waveCleared', (w) => {
  const dps = [...g.towers.values()].reduce((s, t) => s + t.stats.dps, 0);
  if (verbose) log.push(`  w${w.level} ${g.wavePreview(0).length} dps ${Math.round(dps)} leaks ${leaks[w.level] || '-'} lives ${g.lives} gold ${g.gold}`);
  if (w.level % 10 === 0) log.push(`wave ${w.level}: lives ${g.lives} gold ${g.gold} towers ${g.towers.size} lvls ${[...g.towers.values()].map(t=>t.level).sort((a,b)=>b-a).slice(0,6).join('/')} tiers ${[...g.towers.values()].map(t=>t.def.tier+1).join('')} food ${g.food}/${g.foodCap} research ${focus.map((e) => g.research[e]).join('/')}`);
});

g.on('error', () => {});
// Plays through the command layer at fixed ticks, like the game, so every bot run
// is also a replayable log (LOG=path writes it; tools/replay.js checks it).
g.command('wave');
while (g.phase === 'running' && g.tick < 60 * 60 * 60 * 3) {
  if (g.tick % 60 === 0) act();
  g.step();
}
if (process.env.LOG) writeFileSync(process.env.LOG, JSON.stringify(g.exportLog(SIM_BUILD)));
console.log(log.join('\n'));
console.log(`RESULT ${difficulty}/${mode} seed ${seed} ${focus}: phase=${g.phase} wave=${g.level} lives=${g.lives} kills=${g.stats.kills} items=${g.stats.itemsFound} score=${g.score}${modifiers.length ? ` mods=${g.cfg.modifiers.join(',')}` : ''}`);
