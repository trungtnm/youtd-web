// The greedy bot that plays a Game through commands: researches its two focus
// elements, builds and upgrades towers, equips items, picks perks and boss spoils,
// and trains towers once it hits its tower cap. Used by the balance bot and the
// stream test; it reads the real Game, so it runs on the server side only.

import { TOWER_LIST, nextTier, FAMILIES, REVEAL_FAMILIES } from '../src/data/towers.js';
import { ITEMS } from '../src/data/items.js';
import { COLS, ROWS, isBuildable, tileToWorld, GROUND_ROUTE } from '../src/shared/map-layout.js';

// Returns act(), which makes every decision for the current moment (call it once a second).
export function makeBot(g, { mode = g.cfg.mode, focus = ['fire', 'storm'], cap = 999 } = {}) {
  const CAP = cap;
  // Score tiles by how much path lies within 9 units.
  const pathPts = [];
  for (let d = 0; d < GROUND_ROUTE.length; d += 1) {
    const s = GROUND_ROUTE.segs.find((sg) => d < sg.start + sg.len) || GROUND_ROUTE.segs.at(-1);
    const t = d - s.start;
    pathPts.push({ x: s.a.x + s.dx * t, z: s.a.z + s.dz * t });
  }
  const tiles = [];
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    if (!isBuildable(c, r)) continue;
    const p = tileToWorld(c, r);
    const cover = pathPts.filter((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 81).length;
    tiles.push({ c, r, cover });
  }
  tiles.sort((a, b) => b.cover - a.cover);

  function act() {
    // Research
    for (const el of focus) while (g.research[el] < 15 && g.tomes >= g.researchCost(el) + 0) { if (!g.command('research', { el })) break; }
    // Equip / use items
    for (const it of [...g.stash]) {
      const def = ITEMS[it.id];
      if (def.kind === 'consumable') g.command('use', { item: it.uid });
      else {
        const t = [...g.towers.values()].sort((a, b) => b.stats.dps - a.stats.dps).find((t) => def.kind === 'oil' || t.items.some((s, i) => !s && i < g.itemSlots()));
        if (t) g.command('equip', { item: it.uid, tower: t.uid });
      }
    }
    // See invisible creeps: keep one revealer per lane band once they can appear.
    const revealers = [...g.towers.values()].filter((t) => t.def.abilities.some((a) => a.type === 'reveal')).length;
    if (g.level >= 6 && revealers < 3 && mode !== 'random') {
      const tile = tiles.find((t) => !g.towerGrid.has(`${t.c},${t.r}`) && t.r % 5 === (revealers * 2 + 4) % 5);
      if (tile) g.command('build', { id: FAMILIES[REVEAL_FAMILIES[0]].tiers[0], c: tile.c, r: tile.r });
    }
    // Boss spoils: the first offer, or the first one that is not an item when the stash is full.
    while (g.spoils.length) {
      if (g.command('spoil', { idx: 0 })) continue;
      const i = g.spoils[0].options.findIndex((o) => o.type !== 'item' && o.type !== 'oil');
      if (i < 0 || !g.command('spoil', { idx: i })) break;
    }
    // Perks: prefer raw damage, then speed, then anything offered.
    const pref = ['ascendant', 'brutal', 'rhythm', 'swift', 'keen', 'overload', 'arcanist'];
    for (const t of g.towers.values()) {
      while (t.perkOffer) g.command('perk', { tower: t.uid, perk: pref.find((p) => t.perkOffer.includes(p)) || t.perkOffer[0] });
    }
    // Upgrade cheapest upgradable tower if efficient, else build
    for (let guard = 0; guard < 10; guard++) {
      const pool = mode === 'random' ? g.towerStash.map((id) => TOWER_LIST.find((t) => t.id === id))
        : TOWER_LIST.filter((t) => t.tier === 0 && focus.includes(t.element) && g.towerUnlocked(t));
      const affordable = pool.filter((t) => g.gold >= t.totalCost && g.tomes >= t.tomeCost && g.food + t.food <= g.foodCap)
        .sort((a, b) => b.totalCost - a.totalCost);
      const ups = [...g.towers.values()].map((t) => ({ t, n: nextTier(t.def.id) }))
        .filter(({ t, n }) => n && !g.upgradeCheck(t)).sort((a, b) => a.n.cost - b.n.cost);
      const foodTight = g.towers.size >= CAP || !tiles.some((t) => !g.towerGrid.has(`${t.c},${t.r}`));
      if (ups.length && (foodTight || ups[0].n.cost < g.gold * 0.6)) { g.command('upgrade', { tower: ups[0].t.uid }); continue; }
      if (!affordable.length || foodTight) {
        // Tower limit reached: pour spare gold into training the strongest towers.
        const ranked = [...g.towers.values()].filter((t) => t.level < 25).sort((a, b) => b.stats.dps - a.stats.dps);
        // Keep enough gold for the next tier upgrade that research already allows.
        const reserve = Math.min(...[...g.towers.values()].map((t) => nextTier(t.def.id)).filter((n) => n && g.towerUnlocked(n)).map((n) => n.cost), Infinity);
        const next = ranked.find((t) => g.gold - g.trainCost(t) > (Number.isFinite(reserve) ? reserve : 0));
        if (!next || ups.length || g.trainLocked()) break;
        g.command('train', { tower: next.uid });
        continue;
      }
      const tile = tiles.find((t) => !g.towerGrid.has(`${t.c},${t.r}`));
      if (!tile) break;
      if (!g.command('build', { id: affordable[0].id, c: tile.c, r: tile.r })) break;
    }
  }
  return act;
}
