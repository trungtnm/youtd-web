// Play server load test: starts server/index.js on a fresh data directory, fills it
// with SESSIONS bots playing at 3x (god mode: they build up a large field and call
// waves early to reach the late game fast), and prints each play thread's CPU share,
// the longest slice, memory, the traffic per player and /api/me latency.
// Threads must stay under 60% of a core.
//
//   SESSIONS=100 SECONDS=120 PLAY_THREADS=2 npm run load:play
//   URL=... to aim at a running server instead (its play-load lines are then not read).

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir, availableParallelism } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { GameView } from '../src/net/game-view.js';
import { CATALOG_ID } from '../src/catalog/generated.js';
import { TOWER_LIST, nextTier } from '../src/catalog/index.js';
import { isBuildable, COLS, ROWS } from '../src/shared/map-layout.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SESSIONS = Number(process.env.SESSIONS || 100);
const SECONDS = Number(process.env.SECONDS || 120);
const THREADS = process.env.PLAY_THREADS || String(Math.max(1, availableParallelism() - 1));
const PORT = 8795;
const BASE = `http://localhost:${PORT}`;
const DATA = mkdtempSync(join(tmpdir(), 'youtd-load-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = {
  ...process.env, PORT: String(PORT), DATA_DIR: DATA, APP_ORIGIN: BASE, TICKET_SECRET: 'load-test-secret-0123456789abcdef',
  TRUST_PROXY: '1', PLAY_THREADS: THREADS, PLAY_MAX_SESSIONS: String(SESSIONS), PLAY_LOAD_LOG: '1000', QUEUE_CONCURRENCY: '1',
};
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: ROOT, stdio: 'pipe', env });
const loads = [];
let out = '';
server.stdout.on('data', (d) => {
  out += d;
  for (const line of String(d).split('\n')) if (line.startsWith('play-load ')) loads.push(JSON.parse(line.slice(10)));
});
server.stderr.on('data', (d) => { out += d; });
const quit = (code) => { server.kill('SIGTERM'); setTimeout(() => { rmSync(DATA, { recursive: true, force: true }); process.exit(code); }, 1500); };
process.on('uncaughtException', (e) => { console.error(e); console.error(out.slice(-2000)); quit(1); });

for (let i = 0; i < 120; i++) { try { if ((await fetch(`${BASE}/api/me`)).ok) break; } catch { /* starting */ } await sleep(250); }

// Accounts and sessions straight into the test database (guest creation is rate limited per address).
const db = new DatabaseSync(join(DATA, 'youtd.sqlite'));
db.exec('PRAGMA busy_timeout = 10000');
const profile = JSON.stringify({ version: 1, createdAt: Date.now(), runs: 0, totals: {}, records: {}, history: [], achievements: {}, progress: {} });
const sids = [];
for (let i = 0; i < SESSIONS; i++) {
  const id = `load${String(i).padStart(4, '0')}${randomBytes(4).toString('hex')}`;
  const sid = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO users (id, name, guest, profile, created_at) VALUES (?, ?, 1, ?, ?)').run(id, `Load ${i}`, profile, Date.now());
  db.prepare('INSERT INTO sessions (hash, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)').run(createHash('sha256').update(sid).digest('hex'), id, Date.now(), Date.now());
  sids.push(sid);
}
db.close();

const TILES = [];
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (isBuildable(c, r)) TILES.push({ c, r });
const STRONG = TOWER_LIST.filter((t) => t.tier === 0).sort((a, b) => b.totalCost - a.totalCost).slice(0, 40);

let bytes = 0, frames = 0;
function bot(i) {
  const ws = new WebSocket(`ws://localhost:${PORT}/api/play/ws?c=${CATALOG_ID}`, { headers: { Origin: BASE, Cookie: `sid=${sids[i]}`, 'X-Real-IP': `10.${i >> 8}.${i & 255}.7` } });
  const view = new GameView({ send: (m) => ws.send(JSON.stringify(m)) });
  const cmd = (op, args = {}) => ws.send(JSON.stringify({ type: 'cmd', op, args }));
  ws.on('message', (d) => { bytes += d.length; frames++; const m = JSON.parse(d); if (m.type === 'init' || m.type === 'slice') view.receive(m); });
  ws.on('open', () => {
    ws.send(JSON.stringify({ type: 'start', god: true, cfg: { difficulty: 'medium', mode: 'build', length: 'full', modifiers: [] } }));
    ws.send(JSON.stringify({ type: 'speed', n: 3 }));
  });
  let built = 0;
  const timer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN || !view.started) return;
    view.flush();
    // A dozen strong towers, upgraded as far as they go, then waves called early.
    for (let k = 0; k < 3 && built < 12; k++, built++) { const t = TILES[(i * 7 + built * 13) % TILES.length]; cmd('build', { id: STRONG[(i + built) % STRONG.length].id, c: t.c, r: t.r }); }
    for (const t of view.towers.values()) if (nextTier(t.def.id) && !t.upErr) { cmd('upgrade', { tower: t.uid }); break; }
    for (const t of view.towers.values()) if (t.perkOffer) { cmd('perk', { tower: t.uid, perk: t.perkOffer[0] }); break; }
    if (view.spoils.length) cmd('spoil', { idx: 0 });
    cmd('wave');
  }, 1000);
  return { ws, view, timer };
}

const bots = [];
for (let i = 0; i < SESSIONS; i++) { bots.push(bot(i)); await sleep(20); }

// /api/me latency while the bots play.
const lat = [];
const t0 = Date.now();
while (Date.now() - t0 < SECONDS * 1000) {
  const a = performance.now();
  await fetch(`${BASE}/api/me`, { headers: { 'X-Real-IP': '10.255.0.1' } });
  lat.push(performance.now() - a);
  await sleep(500);
}
for (const b of bots) { clearInterval(b.timer); b.ws.close(); }

// Thread CPU share per second from the cumulative busy time each thread reports.
const shares = [];
for (let k = 1; k < loads.length; k++) {
  const dt = loads[k].at - loads[k - 1].at;
  loads[k].threads.forEach((t, j) => { const p = loads[k - 1].threads[j]; if (t && p && t.busyMs >= p.busyMs) shares.push({ j, share: (t.busyMs - p.busyMs) / dt, playing: loads[k].playing }); });
}
const busyShares = shares.filter((s) => s.playing >= SESSIONS * 0.9).map((s) => s.share).sort((a, b) => a - b);
const pct = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
lat.sort((a, b) => a - b);
const waves = bots.map((b) => b.view.level).sort((a, b) => a - b);
const last = loads.at(-1);
console.log(`${SESSIONS} sessions at 3x for ${SECONDS}s on ${THREADS} play threads (${availableParallelism()} cores here)`);
console.log(`waves reached: median ${pct(waves, 0.5)}, lowest ${waves[0]}, highest ${waves.at(-1)}; creeps on field (median bot) ${pct(bots.map((b) => b.view.creeps.length).sort((a, b) => a - b), 0.5)}`);
console.log(`thread CPU share with all sessions playing: median ${(pct(busyShares, 0.5) * 100).toFixed(1)}%, p95 ${(pct(busyShares, 0.95) * 100).toFixed(1)}%, max ${(busyShares.at(-1) * 100).toFixed(1)}%`);
console.log(`longest slice ${Math.max(...(last?.threads || []).map((t) => t?.maxSliceMs || 0)).toFixed(1)} ms; server memory ${(last.rss / 1048576).toFixed(0)} MB`);
console.log(`traffic ${(bytes / SECONDS / SESSIONS / 1024).toFixed(1)} KB/s per player (${frames} messages)`);
console.log(`/api/me latency: median ${pct(lat, 0.5).toFixed(1)} ms, p95 ${pct(lat, 0.95).toFixed(1)} ms, max ${lat.at(-1).toFixed(1)} ms`);
const ok = (busyShares.at(-1) ?? 1) < 0.6 && pct(lat, 0.95) < 100;
console.log(ok ? 'within budget' : 'OVER BUDGET: lower PLAY_MAX_SESSIONS or add play threads');
quit(ok ? 0 : 1);
