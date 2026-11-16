// DOM HUD: resources, wave preview, build panel, item stash, selection panel,
// tooltips, banners and end screens.

import {
  ELEMENTS, ELEMENT_IDS, RARITIES, ATTACK_TYPES, ARMOR_TYPES, DAMAGE_MATRIX, RACES, SIZES, ECON, xpForLevel, TOWER_MAX_LEVEL,
  MODIFIERS, TOWERS, TOWER_LIST, FAMILIES, nextTier, revealsInvisible, REVEAL_FAMILIES, ITEMS, PERKS, PERK_LEVELS, SPOILS,
  spoilText, AUTO_TRANSMUTE_RARITIES, SPECIALS,
} from '../catalog/index.js';
import { describeMods } from '../shared/mod-text.js';
import { COLS, ROWS, TILE, GROUND_ROUTE, AIR_ROUTE, PORTAL, MAP_W, MAP_D } from '../shared/map-layout.js';
import { fmt } from '../world/world.js';
import { preloadTowerModel } from '../world/models.js';
import { esc, towerIcon, itemIcon, pxi, elementIcon } from './util.js';
import { EndScreen } from './end-screen.js';
import { Scoreboard } from './scoreboard.js';

// Escapes an ability line and styles its [[now]] values (the server fills them in).
const nowHtml = (line) => esc(line).replace(/ \[\[(.+?)\]\]/g, ' <b class="now" data-tip="Value for this tower now">$1</b>');
const pctSigned = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

const $ = (s) => document.querySelector(s);
const SIZE_GLYPH = { mass: '⁂', normal: '☗', air: '🜁', boss: '☠', champion: '♛', challenge: '✪', challengeMass: '✪' };
const SIZE_ICON = Object.fromEntries(Object.entries(SIZE_GLYPH).map(([s, g]) => [s, pxi(`size-${s === 'challengeMass' ? 'challenge' : s}`, g)]));
const GOLD = pxi('res-gold', '◉'), TOMES = pxi('res-tomes', '📘');
const SIZE_LABEL = { mass: 'Mass', normal: 'Normal', air: 'Air', boss: 'Boss', champion: 'Champion', challenge: 'Challenge', challengeMass: 'Challenge' };

// Attack types that deal >= 1.5x against an armor.
const strongVs = (armor) => Object.keys(DAMAGE_MATRIX).filter((a) => DAMAGE_MATRIX[a][armor] >= 1.5);

export class HUD {
  constructor(world, audio) {
    this.world = world;
    this.audio = audio;
    this.game = null;
    this.element = 'nature';
    this.placing = null;
    this.selection = null;
    this.selectedItem = null;
    this.transmuteSel = new Set();
    this.sigs = {};
    this.tick = 0;
    this.scoreboard = new Scoreboard();
    this.speed = 1;
    this._bindStatic();
  }

  // ---------------------------------------------------------------- setup

  _bindStatic() {
    $('#btn-next').addEventListener('click', () => { this.audio.click(); this.game?.callNextWave(); });
    // End run needs a second click within a few seconds, so it is never pressed by accident.
    $('#btn-finish').addEventListener('click', () => {
      const b = $('#btn-finish');
      if (!b.classList.contains('armed')) {
        b.classList.add('armed'); b.textContent = 'Confirm end?';
        clearTimeout(this.finishTimer);
        this.finishTimer = setTimeout(() => { b.classList.remove('armed'); b.textContent = 'End run'; }, 3000);
        return;
      }
      clearTimeout(this.finishTimer);
      b.classList.remove('armed'); b.textContent = 'End run';
      this.audio.click();
      this.game?.command('finish');
    });
    $('#btn-scoreboard').addEventListener('click', () => { this.audio.click(); this.toggleScoreboard(); });
    $('#btn-auto').addEventListener('click', () => { this.audio.click(); this.game?.command('autoWave', { on: !this.game.autoWave }); });
    // Auto transmute: the button opens a menu of rarities to combine automatically.
    $('#btn-autotx').addEventListener('click', (e) => { e.stopPropagation(); this.audio.click(); $('#autotx-menu').classList.toggle('hidden'); });
    $('#autotx-menu').addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-r]');
      if (!b || !this.game) return;
      this.audio.click();
      // Clicks before the server confirms the last one build on what was asked, and the
      // menu shows it at once.
      const set = new Set(this.atxWant || this.game.autoTransmute);
      if (set.has(b.dataset.r)) set.delete(b.dataset.r); else set.add(b.dataset.r);
      this.atxWant = [...set];
      this.game.command('autoTransmute', { rarities: this.atxWant });
      this.renderAutoTransmute();
    });
    document.addEventListener('click', () => $('#autotx-menu').classList.add('hidden'));
    document.querySelectorAll('.speed button').forEach((b) => b.addEventListener('click', () => this.setSpeed(Number(b.dataset.speed))));
    $('#btn-transmute').addEventListener('click', () => {
      if (!this.game) return;
      if (this.transmuteSel.size !== 3) { this.toast('Select exactly 3 items (Shift-click)', 'error'); this.audio.error(); return; }
      // The result arrives as a notice; a refusal as an error.
      this.game.command('transmute', { items: [...this.transmuteSel] });
      this.transmuteSel.clear();
      this.audio.click();
      this.renderStash(true);
    });
    // Tooltips
    const tip = $('#tooltip');
    let dock = null;
    const placeTip = (e) => {
      const r = tip.getBoundingClientRect();
      let x, y;
      if (dock) {
        // Tips from the build menu sit beside it, level with the cursor, so they never cover the list.
        x = Math.max(8, dock.getBoundingClientRect().left - r.width - 10);
        y = Math.max(8, Math.min(e.clientY - 16, window.innerHeight - r.height - 8));
      } else {
        x = e.clientX + 16; y = e.clientY + 16;
        if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - 16;
        if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - 12;
      }
      tip.style.left = `${x}px`; tip.style.top = `${y}px`;
    };
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest('[data-tip],[data-tt]');
      if (!el) { tip.classList.add('hidden'); return; }
      const html = el.dataset.tt ? this.richTip(el.dataset.tt) : esc(el.dataset.tip);
      if (!html) { tip.classList.add('hidden'); return; }
      tip.innerHTML = html;
      tip.classList.remove('hidden');
      dock = el.closest('#right');
      placeTip(e);
    });
    document.addEventListener('mousemove', (e) => {
      if (!tip.classList.contains('hidden')) placeTip(e);
    });
  }

  renderAutoTransmute() {
    const on = this.atxWant || this.game.autoTransmute;
    $('#btn-autotx').classList.toggle('on', on.length > 0);
    // A short label keeps the Items header on one line; bars under it show the checked rarities.
    $('#btn-autotx').innerHTML = `Auto<span class="atx-dots">${AUTO_TRANSMUTE_RARITIES.map((r) => `<i class="${on.includes(r) ? 'on' : ''}" style="color:${RARITIES[r].css}"></i>`).join('')}</span>`;
    $('#btn-autotx').dataset.tip = on.length ? `Auto transmute: ${on.map((r) => RARITIES[r].name).join(', ')}. Click to change.` : 'Auto transmute is off. Click to choose rarities.';
    $('#autotx-menu').innerHTML = `<div class="atx-title">Auto transmute</div>${AUTO_TRANSMUTE_RARITIES.map((r) => `<button class="atx-r ${on.includes(r) ? 'on' : ''}" data-r="${r}" style="color:${RARITIES[r].css}"><i></i>${RARITIES[r].name}</button>`).join('')}
      <div class="atx-note">Combines 3 spare items of each checked rarity as they arrive. Uniques, potions, consumables and items that were equipped are never used.</div>`;
  }

  setGame(game) {
    const g = game;
    this.game = game;
    clearTimeout(this.endTimer); // a new run cancels the previous run's pending end screen
    this.endPending = null;
    this.scoreboard.toggle(game, false);
    const mods = g.cfg.modifiers.map((m) => MODIFIERS[m].name);
    $('#r-mods').textContent = mods.join(' · ');
    $('#r-mods').classList.toggle('hidden', !mods.length);
    $('#r-mods').dataset.tip = mods.length ? `Challenge modifiers: score x${g.scoreMult.toFixed(2)}` : '';
    this.alertDismissed = 0;
    this.selection = null;
    this.placing = null;
    this.selectedItem = null;
    this.transmuteSel.clear();
    this.sigs = {};
    this.element = 'nature';
    $('#r-wavemax').textContent = Number.isFinite(game.finalWave) ? ` / ${game.finalWave}` : '';
    $('#btn-next').textContent = game.level > 0 ? 'Next wave' : 'Start';
    $('#btn-auto').classList.toggle('on', game.autoWave);
    game.on('autoWave', (on) => {
      $('#btn-auto').classList.toggle('on', on);
      this.toast(on ? 'Auto waves on: waves arrive on a timer' : 'Auto waves off: the next wave waits for a clear field', 'gold');
      this.onAutoWave?.(on);
    });
    this.atxWant = null;
    this.perkPending = null;
    this.spoilPending = false;
    this.renderAutoTransmute();
    game.on('autoTransmute', (rarities) => {
      // The server's answer; a click still on its way gets its own answer after this one.
      if (this.atxWant && this.atxWant.join() === rarities.join()) this.atxWant = null;
      this.renderAutoTransmute();
      this.toast(rarities.length ? `Auto transmute: spare ${rarities.map((r) => RARITIES[r].name.toLowerCase()).join(', ')} items combine in threes` : 'Auto transmute off', 'gold');
    });
    // A refused choice unlocks its buttons again.
    game.on('error', (msg) => {
      this.toast(msg, 'error'); this.audio.error();
      if (this.perkPending != null) { this.perkPending = null; this.sigs.sel = null; }
      if (this.spoilPending) { this.spoilPending = false; this.sigs.spoils = null; }
    });
    game.on('notice', ({ text, kind, rarity }) => { this.toast(text, kind); if (kind === 'item' && rarity) this.audio.item(rarity); });
    game.on('equip', () => this.audio.upgrade());
    game.on('oil', () => this.audio.upgrade());
    game.on('waveStart', (w) => {
      if (!this.placing && !this.selectedItem) this.hint('');
      $('#btn-next').textContent = 'Next wave';
      $('#btn-next').classList.remove('pulse');
      if (w.specials.includes('invisible')) this.banner(`Wave ${w.level}`, g.hasRevealer() ? 'Invisible creeps — your revealing towers are watching' : 'Invisible creeps — build a revealing tower!', true);
      else if (w.challenge) this.banner(`Wave ${w.level}`, 'Challenge — every hit pays', true);
      else if (w.size === 'boss') this.banner(`Wave ${w.level}`, `${RACES[w.race].name} warlord approaches`, true);
      else this.banner(`Wave ${w.level}`, `${w.list.length} ${RACES[w.race].name} · ${ARMOR_TYPES[w.armor].name} armor`);
      this.sigs.waves = null;
    });
    game.on('waveCleared', ({ level, income, interest, tomes }) => {
      this.toast(`Wave ${level} cleared · +${income} gold${interest ? ` · +${interest} interest` : ''} · +${tomes} tomes`, 'gold');
      this.sigs.waves = null;
    });
    game.on('draft', () => { this.sigs.build = null; });
    game.on('research', ({ element, level }) => { this.toast(`${ELEMENTS[element].name} research reached level ${level}`, 'gold'); this.sigs.build = null; });
    game.on('stash', () => { this.sigs.stash = null; this.sigs.sel = null; });
    game.on('itemDrop', ({ item }) => {
      const d = ITEMS[item.id];
      this.toast(`Found ${d.name}`, 'item');
    });
    game.on('invisibleWarning', ({ level, now, covered }) => {
      if (!covered) { this.alertDismissed = 0; this.audio.error(); this.toast(now ? `Wave ${level} is invisible and you cannot see it!` : `Invisible creeps arrive on wave ${level}`, 'warn'); }
    });
    game.on('towerSold', ({ tower }) => { if (this.selection?.uid === tower.uid) this.select(null); });
    game.on('levelUp', () => { this.sigs.sel = null; });
    game.on('perkReady', (t) => {
      this.toast(`${t.def.name} reached level ${t.level}: choose a perk`, 'gold');
      this.world.fx.text(t.x, 4.5, t.z, 'Perk!', 'level');
      this.sigs.sel = null;
      this.renderPerkQueue();
    });
    game.on('perkChosen', ({ tower, perk }) => {
      if (this.perkPending === tower.uid) this.perkPending = null;
      this.world.fx.levelUp(tower);
      this.toast(`${tower.def.name} learned ${PERKS[perk].name}`, 'gold');
      this.sigs.sel = null;
      this.sigs.perkQueue = null;
      this.renderPerkQueue();
    });
    game.on('trained', () => { this.sigs.sel = null; });
    game.on('spoilsReady', () => { this.sigs.spoils = null; this.renderSpoils(); });
    game.on('spoilChosen', (o) => {
      this.spoilPending = false;
      this.sigs.spoils = null;
      this.renderSpoils();
      this.renderPerkQueue();
      this.audio.item(o.item ? ITEMS[o.item.id].rarity : 'rare');
      this.toast(o.item ? `Claimed ${ITEMS[o.item.id].name}` : `Claimed ${SPOILS[o.type].name}`, 'gold');
    });
    this.renderAll();
  }

  renderAll() {
    this.renderBuild(true);
    this.renderWaves(true);
    this.renderStash(true);
    this.renderSelection(true);
  }

  // Asks the server for a run speed (0 pauses); the buttons follow what it confirms.
  setSpeed(s) {
    this.speed = s;
    this.game?.setSpeed(s);
    this.renderSpeed();
    this.audio.click();
  }

  renderSpeed() {
    const g = this.game;
    const shown = g ? (g.paused ? 0 : g.speed) : this.speed;
    if (this.shownSpeed === `${shown}/${this.speed}`) return;
    this.shownSpeed = `${shown}/${this.speed}`;
    document.querySelectorAll('.speed button').forEach((b) => {
      const n = Number(b.dataset.speed);
      b.classList.toggle('on', n === shown);
      b.classList.toggle('pending', n === this.speed && n !== shown);
    });
  }

  // ---------------------------------------------------------------- messages

  toggleScoreboard() { if (this.game) this.scoreboard.toggle(this.game); }

  // Shows or hides the tower build panel on the right, freeing the view of the map.
  toggleTowerPanel() {
    const hidden = $('#right').classList.toggle('hidden');
    if (hidden) { $('#tooltip').classList.add('hidden'); this.toast('Tower panel hidden. Press B to show it.'); }
  }

  toast(text, kind = '') {
    const box = $('#toasts');
    while (box.children.length > 4) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    // Keep toasts above the selection console, whatever its current height.
    const sel = $('#selection');
    const selH = sel && !sel.classList.contains('hidden') ? sel.offsetHeight : 0;
    box.style.bottom = `${selH + 24}px`;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2700);
  }

  banner(title, sub, boss = false) {
    const b = $('#banner');
    b.innerHTML = `<h1>${esc(title)}</h1><p>${esc(sub)}</p>`;
    // Drop the banner lower while the boss spoils panel occupies the top centre.
    b.className = `${boss ? 'boss' : ''} ${$('#spoils') && !$('#spoils').classList.contains('hidden') ? 'low' : ''}`;
    void b.offsetWidth;
    b.classList.add('show');
  }

  hint(html) { $('#hint').innerHTML = html || ''; }

  // ---------------------------------------------------------------- per-frame

  update(dt) {
    const g = this.game;
    if (!g) return;
    this.tick += dt;
    $('#r-gold').textContent = fmt(Math.floor(g.gold));
    $('#r-tomes').textContent = g.tomes;
    $('#r-food').textContent = `${g.towers.size}`;
    const integrity = Math.max(0, g.lives) / g.maxLives * 100;
    $('#r-lives').textContent = `${Math.round(integrity)}%`;
    $('#r-livesbar').style.width = `${integrity}%`;
    $('.res.lives').classList.toggle('low', integrity < 30);
    $('#r-wave').textContent = g.level;
    $('#r-score').textContent = fmt(g.score);
    // Auto waves off: the bar stays empty while creeps are alive, then fills over the breather.
    const gap = g.autoWave ? ECON.waveGap + 10 : ECON.clearGap;
    const waiting = g.phase === 'running' && g.level < g.finalWave && (g.autoWave || g.activeWaves.length === 0);
    $('#r-timer').style.width = waiting ? `${Math.max(0, Math.min(1, 1 - g.nextWaveTimer / gap)) * 100}%` : '0%';
    $('#btn-next').disabled = g.level >= g.finalWave || g.isOver();
    $('#btn-finish').classList.toggle('hidden', g.isOver() || !g.secured());
    if (g.phase === 'prep') $('#btn-next').classList.add('pulse');
    this.renderSpeed();
    this.scoreboard.update(g, dt);

    if (this.tick > 0.2) {
      this.tick = 0;
      this.renderBuild();
      this.renderWaves();
      this.renderStash();
      this.renderSelection();
      this.renderAlert();
      this.renderSpoils();
    }
  }

  // ---------------------------------------------------------------- build panel

  availableTowers() {
    const g = this.game;
    if (g.cfg.mode === 'random') {
      const counts = {};
      for (const id of g.towerStash) counts[id] = (counts[id] || 0) + 1;
      return Object.entries(counts).map(([id, n]) => ({ def: TOWERS[id], count: n }));
    }
    // The shop lists only first tiers; higher tiers are reached through Upgrade on a built tower.
    return TOWER_LIST.filter((t) => t.element === this.element && t.tier === 0).map((def) => ({ def }));
  }

  renderBuild(force) {
    const g = this.game;
    const sig = [this.element, Math.floor(g.gold / 10), g.tomes, g.food, g.foodCap, JSON.stringify(g.research), g.towerStash.join(), this.placing].join('|');
    if (!force && sig === this.sigs.build) return;
    this.sigs.build = sig;
    const random = g.cfg.mode === 'random';

    // Tabs
    const tabs = $('#element-tabs');
    tabs.innerHTML = ELEMENT_IDS.map((e) => {
      const el = ELEMENTS[e];
      return `<button class="etab ${this.element === e ? 'on' : ''}" data-el="${e}" style="color:${el.css}" data-tip="${el.name} — research level ${g.research[e]}">${elementIcon(e)}<span class="lv">${g.research[e]}</span></button>`;
    }).join('') + (random ? `<button class="etab ${this.element === 'draft' ? 'on' : ''}" data-el="draft" style="color:#ffcf5a" data-tip="Your drafted towers">${pxi('ui-draft', '🂠')}<span class="lv">${g.towerStash.length}</span></button>` : '');
    tabs.querySelectorAll('.etab').forEach((b) => b.addEventListener('click', () => { this.element = b.dataset.el; this.audio.click(); this.renderBuild(true); }));

    // Header
    const head = $('#element-head');
    if (this.element === 'draft') {
      head.innerHTML = `<div><div class="eh-name" style="color:var(--gold)">Draft</div><div class="eh-lvl">${ECON.rollCount} new towers arrive each wave</div></div>
        <button class="btn" id="btn-reroll" data-tip="Replace your draft with new random towers.">Reroll · ${ECON.rerollCost} ${TOMES}</button>`;
      $('#btn-reroll').addEventListener('click', () => { g.command('reroll'); this.audio.research(); });
    } else {
      const el = ELEMENTS[this.element];
      const lv = g.research[this.element];
      const cost = g.researchCost(this.element);
      const maxed = lv >= ECON.maxElementLevel;
      head.innerHTML = `<div style="color:${el.css}"><div class="eh-name">${elementIcon(this.element)} ${el.name}</div>
          <div class="lvl-pips">${Array.from({ length: 15 }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>
        <button class="btn ${!maxed && g.tomes >= cost ? 'gold' : ''}" id="btn-research" ${maxed || g.tomes < cost ? 'disabled' : ''}
          data-tip="Research ${el.name}: unlocks higher tiers and rarer ${el.name} towers${random ? ' and makes them appear more often in your draft' : ''}.">
          ${maxed ? 'Mastered' : `Research · ${cost} ${TOMES}`}</button>`;
      $('#btn-research').addEventListener('click', () => g.command('research', { el: this.element }));
    }

    // Tower list
    const list = $('#tower-list');
    let items;
    if (random) {
      items = this.element === 'draft' ? this.availableTowers() : TOWER_LIST.filter((t) => t.element === this.element && t.tier === 0).map((def) => ({ def, catalog: true }));
      for (const it of items) preloadTowerModel(it.def);
    } else items = this.availableTowers();
    let html = '';
    let lastRarity = null;
    for (const { def, count, catalog } of items) {
      if (def.rarity !== lastRarity && this.element !== 'draft') { html += `<div class="group-label" style="color:${RARITIES[def.rarity].css}">${RARITIES[def.rarity].name}</div>`; lastRarity = def.rarity; }
      const locked = !random && g.research[def.element] < def.reqLevel;
      const poor = g.gold < def.totalCost || g.tomes < def.tomeCost || g.food + def.food > g.foodCap;
      const el = ELEMENTS[def.element];
      const r = RARITIES[def.rarity];
      const dps = Math.round(((def.damage[0] + def.damage[1]) / 2) / def.cd);
      html += `<div class="tcard ${locked ? 'locked' : ''} ${poor ? 'poor' : ''} ${catalog ? 'locked' : ''} ${this.placing === def.id ? 'active' : ''} ${this.flash?.id === def.id && performance.now() < this.flash.until ? 'flash' : ''}" data-id="${def.id}" data-tt="tower:${def.id}">
        <div class="ticon" style="border-color:${r.css};color:${el.css}">${towerIcon(def)}<span class="tier">${['I', 'II', 'III', 'IV', 'V', 'VI'][def.tier]}</span></div>
        <div><div class="tname">${esc(def.name)}${revealsInvisible(def) ? '<span class="reveal" data-tip="Reveals invisible creeps">👁</span>' : ''}${count > 1 ? ` <span style="color:var(--gold)">×${count}</span>` : ''}</div>
          <div class="tmeta"><span style="color:${ATTACK_TYPES[def.attack].css}">${ATTACK_TYPES[def.attack].name}</span> · ${dps} dps · ${def.range.toFixed(1)} rng</div></div>
        <div class="tcost">${locked ? `<span class="req">Lv ${def.reqLevel}</span>` : catalog ? '<span class="req">catalog</span>' : `${fmt(def.totalCost)} ${GOLD}`}${def.tomeCost ? `<small>${def.tomeCost} ${TOMES}</small>` : ''}</div>
      </div>`;
    }
    if (!items.length) html = `<div class="tmeta" style="padding:12px">No towers drafted yet. New towers arrive each wave.</div>`;
    list.innerHTML = html;
    list.querySelectorAll('.tcard').forEach((c) => c.addEventListener('click', () => {
      if (c.classList.contains('locked')) { this.audio.error(); return; }
      this.startPlacing(c.dataset.id);
    }));
  }

  // ---------------------------------------------------------------- pending perks

  // Compact toast listing every tower that still has a perk to choose.
  renderPerkQueue() {
    const g = this.game;
    const box = $('#perk-queue');
    const waiting = [...g.towers.values()].filter((t) => t.perkOffer);
    // Include the offer itself so choosing a perk (same level) refreshes the list.
    const sig = waiting.map((t) => `${t.uid}:${t.perks.length}:${t.perkOffer.join('/')}`).join();
    if (sig === this.sigs.perkQueue) return;
    this.sigs.perkQueue = sig;
    if (!waiting.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = `<div class="pq-title">✦ Perks to choose <span>${waiting.length}</span></div>
      <div class="pq-list">${waiting.map((t) => `<button class="pq-item" data-uid="${t.uid}" data-tip="Select this tower to pick its perk">
        <span style="color:${ELEMENTS[t.def.element].css}">${towerIcon(t.def)}</span>
        <b style="color:${RARITIES[t.def.rarity].css}">${esc(t.def.name)}</b><small>Level ${t.level}</small></button>`).join('')}</div>`;
    box.querySelectorAll('.pq-item').forEach((b) => b.addEventListener('click', () => {
      const t = g.towers.get(Number(b.dataset.uid));
      if (!t) return;
      this.audio.click();
      this.select({ type: 'tower', uid: t.uid });
      this.world.focus(t.x, t.z + 4);
    }));
  }

  // ---------------------------------------------------------------- boss spoils

  renderSpoils() {
    const g = this.game;
    const box = $('#spoils');
    const offer = g.spoils[0];
    if (!offer) { box.classList.add('hidden'); this.sigs.spoils = null; return; }
    const sig = `${g.spoils.length}|${offer.options.map((o) => o.item?.uid ?? o.type).join()}`;
    if (sig === this.sigs.spoils) return;
    this.sigs.spoils = sig;
    box.classList.remove('hidden');
    const card = (o, i) => {
      if (o.item) {
        const d = ITEMS[o.item.id];
        return `<button class="spoil r-${d.rarity}" data-spoil="${i}">
          <span class="sp-icon">${itemIcon(d)}</span><span class="sp-tag" style="color:${RARITIES[d.rarity].css}">${RARITIES[d.rarity].name} ${d.kind === 'oil' ? 'potion' : 'item'}</span>
          <b class="r-${d.rarity}">${esc(d.name)}</b><ul>${d.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></button>`;
      }
      const sp = SPOILS[o.type];
      return `<button class="spoil" data-spoil="${i}"><span class="sp-icon">${pxi(`spoil-${o.type}`, sp.icon)}</span><span class="sp-tag">Reward</span>
        <b>${sp.name}</b><ul><li>${esc(spoilText(o.type, o.value))}</li></ul></button>`;
    };
    box.innerHTML = `<div class="sp-head"><span class="sp-title">${offer.challenge ? '✪ Challenge Spoils' : '☠ Boss Spoils'}</span>
        <span class="sp-sub">Wave ${offer.level} · choose one reward</span>
        ${g.spoils.length > 1 ? `<span class="sp-count">${g.spoils.length} waiting</span>` : ''}</div>
      <div class="sp-list">${offer.options.map(card).join('')}</div>`;
    // One choice per offer: the buttons lock until the server answers, so a second click
    // cannot take a reward from the next offer.
    box.querySelectorAll('[data-spoil]').forEach((b) => b.addEventListener('click', () => {
      if (this.spoilPending) return;
      this.spoilPending = true;
      box.querySelectorAll('[data-spoil]').forEach((x) => { x.disabled = true; });
      b.classList.add('chosen');
      g.command('spoil', { idx: Number(b.dataset.spoil) });
    }));
  }

  // ---------------------------------------------------------------- invisible-enemy guide

  // Waves (active or the next two) carrying the Invisible trait.
  invisibleThreat() {
    const g = this.game;
    const waves = g.activeWaves.map((w) => w.def).concat(g.wavePreview(2)).filter((w) => w.level <= g.finalWave);
    return waves.find((w) => w.specials.includes('invisible')) || null;
  }

  renderAlert() {
    const g = this.game;
    const box = $('#alert');
    const threat = this.invisibleThreat();
    const unseen = g.creeps.filter((c) => c.alive && c.invisible && !c.revealed).length;
    const covered = g.hasRevealer();
    const show = threat && (!covered || unseen > 0) && this.alertDismissed !== threat.level;
    if (!show) { box.classList.add('hidden'); this.sigs.alert = null; return; }
    const active = g.activeWaves.some((w) => w.def === threat);
    const sig = [threat.level, covered, unseen, active, JSON.stringify(g.research), g.towerStash.join()].join('|');
    if (sig === this.sigs.alert && !box.classList.contains('hidden')) return;
    if (box.querySelector('button:hover')) return;
    this.sigs.alert = sig;
    box.classList.remove('hidden');
    box.classList.toggle('ok', covered);
    box.classList.toggle('urgent', !covered && active);
    const title = covered
      ? `${unseen} invisible creep${unseen === 1 ? '' : 's'} slipping past unseen`
      : active ? `Wave ${threat.level} is invisible — your towers cannot see it!` : `Invisible creeps on wave ${threat.level}`;
    const sub = covered
      ? 'Place another revealing tower so its detection radius covers more of the path.'
      : 'Towers can only attack invisible creeps inside a revealing tower\'s detection radius. Build one beside the path:';
    const options = REVEAL_FAMILIES.map((fid) => TOWERS[FAMILIES[fid].tiers[0]]);
    box.innerHTML = `<div class="al-head"><span class="al-eye">👁</span><div><div class="al-title">${title}</div><div class="al-sub">${sub}</div></div>
      <button class="al-close" data-tip="Dismiss for this wave">✕</button></div>
      <div class="al-towers">${options.map((d) => {
        const el = ELEMENTS[d.element];
        const locked = g.cfg.mode === 'random' ? !g.towerStash.some((id) => TOWERS[id].family === d.family) : g.research[d.element] < d.reqLevel;
        const note = g.cfg.mode === 'random' ? (locked ? 'not in draft' : 'in your draft') : locked ? `needs ${el.name} Lv ${d.reqLevel}` : `${d.totalCost} gold`;
        return `<button class="al-tower ${locked ? 'locked' : ''}" data-fam="${d.family}" data-tt="tower:${d.id}">
          <span style="color:${el.css}">${towerIcon(d)}</span><span><b>${esc(d.name)}</b><small>${RARITIES[d.rarity].name} ${el.name} · sees ${d.reveal.toFixed(1)} · ${note}</small></span></button>`;
      }).join('')}</div>`;
    box.querySelector('.al-close').addEventListener('click', () => { this.alertDismissed = threat.level; box.classList.add('hidden'); });
    box.querySelectorAll('.al-tower').forEach((b) => b.addEventListener('click', () => this.guideToFamily(b.dataset.fam)));
  }

  // Jump the build panel to a family and start placing it when possible.
  guideToFamily(fid) {
    const g = this.game;
    const f = FAMILIES[fid];
    if (g.cfg.mode === 'random') {
      const id = g.towerStash.find((x) => TOWERS[x].family === fid);
      this.element = 'draft';
      this.renderBuild(true);
      if (id) { this.startPlacing(id); this.flashCard(id); }
      else this.toast(`${TOWERS[f.tiers[0]].name} is not in your draft — reroll or research ${ELEMENTS[f.element].name}`, 'warn');
      return;
    }
    this.element = f.element;
    this.renderBuild(true);
    // Only a family's first tier can be built; higher tiers come from upgrading it.
    const d = TOWERS[f.tiers[0]];
    if (g.research[d.element] < d.reqLevel) {
      this.toast(`Research ${ELEMENTS[f.element].name} to level ${d.reqLevel} to unlock ${d.name}`, 'warn');
      this.flashCard(d.id);
      return;
    }
    this.startPlacing(d.id);
    this.flashCard(d.id);
    this.hint('Place the revealing tower where its <b>blue detection ring</b> covers the path · <b>Right click</b> to cancel');
  }

  flashCard(id) {
    this.flash = { id, until: performance.now() + 3000 };
    this.renderBuild(true);
    document.querySelector(`.tcard[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  startPlacing(id) {
    if (this.placing === id) { this.stopPlacing(); return; }
    this.placing = id;
    this.select(null);
    this.world.setGhost(TOWERS[id]);
    this.audio.click();
    this.hint('<b>Left click</b> to build · <b>Shift</b> to keep placing · <b>Right click</b> / <b>Esc</b> to cancel');
    this.sigs.build = null;
  }

  stopPlacing() {
    this.placing = null;
    this.world.setGhost(null);
    this.hint('');
    this.sigs.build = null;
  }

  // ---------------------------------------------------------------- waves

  renderWaves(force) {
    const g = this.game;
    const active = g.activeWaves.map((w) => w.def);
    const upcoming = g.wavePreview(3).filter((w) => w.level <= g.finalWave);
    const sig = [...active, ...upcoming].map((w) => w.level).join(',') + '|' + g.activeWaves.map((w) => w.alive).join(',');
    if (!force && sig === this.sigs.waves) return;
    this.sigs.waves = sig;
    const card = (w, isActive, alive) => {
      const armor = ARMOR_TYPES[w.armor];
      const weak = strongVs(w.armor);
      const counts = {};
      for (const s of w.list) counts[s] = (counts[s] || 0) + 1;
      const comp = Object.entries(counts).map(([s, n]) => `${n} ${SIZE_ICON[s]}`).join(' + ');
      const size = w.challenge ? 'challenge' : w.size;
      return `<div class="wave-card ${isActive ? 'active' : ''} ${w.challenge ? 'challenge' : ''}" data-tt="wave:${w.level}">
        <div class="wc-top"><span class="wc-lvl">${w.level}</span><span class="wc-size" style="color:${size === 'boss' ? '#ff7a5a' : size === 'air' ? '#7fb8ff' : size === 'challenge' ? '#ffd34a' : '#ddd'}">${SIZE_LABEL[size]}</span>
          <span class="wc-hp">${isActive ? `${alive} left` : `${fmt(w.hp * SIZES[w.list[0]].hp)} hp`}</span></div>
        <div class="wc-row"><span class="chip" style="color:${RACES[w.race].css}">${RACES[w.race].name}</span>
          <span class="chip" style="color:${armor.css}" data-tt="armor:${w.armor}">${armor.name}</span><span class="weak">${comp}</span></div>
        ${w.specials.length ? `<div class="wc-row">${w.specials.map((s) => `<span class="chip" style="color:${SPECIALS[s].css}" data-tt="special:${s}">${SPECIALS[s].name}</span>`).join('')}</div>` : ''}
        <div class="wc-row weak">Weak to: ${weak.map((a) => `<b style="color:${ATTACK_TYPES[a].css}">${ATTACK_TYPES[a].name}</b>`).join(', ')}</div>
      </div>`;
    };
    $('#wave-list').innerHTML = g.activeWaves.map((w) => card(w.def, true, w.alive)).join('') + upcoming.map((w) => card(w, false)).join('');
  }

  // ---------------------------------------------------------------- items

  renderStash(force) {
    const g = this.game;
    // Auto transmute can consume items that were picked for a manual transmute.
    for (const uid of this.transmuteSel) if (!g.stash.some((i) => i.uid === uid)) this.transmuteSel.delete(uid);
    const sig = g.stash.map((i) => i.uid).join(',') + '|' + this.selectedItem + '|' + [...this.transmuteSel].join(',');
    if (!force && sig === this.sigs.stash) return;
    this.sigs.stash = sig;
    $('#stash-count').textContent = `${g.stash.length}/${ECON.stashSize}`;
    const slots = [];
    for (let i = 0; i < Math.max(18, Math.min(ECON.stashSize, Math.ceil((g.stash.length + 1) / 6) * 6)); i++) {
      const it = g.stash[i];
      if (!it) { slots.push('<div class="slot empty"></div>'); continue; }
      const d = ITEMS[it.id];
      slots.push(`<div class="slot r-${d.rarity} ${this.selectedItem === it.uid ? 'sel' : ''} ${this.transmuteSel.has(it.uid) ? 'tsel' : ''}" draggable="true" data-uid="${it.uid}" data-tt="item:${it.id}:${it.uid}">${itemIcon(d)}${d.kind !== 'equip' ? `<span class="kind">${d.kind === 'oil' ? 'OIL' : 'USE'}</span>` : ''}</div>`);
    }
    const box = $('#stash');
    box.innerHTML = slots.join('');
    box.querySelectorAll('.slot[data-uid]').forEach((el) => {
      const uid = Number(el.dataset.uid);
      el.addEventListener('click', (e) => {
        this.audio.click();
        if (e.shiftKey) {
          if (this.transmuteSel.has(uid)) this.transmuteSel.delete(uid); else if (this.transmuteSel.size < 3) this.transmuteSel.add(uid);
          this.renderStash(true);
          return;
        }
        const d = ITEMS[g.stash.find((i) => i.uid === uid).id];
        if (d.kind === 'consumable') { g.command('use', { item: uid }); return; }
        if (this.selection?.type === 'tower') {
          const t = g.towers.get(this.selection.uid);
          if (t) { g.command('equip', { item: uid, tower: t.uid }); this.selectedItem = null; this.hint(''); this.renderStash(true); return; }
        }
        this.selectedItem = this.selectedItem === uid ? null : uid;
        this.hint(this.selectedItem ? 'Click a tower to give it this item · <b>Right click</b> to cancel' : '');
        this.renderStash(true);
      });
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/item', String(uid)); this.dragItem = uid; });
      el.addEventListener('dragend', () => { this.dragItem = null; });
    });
  }

  // ---------------------------------------------------------------- selection

  select(sel) {
    this.selection = sel;
    this.sigs.sel = null;
    this.renderSelection(true);
  }

  renderSelection(force) {
    const g = this.game;
    const box = $('#selection');
    const sel = this.selection;
    if (!sel) { box.classList.add('hidden'); this.sigs.sel = null; return; }
    if (sel.type === 'tower') {
      const t = g.towers.get(sel.uid);
      if (!t) { this.select(null); return; }
      const sig = [t.def.id, t.level, Math.floor(t.xp), t.kills, Math.floor(t.damageDealt / 100), t.items.map((i) => i?.uid).join(), t.priority, Math.floor(g.gold / 10), g.tomes, JSON.stringify(t.oil),
        Math.floor(t.mana || 0), t.actives.map((a) => `${Math.ceil(a.cd * 4)}${a.auto}`).join(),
        g.itemActives(t).map((a) => `${Math.ceil(a.cd * 4)}${a.auto}${a.item.state?.charges ?? ''}`).join(), t.buffs.map((b) => b.key).join(),
        t.perks.join(), (t.perkOffer || []).join(), g.itemSlots(), g.trainLocked()].join('|');
      if (!force && sig === this.sigs.sel) return;
      // Rebuilding under the pointer swallows the click being made, so a mere change of
      // numbers waits for the pointer; an event's redraw (signature cleared) does not.
      if (!force && this.sigs.sel !== null && box.querySelector('button:hover')) return;
      this.sigs.sel = sig;
      box.classList.remove('hidden');
      this._renderTower(box, t);
    } else {
      const c = g.creeps.find((x) => x.uid === sel.uid);
      if (!c) { this.select(null); return; }
      box.classList.remove('hidden');
      this._renderCreep(box, c);
    }
  }

  _renderTower(box, t) {
    const g = this.game;
    const d = t.def, s = t.stats, el = ELEMENTS[d.element], r = RARITIES[d.rarity];
    const next = nextTier(d.id);
    const itemActs = g.itemActives(t);
    const upErr = next ? g.upgradeCheck(t) : 'Max tier';
    const need = t.level < TOWER_MAX_LEVEL ? xpForLevel(t.level) : 1;
    const xpPct = t.level >= TOWER_MAX_LEVEL ? 100 : (t.xp / need) * 100;
    const prios = [['first', 'First'], ['last', 'Last'], ['strong', 'Strong'], ['weak', 'Weak']];
    const oil = Object.keys(t.oil).length ? `<div class="abil" style="color:#ffcf8a">${describeMods(t.oil).map((x) => `<div>Potion: ${x}</div>`).join('')}</div>` : '';
    box.innerHTML = `
      <div class="sel-portrait" style="border-color:${r.css};color:${el.css}">${towerIcon(d, 'big')}</div>
      <div>
        <div class="sel-title"><h2 style="color:${r.css}">${esc(d.name)}</h2>
          <span class="sub">${r.name} ${el.name} · Tier ${d.tier + 1}/${d.tierCount} · Level ${t.level}${t.level >= TOWER_MAX_LEVEL ? ' (max)' : ''}</span></div>
        <div class="xpbar" data-tip="Experience ${Math.floor(t.xp)} / ${need}"><div style="width:${xpPct}%"></div></div>
        ${t.maxMana ? `<div class="manabar" data-tip="Mana ${Math.floor(t.mana)} / ${Math.round(t.maxMana)} (+${(t.manaRegen * (1 + (s.manaRegen || 0))).toFixed(1)}/s)"><div style="width:${(t.mana / t.maxMana) * 100}%"></div></div>` : ''}
        <div class="stats">
          <div data-tip="${esc(`Damage per attack: base ${fmt(d.damage[0])}–${fmt(d.damage[1])} ×${s.levelMult.toFixed(2)} from level${s.damageMult / s.levelMult !== 1 ? `, ${pctSigned(s.damageMult / s.levelMult - 1)} damage bonus` : ''}${s.flatDamage ? `, +${fmt(s.flatDamage)} flat` : ''}. Damage bonuses also raise spells that scale off attack damage, not flat spell damage.`)}"><span>Attack dmg</span><b>${fmt(s.dmgMin) === fmt(s.dmgMax) ? fmt(s.dmgMin) : `${fmt(s.dmgMin)}–${fmt(s.dmgMax)}`}</b></div>
          <div><span>DPS</span><b>${fmt(s.dps)}</b></div>
          <div><span>Cooldown</span><b>${s.cd.toFixed(2)}s</b></div>
          <div><span>Range</span><b>${s.range.toFixed(1)}</b></div>
          <div><span>Attack type</span><b style="color:${ATTACK_TYPES[d.attack].css}">${ATTACK_TYPES[d.attack].name}</b></div>
          <div data-tip="Attack crit: chance and damage multiplier."><span>Crit</span><b>${Math.round(s.crit * 100)}% ×${s.critMult.toFixed(1)}</b></div>
          ${this._spellStats(t)}
          <div><span>Kills</span><b>${t.kills}</b></div>
          <div><span>Dealt</span><b>${fmt(t.damageDealt)}</b></div>
          ${this._extraStats(s)}
        </div>
        <div class="abil">${d.modLines.map((l) => `<div>${esc(l)}</div>`).join('')}${(t.abil || d.abilLines).map((l) => `<div>${nowHtml(l)}</div>`).join('')}
          ${d.pending.length ? `<div class="pending" data-tip="This ability exists in the original YouTD and will be ported in a later batch.">Not yet ported: ${esc(d.pending.join(', '))}</div>` : ''}</div>${oil}
        ${t.perkOffer ? `<div class="perk-offer" style="--glow-at:${-((performance.now() / 1000) % 1.6).toFixed(2)}s"><div class="po-title">Level ${PERK_LEVELS[t.perks.length]} perk: choose one</div>
          <div class="po-list">${t.perkOffer.map((id) => `<button class="perk" data-perk="${id}" ${this.perkPending === t.uid ? 'disabled' : ''}><span>${pxi(`perk-${id}`, PERKS[id].icon)}</span><b>${PERKS[id].name}</b><small>${PERKS[id].desc}</small></button>`).join('')}</div></div>` : ''}
        ${t.perks.length ? `<div class="perks">${t.perks.map((id) => `<span data-tip="${esc(PERKS[id].desc)}">${pxi(`perk-${id}`, PERKS[id].icon)} ${PERKS[id].name}</span>`).join('')}
          ${PERK_LEVELS.filter((l) => l > t.level).slice(0, 1).map((l) => `<em>next perk at level ${l}</em>`).join('')}</div>` : t.perkOffer ? '' : `<div class="perks"><em>First perk at level ${PERK_LEVELS[0]}</em></div>`}
        ${t.buffs.length ? `<div class="buffs">${t.buffs.map((b) => `<span data-tip="${esc(describeMods(b.mods).join(', '))}">${esc(b.label || b.key)} ${Math.ceil(b.t)}s</span>`).join('')}</div>` : ''}
        <div class="sel-bottom">
          <div class="islots">${t.items.map((it, i) => i >= g.itemSlots() && !it
            ? `<div class="slot empty locked" data-tip="Unlocks at wave ${g.slotUnlockWave(i)} for every tower.">${pxi('ui-lock', '🔒')}</div>`
            : it
            ? `<div class="slot r-${ITEMS[it.id].rarity}" data-slot="${i}" data-tt="item:${it.id}:${it.uid}">${itemIcon(ITEMS[it.id])}</div>`
            : `<div class="slot empty" data-slot="${i}" data-tip="Empty item slot. Click an item in your stash, or drag one here."></div>`).join('')}</div>
          ${t.actives.length || itemActs.length ? `<div class="actives">${t.actives.map((a, i) => `<button class="act ${a.auto ? 'auto' : ''} ${t.mana < a.def.mana ? 'nomana' : ''}" data-act="${i}"
              data-tip="${esc(`${a.def.name} — ${a.def.desc} (${a.def.mana} mana, ${a.def.cd}s cooldown).${t.actNow?.[i]?.length ? ` Now: ${t.actNow[i].join(', ')}.` : ''} Click to cast [${'FG'[i]}], right-click to toggle autocast.`)}">
              ${pxi(`skill-${a.def.id}`, a.def.icon)}<span class="key">${'FG'[i]}</span><span class="mana">${a.def.mana}</span>
              <span class="cdsweep" style="--cd:${a.cd > 0 ? (a.cd / a.def.cd) * 360 : 0}deg"></span></button>`).join('')}${itemActs.map((a, i) => `<button class="act item-act r-${ITEMS[a.item.id].rarity} ${a.auto ? 'auto' : ''}" data-iact="${i}"
              data-tip="${esc(`${ITEMS[a.item.id].name}: ${a.proc.desc}`)}">
              ${a.proc.pxi ? pxi(a.proc.pxi, a.proc.icon) : a.proc.icon || itemIcon(ITEMS[a.item.id])}${a.item.state?.charges != null ? `<span class="mana">${a.item.state.charges}</span>` : ''}
              <span class="cdsweep" style="--cd:${a.cd > 0 && a.proc.icd > 1 ? (a.cd / a.proc.icd) * 360 : 0}deg"></span></button>`).join('')}</div>` : ''}
          <div class="prio">${prios.map(([k, n]) => `<button data-prio="${k}" class="${t.priority === k ? 'on' : ''}" data-tip="Target the ${n.toLowerCase()} creep in range">${n}</button>`).join('')}</div>
          <div class="sel-actions">
            ${next ? `<button class="btn ${upErr ? '' : 'gold'}" id="btn-upgrade" ${upErr ? 'disabled' : ''} data-tt="tower:${next.id}">Upgrade [U] · ${fmt(next.cost)} ${GOLD}${next.tomeCost ? ` ${next.tomeCost} ${TOMES}` : ''}</button>` : ''}
            ${t.level < TOWER_MAX_LEVEL && g.trainLocked() ? `<button class="btn" id="btn-train" disabled data-tip="Training unlocks at wave ${g.trainUnlockWave()}. Until then, towers level from kills.">Train · wave ${g.trainUnlockWave()}</button>` : ''}
            ${t.level < TOWER_MAX_LEVEL && !g.trainLocked() ? `<button class="btn" id="btn-train" ${g.gold < g.trainCost(t) ? 'disabled' : ''} data-tip="Spend gold to train this tower: +${Math.round(ECON.trainXpPct * 100)}% of a level's experience. The cost rises with level. [T]">Train · ${fmt(g.trainCost(t))}</button>` : ''}
            ${t.level < TOWER_MAX_LEVEL && !g.trainLocked() ? `<button class="btn" id="btn-train-max" ${g.gold < g.trainCost(t) ? 'disabled' : ''} data-tip="Train repeatedly with the gold you have, up to level ${TOWER_MAX_LEVEL}. [Shift+T]">Train Max</button>` : ''}
            <button class="btn danger" id="btn-sell" data-tip="Sell for ${Math.floor(t.invested * ECON.sellRefund)} gold. Items return to your stash. [X]">Sell · ${fmt(Math.floor(t.invested * ECON.sellRefund))}</button>
          </div>
        </div>
      </div>`;
    box.querySelectorAll('[data-act]').forEach((b) => {
      const i = Number(b.dataset.act);
      b.addEventListener('click', () => { g.command('cast', { tower: t.uid, idx: i }); this.sigs.sel = null; });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); const on = !t.actives[i].auto; g.command('autocast', { tower: t.uid, idx: i }); this.toast(`Autocast ${on ? 'on' : 'off'}: ${t.actives[i].def.name}`); this.audio.click(); });
    });
    box.querySelectorAll('[data-iact]').forEach((b) => {
      const i = Number(b.dataset.iact);
      b.addEventListener('click', () => { g.command('castItem', { tower: t.uid, idx: i }); this.audio.click(); });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); const on = !itemActs[i].auto; g.command('itemAuto', { tower: t.uid, idx: i }); this.toast(`Autocast ${on ? 'on' : 'off'}: ${itemActs[i].proc.name}`); this.audio.click(); });
    });
    box.querySelectorAll('[data-prio]').forEach((b) => b.addEventListener('click', () => { g.command('priority', { tower: t.uid, prio: b.dataset.prio }); this.audio.click(); }));
    box.querySelectorAll('.islots .slot').forEach((sl) => {
      const i = Number(sl.dataset.slot);
      sl.addEventListener('click', () => {
        if (this.selectedItem) { g.command('equip', { item: this.selectedItem, tower: t.uid, slot: i }); this.selectedItem = null; this.hint(''); this.renderStash(true); }
        else if (t.items[i]) { g.command('unequip', { tower: t.uid, slot: i }); this.audio.click(); }
      });
      sl.addEventListener('dragover', (e) => e.preventDefault());
      sl.addEventListener('drop', (e) => {
        e.preventDefault();
        const uid = Number(e.dataTransfer.getData('text/item'));
        if (uid) g.command('equip', { item: uid, tower: t.uid, slot: i });
      });
    });
    $('#btn-upgrade')?.addEventListener('click', () => this.upgradeSelected());
    $('#btn-sell').addEventListener('click', () => this.sellSelected());
    $('#btn-train')?.addEventListener('click', () => this.trainSelected());
    $('#btn-train-max')?.addEventListener('click', () => this.trainSelected(true));
    box.querySelectorAll('[data-perk]').forEach((b) => b.addEventListener('click', () => {
      if (this.perkPending === t.uid) return;
      this.perkPending = t.uid;
      box.querySelectorAll('[data-perk]').forEach((x) => { x.disabled = true; });
      b.classList.add('chosen');
      g.command('perk', { tower: t.uid, perk: b.dataset.perk });
      this.audio.upgrade();
    }));
  }

  // Spell damage bonus and spell crit, kept apart from attack damage: shown for towers
  // whose abilities deal spell damage, or once something gives a spell bonus.
  _spellStats(t) {
    const s = t.stats;
    const hasSpell = t.def.spell || s.spell || s.spellCritMult;
    if (!hasSpell) return '';
    return `<div data-tip="Bonus to all spell damage from this tower, flat or attack-based."><span>Spell dmg</span><b>${pctSigned(s.spell)}</b></div>
          <div data-tip="Spell crit: chance and damage multiplier. Multicrit applies to attacks only."><span>Spell crit</span><b>${Math.round(s.spellCrit * 100)}% ×${(1.5 + (s.spellCritMult || 0)).toFixed(1)}</b></div>`;
  }

  // Stats that perks, items and buffs change but most towers leave at their neutral
  // value; a cell appears only once something moves it.
  _extraStats(s) {
    const pct = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
    const cells = [
      ['Dmg bonus', Math.abs(s.damageMult / s.levelMult - 1) > 0.005, pct(s.damageMult / s.levelMult - 1), 'Bonus to attack damage from perks, items, buffs and kills, on top of the level curve. Raises spells that scale off attack damage, not flat spell damage.'],
      ['Multicrit', s.multicrit > 1, `×${s.multicrit}`, 'Crits per attack can stack up to this many times.'],
      ['Targets', s.targets > 1, s.targets, 'Creeps hit per attack.'],
      ['Trigger', s.trigger, pct(s.trigger), 'Chance bonus for every proc.'],
      ['Recharge', s.cdr, pct(s.cdr), 'Abilities recharge faster.'],
      ['Mana reg', s.manaRegen, pct(s.manaRegen), 'Mana regeneration.'],
      ['Buff dur', s.buffDur, pct(s.buffDur), 'Buffs from this tower last longer.'],
      ['Bounty', s.bounty, pct(s.bounty), 'Gold from kills.'],
      ['Item find', s.itemFind, pct(s.itemFind), 'Item drop chance.'],
      ['XP', s.xp, pct(s.xp), 'Experience gained.'],
      ['vs Boss', s.vsBoss, pct(s.vsBoss), 'Damage against bosses.'],
      ['vs Champ', s.vsChampion, pct(s.vsChampion), 'Damage against champions.'],
      ['vs Mass', s.vsMass, pct(s.vsMass), 'Damage against mass waves.'],
      ['vs Air', s.vsAir, pct(s.vsAir), 'Damage against air creeps.'],
    ];
    return cells.filter(([, show]) => show).map(([n, , v, tip]) => `<div data-tip="${esc(tip)}"><span>${n}</span><b>${v}</b></div>`).join('');
  }

  _renderCreep(box, c) {
    const armor = ARMOR_TYPES[c.armorType];
    const eff = this.game.effectiveArmor(c);
    const k = Math.max(0, c.hp / c.maxHp);
    box.innerHTML = `
      <div class="sel-portrait" style="border-color:${RACES[c.race].css};color:${RACES[c.race].css}">${SIZE_ICON[c.size]}</div>
      <div>
        <div class="sel-title"><h2>${RACES[c.race].name} ${SIZE_LABEL[c.size]}</h2><span class="sub">Wave ${c.level}</span></div>
        <div class="hpbar"><div style="width:${k * 100}%;background:hsl(${k * 120},80%,45%)"></div><span>${fmt(c.hp)} / ${fmt(c.maxHp)}${c.shield > 0 ? ` (+${fmt(c.shield)} shield)` : ''}</span></div>
        <div class="stats">
          <div><span>Armor</span><b style="color:${armor.css}">${armor.name} ${Math.round(eff)}</b></div>
          <div><span>Speed</span><b>${(c.speed * (1 - Math.max(c.slow, c.auraSlow))).toFixed(1)}</b></div>
          <div><span>Slowed</span><b>${Math.round(Math.max(c.slow, c.auraSlow) * 100)}%</b></div>
          <div><span>Cursed</span><b>${Math.round(c.curse * 100)}%</b></div>
        </div>
        <div class="abil">${c.specials.map((s) => `<div style="color:${SPECIALS[s].css}">${SPECIALS[s].name}: ${SPECIALS[s].desc}</div>`).join('') || '<div>No special traits.</div>'}
          <div>Weak to ${strongVs(c.armorType).map((a) => ATTACK_TYPES[a].name).join(', ')}.</div></div>
      </div>`;
  }

  castSelected(i) {
    const t = this.selection?.type === 'tower' && this.game.towers.get(this.selection.uid);
    if (t && t.actives[i]) this.game.command('cast', { tower: t.uid, idx: i });
  }

  trainSelected(max = false) {
    const g = this.game;
    const t = this.selection?.type === 'tower' && g.towers.get(this.selection.uid);
    if (!t) return;
    const before = t.level;
    const gold = g.gold;
    if (!max) { g.command('train', { tower: t.uid }); return; }
    g.command('trainMax', { tower: t.uid });
    // The levels bought show once the server's answer has arrived.
    clearTimeout(this.trainToast);
    this.trainToast = setTimeout(() => {
      if (this.game === g && g.towers.get(t.uid) === t && t.level > before) this.toast(`Trained to level ${t.level} (+${t.level - before}) · ${fmt(gold - g.gold)} gold`, 'gold');
    }, 700);
  }

  upgradeSelected() {
    const t = this.selection?.type === 'tower' && this.game.towers.get(this.selection.uid);
    if (t) { this.game.command('upgrade', { tower: t.uid }); this.sigs.sel = null; }
  }

  sellSelected() {
    const t = this.selection?.type === 'tower' && this.game.towers.get(this.selection.uid);
    if (t) { this.game.command('sell', { tower: t.uid }); this.select(null); }
  }

  // ---------------------------------------------------------------- tooltips

  richTip(key) {
    const [kind, id] = key.split(':');
    const g = this.game;
    if (kind === 'tower') {
      const d = TOWERS[id];
      const el = ELEMENTS[d.element], r = RARITIES[d.rarity], at = ATTACK_TYPES[d.attack];
      const good = Object.entries(DAMAGE_MATRIX[d.attack]).filter(([, v]) => v >= 1.5).map(([a]) => ARMOR_TYPES[a].name);
      const bad = Object.entries(DAMAGE_MATRIX[d.attack]).filter(([, v]) => v <= 0.6).map(([a]) => ARMOR_TYPES[a].name);
      const dps = ((d.damage[0] + d.damage[1]) / 2) / d.cd;
      const req = g && g.research[d.element] < d.reqLevel ? `<div class="bad">Requires ${el.name} research level ${d.reqLevel}</div>` : '';
      return `<h4 style="color:${r.css};display:flex;align-items:center;gap:6px"><span style="color:${el.css}">${towerIcon(d)}</span>${esc(d.name)}</h4>
        <div class="tt-sub"><span style="color:${el.css}">${elementIcon(d.element)} ${el.name}</span> · ${r.name} · Tier ${d.tier + 1} of ${d.tierCount} · ${d.slots} item slots</div>
        <div class="tt-grid">
          <span>Attack</span><b style="color:${at.css}">${at.name}</b>
          <span>Damage</span><b>${d.damage[0]}–${d.damage[1]} every ${d.cd}s (${Math.round(dps)} dps)</b>
          <span>Range</span><b>${d.range.toFixed(1)}</b>
          <span>Cost</span><b>${d.totalCost} gold total${d.tier ? ` (${d.cost} to upgrade)` : ''}${d.tomeCost ? `, ${d.tomeCost} tomes` : ''}</b>
          ${good.length ? `<span>Strong vs</span><b class="good">${good.join(', ')}</b>` : ''}
          ${bad.length ? `<span>Weak vs</span><b class="bad">${bad.join(', ')}</b>` : ''}
        </div>
        ${d.modLines.length || d.abilLines.length ? `<div style="margin-top:6px">${[...d.modLines, ...d.abilLines].map((l) => `<div>◆ ${esc(l)}</div>`).join('')}</div>` : ''}
        ${d.pending.length ? `<div class="bad" style="margin-top:4px">Not yet ported: ${esc(d.pending.join(', '))}</div>` : ''}
        ${(d.actives || []).map((a) => `<div style="margin-top:4px;color:#9fd0ff">${pxi(`skill-${a.id}`, a.icon)} <b>${esc(a.name)}</b> (active, ${a.mana} mana, ${a.cd}s): ${esc(a.desc)}</div>`).join('')}
        ${req}<div class="tt-lore">Original YouTD tower by ${esc(d.author)}.</div>`;
    }
    if (kind === 'item') {
      const d = ITEMS[id];
      const uid = Number(key.split(':')[2]);
      const inst = uid && (g.stash.find((i) => i.uid === uid) || [...g.towers.values()].flatMap((t) => t.items).find((i) => i?.uid === uid));
      const grown = inst?.bound ? `<div class="good" style="margin-top:4px">Grown so far: ${describeMods(inst.bound).join(', ')}</div>` : '';
      const r = RARITIES[d.rarity];
      return `<h4 style="color:${r.css};display:flex;align-items:center;gap:6px">${itemIcon(d)}${esc(d.name)}</h4><div class="tt-sub">${r.name} ${d.kind === 'equip' ? 'equipment' : d.kind}</div>
        ${d.lines.map((l) => `<div>${esc(l)}</div>`).join('')}
        ${grown}${d.kind === 'equip' ? '<div class="tt-sub" style="margin-top:6px">Shift-click to select for Transmute.</div>' : ''}
        ${d.author ? `<div class="tt-lore">Original YouTD item by ${esc(d.author)}.</div>` : ''}`;
    }
    if (kind === 'special') {
      const s = SPECIALS[id];
      return `<h4 style="color:${s.css}">${s.name}</h4><div>${esc(s.desc)}</div>`;
    }
    if (kind === 'armor') {
      const a = ARMOR_TYPES[id];
      const rows = Object.keys(ATTACK_TYPES).map((at) => {
        const v = DAMAGE_MATRIX[at][id];
        return `<span style="color:${ATTACK_TYPES[at].css}">${ATTACK_TYPES[at].name}</span><b class="${v >= 1.5 ? 'good' : v <= 0.6 ? 'bad' : ''}">${Math.round(v * 100)}%</b>`;
      }).join('');
      return `<h4 style="color:${a.css}">${a.name} armor</h4><div class="tt-sub">Damage taken from each attack type</div><div class="tt-grid">${rows}</div>`;
    }
    if (kind === 'wave') {
      const lvl = Number(id);
      const w = g.activeWaves.map((x) => x.def).concat(g.wavePreview(6)).find((x) => x.level === lvl);
      if (!w) return '';
      return `<h4>Wave ${w.level}${w.challenge ? ' · Challenge' : ''}</h4>
        <div class="tt-sub">${RACES[w.race].name} · ${ARMOR_TYPES[w.armor].name} armor (${w.armorValue}) · ${w.list.length} creeps</div>
        <div class="tt-grid"><span>Base health</span><b>${fmt(w.hp)}</b>
        ${Object.entries(w.list.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {})).map(([s, n]) => `<span>${n}× ${SIZES[s].name}</span><b>${fmt(w.hp * SIZES[s].hp)} hp · ${SIZES[s].leak}% leak</b>`).join('')}
        </div>${w.challenge ? '<div class="tt-lore">Challenge creeps never damage the portal. Deal as much damage as you can for gold, items and score.</div>' : ''}`;
    }
    return '';
  }

  // ---------------------------------------------------------------- end screen

  // delay (ms) holds the screen back; status updates that arrive meanwhile are kept.
  showEnd(sum, result, profile, verify = null, delay = 0) {
    clearTimeout(this.endTimer);
    if (delay > 0) {
      this.endPending = { sum, result, profile, verify };
      this.endTimer = setTimeout(() => {
        const p = this.endPending;
        this.endPending = null;
        if (p) this.showEnd(p.sum, p.result, p.profile, p.verify);
      }, delay);
      return;
    }
    this.endPending = null;
    (this.endScreen ||= new EndScreen()).show(sum, result, profile, verify);
  }
}
