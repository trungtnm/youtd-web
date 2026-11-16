// The simulation's random streams and event emitter (both shared with the view).
import { mulberry32 } from '../shared/visual-rng.js';

export { mulberry32 };
export { Emitter } from '../shared/emitter.js';

// Waves drawn from their own stream when the server sets a wave seed: each wave
// level gets a generator of its own, so the six-wave preview says nothing about the
// stream that rolls crits, drops and perks.
export const waveRng = (waveSeed, level) => mulberry32((waveSeed ^ Math.imul(level, 0x85ebca6b)) >>> 0);
