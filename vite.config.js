// The game is served by Vite in development; /api goes to the local Worker
// (`npm run api:dev`, port 8787) so online features work on the dev server too.
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// public/models/trial/ holds models under review in the gallery (gitignored);
// keep them out of builds so a deploy never ships them.
const dropTrialModels = {
  name: 'drop-trial-models',
  apply: 'build',
  writeBundle(options) { rmSync(resolve(options.dir || 'dist', 'models/trial'), { recursive: true, force: true }); },
};

export default defineConfig({
  plugins: [dropTrialModels],
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } },
  },
});
