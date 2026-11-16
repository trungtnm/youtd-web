# AGENTS.md

Guidance for coding agents working in this repository.

## Project

YouTD Reforged: a browser tower-defense game in three.js, recreating YouTD (the
Warcraft III map). Plain JavaScript ES modules, built with Vite. No framework, no
TypeScript, no test framework.

Read first:
- `docs/architecture.md` for code layout and data flow.
- `docs/game-design.md` for rules, economy and balance targets.
- `docs/youtd-port.md` before touching towers, items or `third_party/youtd2`.

## Commands

```bash
npm install
npm run dev            # Vite dev server on port 5317 (add -- --host 0.0.0.0 for LAN/Tailscale)
npm run build          # production build into dist/; must pass before finishing
npm run balance        # headless balance bot (see below); LOG=run.json writes a replayable log
npm run check:sim      # fail on non-deterministic code in src/sim and src/data
npm run test:replay    # replay, ownership and tampered-log checks
npm run test:stream    # the state stream rebuilds the game exactly (bot runs through encoder and GameView)
npm run test:play      # play server end to end over real sockets (own server on 8791)
npm run load:play      # play server load test (SESSIONS, SECONDS, PLAY_THREADS)
npm run make:catalog   # regenerate src/catalog/generated.js (also run before dev and build)
npm run replay -- run.json  # replay one run log
node tools/carry-bench.js  # rank every tower as a single carry vs boss/mass/air (WAVE, LVL, ONLY, TOP)
npm run bench          # render benchmark in headless Chrome; needs npm run dev running (FINISH=1 adds GPU wait; AB_ON/AB_OFF A/B a change in one page)
node tools/perf-stutter.mjs  # frame-time spread, CPU profile and GPU time over towers plus overlapping waves; needs npm run dev
npm run import:youtd   # regenerate src/data/youtd/generated.js from third_party/youtd2
PIXEL_ATLAS_DIR=/path/to/pixel-atlas npm run import:pixel-icons  # build the pixel icon atlas, regenerate docs/pixel-icon-credits.md
npm run import:ai      # copy the reviewed AI tower models and icons, regenerate src/world/ai-models.js and docs/ai-model-credits.md
npm run import:ai-creeps  # copy the reviewed AI creep models (triangle budget per category), regenerate src/world/ai-creep-models.js and docs/ai-creep-credits.md
```

Balance bot options are environment variables:

```bash
DIFF=medium MODE=build SEED=2 A=fire B=storm CAP=10 AUTO=0 V=1 node tools/balance.js
```

For runtime checks of many towers, set `game.cfg.mode = 'sandbox'` on a `Game`
instance: it skips the first-tier-only and research build rules. In the browser
that is `window.__youtd.sim` on the dev server with `/?local=1` (the game runs in
the page); `window.__youtd.game` is always the `GameView`.

`DIFF` difficulty, `MODE` build or random, `SEED` RNG seed, `A`/`B` elements the
bot researches, `CAP` max towers it builds (10 matches the intended play style),
`AUTO=1` turns on auto waves (default off, as in the game), `MODS=glass,frugal`
applies challenge modifiers, `V=1` prints per-wave lines. Run several seeds;
results vary by ±15 waves.

## Layout rules

- `src/sim/` is headless. Never import three.js or touch the DOM there; the
  play server runs it (every run is played on the server and streamed to the
  browser), and the balance bot and replays run it in Node.
- View code (`src/ui/`, `src/world/`, `src/main.js`, `src/net/`, `src/online/`,
  `src/meta/` except `run-record.js`) never imports `src/sim/`, `src/data/` or
  `server/`: the production build fails if it does (`rule-guard` in
  `vite.config.js`). It reads display data from `src/catalog/` (generated from
  `src/data/` by `npm run make:catalog`; edit the data or `tools/make-catalog.mjs`)
  and code without rules from `src/shared/`.
- The browser plays from a `GameView` (`src/net/game-view.js`), which keeps the
  `Game` field, method and event names. A field the HUD or the world starts
  reading must be added to `src/net/schema.js` and to `server/play/encode.js`;
  `npm run test:stream` checks the view against the game. `game.command` returns
  nothing in the browser: react to the event or the fields that follow.
- The simulation must be deterministic across JavaScript engines: no
  `Math.random` (use `game.rng`), no clocks, no `Math.pow`/`hypot`/`atan2`/`exp`/
  `log`/trig or `**` in `src/sim/` or `src/data/` (use `src/sim/dmath.js`), and
  ids from `game.newUid()`. `npm run check:sim` enforces this.
- Player actions go through `game.command(op, args)` with ids, never by calling
  `Game` methods from the UI or mutating state, so every run can be replayed. The
  play server stamps them with its own tick; the client cannot state progress,
  results or time.
- `src/world/` and `src/ui/` read simulation state and listen to `Game` events.
  Change rules through `Game` methods, not by mutating state from the view.
- New tower or item mechanics belong in the ability engine
  (`src/sim/abilities.js`, `applyEffect`) as reusable effect kinds, then get
  used from data (`src/data/youtd/tower-ports.js`).
- Tower icons are cut out of each family's AI concept art (`public/icons/ai/`).
- Item and interface pixel-art icons are curated in `src/data/pixel-icon-map.js`
  (Pixel Art Atlas row index per family and item, CC0). Towers and items are
  separate maps because a tower and an item can share a name. Sprites are not
  tinted, so pick tower sprites in the element's colors. Rebuild with
  `npm run import:pixel-icons` and `PIXEL_ATLAS_DIR` set to the extracted
  dataset ZIP; `public/icons/pixel/atlas.png`, `src/catalog/pixel-icons.js`,
  `src/pixel-icons.css` and `docs/pixel-icon-credits.md` are generated.
  Interface icons (elements, resources, perks, boss rewards, active abilities,
  achievements, creep sizes) are in `PIXEL_UI_MAP`, keyed by the source id
  (`perk-brutal`, `skill-lunargrace`). Render them with `pxi(key, symbol)` from
  `src/ui/util.js`, or `<i class="pxi pxi-key">symbol</i>` in static HTML; the
  symbol shows when the key has no sprite, so a new perk or ability works before
  it gets one. The atlas also holds a sprite per tower family, shown only for a
  family without an AI icon.
- Towers use the AI model set (one model per family, every tier shares it):
  concept art and extra views from an OpenAI image model, 3D by TRELLIS, held
  weapons joined in Blender. `npm run import:ai` copies
  the reviewed models and icons from `AI_DIR` (default `public/models/trial/ai`:
  `<id>.glb`, `gallery.json`, `icons/<id>.webp`, `icons/yaw.json`) into
  `public/models/ai/towers/` and `public/icons/ai/`, and generates
  `src/world/ai-models.js` and `docs/ai-model-credits.md`. A family without an AI
  model gets a procedural stand-in (`src/world/models.js`). Review models at
  `/gallery.html` on the dev server (every tower family and creep).
- Creeps use the AI creep set too (race x category: mass, normal, champion,
  air, boss; challenge bosses use boss, challenge swarms and splitter children
  mass, missing mass and champion models fall back to normal). `npm run
  import:ai-creeps` reads the creep run's manifest (`AI_CREEPS_MANIFEST`, default
  `plans/261111-1102-creep-rig-animation/manifest.json`; items with image
  `approved`, model `done` and `rigged`) and the rigged GLBs in `AI_CREEPS_DIR`
  (default `plans/261111-1102-creep-rig-animation/rigged`), compresses them and
  writes `public/models/ai/creeps/`, `src/world/ai-creep-models.js` (model, gait
  and crystal attack per slot) and `docs/ai-creep-credits.md`. The concepts are
  drawn in a rest pose and each model is rigged headless in Blender on the GPU PC
  (`tools/rig-creep.py`, run by the plan's `scripts/rig-all.mjs`: skeleton from mesh cross-sections, bone-heat
  weights, procedural Walk or Fly and Attack clips, triangle budget per category);
  the crowd bakes the move clip. `poseRigid` only moves a creep model without clips. The AI set covers
  every tower family and creep slot.
- `src/data/youtd/generated.js` is generated. Edit `tools/import-youtd2.mjs` or
  the data in `third_party/youtd2/` instead, then rerun the import.
- HUD sizes in `src/style.css` use `calc(var(--s) * Npx)` so the UI scales with
  the window. Keep that pattern for new styles.

## Licensing constraints

- Only the MIT-licensed YouTD 2 data tables may be used. Do not copy YouTD 2
  art, icons or text assets (CC-BY-NC), and do not copy ability description text
  from youtd.best or the original map. Write descriptions from the mechanics.
- Third-party assets must be CC0, CC-BY or CC-BY-SA (no NC or ND licenses,
  no custom "free to use" licenses). A converted or compressed CC-BY-SA model is
  an adaptation: keep it under CC-BY-SA and say so in its credit line.
- Third-party assets must carry credits: icons in `docs/pixel-icon-credits.md`,
  models in `docs/ai-model-credits.md` and `docs/ai-creep-credits.md`, and both in
  the in-game Credits section and the README (call them the game's 3D models, not
  "AI models"), music in `docs/music-credits.md` and Credits (the current tracks are
  generated with Google Lyria for this game, not third-party assets). The game
  serves the credit lists itself (`/credits/<name>.txt`, built from
  `docs/<name>.md` by `vite.config.js`); link to those, not to the repository.

## Verifying changes

1. `npm run build` must pass.
2. For simulation or balance changes, run the balance bot on 3+ seeds and on the
   affected difficulties; compare against the table in `docs/game-design.md`.
   Run `npm run check:sim`, `npm run test:replay` and `npm run test:stream`. Any
   change to `src/sim/`, `src/data/` or `src/shared/` changes the simulation build
   id, so runs held during a deploy are closed and kept as unverified history.
   For changes to `server/` or `src/net/`, run `npm run test:play` and
   `npm run test:api`.
3. For UI or rendering changes, check the game in a browser at 1920x1080 and
   2560x1440 (start a run, build towers, start a wave), with `npm run api:dev`
   running (or `/?local=1` on the dev server for view-only work). `window.__youtd` exposes
   `game`, `world` and `hud` for scripted checks. For changes that can affect
   frame cost, compare `npm run bench` (draw calls, render ms) before and after;
   the timings are noisy, so judge draw calls first and run it more than once.
   Machine load drifts between runs: prefer the bench's A/B mode (AB_ON/AB_OFF
   switch the change in one page) and `tools/perf-stutter.mjs` (long frames,
   CPU busy time, GPU time from timer queries) run interleaved before and after.
4. Update `docs/` when rules, data pipeline, balance targets or architecture
   change, and update the port status table in `docs/youtd-port.md` when porting
   scripts.

## Conventions

- Match the surrounding style: small helpers, short comments explaining why,
  descriptive names, no plan or ticket ids in code or commit messages.
- Distances in data from YouTD are Warcraft III units; divide by 94 for world
  units. YouTD tiers are 1-based; this game's `tier` field is 0-based.
- Plans and reports go in `plans/`; long-lived docs go in `docs/`.
