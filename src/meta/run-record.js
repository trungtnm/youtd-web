// Folds a finished run into a profile: totals, history, records and achievements.
// The server runs this over the results of the runs it plays; it needs the
// achievement tests from src/data, which never ship to the client.

import { TOWER_MAX_LEVEL } from '../data/constants.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { TOTAL_KEYS, HISTORY_MAX, recordKey, sanitizeHistoryEntry, loadProfile, saveProfile } from './profile.js';
import { countsForAchievements, rewardsOf } from './achievements.js';

const runTotals = (sum) => ({
  kills: sum.kills, damage: sum.damage, gold: sum.gold, wavesCleared: sum.wavesCleared, timeSec: sum.time,
  bossKills: sum.bossKills, leaks: Object.values(sum.leaksBySize).reduce((a, b) => a + b, 0),
  towersBuilt: sum.towerLedger.length,
  maxLevelTowers: sum.towerLedger.filter((t) => t.level >= TOWER_MAX_LEVEL).length,
});

// `counted` holds what this same game already contributed (a run continued after
// victory is evaluated again when it finally ends), so counters only add the difference.
export function evaluateRun(sum, profile, counted = {}) {
  const result = { earned: [], progress: {}, counted: { ...counted }, unlocks: [] };
  if (!countsForAchievements(sum)) return result;
  for (const a of ACHIEVEMENTS) {
    let done = false;
    if (a.counter) {
      const run = a.counter(sum);
      const value = (profile.progress[a.id] || 0) + Math.max(0, run - (counted[a.id] || 0));
      result.progress[a.id] = value;
      result.counted[a.id] = run;
      done = value >= a.target;
    } else if (a.collect) {
      const set = new Set([...(profile.progress[a.id] || []), ...a.collect(sum)]);
      result.progress[a.id] = [...set];
      done = set.size >= a.target;
    } else {
      done = a.test(sum);
    }
    if (done && !profile.achievements[a.id]) {
      result.earned.push(a.id);
      result.unlocks.push(...rewardsOf(a));
    }
  }
  return result;
}

export function newRunState() {
  return { recorded: false, historyAt: null, totals: null, progress: {} };
}

// Records a finished run in a stored profile (tools and tests). Each game is
// recorded once: a later call for the same game (a run continued after victory)
// updates its history entry and adds only the difference to totals and progress.
// God mode runs are never recorded. Returns null for god mode, else
// { profile, newRecord, earned, unlocks, saved }.
export function recordRun(sum, runState, storage) {
  if (sum.cfg.god) return null;
  const { profile, loadError } = loadProfile(storage);
  // An unreadable stored profile (corrupted, or from a newer version) is kept as is:
  // writing a fresh one over it would erase the player's progress.
  if (loadError) return { profile, newRecord: false, prevRecord: null, earned: [], unlocks: [], saved: false };
  const result = applyRun(profile, sum, runState);
  return { ...result, saved: saveProfile(profile, storage) };
}

// Folds a finished run into a profile in place; no storage.
// Returns { profile, newRecord, prevRecord, earned, unlocks }.
export function applyRun(profile, sum, runState, now = Date.now()) {
  const totals = runTotals(sum);
  for (const k of TOTAL_KEYS) profile.totals[k] += Math.max(0, totals[k] - (runState.totals?.[k] || 0));
  const entry = sanitizeHistoryEntry({
    at: runState.historyAt ?? now, cfg: sum.cfg, outcome: sum.continued ? 'won' : sum.outcome === 'running' ? 'abandoned' : sum.outcome,
    wavesCleared: sum.wavesCleared, level: sum.level, score: sum.score, kills: sum.kills, time: sum.time,
    mvp: (() => { const t = sum.towerLedger.find((x) => x.uid === sum.mvp); return t && { id: t.id, level: t.level }; })(),
  });
  if (!runState.recorded) profile.runs++;
  if (entry) {
    const i = runState.recorded ? profile.history.findIndex((h) => h.at === runState.historyAt) : -1;
    if (i >= 0) profile.history[i] = entry; else profile.history.push(entry);
    profile.history = profile.history.slice(-HISTORY_MAX);
  }

  // Records keep the run as it was won: waves played after continuing past the
  // last wave would put an impossible wave count under a fixed-length setup.
  const key = recordKey(sum.cfg);
  const prev = profile.records[key];
  const newRecord = !sum.continued && (!prev || sum.score > prev.score);
  if (newRecord) profile.records[key] = { level: sum.level, score: sum.score, at: now };

  let earned = [], unlocks = [];
  if (countsForAchievements(sum)) {
    const ev = evaluateRun(sum, profile, runState.progress);
    Object.assign(profile.progress, ev.progress);
    for (const id of ev.earned) profile.achievements[id] = { at: now };
    earned = ev.earned; unlocks = ev.unlocks;
    runState.progress = ev.counted;
  }

  runState.recorded = true;
  runState.historyAt = entry?.at ?? runState.historyAt;
  runState.totals = totals;
  return { profile, newRecord, prevRecord: prev || null, earned, unlocks };
}
