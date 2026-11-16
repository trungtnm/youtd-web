// End-to-end test of the play server: starts server/index.js on a fresh data
// directory, connects guests over WebSockets and plays runs with a bot that sees only
// what a GameView shows. Checks the upgrade guards, that the view matches a replay of
// the stored log, resume from memory, after eviction and after a server restart,
// recording, the weekly run, the session cap, that no seed or secret reaches a client,
// and that malformed, oversized, flooding and impossible commands change no result.
//
//   npm run test:play

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { GameView } from '../src/net/game-view.js';
import { CATALOG_ID } from '../src/catalog/generated.js';
import { TOWER_LIST, ITEMS } from '../src/catalog/index.js';
import { isBuildable, COLS, ROWS } from '../src/shared/map-layout.js';
import { replayLog } from '../src/sim/replay.js';
import { entropyFor } from '../server/play/entropy.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791;
const BASE = `http://localhost:${PORT}`;
const DATA = mkdtempSync(join(tmpdir(), 'youtd-play-'));
const VARS = { APP_ORIGIN: BASE, TICKET_SECRET: 'play-test-secret-0123456789abcdef', PLAY_THREADS: '2', PLAY_MAX_SESSIONS: '2', PLAY_HOLD_MS: '1500' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- server

let server;
function startServer() {
  const env = { ...process.env, ...VARS, PORT: String(PORT), DATA_DIR: DATA };
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: ROOT, stdio: 'pipe', env });
  let log = '';
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });
  server.logs = () => log;
  return waitReady();
}
async function waitReady() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`server exited:\n${server.logs().slice(-2000)}`);
    try { if ((await fetch(`${BASE}/api/me`)).ok) return; } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('server did not start');
}
const stopServer = () => new Promise((resolve) => {
  if (server.exitCode !== null) return resolve();
  server.once('exit', resolve);
  server.kill('SIGTERM');
});

async function guest() {
  const res = await fetch(`${BASE}/api/auth/guest`, { method: 'POST', headers: { 'X-YouTD': '1', Origin: BASE } });
  assert.equal(res.status, 200);
  const sid = res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('sid='));
  return { sid, user: (await res.json()).user };
}
const api = async (g, path) => (await fetch(`${BASE}/api${path}`, { headers: { Cookie: g.sid } })).json();

// ---------------------------------------------------------------- client

class Player {
  constructor(g) { this.g = g; this.raw = []; this.msgs = []; this.view = null; }

  connect({ origin = BASE, catalog = CATALOG_ID, cookie = this.g.sid } = {}) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${PORT}/api/play/ws?c=${catalog}`, { headers: { Origin: origin, Cookie: cookie || '' } });
      this.ws = ws;
      this.closed = null;
      this.view = new GameView({ send: (m) => this.send(m) });
      ws.on('message', (data) => {
        const text = data.toString();
        this.raw.push(text);
        const m = JSON.parse(text);
        if (m.type === 'init' || m.type === 'slice') { this.view.receive(m); this.view.flush(); } else this.msgs.push(m);
      });
      ws.on('open', () => resolve(this));
      ws.on('unexpected-response', (req, res) => { reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })); });
      ws.on('error', reject);
      ws.on('close', (code) => { this.closed = code; });
    });
  }

  send(m) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  cmd(op, args = {}) { this.send({ type: 'cmd', op, args }); }
  async waitFor(pred, ms = 60_000, what = 'condition') {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (pred()) return; await sleep(50); }
    throw new Error(`timed out waiting for ${what}`);
  }
  async start(body) {
    this.send({ type: 'start', cfg: { difficulty: 'easy', mode: 'build', length: 'trial', modifiers: [] }, ...body });
    await this.waitFor(() => this.view.started || this.msgs.some((m) => m.type === 'full' || m.type === 'error'), 20_000, 'run start');
  }
  close() { return new Promise((r) => { if (this.ws.readyState === WebSocket.CLOSED) r(); else { this.ws.once('close', r); this.ws.close(); } }); }
}

// ---------------------------------------------------------------- a bot that plays from the view

const TILES = [];
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (isBuildable(c, r) && r % 2 === 0) TILES.push({ c, r });

function botAct(p, el = 'fire') {
  const v = p.view;
  if (v.isOver()) return;
  if (v.research[el] < 2 && v.tomes >= v.researchCost(el)) p.cmd('research', { el });
  const def = TOWER_LIST.filter((t) => t.tier === 0 && t.element === el && v.research[el] >= t.reqLevel).sort((a, b) => a.totalCost - b.totalCost)[0];
  if (def && v.towers.size < 6 && v.gold >= def.totalCost) {
    const tile = TILES.find((t) => !v.buildCheck(def.id, t.c, t.r));
    if (tile) p.cmd('build', { id: def.id, c: tile.c, r: tile.r });
  }
  for (const t of v.towers.values()) if (t.perkOffer) p.cmd('perk', { tower: t.uid, perk: t.perkOffer[0] });
  for (const it of v.stash) {
    const t = [...v.towers.values()].find((x) => x.items.some((s, i) => !s && i < v.itemSlots()));
    if (t && ITEMS[it.id].kind === 'equip') { p.cmd('equip', { item: it.uid, tower: t.uid }); break; }
  }
  if (v.spoils.length) p.cmd('spoil', { idx: 0 });
  if (!v.activeWaves.length) p.cmd('wave');
}

async function playTo(p, wave, ms = 120_000) {
  const end = Date.now() + ms;
  while (p.view.level < wave && !p.view.isOver() && Date.now() < end) { botAct(p); await sleep(300); }
  assert.ok(p.view.level >= wave || p.view.isOver(), `reached wave ${wave}`);
}

// ---------------------------------------------------------------- checks

const results = [];
async function test(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); console.log(`ok   ${name}`); } catch (e) { results.push(`FAIL ${name}\n     ${e.stack}`); console.log(`FAIL ${name}\n     ${e.stack}`); process.exitCode = 1; }
}

// The newest run of an account, from the server's store.
function runOf(g) {
  const hs = readdirSync(join(DATA, 'play')).map((f) => JSON.parse(readFileSync(join(DATA, 'play', f), 'utf8').split('\n')[0]).h);
  return hs.filter((h) => h.user === g.user.id).sort((x, y) => y.at - x.at)[0].run;
}

// Seeds and secrets of every run, from the server's own store.
function secrets() {
  const out = [];
  for (const f of readdirSync(join(DATA, 'play'))) {
    const h = JSON.parse(readFileSync(join(DATA, 'play', f), 'utf8').split('\n')[0]).h;
    out.push(String(h.seed), String(h.waveSeed), h.secret);
  }
  return out;
}

function storedLog(userId, runId) {
  const dir = join(DATA, 'logs', 'logs', userId);
  const f = readdirSync(dir).filter((x) => x.startsWith(`${runId}-`)).sort().at(-1);
  return JSON.parse(gunzipSync(readFileSync(join(dir, f))).toString());
}

// The run as a fresh replay of its stored log ends: it must be what the player saw.
function assertMatchesReplay(view, log) {
  const r = replayLog(log, { entropyFor });
  assert.equal(r.error, null, 'stored log replays');
  const g = r.game;
  assert.equal(view.level, g.level);
  assert.equal(view.gold, Math.floor(g.gold));
  assert.equal(view.score, g.score);
  assert.equal(view.towers.size, g.towers.size);
  for (const t of g.towers.values()) {
    const vt = view.towers.get(t.uid);
    assert.ok(vt, `tower ${t.uid} in view`);
    assert.equal(vt.def.id, t.def.id);
    assert.equal(vt.level, t.level);
  }
}

const players = [];
try {
  await startServer();
  const A = await guest(), B = await guest(), C = await guest();

  await test('upgrades need our origin, the current catalog and a session', async () => {
    const p = new Player(A);
    await assert.rejects(p.connect({ origin: 'http://evil.example' }), (e) => e.status === 403);
    await assert.rejects(p.connect({ catalog: 'old' }), (e) => e.status === 409);
    await assert.rejects(p.connect({ cookie: '' }), (e) => e.status === 401);
  });

  const a = new Player(A);
  players.push(a);
  await a.connect();

  await test('a guest plays a run from the stream', async () => {
    await a.start({});
    a.send({ type: 'speed', n: 3 });
    await playTo(a, 4);
    assert.ok(a.view.towers.size > 0, 'built towers');
  });

  let before;
  await test('a reload resumes the run from memory', async () => {
    before = { level: a.view.level, towers: [...a.view.towers.keys()].sort() };
    await a.close();
    await sleep(300);
    await a.connect();
    a.send({ type: 'resume' });
    await a.waitFor(() => a.view.started, 10_000, 'init after resume');
    assert.ok(a.view.level >= before.level);
    assert.deepEqual([...a.view.towers.keys()].sort(), before.towers);
  });

  await test('a run evicted from memory resumes from its store', async () => {
    a.send({ type: 'speed', n: 3 });
    await playTo(a, 5);
    const towers = [...a.view.towers.keys()].sort();
    const gold = a.view.gold;
    await a.close();
    await sleep(2500); // past PLAY_HOLD_MS
    await a.connect();
    a.send({ type: 'resume' });
    await a.waitFor(() => a.view.started, 15_000, 'init after eviction');
    assert.deepEqual([...a.view.towers.keys()].sort(), towers);
    assert.equal(a.view.gold, gold);
  });

  await test('the session cap answers full', async () => {
    const b = new Player(B);
    players.push(b);
    await b.connect();
    await b.start({});
    assert.ok(b.view.started, 'second player starts');
    const c = new Player(C);
    players.push(c);
    await c.connect();
    await c.start({});
    assert.ok(c.msgs.some((m) => m.type === 'full'), 'third player is told the server is full');
    await c.close();
    await b.close();
  });

  await test('malformed, oversized, flooding and impossible commands change no result', async () => {
    a.send({ type: 'speed', n: 1 });
    const gold = a.view.gold;
    // Impossible: on the path, unknown tower, someone else's tower, a gold argument.
    a.cmd('build', { id: TOWER_LIST[0].id, c: 0, r: 0 });
    a.cmd('build', { id: 'nope', c: 3, r: 3 });
    a.cmd('upgrade', { tower: 999999 });
    a.cmd('build', { id: TOWER_LIST[0].id, c: 3, r: 4, gold: 1e9 });
    a.cmd('sell', { tower: -1 });
    // Flood: far more than ten messages a second; the extra ones are dropped.
    const logged = () => readFileSync(join(DATA, 'play', `${runOf(A)}.jsonl`), 'utf8').split('\n').filter((l) => l.includes('"priority"')).length;
    const n0 = logged();
    for (let i = 0; i < 150; i++) a.cmd('priority', { tower: [...a.view.towers.keys()][0], prio: i % 2 ? 'last' : 'first' });
    await sleep(6000); // the store is written at least every few seconds
    assert.ok(logged() - n0 <= 25, `flood limited (${logged() - n0} applied)`);
    assert.ok(a.view.gold <= gold + 500, 'no gold appeared');
    assert.equal(a.closed, null, 'a short flood keeps the socket');
    // A socket that keeps flooding is closed; its run is held, not lost.
    const z = new Player(A);
    players.push(z);
    await z.connect();
    for (let i = 0; i < 400; i++) z.send({ type: 'speed', n: 1 });
    await z.waitFor(() => z.closed !== null, 5000, 'close on a long flood');
    assert.equal(z.closed, 1008);
    const x = new Player(A);
    players.push(x);
    await x.connect();
    x.send('{not json');
    await x.waitFor(() => x.closed !== null, 5000, 'close on malformed');
    assert.equal(x.closed, 1008);
    const y = new Player(A);
    players.push(y);
    await y.connect();
    y.send(JSON.stringify({ type: 'cmd', op: 'wave', args: { pad: 'x'.repeat(9000) } }));
    await y.waitFor(() => y.closed !== null, 5000, 'close on oversized');
    assert.equal(y.closed, 1009);
    // The other sockets of the account did not take the run.
    await a.waitFor(() => a.closed === null, 1000);
  });

  await test('a server restart resumes every held run', async () => {
    await playTo(a, 6);
    const towers = [...a.view.towers.keys()].sort();
    await a.close();
    await sleep(300);
    await stopServer();
    await startServer();
    await a.connect();
    a.send({ type: 'resume' });
    await a.waitFor(() => a.view.started, 20_000, 'init after restart');
    assert.deepEqual([...a.view.towers.keys()].sort(), towers);
  });

  await test('the finished run is recorded from the server result and matches a replay of its log', async () => {
    a.send({ type: 'speed', n: 3 });
    await playTo(a, 7);
    a.cmd('abandon');
    await a.waitFor(() => a.msgs.some((m) => m.type === 'over'), 20_000, 'over');
    const over = a.msgs.find((m) => m.type === 'over');
    assert.equal(over.summary.outcome, 'abandoned');
    assert.equal(over.summary.cfg.seed, undefined, 'no seed in the summary');
    assertMatchesReplay(a.view, storedLog(A.user.id, runOf(A)));
    const prof = await api(A, '/profile');
    assert.equal(prof.profile.runs, 1);
    assert.equal(prof.profile.history.at(-1).level, a.view.level);
    assert.equal(prof.profile.history.at(-1).unverified, undefined);
  });

  await test('the weekly run gives two accounts the same waves', async () => {
    const b = new Player(B);
    players.push(b);
    await b.connect();
    await a.start({ weekly: true });
    await b.start({ weekly: true });
    assert.deepEqual(a.view.preview, b.view.preview);
    await b.close();
  });

  await test('a start with bad settings or a locked modifier is refused', async () => {
    a.msgs.length = 0;
    a.send({ type: 'start', cfg: { difficulty: 'nightmare', mode: 'build', length: 'trial', modifiers: [] } });
    await a.waitFor(() => a.msgs.some((m) => m.type === 'error'), 5000, 'bad cfg error');
    assert.equal(a.msgs.find((m) => m.type === 'error').code, 'bad_cfg');
    a.msgs.length = 0;
    a.send({ type: 'start', cfg: { difficulty: 'easy', mode: 'build', length: 'trial', modifiers: ['glass'] } });
    await a.waitFor(() => a.msgs.some((m) => m.type === 'error'), 5000, 'locked modifier error');
    assert.equal(a.msgs.find((m) => m.type === 'error').code, 'modifier_locked');
  });

  await test('a run without defenders ends in defeat and is recorded', async () => {
    a.msgs.length = 0;
    a.view = new GameView({ send: (m) => a.send(m) });
    await a.start({ cfg: { difficulty: 'extreme', mode: 'build', length: 'trial', modifiers: [] } });
    a.send({ type: 'speed', n: 3 });
    const end = Date.now() + 240_000;
    while (!a.msgs.some((m) => m.type === 'over') && Date.now() < end) { a.cmd('wave'); await sleep(1000); }
    const over = a.msgs.find((m) => m.type === 'over');
    assert.ok(over, 'the run ended');
    assert.equal(over.summary.outcome, 'lost');
    assert.ok(over.result && over.final, 'recorded as final');
    assert.equal(a.view.phase, 'lost');
  });

  await test('a run held across a deploy that changed the rules is kept as unverified history', async () => {
    const b = new Player(B);
    players.push(b);
    await b.connect();
    await b.start({});
    b.send({ type: 'speed', n: 3 });
    await playTo(b, 2);
    await b.close();
    await sleep(300);
    await stopServer();
    // What a deploy with another simulation build looks like to the held run.
    const file = join(DATA, 'play', `${runOf(B)}.jsonl`);
    const lines = readFileSync(file, 'utf8').split('\n');
    const head = JSON.parse(lines[0]);
    head.h.build = 'older-build';
    lines[0] = JSON.stringify(head);
    writeFileSync(file, lines.join('\n'));
    await startServer();
    await b.connect();
    b.msgs.length = 0;
    b.send({ type: 'resume' });
    await b.waitFor(() => b.msgs.some((m) => m.type === 'closed'), 10_000, 'closed');
    const prof = await api(B, '/profile');
    assert.equal(prof.profile.history.at(-1).unverified, true);
    await b.close();
  });

  await test('two tabs starting at once leave one run, and a signed-out socket is closed', async () => {
    const c1 = new Player(C), c2 = new Player(C);
    players.push(c1, c2);
    await c1.connect();
    await c2.connect();
    const cfg = { difficulty: 'easy', mode: 'build', length: 'trial', modifiers: [] };
    c1.send({ type: 'start', cfg });
    c2.send({ type: 'start', cfg });
    await sleep(2000);
    const live = readdirSync(join(DATA, 'play')).map((f) => readFileSync(join(DATA, 'play', f), 'utf8'))
      .filter((t) => JSON.parse(t.split('\n')[0]).h.user === C.user.id && !t.includes('"end"'));
    assert.equal(live.length, 1, 'one live run for the account');
    await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { 'X-YouTD': '1', Origin: BASE, Cookie: C.sid } });
    c1.send({ type: 'start', cfg });
    await c1.waitFor(() => c1.closed !== null, 5000, 'close after sign-out');
    assert.equal(c1.closed, 4001);
    await c2.close();
  });

  await test('no message holds a seed or an entropy secret', async () => {
    const all = players.flatMap((p) => p.raw);
    assert.ok(all.length > 100);
    for (const s of secrets()) {
      const re = new RegExp(`(^|[^0-9a-f])${s}([^0-9a-f]|$)`);
      assert.ok(!all.some((m) => re.test(m)), `secret ${s} reached a client`);
    }
    assert.ok(!all.some((m) => /"(seed|waveSeed|secret|entropy)"/.test(m)), 'no seed field');
  });
} finally {
  for (const p of players) p.ws?.terminate();
  if (server) await stopServer();
  if (process.exitCode) console.log(server?.logs().slice(-3000));
  rmSync(DATA, { recursive: true, force: true });
}
console.log(`\n${results.filter((r) => r.startsWith('ok')).length}/${results.length} passed`);
