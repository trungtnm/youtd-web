// The sessions of one play thread: a Game per run, stepped on the server's clock,
// its commands applied and logged, its slices encoded for the player. The host
// (server/play/host.js) owns the sockets and talks to this through messages:
//
//   in:  start { key, header } | resume { key } | cmd { key, name, args } |
//        speed { key, n } | hold { key } | drop { key } | shutdown
//   out: send { key, msg (JSON text) } | ended { key, summary, log, layout, phase, final } |
//        gone { key, reason }
// The host marks a run's file as ended once its result is saved.

import { Game, validCommand, LOG_VERSION } from '../../src/sim/game.js';
import { SIM_BUILD } from '../../src/sim/sim-build.js';
import { towerLayout } from '../../worker/verify.js';
import { StreamEncoder, publicSummary } from './encode.js';
import { entropyFor } from './entropy.js';

export const SLICE_MS = 100;
const TICKS_PER_SLICE = 6;
const MAX_COMMANDS = 50_000;
const MARK_EVERY = 50;            // slices between tick marks in the store (5 s)
// A held run leaves memory after this long (PLAY_HOLD_MS, for tests); its store stays.
export const HOLD_MS = Number(process.env.PLAY_HOLD_MS) || 10 * 60_000;
const SPEEDS = new Set([0, 1, 2, 3]);

export class PlayRunner {
  constructor({ store, out, now = () => Date.now() }) {
    this.store = store;
    this.out = out;
    this.now = now;
    this.sessions = new Map();
    this.stats = { slices: 0, busyMs: 0, maxSliceMs: 0 };
  }

  handle(m) {
    const s = m.key ? this.sessions.get(m.key) : null;
    try {
      switch (m.op) {
        case 'start': return this.start(m.key, m.header);
        case 'resume': return this.resume(m.key, m.header);
        case 'cmd': if (s) this.queue(s, m.name, m.args); return;
        case 'speed': if (s && SPEEDS.has(m.n)) { s.speed = m.n; s.enc.speed = Math.max(1, m.n); s.enc.paused = m.n === 0; s.dirty = true; } return;
        case 'hold': if (s) this.hold(s); return;
        case 'drop': {
          const d = s || this.rebuild(m.key, false);
          if (d) this.drop(d); else this.out({ op: 'gone', key: m.key, reason: 'ended' });
          return;
        }
        case 'shutdown': return this.shutdown();
        default: return;
      }
    } catch (err) {
      this.fail(m.key, err);
    }
  }

  // ---------------------------------------------------------------- lifecycle

  makeGame(h) {
    return new Game({
      ...h.cfg, seed: h.seed, god: !!h.god, players: 1, autoWave: !!h.autoWave, autoTransmute: h.autoTransmute || [],
      waveSeed: h.waveSeed, entropy: entropyFor(h.secret),
    });
  }

  open(key, h, game) {
    const enc = new StreamEncoder(game);
    const s = { key, h, g: game, enc, speed: 1, held: false, heldAt: 0, pending: [], logged: game.log.length, slices: 0, ended: null };
    game.on('error', () => {});
    this.sessions.set(key, s);
    this.out({ op: 'send', key, msg: JSON.stringify(enc.init()) });
    return s;
  }

  start(key, h) {
    this.store.create(h);
    this.open(key, h, this.makeGame(h));
  }

  // A reload finds its run in memory; after an eviction or a restart it is rebuilt
  // by replaying its stored commands.
  resume(key) {
    const s = this.sessions.get(key);
    if (s) {
      // A run comes back playing, even if the tab was hidden (paused) when it left.
      s.held = false;
      s.speed = s.speed || 1;
      s.enc.speed = s.speed;
      s.enc.paused = false;
      this.out({ op: 'send', key, msg: JSON.stringify(s.enc.init()) });
      return;
    }
    this.rebuild(key, true);
  }

  // Rebuilds a run from its store by replaying its commands to the last saved tick.
  // `send` streams it to the player (a resume); otherwise the session is only for
  // ending it. Returns the session, or null when the run cannot be rebuilt.
  rebuild(key, send) {
    const r = this.store.read(key);
    if (!r || r.ended) { if (send) this.out({ op: 'gone', key, reason: 'ended' }); return null; }
    if (r.header.build !== SIM_BUILD) { if (send) this.out({ op: 'gone', key, reason: 'stale', summary: r.summary }); return null; }
    const g = this.makeGame(r.header);
    let i = 0;
    while (g.tick < r.tick || i < r.cmds.length) {
      while (i < r.cmds.length && r.cmds[i][0] <= g.tick) g.applyLogged(r.cmds[i++]);
      if (g.tick >= r.tick || !g.step()) break;
    }
    while (i < r.cmds.length) g.applyLogged(r.cmds[i++]);
    const s = send ? this.open(key, r.header, g)
      : { key, h: r.header, g, enc: { close() {} }, speed: 0, held: true, heldAt: this.now(), pending: [], logged: g.log.length, slices: 0, ended: null };
    s.ended = g.isOver() ? `${g.phase}@${g.tick}` : null;
    // A run that ended but whose file was never marked had its result lost (a failed
    // recording or a restart in between): record it again. Recording is idempotent.
    if (send && g.isOver()) this.finish(s);
    return s;
  }

  hold(s) {
    s.held = true;
    s.heldAt = this.now();
    this.save(s, true);
  }

  // The player started another run: this one ends as abandoned.
  drop(s) {
    if (!s) return;
    const g = s.g;
    if (!g.isOver() && g.level > 0) { g.command('abandon'); this.finish(s); this.close(s); return; }
    // Over and recorded, or left before its first wave (nothing to record): it just ends.
    this.store.append(s.key, [{ end: g.isOver() ? g.phase : 'unplayed' }]);
    this.close(s);
    this.out({ op: 'gone', key: s.key, reason: 'ended' });
  }

  close(s) {
    s.enc.close();
    if (this.sessions.get(s.key) === s) this.sessions.delete(s.key);
  }

  fail(key, err) {
    console.error(`play session ${key} failed:`, err?.stack || err);
    const s = this.sessions.get(key);
    if (s) { try { this.save(s, true); } catch { /* the store is the problem */ } this.close(s); }
    this.out({ op: 'gone', key, reason: 'error' });
  }

  // Writes newly applied commands, and a tick mark when asked. `summary` adds the run's
  // summary, kept for a run that cannot be resumed after a rule change.
  save(s, mark = false, summary = mark) {
    const lines = s.g.log.slice(s.logged);
    s.logged = s.g.log.length;
    if (mark) lines.push({ t: s.g.tick });
    if (summary) lines.push({ s: s.g.summary() });
    this.store.append(s.key, lines);
  }

  // The clock stops first, so nothing ends after the summaries are saved.
  shutdown() {
    this.stopped = true;
    for (const s of this.sessions.values()) { try { this.save(s, true); } catch (err) { console.error(err); } }
    this.out({ op: 'down' });
  }

  // ---------------------------------------------------------------- commands and clock

  queue(s, op, args) {
    if (s.g.log.length + s.pending.length >= MAX_COMMANDS) return;
    s.pending.push([op, args]);
  }

  // One step of the clock for every session that is playing.
  tick() {
    if (this.stopped) return;
    const t0 = performance.now();
    const now = this.now();
    for (const s of [...this.sessions.values()]) {
      if (s.held) {
        if (now - s.heldAt > HOLD_MS) this.close(s);
        continue;
      }
      try { this.stepSession(s); } catch (err) { this.fail(s.key, err); }
    }
    const ms = performance.now() - t0;
    this.stats.slices++;
    this.stats.busyMs += ms;
    this.stats.maxSliceMs = Math.max(this.stats.maxSliceMs, ms);
  }

  stepSession(s) {
    const g = s.g;
    // Commands since the last slice apply at this slice's first tick. A command that
    // breaks the shape rules is dropped; one the rules refuse answers with an error event.
    for (const [op, args] of s.pending) {
      if (!validCommand([g.tick, 0, op, args], 1)) continue;
      g.command(op, args);
    }
    const commanded = s.pending.length > 0;
    s.pending = [];
    if (commanded) s.enc.touch();
    const n = s.speed * TICKS_PER_SLICE;
    // Paused, or over and waiting for the player: nothing moves until a command does
    // (a speed change still sends one slice, so the player sees it confirmed).
    if (!commanded && !s.dirty && (n === 0 || (g.isOver() && s.ended))) return;
    s.dirty = false;
    for (let i = 0; i < n && !g.isOver(); i++) g.step();
    this.out({ op: 'send', key: s.key, msg: JSON.stringify(s.enc.slice()) });
    s.slices++;
    this.save(s, s.slices % MARK_EVERY === 0, false);
    // A run that just ended is recorded; after a victory the player may continue it,
    // and it is recorded again when it finally ends.
    if (g.isOver() && s.ended !== `${g.phase}@${g.tick}`) {
      s.ended = `${g.phase}@${g.tick}`;
      this.finish(s);
    } else if (!g.isOver()) s.ended = null;
  }

  finish(s) {
    const g = s.g;
    this.save(s, true);
    const log = { ...g.exportLog(SIM_BUILD), v: LOG_VERSION };
    // Nothing more can happen to a lost or abandoned run, or one the player ended.
    const final = g.phase !== 'won' || g.endedByPlayer || g.finalWave === Infinity;
    this.out({ op: 'ended', key: s.key, summary: g.summary(), pub: publicSummary(g.summary()), log, layout: towerLayout(g), god: !!s.h.god, final, phase: g.phase });
  }

  // Load figures for the host and the load test.
  load() {
    let playing = 0;
    for (const s of this.sessions.values()) if (!s.held && s.speed > 0) playing++;
    return { sessions: this.sessions.size, playing, ...this.stats };
  }
}
