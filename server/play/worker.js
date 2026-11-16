// A play thread: runs the PlayRunner for the sessions the host gives it and steps
// them every SLICE_MS. Load figures go to the host once a second.

import { parentPort, workerData } from 'node:worker_threads';
import { PlayRunner, SLICE_MS } from './runner.js';
import { RunStore } from './store.js';

const runner = new PlayRunner({ store: new RunStore(workerData.dir), out: (m) => parentPort.postMessage(m) });
parentPort.on('message', (m) => runner.handle(m));

// A fixed-rate clock that does not drift: each slice is due SLICE_MS after the last.
let due = performance.now();
function clock() {
  runner.tick();
  due += SLICE_MS;
  const now = performance.now();
  if (due < now - SLICE_MS * 5) due = now; // a long stall skips ahead instead of bursting
  setTimeout(clock, Math.max(0, due - now));
}
setTimeout(clock, SLICE_MS);
setInterval(() => parentPort.postMessage({ op: 'load', load: runner.load() }), 1000);
