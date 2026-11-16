// Entry point: menu, game lifecycle, input routing and the main loop.

import { World } from './world/world.js';
import { MAPS, DEFAULT_MAP } from './world/environment.js';
import { HUD } from './ui/hud.js';
import { Audio } from './audio/audio.js';
import { DIFFICULTIES, MODES, LENGTHS, MODIFIERS, ACHIEVEMENT_BY_ID, UNLOCKS } from './catalog/index.js';
import { unlockedSet } from './meta/achievements.js';
import { esc, pxi } from './ui/util.js';
import { Hall } from './ui/hall.js';
import { MUSIC_TRACKS } from './catalog/music-tracks.js';
import { loadProfile, recordKey } from './meta/profile.js';
import { Online } from './online/online.js';
import { PlayClient } from './net/play.js';
import { AccountPanel } from './ui/account.js';
import { Boards } from './ui/boards.js';

const $ = (s) => document.querySelector(s);

const SETTINGS_KEY = 'youtd-reforged-settings';
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

const settings = load(SETTINGS_KEY, { uiScale: 1, sfx: 0.6, music: 0.45, dmg: true, edge: true, bloom: true, shadows: true, quality: 'high', difficulty: 'medium', mode: 'build', length: 'full', map: DEFAULT_MAP, autoWave: false, god: 'off' });

const world = new World($('#app'), $('#overlay'));
world.setMap(settings.map);
const audio = new Audio();
const hud = new HUD(world, audio);
let game = null;      // the GameView of the run on screen
let unbindWorld = null;
let pendingBuild = null; // { c, r, keep } until the tower built there shows up

// The account (guest or signed in). Its profile, built by the server from the runs it
// played, decides unlocks; the copy in this browser is shown while offline.
const online = new Online();
const activeProfile = () => online.profile || loadProfile().profile;

// Runs are played on the server and drawn from its stream. On the dev server,
// `/?local=1` runs them in the page instead (src/dev/local-play.js; never in a build).
// Listeners are registered with onPlay and attached to whichever client is used.
let play = new PlayClient();
const playHandlers = [];
const onPlay = (type, fn) => playHandlers.push([type, fn]);

// Interface scale follows the window (1600x900 is the design size), times the player's preference.
function applyUiScale() {
  const auto = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
  const s = Math.max(0.8, Math.min(2, auto * settings.uiScale));
  document.documentElement.style.setProperty('--s', s.toFixed(3));
}
window.addEventListener('resize', applyUiScale);

function applySettings() {
  applyUiScale();
  audio.setVolumes(settings.sfx, settings.music);
  world.fx.textEnabled = settings.dmg;
  world.edgeScroll = settings.edge;
  world.bloom.enabled = settings.bloom;
  world.sun.castShadow = settings.shadows;
  world.setQuality(settings.quality);
  save(SETTINGS_KEY, settings);
}
applySettings();

// ---------------------------------------------------------------- menu

function renderChoices(id, defs, key, onChange) {
  const box = $(id);
  box.style.setProperty('--n', Math.min(Object.keys(defs).length, 5));
  box.innerHTML = Object.values(defs).map((d) => `<button class="choice ${settings[key] === d.id ? 'on' : ''}" data-v="${d.id}"><b>${d.name}</b><small>${d.desc}</small></button>`).join('');
  box.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
    settings[key] = b.dataset.v;
    save(SETTINGS_KEY, settings);
    renderChoices(id, defs, key, onChange);
    onChange?.(b.dataset.v);
    renderMods();
    renderBest();
  }));
}
// The modifiers that will actually apply: known ids the profile has unlocked (God mode ignores locks).
function activeModifiers(unlocked = unlockedSet(activeProfile()).modifiers) {
  const picked = Array.isArray(settings.modifiers) ? settings.modifiers : [];
  return picked.filter((m) => MODIFIERS[m] && (settings.god === 'on' || unlocked.has(m)));
}
function renderMods() {
  const unlocked = unlockedSet(activeProfile()).modifiers;
  const active = activeModifiers(unlocked);
  const box = $('#opt-mods');
  box.style.setProperty('--n', Math.min(Object.keys(MODIFIERS).length, 5));
  box.innerHTML = Object.values(MODIFIERS).map((m) => {
    const open = settings.god === 'on' || unlocked.has(m.id);
    const src = ACHIEVEMENT_BY_ID[UNLOCKS.modifiers[m.id].from];
    const tip = open ? m.desc : `Locked. Earn "${src.name}" to unlock: ${src.desc}`;
    return `<button class="choice mod ${active.includes(m.id) ? 'on' : ''} ${open ? '' : 'locked'}" data-v="${m.id}" data-tip="${esc(tip)}">
      <b>${esc(m.name)}</b><small>${open ? `+${Math.round(m.score * 100)}% score` : `${pxi('ui-lock', '🔒')} ${esc(src.name)}`}</small></button>`;
  }).join('');
  box.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
    if (b.classList.contains('locked')) return;
    const set = new Set(active);
    if (set.has(b.dataset.v)) set.delete(b.dataset.v); else set.add(b.dataset.v);
    settings.modifiers = [...set];
    save(SETTINGS_KEY, settings);
    renderMods();
    renderBest();
  }));
}
function renderBest() {
  const best = activeProfile().records[recordKey({ ...settings, modifiers: activeModifiers() })];
  $('#best-score').textContent = best ? `Best on this setup: wave ${best.level} · score ${best.score.toLocaleString()}` : '';
}
// The menu backdrop switches to the chosen map at once.
renderChoices('#opt-map', MAPS, 'map', (id) => world.setMap(id));
renderChoices('#opt-difficulty', DIFFICULTIES, 'difficulty');
renderChoices('#opt-mode', MODES, 'mode');
renderChoices('#opt-length', LENGTHS, 'length');
// God mode is a testing aid; its runs never count toward records or achievements.
const GOD_OPTIONS = {
  off: { id: 'off', name: 'Normal', desc: 'Records count.' },
  on: { id: 'on', name: 'God mode', desc: 'Testing: all elements mastered, 10M gold, 2000 tomes. Nothing is recorded.' },
};
renderChoices('#opt-god', GOD_OPTIONS, 'god');
renderMods();
renderBest();

// The chosen title shows under the logo.
function renderMenuTitle() {
  const t = activeProfile().title;
  $('#menu-title').textContent = t ? UNLOCKS.titles[t].name : '';
  $('#menu-title').classList.toggle('hidden', !t);
}
renderMenuTitle();
// Crest worn by level-cap towers: the chosen one if unlocked, else Gilded once earned.
function applyCrest(profile = activeProfile()) {
  const crests = unlockedSet(profile).crests;
  world.crest = crests.has(profile.crest) ? profile.crest : crests.has('gilded') ? 'gilded' : null;
}
applyCrest();
const refreshMenu = () => { renderMenuTitle(); renderMods(); renderBest(); applyCrest(); renderAccountChip(); };
const hall = new Hall(refreshMenu, online);
document.querySelectorAll('.open-hall').forEach((b) => b.addEventListener('click', () => { audio.click(); hall.open(); }));
const account = new AccountPanel(online, refreshMenu);
const boards = new Boards(online, () => { showMenuStep(true); startGame(true); });
document.querySelectorAll('.open-boards').forEach((b) => b.addEventListener('click', () => {
  audio.click();
  boards.open({ difficulty: settings.difficulty, mode: settings.mode, length: settings.length, modifiers: activeModifiers() });
}));
$('#account-chip').addEventListener('click', () => { audio.click(); account.open(); });

function renderAccountChip() {
  const chip = $('#account-chip');
  const u = online.user;
  chip.classList.toggle('offline', !online.canStartRuns);
  chip.innerHTML = online.status === 'checking' ? '<span>Connecting…</span>'
    : !online.ready ? '<span>Offline</span><small>Runs are played on the game server</small>'
    : online.outdated ? '<span>New version available</span><small>Reload the page to play</small>'
    : `<span>${esc(u.name)}</span><small>${u.guest ? 'Guest · Sign in to keep progress' : 'Signed in'}</small>`;
  renderPlayStatus();
}

// The game runs on the server: without it (or with an outdated page, or a full
// server) the menu says why a run cannot start, and offers to continue a held run.
function playBlocker() {
  if (play.local) return '';
  if (online.status === 'checking') return 'Connecting to the game server…';
  if (!online.ready) return 'The game server cannot be reached, so a run cannot start. Check your connection; the menu retries when you are back online.';
  if (online.outdated) return 'A new version of the game is out. Reload the page to play.';
  if (play.state === 'full') return 'The game server is full right now. Try again in a few minutes.';
  return '';
}
function renderPlayStatus() {
  const why = playBlocker();
  $('#play-status').textContent = why;
  $('#play-status').classList.toggle('hidden', !why);
  for (const b of [$('#btn-start'), $('#btn-setup')]) b.disabled = !!why && online.status !== 'checking';
  $('#btn-start').dataset.tip = why;
  $('#btn-continue').classList.toggle('hidden', !!why || !play.hasRun || !!game);
}
let accountId = null;
online.on('change', () => {
  // A different account, or a guest that signed in (a new session cookie): the play
  // socket was opened with the previous session.
  const id = online.user ? `${online.user.id}|${online.user.guest}` : null;
  if (id !== accountId) { if (accountId !== null && !game) play.reset?.(); accountId = id; }
  refreshMenu();
  // Learn whether the server holds a run for this account (it offers Continue).
  if (online.canStartRuns && play.state === 'idle') play.connect().catch(() => {});
});
online.on('profile', refreshMenu);
onPlay('hello', renderPlayStatus);
onPlay('state', (s) => {
  renderPlayStatus();
  $('#reconnect').classList.toggle('hidden', !(s === 'reconnecting' && game));
});
// A sign-in finished: in the Google popup, by redirect (`?signin=`), through an emailed link,
// or in another tab ('elsewhere', which only refreshes the account). New accounts pick a name.
function signedIn(result) {
  if (result === 'error') { account.open(); account.msg = 'Sign-in did not complete. Please try again.'; account.render(); return; }
  if (result === 'elsewhere') return;
  if (online.needsName) account.openNamePrompt();
  else if (account.isOpen()) { account.msg = 'Signed in.'; account.render(); }
}
online.on('signin', signedIn);
const signinParam = new URLSearchParams(window.location.search).get('signin');
if (signinParam) history.replaceState(null, '', window.location.pathname);
renderAccountChip();
online.init().then(() => { if (signinParam) signedIn(signinParam); });
// The Contact section shows the server's CONTACT_EMAIL; it stays hidden offline or when unset.
online.config().then(({ contact }) => {
  if (!contact) return;
  const link = $('#contact-link');
  link.href = `mailto:${contact}?subject=${encodeURIComponent('YouTD Reforged')}`;
  link.textContent = contact;
  $('#contact').hidden = false;
}).catch(() => {});

// Credits for everything the game uses that was not written for it; the credit lists
// (docs/*-credits.md, served by the game as /credits/*.txt) name each asset.
{
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const doc = (name, text) => link(`/credits/${name}.txt`, text);
  const section = (title, body, wide) => `<div${wide ? ' class="wide"' : ''}><h5>${title}</h5><p>${body}</p></div>`;
  $('#credits-text').innerHTML = [
    section('Game data', `Tower and item data from ${link('https://github.com/Praytic/youtd2', 'YouTD 2')} (MIT license),
      based on YouTD, the Warcraft III map by geX and the YouTD community. The original author of each tower and item is credited in its tooltip.`),
    section('3D models', `Tower and creep models and the tower icons were made for this game: concept art and extra side and back views
      generated with an OpenAI image model, turned into 3D with ${link('https://github.com/microsoft/TRELLIS', 'TRELLIS')} (MIT licence, Microsoft);
      held weapons joined to towers and creeps rigged and animated in ${link('https://www.blender.org', 'Blender')}; compressed with
      ${link('https://gltf-transform.dev', 'glTF-Transform')}. See the ${doc('ai-model-credits', 'tower model credits')} and ${doc('ai-creep-credits', 'creep model credits')}.`),
    section('Music and sound', `${MUSIC_TRACKS.map((t) => `"${t.title}"`).join(', ')}, generated for this game with Google's Lyria 3 Pro
      music model (Gemini app; SynthID watermark); see the ${doc('music-credits', 'music credits')}. Sound effects are synthesised in-game with Web Audio.`),
    section('Effects', `Lightning bolts, the meteor's burning rock, its molten ground cracks and the erupting ice crystals are adapted from
      ${link('https://github.com/achrefelouafi/LinearAbiltyCastingThreeJS', 'LinearAbiltyCastingThreeJS')} by mohamedachrefelouafi (MIT license).
      Projectiles, impacts, status and buff effects are made for this game.`),
    section('Icons', `Tower icons are cut out of the towers' concept art. Item and interface icons are pixel-art sprites from the
      ${link('https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m', 'Pixel Art Atlas')} by Angais
      (${link('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0')}; AI-generated sprites, outlined and upscaled), listed in the ${doc('pixel-icon-credits', 'icon credits')}.`),
    section('Engine and fonts', `Built with ${link('https://threejs.org', 'three.js')} (MIT license). Fonts
      ${link('https://fonts.google.com/specimen/Cinzel', 'Cinzel')}, Cinzel Decorative and ${link('https://fonts.google.com/specimen/Inter', 'Inter')}
      via Google Fonts, licensed under the ${link('https://openfontlicense.org', 'SIL Open Font License')}.`),
  ].join('');
}

function showMenu() {
  $('#menu').classList.remove('hidden');
  $('#hud').classList.add('hidden');
  $('#endscreen').classList.add('hidden');
  $('#settings').classList.add('hidden');
  world.cam.menu = true;
  world.cam.tx = 0; world.cam.tz = 2;
  if (game) { world.game = null; clearWorld(); }
  game = null;
  play.leave();
  $('#reconnect').classList.add('hidden');
  renderPlayStatus();
  renderMods();
  renderBest();
  renderMenuTitle();
}

function clearWorld() {
  unbindWorld?.();
  unbindWorld = null;
  for (const uid of [...world.towerViews.keys()]) world._removeTower(uid);
  for (const [, v] of world.creepViews) world.scene.remove(v.group);
  world.creepViews.clear();
  for (const d of world.dying) world.scene.remove(d.v.group);
  world.dying = [];
  for (const r of world.raiders) world.scene.remove(r.v.group);
  world.raiders = [];
  world.fx.syncProjectiles([]);
  world.setGhost(null);
}

// A run starts (or resumes) on the server; the page draws it from the stream.
let starting = false;
async function startGame(weekly = false, resume = false) {
  if (starting) return;
  audio.init();
  audio.click();
  const why = playBlocker();
  if (why) { $('#best-score').textContent = why; showMenuStep(true); return; }
  const god = settings.god === 'on';
  const cfg = { difficulty: settings.difficulty, mode: settings.mode, length: settings.length, modifiers: activeModifiers() };
  starting = true;
  for (const b of [$('#btn-start'), $('#btn-continue')]) b.disabled = true;
  let ans;
  try {
    ans = resume ? await play.resume() : await play.start({ cfg, weekly, god, autoWave: settings.autoWave });
  } catch {
    ans = { kind: 'offline' };
  }
  starting = false;
  for (const b of [$('#btn-start'), $('#btn-continue')]) b.disabled = false;
  renderPlayStatus();
  if (ans.kind !== 'init') {
    const msg = ans.kind === 'full' ? 'The game server is full right now. Try again in a few minutes.'
      : ans.kind === 'error' ? ans.value?.message || 'The server refused to start this run.'
      : ans.kind === 'closed' && ans.value === 'signedout' ? 'Your sign-in changed. Press the button again to play.'
      : ans.kind === 'closed' ? 'That run has ended.'
      : 'The game server cannot be reached. Try again in a moment.';
    showMenuStep(!resume);
    $('#best-score').textContent = msg;
    if (resume) { $('#play-status').textContent = msg; $('#play-status').classList.remove('hidden'); }
    return;
  }
  beginRun(ans.value, resume);
}

function beginRun(view, resumed) {
  if (game) clearWorld();
  game = view;
  pendingBuild = null;
  unbindWorld = world.bind(game, audio);
  hud.setGame(game);
  hud.onAutoWave = (on) => { settings.autoWave = on; save(SETTINGS_KEY, settings); };
  hud.speed = resumed ? (game.paused ? 0 : game.speed) : 1;
  if (!resumed) game.setSpeed(1);
  // A tower built from a click is selected once it appears (placing stops unless Shift was held).
  game.on('towerBuilt', (t) => {
    if (!pendingBuild || t.c !== pendingBuild.c || t.r !== pendingBuild.r) return;
    const keep = pendingBuild.keep && (game.cfg.mode !== 'random' || game.towerStash.includes(hud.placing));
    pendingBuild = null;
    if (!keep) { hud.stopPlacing(); hud.select({ type: 'tower', uid: t.uid }); }
  });
  game.on('error', () => { pendingBuild = null; });
  $('#menu').classList.add('hidden');
  $('#endscreen').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  renderPlayStatus();
  world.cam.menu = false;
  world.cam.tyaw = 0;
  world.cam.tdist = 66 * world.viewScale;
  world.focus(0, 0);
  if (resumed) { hud.banner('Welcome back', 'Your run continues where you left it'); return; }
  hud.banner('Prepare', game.cfg.god ? 'God mode: everything unlocked, nothing is recorded'
    : settings.mode === 'random' ? 'Your first towers have been drafted' : 'Research an element and build your first towers');
  hud.hint('Pick a tower on the right, place it beside the path, then press <b>Start</b> or <b>Space</b>.');
  setTimeout(() => { if (game && game.phase === 'prep') hud.hint(''); }, 9000);
}

$('#btn-start').addEventListener('click', () => startGame(false));
$('#btn-continue').addEventListener('click', () => startGame(false, true));
// The welcome screen opens on Start Game and the controls; Start Game moves on to run setup.
function showMenuStep(setup) {
  $('#menu-intro').classList.toggle('hidden', setup);
  $('#menu-setup').classList.toggle('hidden', !setup);
  $('#menu').classList.toggle('setup', setup);
  $('#menu').scrollTop = 0;
}
$('#btn-setup').addEventListener('click', () => showMenuStep(true));
// Controls, How to play, Credits and Contact share one framed area under the buttons.
document.querySelectorAll('.menu-tab').forEach((tab) => tab.addEventListener('click', () => {
  audio.click();
  for (const t of document.querySelectorAll('.menu-tab')) {
    t.classList.toggle('on', t === tab);
    t.setAttribute('aria-selected', t === tab);
  }
  for (const p of document.querySelectorAll('.menu-pane')) p.classList.toggle('hidden', p.dataset.pane !== tab.dataset.tab);
}));
$('#btn-back').addEventListener('click', () => showMenuStep(false));
$('#btn-again').addEventListener('click', () => { $('#endscreen').classList.add('hidden'); showMenu(); });
// The server records the run and sends its summary and result; a win holds the end
// screen back so the fireworks over the crystal can be seen.
onPlay('over', async (m) => {
  if (!game) return;
  const won = m.summary.outcome === 'won';
  if (won) audio.victory(); else audio.defeat();
  let profile = activeProfile();
  if (m.result) profile = await online.refreshProfile().catch(() => profile);
  if (m.result) applyCrest(profile);
  const result = m.result ? { ...m.result, saved: true } : null;
  hud.showEnd(m.summary, result, profile, m.god || !m.result ? null : 'verified', won ? 2500 : 0);
});
// The server ended the run on screen (another tab took it, or the server changed).
const CLOSED_TEXT = {
  elsewhere: 'This run continues in another tab.',
  replaced: 'This run continues in another tab.',
  stale: 'The game was updated, so this run could not continue. It is kept in your history.',
  signedout: 'You signed out, so the run was left on the server.',
  ended: 'That run has ended.',
};
onPlay('closed', (reason) => {
  if (!game || reason === 'none') return;
  showMenu();
  $('#play-status').textContent = CLOSED_TEXT[reason] || 'The server could not continue this run. Start a new one.';
  $('#play-status').classList.remove('hidden');
});

$('#btn-endless').addEventListener('click', () => {
  game.command('continue');
  $('#r-wavemax').textContent = '';
  $('#endscreen').classList.add('hidden');
});

// ---------------------------------------------------------------- settings modal

// The run pauses on the server while the settings are open, and in a hidden tab
// (the browser stops drawing it), then goes on at the speed it had.
let speedBeforePause = null;
function holdRun(hold) {
  if (!game) return;
  if (hold && speedBeforePause === null) { speedBeforePause = hud.speed; game.setSpeed(0); }
  else if (!hold && speedBeforePause !== null) { game.setSpeed(speedBeforePause); speedBeforePause = null; }
}
document.addEventListener('visibilitychange', () => { if ($('#settings').classList.contains('hidden')) holdRun(document.hidden); });

function openSettings(open) {
  holdRun(open);
  $('#settings').classList.toggle('hidden', !open);
  if (open) {
    $('#set-ui').value = settings.uiScale;
    $('#set-sfx').value = settings.sfx; $('#set-music').value = settings.music;
    $('#set-dmg').checked = settings.dmg; $('#set-edge').checked = settings.edge;
    $('#set-bloom').checked = settings.bloom; $('#set-shadows').checked = settings.shadows;
    $('#set-quality').value = settings.quality;
  }
}
$('#btn-settings').addEventListener('click', () => openSettings(true));
$('#btn-resume').addEventListener('click', () => openSettings(false));
// Abandoning ends a run in progress; one that never started a wave just returns to the menu.
$('#btn-quit').addEventListener('click', () => {
  openSettings(false);
  if (!game) { showMenu(); return; }
  // A secured run ends as a victory instead of being abandoned; the end screen follows.
  if (game.secured() && !game.isOver()) { game.command('finish'); return; }
  if (game.level < 1 || game.isOver()) { showMenu(); return; }
  game.command('abandon');
});
for (const [id, key, num] of [['#set-ui', 'uiScale', true], ['#set-sfx', 'sfx', true], ['#set-music', 'music', true], ['#set-dmg', 'dmg'], ['#set-edge', 'edge'], ['#set-bloom', 'bloom'], ['#set-shadows', 'shadows']]) {
  $(id).addEventListener('input', (e) => { settings[key] = num ? Number(e.target.value) : e.target.checked; applySettings(); });
}
$('#set-quality').addEventListener('change', (e) => { settings.quality = e.target.value; applySettings(); });

// ---------------------------------------------------------------- world input

const canvas = world.renderer.domElement;
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) downAt = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!game) return;
  if (e.button === 2) {
    if ((world.lastDragMoved || 0) > 6) return;
    if (hud.placing) hud.stopPlacing();
    else if (hud.selectedItem) { hud.selectedItem = null; hud.hint(''); hud.renderStash(true); }
    else hud.select(null);
    return;
  }
  if (e.button !== 0 || !downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 6) return;
  if (hud.placing) {
    const tile = world.pickGround();
    if (!tile) return;
    const err = game.buildCheck(hud.placing, tile.c, tile.r);
    if (err) { hud.toast(err, 'error'); audio.error(); return; }
    game.command('build', { id: hud.placing, c: tile.c, r: tile.r });
    pendingBuild = { c: tile.c, r: tile.r, keep: e.shiftKey };
    return;
  }
  const hit = world.pickUnit();
  if (hit && hit.type === 'tower' && hud.selectedItem) {
    const t = game.towers.get(hit.uid);
    if (t) { game.command('equip', { item: hud.selectedItem, tower: t.uid }); hud.selectedItem = null; hud.hint(''); hud.renderStash(true); }
    hud.select(hit);
    return;
  }
  if (hit) audio.click();
  hud.select(hit);
});
canvas.addEventListener('dragover', (e) => e.preventDefault());
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!game) return;
  const uid = Number(e.dataTransfer.getData('text/item'));
  world.mouse.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const hit = world.pickUnit();
  if (uid && hit?.type === 'tower') { game.command('equip', { item: uid, tower: hit.uid }); hud.select(hit); }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#hall').classList.contains('hidden')) { hall.close(); return; }
  if (e.key === 'Escape' && account.isOpen()) { account.close(); return; }
  if (e.key === 'Escape' && !$('#boards').classList.contains('hidden')) { boards.close(); return; }
  if (!game || e.target.closest('input')) return;
  if (!$('#endscreen').classList.contains('hidden')) return; // the run is over; keys stay inert behind its summary
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (hud.scoreboard.open) hud.toggleScoreboard();
    else if (hud.placing) hud.stopPlacing();
    else if (hud.selection || hud.selectedItem) { hud.selectedItem = null; hud.hint(''); hud.select(null); }
    else openSettings($('#settings').classList.contains('hidden'));
    return;
  }
  if (!$('#settings').classList.contains('hidden')) return;
  if (k === 'tab') { e.preventDefault(); hud.toggleScoreboard(); }
  else if (k === ' ') { e.preventDefault(); game.command('wave'); }
  else if (k === 'p') hud.setSpeed(hud.speed === 0 ? 1 : 0);
  else if (k === '1' || k === '2' || k === '3') hud.setSpeed(Number(k));
  else if (k === 'u') hud.upgradeSelected();
  else if (k === 'b') hud.toggleTowerPanel();
  else if (k === 't') hud.trainSelected(e.shiftKey);
  else if (k === 'f') hud.castSelected(0);
  else if (k === 'g') hud.castSelected(1);
  else if (k === 'x' || k === 'delete') hud.sellSelected();
});

// ---------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // The server runs the game; the view plays its stream a little behind and moves
  // creeps and shots smoothly between slices, so no blending between ticks is needed.
  if (game) { game.advance(Math.min(0.25, (now - (frame.lastPlay ?? now)) / 1000)); world.tickAlpha = 1; }
  frame.lastPlay = now;
  if (game && hud.placing) {
    const tile = world.pickGround();
    world.updateGhost(tile, tile ? !game.buildCheck(hud.placing, tile.c, tile.r) : false);
    world.setHover(null);
  } else if (game && world.mouse.inside && !document.querySelector('#hud .panel:hover, #topbar:hover, #alert:hover')) {
    world.setHover(world.pickTower());
  } else world.setHover(null);
  if (game) {
    const boss = game.creeps.some((c) => c.alive && (c.size === 'boss' || c.size === 'challenge'));
    if (audio.ctx) audio.setMood(boss ? 'boss' : game.creeps.length ? 'battle' : 'calm');
  }
  const still = game && (game.paused || !$('#settings').classList.contains('hidden'));
  const fxDt = still ? 0 : dt * (game ? Math.max(1, game.speed * 0.75) : 1);
  world.render(fxDt || dt * 0.0001, hud.selection, dt);
  hud.update(dt);
}

// Let the first frame render before revealing the menu.
requestAnimationFrame((t) => {
  last = t;
  frame(t);
  setTimeout(() => $('#loading').classList.add('hidden'), 250);
});

// Scripted checks read the view; on the dev server with ?local=1, `sim` is the Game itself.
window.__youtd = { get game() { return game; }, world, hud, get play() { return play; }, sim: null };

const attachPlay = (client) => { play = client; for (const [type, fn] of playHandlers) client.on(type, fn); renderPlayStatus(); };
if (import.meta.env.DEV && new URLSearchParams(location.search).has('local')) {
  import('./dev/local-play.js').then(({ LocalPlay }) => { const p = new LocalPlay(); p.local = true; attachPlay(p); });
} else attachPlay(play);
