// Achievement bookkeeping the client and server share: rewards, progress and unlocks
// from the catalog. Judging a run (src/meta/run-record.js) needs the achievement
// tests and stays on the server.

import { ACHIEVEMENT_BY_ID } from '../catalog/index.js';

// Abandoned runs earn nothing until this many waves were cleared, so quitting early cannot farm.
export const ABANDON_MIN_WAVES = 10;

const KINDS = { title: 'titles', modifier: 'modifiers', crest: 'crests' };

export function rewardsOf(a) {
  return Object.entries(a.reward || {}).map(([kind, id]) => ({ kind: KINDS[kind], id }));
}

export function countsForAchievements(sum) {
  return !sum.cfg.god && !(sum.outcome === 'abandoned' && sum.wavesCleared < ABANDON_MIN_WAVES);
}

// [current, target] for achievements that build up over several runs, else null.
export function progressOf(a, profile) {
  if (a.counter) return [Math.min(a.target, profile.progress[a.id] || 0), a.target];
  if (a.collect) return [(profile.progress[a.id] || []).length, a.target];
  return null;
}

export function unlockedSet(profile) {
  const out = { titles: new Set(), modifiers: new Set(), crests: new Set() };
  for (const id of Object.keys(profile.achievements)) {
    const a = ACHIEVEMENT_BY_ID[id];
    if (a) for (const r of rewardsOf(a)) out[r.kind].add(r.id);
  }
  return out;
}
