// The game is served by Vite in development; /api goes to the local Worker
// (`npm run api:dev`, port 8787) so online features work on the dev server too.
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// public/models/trial/ holds models under review in the gallery (gitignored);
// keep them out of builds so a deploy never ships them.
const dropTrialModels = {
  name: 'drop-trial-models',
  apply: 'build',
  writeBundle(options) { rmSync(resolve(options.dir || 'dist', 'models/trial'), { recursive: true, force: true }); },
};

// The in-game Credits link to the per-asset credit lists. They are served by the
// game itself (as /credits/<name>.txt, from docs/<name>.md) so the attribution
// stays reachable wherever the source repository is.
const CREDIT_FILES = ['ai-model-credits', 'ai-creep-credits', 'music-credits', 'pixel-icon-credits'];
const creditFiles = {
  name: 'credit-files',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const name = /^\/credits\/([a-z-]+)\.txt$/.exec((req.url || '').split('?')[0])?.[1];
      if (!CREDIT_FILES.includes(name)) return next();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(readFileSync(resolve('docs', `${name}.md`)));
    });
  },
  generateBundle() {
    for (const name of CREDIT_FILES) {
      this.emitFile({ type: 'asset', fileName: `credits/${name}.txt`, source: readFileSync(resolve('docs', `${name}.md`)) });
    }
  },
};

// The server runs the simulation; the page only draws it. The build fails when a
// view module imports rule code (src/sim, src/data) or emits a source map.
// ALLOWED_RULE_IMPORTS lists view imports of rule code that are tolerated; it is
// empty, and the marker check below proves no rule code reached the bundle.
const RULE_DIRS = ['src/sim/', 'src/data/', 'server/'];
const ALLOWED_RULE_IMPORTS = new Set([]);
// Strings found only in rule code; once nothing is allowed, none may reach the bundle.
const RULE_MARKERS = ['MOD_DAMAGE_BASE_PERC', 'Too many waves spawning', 'Element mastered', 'No valid target'];
const ruleGuard = {
  name: 'rule-guard',
  apply: 'build',
  generateBundle(_, bundle) {
    const root = resolve('.') + '/';
    const rel = (id) => (id.startsWith(root) ? id.slice(root.length) : id);
    const isRule = (id) => RULE_DIRS.some((d) => rel(id).startsWith(d));
    const bad = [];
    for (const id of this.getModuleIds()) {
      if (!isRule(id)) continue;
      const info = this.getModuleInfo(id);
      for (const from of [...info.importers, ...info.dynamicImporters]) {
        const edge = `${rel(from)} -> ${rel(id)}`;
        if (!isRule(from) && !ALLOWED_RULE_IMPORTS.has(edge)) bad.push(`view imports rule code: ${edge}`);
      }
    }
    for (const [name, out] of Object.entries(bundle)) {
      if (name.endsWith('.map')) bad.push(`source map in the build: ${name}`);
      if (!ALLOWED_RULE_IMPORTS.size && out.type === 'chunk') {
        for (const m of RULE_MARKERS) if (out.code.includes(m)) bad.push(`rule code in ${name}: found "${m}"`);
      }
    }
    if (bad.length) this.error(`client build holds simulation rules:\n  ${bad.join('\n  ')}`);
  },
};

export default defineConfig({
  plugins: [dropTrialModels, creditFiles, ruleGuard],
  build: { sourcemap: false },
  server: {
    // ws: the play stream (/api/play/ws) goes through the same proxy.
    proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false, ws: true } },
  },
});
