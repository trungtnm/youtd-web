// Small seeded PRNG. The simulation draws from it (src/sim/rng.js) and the view
// uses it for scenery, so the same seed always grows the same map dressing.
export function mulberry32(seed) {
  let a = seed >>> 0;
  function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // The generator's position, folded into state hashes so a replay that drew a
  // different number of random values is caught at the next checkpoint.
  rng.state = () => a;
  // Folds an outside value into the stream (the server's hidden entropy, see Game).
  rng.mix = (v) => { a = (a ^ Math.imul(v >>> 0, 0x9e3779b1)) >>> 0; };
  return rng;
}
