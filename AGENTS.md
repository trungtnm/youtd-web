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
npm run replay -- run.json  # replay one run log
node tools/carry-bench.js  # rank every tower as a single carry vs boss/mass/air (WAVE, LVL, ONLY, TOP)
npm run bench          # render benchmark in headless Chrome; needs npm run dev running (FINISH=1 adds GPU wait; AB_ON/AB_OFF A/B a change in one page)
node tools/perf-stutter.mjs  # frame-time spread, CPU profile and GPU time over towers plus overlapping waves; needs npm run dev
npm run import:youtd   # regenerate src/data/youtd/generated.js from third_party/youtd2
GAME_ICONS_DIR=/path/to/game-icons npm run import:icons  # copy curated icons, regenerate docs/icon-credits.md
PIXEL_ATLAS_DIR=/path/to/pixel-atlas npm run import:pixel-icons  # build the pixel icon atlas, regenerate docs/pixel-icon-credits.md
npm run import:models  # download/compress curated tower and creep models, regenerate docs/model-credits.md
npm run import:ai      # copy the reviewed AI tower models and icons, regenerate src/world/ai-models.js and docs/ai-model-credits.md
npm run import:ai-creeps  # copy the reviewed AI creep models (triangle budget per category), regenerate src/world/ai-creep-models.js and docs/ai-creep-credits.md
MESHY_API_KEY=... MESHY_MAX=5 npm run import:models  # also generate up to 5 missing tower models with Meshy (costs credits)
```

Balance bot options are environment variables:

```bash
DIFF=medium MODE=build SEED=2 A=fire B=storm CAP=10 AUTO=0 V=1 node tools/balance.js
```

For runtime checks of many towers, set `game.cfg.mode = 'sandbox'` on a `Game`
instance: it skips the first-tier-only and research build rules.

`DIFF` difficulty, `MODE` build or random, `SEED` RNG seed, `A`/`B` elements the
bot researches, `CAP` max towers it builds (10 matches the intended play style),
`AUTO=1` turns on auto waves (default off, as in the game), `MODS=glass,frugal`
applies challenge modifiers, `V=1` prints per-wave lines. Run several seeds;
results vary by ±15 waves.

## Layout rules

- `src/sim/` is headless. Never import three.js or touch the DOM there; the
  balance bot runs it in Node and the server replays it to verify runs.
- The simulation must be deterministic across JavaScript engines: no
  `Math.random` (use `game.rng`), no clocks, no `Math.pow`/`hypot`/`atan2`/`exp`/
  `log`/trig or `**` in `src/sim/` or `src/data/` (use `src/sim/dmath.js`), and
  ids from `game.newUid()`. `npm run check:sim` enforces this.
- Player actions go through `game.command(op, args)` with ids, never by calling
  `Game` methods from the UI or mutating state, so every run can be replayed.
- `src/world/` and `src/ui/` read simulation state and listen to `Game` events.
  Change rules through `Game` methods, not by mutating state from the view.
- New tower or item mechanics belong in the ability engine
  (`src/sim/abilities.js`, `applyEffect`) as reusable effect kinds, then get
  used from data (`src/data/youtd/tower-ports.js`).
- Tower family and item icons are curated in `src/data/icon-map.js` (one
  game-icons.net icon per family and item, matching the name). After editing it,
  run `npm run import:icons` with `GAME_ICONS_DIR` set to a clone of
  github.com/game-icons/icons; `public/icons/gi/` and `docs/icon-credits.md` are
  generated.
- The default pixel-art icons are curated in `src/data/pixel-icon-map.js`
  (Pixel Art Atlas row index per family and item, CC0). Towers and items are
  separate maps because a tower and an item can share a name. Sprites are not
  tinted, so pick tower sprites in the element's colors. Rebuild with
  `npm run import:pixel-icons` and `PIXEL_ATLAS_DIR` set to the extracted
  dataset ZIP; `public/icons/pixel/atlas.png`, `src/data/pixel-icons.js`,
  `src/pixel-icons.css` and `docs/pixel-icon-credits.md` are generated.
  Interface icons (elements, resources, perks, boss rewards, active abilities,
  achievements, creep sizes) are in `PIXEL_UI_MAP`, keyed by the source id
  (`perk-brutal`, `skill-lunargrace`). Render them with `pxi(key, symbol)` from
  `src/ui/util.js`, or `<i class="pxi pxi-key">symbol</i>` in static HTML; the
  symbol shows when the key has no sprite, so a new perk or ability works before
  it gets one. Pixel-art icons are always on (no setting).
- Tower models are curated in `src/data/model-map.js` (Poly Pizza ids, CC0,
  CC-BY or CC-BY-SA only, keyed by the family's first tier name). `npm run import:models`
  downloads and compresses them; `public/models/`, `src/data/model-library.js`
  and `docs/model-credits.md` are generated. Families without a model use the
  procedural builders in `src/world/models.js`. Creep models per race are in
  `CREEP_MODEL_MAP` and must be animated (walk or fly clip). Families without a
  free model can get a Meshy model from a prompt in `tools/meshy-prompts.mjs`.
  Review picks at `/gallery.html` on the dev server (every tower family and
  creep): static T-pose characters and props that shrink to nothing look broken.
- Towers default to the AI model set (one model per family, every tier shares it):
  concept art from an OpenAI image model, 3D by TRELLIS. `npm run import:ai` copies
  the reviewed models and icons from `AI_DIR` (default `public/models/trial/ai`:
  `<id>.glb`, `gallery.json`, `icons/<id>.webp`, `icons/yaw.json`) into
  `public/models/ai/towers/` and `public/icons/ai/`, and generates
  `src/world/ai-models.js` and `docs/ai-model-credits.md`.
- Creeps default to the AI creep set too (race x category: mass, normal, champion,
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
  the crowd bakes the move clip. `poseRigid` only moves a creep model without clips. The AI set is always
  on (no setting) and covers every tower family and creep slot; the low-poly set
  only fills slots the AI set lacks, and the dev gallery compares the two.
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
- Third-party assets must carry credits: icons in `docs/icon-credits.md` and
  `docs/pixel-icon-credits.md`, models
  in `docs/model-credits.md`, `docs/ai-model-credits.md` and `docs/ai-creep-credits.md`, and both in the in-game Credits section, music in `docs/music-credits.md` and Credits (the current tracks are generated with Google Lyria for this game, not third-party assets).

## Verifying changes

1. `npm run build` must pass.
2. For simulation or balance changes, run the balance bot on 3+ seeds and on the
   affected difficulties; compare against the table in `docs/game-design.md`.
   Run `npm run check:sim` and `npm run test:replay`. Any change to `src/sim/` or
   `src/data/` changes the simulation build id, so runs in progress during a
   deploy are kept but not verified.
3. For UI or rendering changes, check the game in a browser at 1920x1080 and
   2560x1440 (start a run, build towers, start a wave). `window.__youtd` exposes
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
