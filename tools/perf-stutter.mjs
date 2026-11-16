// Stutter benchmark: plays the moments that hitch in a real run (building a dozen
// towers, then three waves called back to back while auras and skills fire) in
// headless Chrome against the dev server, records every frame's time, and prints the
// frame-time spread plus, with PROFILE=1, the functions that took the most CPU.
//
//   npm run dev   # first
//   THROTTLE=4 RUNS=3 PROFILE=1 LEVEL=40 SPEED=2 node tools/perf-stutter.mjs
//
// Each run starts from a fresh page so model loading and shader compiles count, as
// they do for a player. Frame times are requestAnimationFrame deltas (vsync-capped
// at 16.7 ms); `long` frames are over 33 ms, `spikes` over 50 ms.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const URL_ = env.URL || 'http://localhost:5317/?local=1'; // the dev-only in-page game, so the scene can be scripted
const THROTTLE = Number(env.THROTTLE || 4);
const RUNS = Number(env.RUNS || 3);
const TOWERS = Number(env.TOWERS || 12);
const PROFILE = env.PROFILE === '1';
const LEVEL = Number(env.LEVEL || 40);   // wave level: tough creeps stay alive, so waves overlap
const SPEED = Number(env.SPEED || 2);    // game speed (ticks per frame scale with it)
const CHROME = env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(index) {
  const port = 9600 + Math.floor(Math.random() * 300);
  const profileDir = mkdtempSync(join(tmpdir(), 'youtd-stutter-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`,
    '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-privileged-webgl-extensions', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets;
    for (let i = 0; i < 50 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(200); } }
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pending = new Map();
    ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
      return r.result?.result?.value;
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: URL_ });
    await sleep(3500);
    await ev(`document.querySelector('#btn-start').click()`);
    await sleep(2500);
    if (THROTTLE > 1) await send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
    if (PROFILE) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start'); }
    // GPU time per frame from timer queries around world.render (when the driver
    // exposes EXT_disjoint_timer_query_webgl2; Chrome needs the privileged flag above).
    await ev(`(() => { const w = window.__youtd.world, gl = w.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const G = window.__gpu = []; if (!ext) return; const qs = [], render = w.render.bind(w);
      w.render = (...a) => {
        while (qs.length && gl.getQueryParameter(qs[0], gl.QUERY_RESULT_AVAILABLE)) { const q = qs.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) G.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
        const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); const r = render(...a); gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); return r;
      }; })()`);
    // Record every frame from here on.
    await ev(`(() => { const F = window.__frames = []; let last = performance.now();
      const tick = (t) => { F.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`);
    // A dozen towers, mixed elements, preferring families with auras or autocasts so
    // their effects run; then three waves called back to back.
    const built = await ev(`(async () => {
      const { sim: g } = window.__youtd; g.cfg.mode = 'sandbox'; g.gold = 1e9; g.tomes = 1e6; g.lives = 1e9;
      const { FAMILIES } = await import('/src/data/towers.js');
      const { COLS, ROWS, isBuildable } = await import('/src/shared/map-layout.js');
      const fams = Object.values(FAMILIES).sort((a, b) => ((b.tiers[0].auras?.length || 0) + (b.tiers[0].autocasts?.length || 0)) - ((a.tiers[0].auras?.length || 0) + (a.tiers[0].autocasts?.length || 0)) || a.names[0].localeCompare(b.names[0]));
      const cells = []; for (let r = 0; r < ROWS; r += 2) for (let c = 0; c < COLS; c += 2) if (isBuildable(c, r)) cells.push([c, r]);
      const mid = cells[Math.floor(cells.length / 2)];
      cells.sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1]));
      let n = 0, ci = 0;
      for (const f of fams) { if (n >= ${TOWERS}) break; while (ci < cells.length && !g.build(f.tiers[0], cells[ci][0], cells[ci][1])) ci++; ci++; n++; await new Promise((r) => setTimeout(r, 150)); }
      return n;
    })()`);
    await ev(`window.__youtd.hud.setSpeed(${SPEED})`);
    await sleep(1500);
    // Three waves of level-LEVEL creeps (tough enough to stay alive, so the waves
    // overlap), topped up to about 60 creeps for the rest of the run.
    await ev(`(async () => {
      const g = window.__youtd.sim;
      const { generateWave } = await import('/src/sim/waves.js');
      g.upcoming = [0, 1, 2, 3, 4, 5].map((i) => generateWave(${LEVEL} + i, g.cfg.difficulty, g.rng));
      g.callNextWave();
      window.__topUp = setInterval(() => { if (g.creeps.length < 60 && !g.isOver()) g.startWave(); }, 2500);
    })()`);
    await sleep(7500);
    await sleep(10000);
    let stats = await ev(`(() => { window.__stop = true; clearInterval(window.__topUp); const F = window.__frames.slice(2).sort((a, b) => a - b), n = F.length;
      const q = (p) => F[Math.min(n - 1, Math.floor(p * n))];
      return { frames: n, mean: F.reduce((a, b) => a + b, 0) / n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: F[n - 1],
        long: F.filter((x) => x > 33.4).length, spikes: F.filter((x) => x > 50).length, creeps: window.__youtd.game.creeps.length, pixelRatio: window.__youtd.world.renderer.getPixelRatio(),
        gpu: window.__gpu.length ? window.__gpu.reduce((a, b) => a + b, 0) / window.__gpu.length : 0, gpu95: window.__gpu.length ? window.__gpu.slice().sort((a, b) => a - b)[Math.floor(window.__gpu.length * 0.95)] : 0 }; })()`);
    let top = [];
    if (PROFILE) {
      const { result } = await send('Profiler.stop');
      const p = result.profile, self = new Map(), dt = new Map();
      for (let i = 0; i < p.samples.length; i++) dt.set(p.samples[i], (dt.get(p.samples[i]) || 0) + (p.timeDeltas[i + 1] || 0));
      for (const node of p.nodes) {
        const f = node.callFrame, key = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
        self.set(key, (self.get(key) || 0) + (dt.get(node.id) || 0) / 1000);
      }
      const busy = [...self].filter(([k]) => !/^\((idle|program)\)/.test(k)).reduce((a, [, v]) => a + v, 0);
      stats.busyMs = busy; stats.busyPerFrame = busy / stats.frames;
      top = [...self].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k) || /garbage/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 18);
    }
    return { index, built, stats, top };
  } finally {
    chrome.kill(); try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

const r2 = (x) => Math.round(x * 10) / 10;
const results = [];
for (let i = 0; i < RUNS; i++) results.push(await run(i));
console.table(results.map(({ index, built, stats: s }) => ({ run: index, towers: built, creeps: s.creeps, frames: s.frames, meanMs: r2(s.mean), p50: r2(s.p50), p95: r2(s.p95), p99: r2(s.p99), maxMs: r2(s.max), long: s.long, spikes: s.spikes, busyMs: r2(s.busyMs || 0), busyPerFrame: r2(s.busyPerFrame || 0), gpuMs: r2(s.gpu), gpuP95: r2(s.gpu95), pixelRatio: s.pixelRatio })));
const avg = (f) => r2(results.reduce((a, r) => a + r.stats[f], 0) / results.length);
console.log(`average: mean ${avg('mean')} ms, p95 ${avg('p95')}, p99 ${avg('p99')}, max ${avg('max')}, long ${avg('long')}, spikes ${avg('spikes')}${PROFILE ? `, CPU busy ${avg('busyMs')} ms (${avg('busyPerFrame')} ms per frame)` : ''}, GPU ${avg('gpu')} ms per frame (p95 ${avg('gpu95')})`);
if (PROFILE) {
  const merged = new Map();
  for (const r of results) for (const [k, v] of r.top) merged.set(k, (merged.get(k) || 0) + v / results.length);
  console.log('\nTop self time (ms per run):');
  for (const [k, v] of [...merged].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(`${r2(v).toString().padStart(8)}  ${k}`);
}
