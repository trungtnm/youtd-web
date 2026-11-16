// The state stream between the play server and the browser: what each message
// carries and how events are laid out. No rules live here, only names and shapes.
//
// A field the HUD or the world reads from the game has to be listed here (top-level
// fields in TOP_FIELDS, tower fields in TOWER_FIELDS / TOWER_FAST, creep fields in
// CREEP_KEYS, events in EVENTS); the encoder (server/play/encode.js) sends exactly
// these and GameView (src/net/game-view.js) rebuilds them.
//
// Messages, server to client:
//   init  { t, cfg, top, tw: { uid: card }, cr: [creep] }   the whole visible state
//   slice { t, s: { field: value }, tw: { uid: card | null }, cr: [creep diff], x: [uid], ev: [event] }
//   over  { summary, record }                                 the run ended
// Each event is [tick, code, ...args]; args follow EVENTS[name].

export const PROTOCOL = 1;
export const TICK_HZ = 60;
export const SLICE_MS = 100;
// Fast-changing fields go out every FAST_EVERY slices (twice a second).
export const FAST_EVERY = 5;
// The view draws at least this far behind the newest slice, so it always has data to
// play; it waits longer on a connection whose slices arrive unevenly, up to the maximum.
export const VIEW_DELAY_MS = 150;
export const VIEW_DELAY_MAX_MS = 600;

// Top-level fields, sent when their serialised value changes.
export const TOP_FIELDS = [
  'gold', 'tomes', 'lives', 'maxLives', 'level', 'finalWave', 'phase', 'score', 'scoreMult', 'autoWave', 'autoTransmute',
  'research', 'researchCosts', 'stash', 'towerStash', 'spoils', 'activeWaves', 'preview', 'food', 'foodCap',
  'itemSlots', 'trainLocked', 'trainUnlockWave', 'secured', 'hasRevealer', 'speed', 'paused',
];
// Top-level fields that change nearly every tick; sent at most twice a second.
export const TOP_FAST = ['stats', 'nextWaveTimer', 'time'];

// Tower card fields sent when they change.
export const TOWER_FIELDS = [
  'id', 'c', 'r', 'x', 'z', 'level', 'invested', 'items', 'oil', 'perks', 'perkOffer', 'priority', 'stats',
  'maxMana', 'manaRegen', 'auraMods', 'buffs', 'beam', 'beamRamp', 'growth',
  // Answers the HUD used to compute from the rules.
  'upErr', 'trainCost', 'itemActs', 'abil', 'actNow',
];
// Tower counters that tick constantly; sent at most twice a second.
export const TOWER_FAST = ['xp', 'kills', 'damageDealt', 'mana', 'actives', 'dmgSplit', 'dmgBySize'];

// Creep wire keys: u uid, d distance (1/100 unit), v speed (1/100 unit per second),
// h health, s shield, mh max health, ms max shield, sl slow (%), st stunned, cu curse (%),
// ac aura curse (%), rv revealed, ar armor after shred (1/10), dt dots * 2 + burning.
// Spawn data adds: lv level, sz size, ra race, at armor type, air, sp base speed (1/100),
// sx specials, iv invisible.
export const CREEP_KEYS = ['u', 'd', 'v', 'h', 's', 'mh', 'ms', 'sl', 'st', 'cu', 'ac', 'rv', 'ar', 'dt'];
// Distance and speed are resent when the view's estimate drifts this far (units),
// the speed changes by this share, or this many ticks pass.
export const CREEP_DRIFT = 0.15;
export const CREEP_SPEED_SHARE = 0.02;
export const CREEP_RESYNC_TICKS = 120;

// Event layouts. `of` says what the emitted payload is:
//   'obj'   an object; `args` are its fields, in order
//   'tower' a tower ('creep' a creep); sent as its uid
//   'value' a plain value sent as is (strings, lists, flags)
//   'none'  no payload
// Argument names decide the encoding: tower/creep/target/killer are uids, x/z/y/radius
// are rounded, item is [uid, id], points a list of [x, z, y], projectile
// [uid, y, speed, arc], active [name, fx].
export const EVENTS = {
  attack: { of: 'obj', args: ['tower', 'target', 'kind', 'projectile'] },
  chain: { of: 'obj', args: ['tower', 'points'] },
  splash: { of: 'obj', args: ['tower', 'x', 'z', 'radius'] },
  strike: { of: 'obj', args: ['tower', 'x', 'z'] },
  nova: { of: 'obj', args: ['tower', 'radius', 'fx'] },
  meteorCast: { of: 'obj', args: ['tower', 'x', 'z', 'delay', 'radius'] },
  meteorImpact: { of: 'obj', args: ['x', 'z', 'radius'] },
  damageText: { of: 'obj', args: ['x', 'z', 'amount', 'crit', 'spell'] },
  creepSpawned: { of: 'creep' },
  bossSpawned: { of: 'creep' },
  creepDied: { of: 'obj', args: ['creep', 'bounty', 'killer'] },
  creepLeaked: { of: 'creep' },
  blink: { of: 'obj', args: ['creep', 'from', 'dist'] },
  stun: { of: 'creep' },
  execute: { of: 'creep' },
  miss: { of: 'creep' },
  immune: { of: 'creep' },
  shieldBreak: { of: 'creep' },
  towerBuilt: { of: 'tower' },
  towerUpgraded: { of: 'tower' },
  towerSold: { of: 'obj', args: ['tower', 'refund'] },
  towerMoved: { of: 'tower' },
  levelUp: { of: 'tower' },
  trained: { of: 'tower' },
  perkReady: { of: 'tower' },
  perkChosen: { of: 'obj', args: ['tower', 'perk'] },
  itemDrop: { of: 'obj', args: ['item', 'x', 'z', 'rarity'] },
  tomeDrop: { of: 'obj', args: ['x', 'z'] },
  equip: { of: 'obj', args: ['tower', 'item'] },
  oil: { of: 'obj', args: ['tower', 'item'] },
  cast: { of: 'obj', args: ['tower', 'active', 'x', 'z'] },
  spellFx: { of: 'obj', args: ['kind', 'x', 'z', 'radius', 'quiet', 'tower'] },
  spellChain: { of: 'obj', args: ['tower', 'points', 'fx'] },
  zoneFx: { of: 'obj', args: ['kind', 'x', 'z', 'radius', 'dur'] },
  buffFx: { of: 'obj', args: ['tower', 'kind'] },
  proc: { of: 'obj', args: ['tower', 'name', 'x', 'z', 'fx'] },
  goldFx: { of: 'obj', args: ['x', 'z', 'amount'] },
  waveStart: { of: 'value' },
  waveCleared: { of: 'obj', args: ['level', 'income', 'interest', 'tomes', 'challenge'] },
  invisibleWarning: { of: 'obj', args: ['level', 'now', 'covered'] },
  research: { of: 'obj', args: ['element', 'level'] },
  draft: { of: 'value' },
  stash: { of: 'none' },
  autoWave: { of: 'value' },
  autoTransmute: { of: 'value' },
  spoilsReady: { of: 'value' },
  spoilChosen: { of: 'value' },
  notice: { of: 'obj', args: ['text', 'kind', 'rarity'] },
  error: { of: 'value' },
  continued: { of: 'none' },
  victory: { of: 'value' },
  defeat: { of: 'value' },
};
export const EVENT_NAMES = Object.keys(EVENTS);
export const EVENT_CODE = Object.fromEntries(EVENT_NAMES.map((n, i) => [n, i]));

// Cosmetic events that can flood late in a run, with how many a slice keeps (per
// 6 ticks, scaled by the run speed). Over budget, the largest damage numbers are kept
// and the rest dropped. Nothing the HUD counts depends on these.
export const COSMETIC_BUDGET = { attack: 60, damageText: 16, miss: 6, immune: 4, proc: 8, splash: 12, chain: 12, stun: 8, spellChain: 12, spellFx: 12 };

// Client to server.
export const CLIENT_MESSAGES = ['start', 'resume', 'cmd', 'speed'];
// Server to client.
export const SERVER_MESSAGES = ['init', 'slice', 'over', 'full', 'closed', 'held', 'error'];
