// The connection to the play server (/api/play/ws): starts and resumes runs, sends
// commands and speed, and feeds the stream into a GameView. A lost connection is
// retried with backoff and the run resumes where the server held it.
//
// States: idle (no socket yet), connecting, ready (connected, no run), playing,
// reconnecting (a run was playing when the socket dropped), offline (the server
// cannot be reached), full (no room for another run).
// Events: state, init (a GameView ready to draw), over (the run ended), closed
// (the server ended or replaced the run), error ({ code, message }).

import { Emitter } from '../shared/emitter.js';
import { CATALOG_ID } from '../catalog/index.js';
import { GameView } from './game-view.js';

const BACKOFF = [500, 1000, 2000, 4000, 8000];

export class PlayClient extends Emitter {
  constructor() {
    super();
    this.state = 'idle';
    this.ws = null;
    this.view = null;
    this.hasRun = false;      // the server holds a run for this account
    this.wantRun = false;     // a run is on screen: reconnect and resume it
    this.tries = 0;
    this.waiters = [];
  }

  setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }

  url() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/api/play/ws?c=${CATALOG_ID}`;
  }

  // Opens the socket if needed; resolves once it is open (rejects when it cannot open).
  connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.opening) return this.opening;
    this.setState(this.wantRun ? 'reconnecting' : 'connecting');
    this.opening = new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url()); } catch (err) { this.opening = null; reject(err); return; }
      this.ws = ws;
      // Handlers of a socket that was replaced do nothing (a late close must not clear
      // the newer socket's state or start a second one).
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.opening = null;
        this.tries = 0;
        this.setState(this.wantRun ? 'playing' : 'ready');
        resolve();
        if (this.wantRun) this.send({ type: 'resume' });
      };
      ws.onmessage = (e) => { if (this.ws === ws) this.onMessage(e.data); };
      ws.onclose = (e) => {
        if (this.ws !== ws) return;
        const wasOpen = !this.opening;
        this.opening = null;
        this.ws = null;
        if (!wasOpen) reject(new Error('cannot reach the play server'));
        this.onClose(e.code);
      };
    });
    return this.opening;
  }

  onClose(code) {
    if (code === 4000) { this.wantRun = false; this.setState('ready'); this.emit('closed', 'elsewhere'); return; }
    if (code === 4001) { this.wantRun = false; this.setState('idle'); this.settle('closed', 'signedout'); this.emit('closed', 'signedout'); return; }
    if (this.wantRun) {
      // The run is held on the server: keep trying, then resume it.
      this.setState('reconnecting');
      const wait = BACKOFF[Math.min(this.tries++, BACKOFF.length - 1)];
      clearTimeout(this.retry);
      this.retry = setTimeout(() => this.connect().catch(() => {}), wait);
    } else {
      // A start or resume waiting for its answer will not get one on this socket.
      this.settle('offline');
      this.setState(this.tries ? 'offline' : 'idle');
    }
  }

  send(m) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  onMessage(text) {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    switch (m.type) {
      case 'hello': this.hasRun = !!m.run; this.emit('hello', m); break;
      case 'init':
        this.view ||= new GameView({ send: (x) => this.send(x) });
        this.view.receive(m);
        this.wantRun = true;
        this.hasRun = true;
        this.setState('playing');
        this.settle('init', this.view);
        this.emit('init', this.view);
        break;
      case 'slice': this.view?.receive(m); break;
      case 'over':
        if (m.final) this.hasRun = false;
        this.emit('over', m);
        break;
      case 'full': this.setState('full'); this.settle('full'); this.emit('full'); break;
      case 'closed':
        this.hasRun = false;
        if (m.reason !== 'none') this.wantRun = false;
        this.settle('closed', m.reason);
        this.emit('closed', m.reason);
        break;
      case 'error': this.settle('error', m); this.emit('error', m); break;
      default: break;
    }
  }

  // Waits for the answer to a start or resume: { kind, value }.
  answer() { return new Promise((resolve) => this.waiters.push(resolve)); }
  settle(kind, value) { const w = this.waiters; this.waiters = []; for (const f of w) f({ kind, value }); }

  // Starts a run. Resolves to { kind: 'init', value: view } or { kind: 'full' | 'error' | 'closed' }.
  async start(body) {
    await this.connect();
    this.view = new GameView({ send: (x) => this.send(x) });
    const done = this.answer();
    this.send({ type: 'start', ...body });
    return done;
  }

  // Resumes the run the server holds for this account.
  async resume() {
    await this.connect();
    this.view = new GameView({ send: (x) => this.send(x) });
    this.wantRun = true;
    const done = this.answer();
    this.send({ type: 'resume' });
    return done;
  }

  speed(n) { this.send({ type: 'speed', n }); }

  // Leaves the run on screen for the menu; the server holds it until the player
  // continues it, starts another or it expires.
  leave() {
    if (this.wantRun) this.send({ type: 'leave' });
    this.wantRun = false;
    this.view = null;
  }

  // The account changed (sign-in, sign-out): the socket belongs to the old one, so it
  // is closed and the next start or resume opens a new one.
  reset() {
    this.wantRun = false;
    this.view = null;
    this.hasRun = false;
    const ws = this.ws;
    this.ws = null;
    this.opening = null;
    clearTimeout(this.retry);
    ws?.close(1000, 'account changed');
    this.setState('idle');
  }
}
