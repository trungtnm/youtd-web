// The play server's front: WebSocket upgrades on /api/play/ws, the session of each
// account, limits, and recording finished runs. Games run in play threads
// (server/play/worker.js); this side only checks and forwards messages.
//
// The account a message acts for comes from the session cookie, checked at upgrade
// and again at every start and resume (a sign-out or a revoked session ends the
// socket), never from the message. Seeds and entropy secrets stay in the threads and their
// store; the client can state nothing about progress, results or time.

import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { authenticate } from '../../worker/sessions.js';
import { openRun } from '../../worker/runs.js';
import { recordServerRun, recordStaleServerRun } from '../../worker/verify.js';
import { ipKey, hit, LIMITS } from '../../worker/limits.js';
import { hmac, subkey, randomId, randomBytes } from '../../worker/crypto.js';
import { cleanCfg } from '../../src/sim/replay.js';
import { SIM_BUILD } from '../../src/sim/sim-build.js';
import { CATALOG_ID } from '../../src/catalog/generated.js';
import { RunStore } from './store.js';
import { newSecret } from './entropy.js';

export const PLAY_PATH = '/api/play/ws';
const MAX_MESSAGE = 8 * 1024;
const MAX_UNSENT = 1024 * 1024;
const SOCKETS_PER_IP = 8;
const MSG_RATE = 10, CMD_RATE = 30;    // per second
const MAX_DROPS = 200;                 // over-limit messages before the socket is closed
const OP = /^[A-Za-z]{1,16}$/;
const PING_MS = 30_000;
const RECORD_TRIES = 5;
const MAX_CRASHES = 2;                 // thread crashes a run may cause before it is closed
const PRUNE_MS = 3600_000;

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const u32 = (b) => ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// A token bucket refilled at `rate` per second, holding up to `rate`.
function bucket(rate) {
  let tokens = rate, at = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(rate, tokens + ((now - at) / 1000) * rate);
    at = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}

export function createPlayHost({ env, dataDir, threads = Number(process.env.PLAY_THREADS) || Math.max(1, availableParallelism() - 1),
  maxSessions = Number(process.env.PLAY_MAX_SESSIONS) || 100, clientIp = (req) => req.socket.remoteAddress || '' }) {
  const dir = join(dataDir, 'play');
  const store = new RunStore(dir);
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE, perMessageDeflate: false });
  const runs = new Map();    // runId -> { runId, userId, thread, ws, god, speed, crashes, chain }
  const byUser = new Map();  // userId -> runId of the account's current run
  const perIp = new Map();
  const workers = [];        // { w, load, sessions }
  const recording = new Set(); // recordings in progress, awaited at shutdown
  const startLocks = new Map(); // userId -> promise: one start at a time per account
  let stopping = false;

  // ---------------------------------------------------------------- threads

  function startThread(i) {
    const w = new Worker(new URL('./worker.js', import.meta.url), { workerData: { dir }, env: process.env });
    const t = { w, i, load: null, alive: true };
    workers[i] = t;
    w.on('message', (m) => fromThread(t, m));
    w.on('error', (err) => console.error(`play thread ${i} crashed:`, err?.stack || err));
    w.on('exit', (code) => {
      t.alive = false;
      if (stopping) return;
      console.error(`play thread ${i} exited (${code}); restarting`);
      startThread(i);
      // Its runs rebuild from the store on the new thread; connected players see no gap
      // beyond the rebuild. A run that keeps killing its thread is closed instead.
      for (const r of [...runs.values()]) {
        if (r.thread !== t) continue;
        r.thread = null;
        if (++r.crashes >= MAX_CRASHES) { sendTo(r.ws, { type: 'closed', reason: 'error' }); forget(r); store.append(r.runId, [{ end: 'error' }]); continue; }
        if (r.ws) resumeOnThread(r);
      }
    });
  }
  for (let i = 0; i < threads; i++) startThread(i);

  const threadFor = () => {
    const count = new Map(workers.map((t) => [t, 0]));
    for (const r of runs.values()) if (r.thread && count.has(r.thread)) count.set(r.thread, count.get(r.thread) + 1);
    return [...count.entries()].filter(([t]) => t.alive).sort((a, b) => a[1] - b[1])[0][0];
  };

  function resumeOnThread(r) {
    r.thread ||= threadFor();
    r.thread.w.postMessage({ op: 'resume', key: r.runId });
  }

  const open = (ws) => !!ws && ws.readyState === ws.OPEN;
  const sendTo = (ws, msg) => {
    if (!open(ws)) return;
    // A client that does not read its stream is dropped; it resumes on reconnect. The
    // check comes before the send, so one large message (a late-game init) still goes.
    if (ws.bufferedAmount > MAX_UNSENT) { ws.terminate(); return; }
    ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  };

  async function fromThread(t, m) {
    if (m.op === 'load') { t.load = m.load; return; }
    if (m.op === 'down') { t.down?.(); return; }
    const r = runs.get(m.key);
    if (!r) return;
    if (m.op === 'send') sendTo(r.ws, m.msg);
    else if (m.op === 'ended') {
      // Recordings of one run go in order (a victory, then the end of the continued run).
      const job = (r.chain || Promise.resolve()).then(() => record(r, m));
      r.chain = job;
      recording.add(job);
      job.finally(() => recording.delete(job));
    } else if (m.op === 'gone') {
      if (m.reason === 'stale') await recordStaleServerRun(env, r.runId, m.summary).catch((err) => console.error(err));
      sendTo(r.ws, { type: 'closed', reason: m.reason });
      forget(r);
    }
  }

  // Records an ended run, retrying while the database is busy. The run file is marked
  // ended only once its result is saved, so a run whose recording failed is recorded
  // when it is next rebuilt (a resume, or the next boot).
  async function record(r, m) {
    let result = null, saved = !!m.god;
    for (let i = 0; i < RECORD_TRIES && !saved; i++) {
      try {
        result = await recordServerRun(env, r.runId, m.summary, m.log, m.layout);
        saved = true;
      } catch (err) {
        console.error(`recording run ${r.runId} failed (try ${i + 1}):`, err?.stack || err);
        await new Promise((done) => setTimeout(done, 500 * 2 ** i));
      }
    }
    sendTo(r.ws, { type: 'over', summary: m.pub, result, final: m.final, god: m.god });
    if (!m.final || !saved) return;
    // God runs are never recorded, so their file has nothing left to give.
    if (m.god) store.remove(r.runId); else store.append(r.runId, [{ end: m.phase }]);
    forget(r);
  }

  function forget(r) {
    runs.delete(r.runId);
    if (byUser.get(r.userId) === r.runId) byUser.delete(r.userId);
  }

  // Runs held before a restart can be resumed; ones from another simulation cannot.
  async function adopt() {
    const newest = new Map();
    for (const run of store.open()) {
      const h = run.header;
      if (h.build !== SIM_BUILD) {
        if (!h.god) await recordStaleServerRun(env, h.run, run.summary).catch((err) => console.error(err));
        store.append(h.run, [{ end: 'stale' }]);
        continue;
      }
      const prev = newest.get(h.user);
      if (prev && prev.at > h.at) { store.append(h.run, [{ end: 'replaced' }]); continue; }
      if (prev) store.append(prev.run, [{ end: 'replaced' }]);
      newest.set(h.user, h);
    }
    for (const h of newest.values()) {
      runs.set(h.run, { runId: h.run, userId: h.user, thread: null, ws: null, god: !!h.god, speed: 1, crashes: 0 });
      byUser.set(h.user, h.run);
    }
    store.prune();
    if (newest.size) console.log(`play: ${newest.size} held runs can resume`);
  }
  const ready = adopt();
  const pruner = setInterval(() => store.prune(), PRUNE_MS);

  // ---------------------------------------------------------------- client messages

  // Runs that use a slot: an open socket and a clock that is not paused.
  const playing = () => [...runs.values()].filter((r) => open(r.ws) && r.speed !== 0).length;

  // The session the socket was opened with must still be valid; the account row is
  // read again, so unlocks earned since the socket opened apply.
  async function recheck(conn) {
    const auth = await authenticate(env, new Request('http://localhost/', { headers: { cookie: conn.cookie } }));
    if (!auth || auth.user.id !== conn.user.id) { conn.ws.close(4001, 'signed out'); return false; }
    conn.user = auth.user;
    return true;
  }

  // Starts are serialised per account, so two tabs starting at once cannot both get a run.
  function start(conn, body) {
    const id = conn.user.id;
    const job = (startLocks.get(id) || Promise.resolve()).then(() => startNow(conn, body));
    const tail = job.catch(() => {});
    startLocks.set(id, tail);
    tail.then(() => { if (startLocks.get(id) === tail) startLocks.delete(id); });
    return job;
  }

  async function startNow(conn, body) {
    if (!(await recheck(conn))) return;
    const { user, ws } = conn;
    const old = runs.get(byUser.get(user.id));
    if (old) {
      // One run per account: the earlier one ends as abandoned.
      if (old.ws && old.ws !== ws) sendTo(old.ws, { type: 'closed', reason: 'replaced' });
      old.ws = null;
      // A thread ends and records it, rebuilding it from the store if it left memory.
      old.thread ||= threadFor();
      old.thread.w.postMessage({ op: 'drop', key: old.runId });
    }
    if (playing() >= maxSessions) { sendTo(ws, { type: 'full' }); return; }
    const god = body.god === true;
    let rid, cfg, seed, weekly = false, week = null;
    if (god) {
      const clean = cleanCfg({ ...(isObj(body.cfg) ? body.cfg : {}), players: 1 });
      if (!clean) { sendTo(ws, { type: 'error', code: 'bad_cfg', message: 'Unknown difficulty, mode, length or modifier.' }); return; }
      cfg = { difficulty: clean.difficulty, mode: clean.mode, length: clean.length, modifiers: clean.modifiers };
      try { await hit(env, 'start', user.id, LIMITS.start); } catch (err) {
        if (!err?.status) throw err;
        sendTo(ws, { type: 'error', code: err.code, message: err.message });
        return;
      }
      rid = randomId();
      seed = u32(randomBytes(4));
    } else {
      try {
        ({ rid, cfg, seed, weekly, week } = await openRun(env, user, { cfg: body.cfg, weekly: body.weekly === true }));
      } catch (err) {
        if (!err?.status) throw err;
        sendTo(ws, { type: 'error', code: err.code, message: err.message });
        return;
      }
    }
    // The weekly run gives everyone the same waves and the same luck.
    let waveSeed, secret;
    if (weekly) {
      const key = await subkey(env.TICKET_SECRET, 'weekly-play');
      waveSeed = u32(await hmac(key, `waves:${week.id}`));
      secret = hex(await hmac(key, `entropy:${week.id}`));
    } else {
      waveSeed = u32(randomBytes(4));
      secret = newSecret();
    }
    const header = {
      run: rid, user: user.id, cfg, seed, waveSeed, secret, build: SIM_BUILD, god, weekly, at: Date.now(),
      autoWave: body.autoWave === true, autoTransmute: Array.isArray(body.autoTransmute) ? body.autoTransmute.filter((x) => typeof x === 'string').slice(0, 8) : [],
    };
    const r = { runId: rid, userId: user.id, thread: threadFor(), ws, god, speed: 1, crashes: 0 };
    runs.set(rid, r);
    byUser.set(user.id, rid);
    r.thread.w.postMessage({ op: 'start', key: rid, header });
    // The socket closed while the run was being set up: the run waits, held.
    if (!open(ws)) { r.ws = null; r.thread.w.postMessage({ op: 'hold', key: rid }); }
  }

  async function resume(conn) {
    if (!(await recheck(conn))) return;
    const r = runs.get(byUser.get(conn.user.id));
    if (!r) { sendTo(conn.ws, { type: 'closed', reason: 'none' }); return; }
    if (r.ws && r.ws !== conn.ws) { sendTo(r.ws, { type: 'closed', reason: 'elsewhere' }); r.ws.close(4000, 'elsewhere'); }
    if (!r.ws && playing() >= maxSessions) { sendTo(conn.ws, { type: 'full' }); return; }
    r.ws = conn.ws;
    r.speed = r.speed || 1;
    resumeOnThread(r);
  }

  // The player left the run for the menu: it is held as if the socket had closed.
  function leave(conn) {
    const r = current(conn);
    if (!r) return;
    r.ws = null;
    r.thread.w.postMessage({ op: 'hold', key: r.runId });
  }

  const current = (conn) => {
    const r = runs.get(byUser.get(conn.user.id));
    return r && r.ws === conn.ws && r.thread ? r : null;
  };

  async function onMessage(conn, data, isBinary) {
    let m;
    try { m = isBinary ? null : JSON.parse(data.toString()); } catch { m = null; }
    const ok = isObj(m) && (
      (m.type === 'start' && (m.cfg === undefined || isObj(m.cfg)))
      || m.type === 'resume' || m.type === 'leave'
      || (m.type === 'cmd' && typeof m.op === 'string' && OP.test(m.op) && isObj(m.args))
      || (m.type === 'speed' && [0, 1, 2, 3].includes(m.n)));
    if (!ok) { conn.ws.close(1008, 'bad message'); return; }
    if (!conn.msgs() || (m.type === 'cmd' && !conn.cmds())) {
      if (++conn.drops > MAX_DROPS) conn.ws.close(1008, 'too many messages');
      return;
    }
    await ready;
    if (m.type === 'start') {
      if (conn.starting) return;
      conn.starting = true;
      try { await start(conn, m); } finally { conn.starting = false; }
    } else if (m.type === 'resume') await resume(conn);
    else if (m.type === 'leave') leave(conn);
    else {
      const r = current(conn);
      if (!r) return;
      if (m.type === 'cmd') r.thread.w.postMessage({ op: 'cmd', key: r.runId, name: m.op, args: m.args });
      else { r.speed = m.n; r.thread.w.postMessage({ op: 'speed', key: r.runId, n: m.n }); }
    }
  }

  // Pings keep idle sockets (a paused run sends nothing) open through proxies such as
  // Cloudflare, which close a WebSocket after about 100 s without traffic; a socket that
  // misses a pong is gone and its run is held.
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.lastPong < Date.now() - 2 * PING_MS) { ws.terminate(); continue; }
      ws.ping();
    }
  }, PING_MS);

  function onConnection(ws, user, ipk, cookie) {
    ws.lastPong = Date.now();
    ws.on('pong', () => { ws.lastPong = Date.now(); });
    const conn = { ws, user, ipk, cookie, msgs: bucket(MSG_RATE), cmds: bucket(CMD_RATE), drops: 0, starting: false };
    ws.on('message', (data, isBinary) => onMessage(conn, data, isBinary).catch((err) => {
      console.error('play message failed:', err?.stack || err);
      sendTo(ws, { type: 'error', code: 'internal', message: 'Internal error.' });
    }));
    ws.on('close', () => {
      releaseIp(ipk);
      const r = runs.get(byUser.get(conn.user.id));
      // The run is held: no ticks, no CPU, until the player resumes.
      if (r && r.ws === ws) { r.ws = null; r.thread?.w.postMessage({ op: 'hold', key: r.runId }); }
    });
    ws.on('error', () => ws.terminate());
    sendTo(ws, { type: 'hello', build: SIM_BUILD, catalog: CATALOG_ID, run: byUser.has(user.id) });
  }

  // ---------------------------------------------------------------- upgrades

  async function upgrade(req, socket, head) {
    const refuse = (code, text) => { socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (stopping) return refuse(503, 'Service Unavailable');
      if (req.headers.origin !== env.APP_ORIGIN) return refuse(403, 'Forbidden');
      if (url.searchParams.get('c') !== CATALOG_ID) return refuse(409, 'Conflict');
      const ipk = ipKey(clientIp(req).replace(/^::ffff:/, ''));
      // The address's slot is taken before the session lookup, so parallel upgrades
      // cannot all pass the check; it is given back when the upgrade fails.
      if ((perIp.get(ipk) || 0) >= SOCKETS_PER_IP) return refuse(429, 'Too Many Requests');
      perIp.set(ipk, (perIp.get(ipk) || 0) + 1);
      let auth;
      try {
        const cookie = req.headers.cookie || '';
        auth = await authenticate(env, new Request('http://localhost/', { headers: { cookie } }));
        if (!auth || socket.destroyed) { releaseIp(ipk); return refuse(401, 'Unauthorized'); }
        wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, auth.user, ipk, cookie));
      } catch (err) {
        releaseIp(ipk);
        throw err;
      }
    } catch (err) {
      console.error('play upgrade failed:', err?.stack || err);
      refuse(500, 'Internal Server Error');
    }
  }

  function releaseIp(ipk) {
    perIp.set(ipk, (perIp.get(ipk) || 1) - 1);
    if (!perIp.get(ipk)) perIp.delete(ipk);
  }

  async function close() {
    stopping = true;
    clearInterval(pinger);
    clearInterval(loadLog);
    clearInterval(pruner);
    await Promise.all(workers.map((t) => (t.alive ? new Promise((done) => {
      t.down = done;
      t.w.postMessage({ op: 'shutdown' });
      setTimeout(done, 3000);
    }) : null)));
    // Results being written finish first; the threads stopped stepping at shutdown.
    await Promise.allSettled([...recording]);
    for (const ws of wss.clients) ws.close(1012, 'restart');
    await Promise.all(workers.map((t) => t.w.terminate()));
  }

  // Thread load for the load test and logs.
  const load = () => ({ threads: workers.map((t) => t.load), playing: playing(), runs: runs.size, sockets: wss.clients.size });
  // PLAY_LOAD_LOG=ms prints the load that often (tools/play-load.mjs reads it).
  const loadLog = Number(process.env.PLAY_LOAD_LOG) > 0
    ? setInterval(() => console.log(`play-load ${JSON.stringify({ at: Date.now(), ...load(), rss: process.memoryUsage().rss })}`), Number(process.env.PLAY_LOAD_LOG)) : null;

  return { upgrade, close, load, ready };
}
