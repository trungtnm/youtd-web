// Which shot a tower fires, for the view. The kind is chosen in src/data/shot-kinds.js
// (it also sets the simulation's flight speed) and stored on each tower definition as
// `def.shot`. Kind definitions (head geometry, flight, impact) live in fx-shots.js.

import { FAMILIES, TOWERS } from '../catalog/index.js';

// Shot kind for a tower definition; null for towers that fire no projectile (lightning).
export function shotKindOf(def) {
  if (def.projectile === 'lightning' || def.projectile === 'beam') return null;
  return def.shot || null;
}

// Families per kind, for checking the table reads right.
export function shotCoverage() {
  const out = {};
  for (const f of Object.values(FAMILIES)) {
    const kind = shotKindOf(TOWERS[f.tiers[0]]) ?? 'lightning';
    (out[kind] ||= []).push(f.names[0].trim());
  }
  return out;
}
