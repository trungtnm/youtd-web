// Development only (`/?local=1` on the dev server): runs the simulation in the page
// and feeds it through the real encoder and GameView, with the PlayClient interface,
// so the view can be worked on and benchmarked without the play server. The Game is
// exposed as window.__youtd.sim for scripted setups. main.js loads this file behind
// import.meta.env.DEV, and the build guard keeps it out of production bundles.

import { Emitter } from '../shared/emitter.js';
import { Game } from '../sim/game.js';
import { StreamEncoder, publicSummary } from '../../server/play/encode.js';
import { GameView } from '../net/game-view.js';

const SLICE_MS = 100;

export class LocalPlay extends Emitter {
  constructor() {
    super();
    this.state = 'ready';
    this.hasRun = false;
    this.view = null;
    this.sim = null;
  }

  connect() { return Promise.resolve(); }

  async start(body) {
    this.stop();
    const cfg = body.cfg || {};
    const g = new Game({
      ...cfg, seed: (Math.random() * 2 ** 32) >>> 0, waveSeed: (Math.random() * 2 ** 32) >>> 0,
      god: !!body.god, autoWave: !!body.autoWave, autoTransmute: body.autoTransmute || [],
    });
    if (body.sandbox) g.cfg.mode = 'sandbox';
    g.on('error', () => {});
    this.sim = g;
    this.enc = new StreamEncoder(g);
    this.speedN = 1;
    this.pending = [];
    this.view = new GameView({ send: (m) => this.onSend(m) });
    this.view.receive(JSON.parse(JSON.stringify(this.enc.init())));
    this.recorded = null;
    this.timer = setInterval(() => this.tick(), SLICE_MS);
    if (window.__youtd) window.__youtd.sim = g;
    this.emit('init', this.view);
    return { kind: 'init', value: this.view };
  }

  resume() { return Promise.resolve({ kind: 'closed', value: 'none' }); }

  onSend(m) {
    if (m.type === 'cmd') this.pending.push(m);
    else if (m.type === 'speed') { this.speedN = m.n; this.enc.speed = Math.max(1, m.n); this.enc.paused = m.n === 0; }
  }

  speed(n) { this.onSend({ type: 'speed', n }); }

  tick() {
    const g = this.sim;
    for (const m of this.pending) g.command(m.op, m.args);
    if (this.pending.length) this.enc.touch();
    this.pending = [];
    for (let i = 0; i < this.speedN * 6 && !g.isOver(); i++) g.step();
    this.view.receive(JSON.parse(JSON.stringify(this.enc.slice())));
    const mark = `${g.phase}@${g.tick}`;
    if (g.isOver() && this.recorded !== mark) {
      this.recorded = mark;
      const final = g.phase !== 'won' || g.endedByPlayer || g.finalWave === Infinity;
      this.emit('over', { type: 'over', summary: publicSummary(g.summary()), result: null, final, god: true });
    } else if (!g.isOver()) this.recorded = null;
  }

  stop() { clearInterval(this.timer); this.timer = null; }
  leave() { this.stop(); this.view = null; }
}
