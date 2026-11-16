// Command logs of the runs the play server holds, one JSON-lines file per run in
// DATA_DIR/play/: a header (settings, seeds, entropy secret, simulation build),
// then the commands as they were applied ([tick, slot, op, args]), tick marks
// ({ t }), the last saved summary ({ s }) and finally { end } once the run is over.
// A run rebuilds by replaying its file up to the last mark, so a reload, an
// eviction from memory or a server restart resumes it where it stopped.

import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const KEEP_MS = 7 * 24 * 3600_000;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

export class RunStore {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  path(runId) {
    if (!ID.test(runId)) throw new Error('bad run id');
    return join(this.dir, `${runId}.jsonl`);
  }

  create(header) { writeFileSync(this.path(header.run), `${JSON.stringify({ h: header })}\n`); }

  // Appends lines (commands, marks, summaries) in one write.
  append(runId, lines) {
    if (lines.length) appendFileSync(this.path(runId), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }

  remove(runId) { try { unlinkSync(this.path(runId)); } catch { /* already gone */ } }

  has(runId) { return ID.test(runId) && existsSync(this.path(runId)); }

  // { header, cmds, tick, summary, ended } or null for a missing or broken file.
  read(runId) {
    let text;
    try { text = readFileSync(this.path(runId), 'utf8'); } catch { return null; }
    const out = { header: null, cmds: [], tick: 0, summary: null, ended: null };
    for (const line of text.split('\n')) {
      if (!line) continue;
      let v;
      try { v = JSON.parse(line); } catch { continue; } // a line cut short by a crash
      if (Array.isArray(v)) { out.cmds.push(v); out.tick = Math.max(out.tick, v[0]); } else if (v.h) out.header = v.h;
      else if (v.t !== undefined) out.tick = Math.max(out.tick, v.t);
      else if (v.s) out.summary = v.s;
      else if (v.end) out.ended = v.end;
    }
    return out.header ? out : null;
  }

  // Headers of every run file not marked as ended.
  open() {
    const out = [];
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith('.jsonl')) continue;
      const r = this.read(f.slice(0, -6));
      if (r && !r.ended) out.push(r);
    }
    return out;
  }

  // Removes run files older than a week.
  prune(now = Date.now()) {
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith('.jsonl')) continue;
      const p = join(this.dir, f);
      try { if (now - statSync(p).mtimeMs > KEEP_MS) unlinkSync(p); } catch { /* already gone */ }
    }
  }
}
