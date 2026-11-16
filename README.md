# YouTD Reforged

A browser tower-defense game in three.js, recreating YouTD (the Warcraft III
map). The game is about training a few champion towers with levels, perks and
items, not about covering the map with towers.

- 235 towers (690 counting upgrade tiers) and 315 items from YouTD, with their
  behavior scripts ported.
- Five difficulties, Build or Random mode, 80 waves, 120 waves or endless.
- Five map themes around the same layout: Sky Island, Elemental Realms,
  Frozen Night, Dusk Battlefield and Twilight Isle.
- Element research with knowledge tomes, tower training, perks every 5 levels,
  boss spoils, challenge waves every 8th wave, and optional challenge modifiers
  that make a run harder for a higher score.
- A 3D model for every tower family (235) and every creep race and size (25),
  made for this game from concept art, creeps rigged and animated.
- Online accounts (guest, Google or an emailed link), a profile kept on the
  server, leaderboards and a weekly challenge. Every run is played on the game
  server and drawn in the browser from its stream, so results come from the
  server's own simulation; see [docs/online.md](docs/online.md). A run needs a
  connection to the server.
- Plain JavaScript ES modules built with Vite. No framework.

## Quick start

Requires Node.js and npm.

```bash
npm install
cp .dev.vars.example .dev.vars   # set TICKET_SECRET and APP_ORIGIN=http://localhost:5317
npm run build && npm run api:dev # the game server: accounts and the play server, port 8787
npm run dev                      # http://localhost:5317 (proxies /api and the play socket)
```

The server plays every run, so the game needs `api:dev` running. For work on the
view alone, `http://localhost:5317/?local=1` runs the game in the page instead.

The dev server also serves `/gallery.html`, a review page showing every tower
family and creep with its 3D model.

To open the game from another device on your network, run
`npm run dev -- --host 0.0.0.0`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server on port 5317 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build on port 5318 |
| `npm run balance` | Headless balance bot (see below); `LOG=run.json` writes a replayable run log |
| `npm run check:sim` | Fail on non-deterministic code in `src/sim/`, `src/data/` and `src/shared/`, or a stale build id or catalog |
| `npm run test:replay` | Replay, ownership and tampered-log checks |
| `npm run test:stream` | The state stream rebuilds the game exactly over bot runs; prints traffic and encoding cost |
| `npm run test:play` | Play server end to end over real sockets (own server on port 8791) |
| `npm run load:play` | Play server load test: bots at 3x, thread CPU, traffic, API latency |
| `npm run make:catalog` | Regenerate the client catalog `src/catalog/generated.js` from `src/data/` (also runs before `dev` and `build`) |
| `npm run replay -- run.json` | Replay one run log |
| `npm run api:dev` | Local server (game, `/api` and the play socket) on port 8787, data in `.data/`; run `npm run build` first |
| `npm run test:api` | End-to-end API tests against local server instances (`API_SERVER=wrangler` runs them under `wrangler dev`) |
| `npm run db:backup` | Copy the local database to `.data/backups/` |
| `npm run deploy:vps` | Deploy the committed HEAD to the VPS with Docker (see [docs/online.md](docs/online.md#deploying)) |
| `npm run deploy:beta` | Deploy the committed HEAD to the beta at beta-youtd.0xtrungtran.com (see [docs/online.md](docs/online.md#beta)) |
| `npm run import:youtd` | Regenerate `src/data/youtd/generated.js` from `third_party/youtd2` |
| `npm run import:ai` | Copy the reviewed tower models and icons (`AI_DIR`), regenerate `src/world/ai-models.js` and `docs/ai-model-credits.md` |
| `npm run import:ai-creeps` | Compress the rigged creep models (`AI_CREEPS_MANIFEST`, `AI_CREEPS_DIR`), regenerate `src/world/ai-creep-models.js` and `docs/ai-creep-credits.md` |
| `npm run import:pixel-icons` | Build the pixel icon atlas from the sprites chosen in `src/data/pixel-icon-map.js` (`PIXEL_ATLAS_DIR`, the extracted Pixel Art Atlas ZIP) |
| `npm run bench` | Render benchmark in headless Chrome against the running dev server, game in the page (`AB_ON`/`AB_OFF` compare a change in one page) |
| `node tools/perf-stutter.mjs` | Frame-time spread, CPU profile and GPU time over many towers and overlapping waves; needs the dev server |
| `node tools/carry-bench.js` | Rank every tower as a single carry against boss, mass and air waves |

## Controls

| Input | Action |
|---|---|
| Left click | Select, or place the tower being built |
| Shift + left click | Place and keep building the same tower |
| Right click | Cancel placement or clear the selection |
| Left or right drag | Pan the map |
| Screen edge | Pan the map (toggle in Settings) |
| Middle drag, Q / E | Rotate the camera |
| Mouse wheel | Zoom toward the cursor |
| Space | Call the next wave |
| Auto (top bar) | Toggle auto waves. Off by default: the next wave waits until the field is clear |
| Auto (Items panel) | Choose which rarities auto transmute combines in threes as they arrive |
| 1 / 2 / 3 | Game speed |
| P | Pause |
| B | Show or hide the tower panel |
| Tab, ▤ (top bar) | Scoreboard: tower damage and the creep types that get through |
| U | Upgrade the selected tower |
| T | Train the selected tower |
| F / G | Cast the selected tower's first / second ability |
| X / Delete | Sell the selected tower |
| Esc | Cancel, deselect, or open settings |

Drag an item from the stash onto a tower to equip it.

## Balance bot

The simulation in `src/sim/` is headless, so a bot can play full runs in Node.
Options are environment variables:

```bash
DIFF=medium MODE=build SEED=2 A=fire B=storm CAP=10 AUTO=0 V=1 node tools/balance.js
```

| Variable | Meaning |
|---|---|
| `DIFF` | Difficulty: `beginner`, `easy`, `medium`, `hard` or `extreme` |
| `MODE` | `build` or `random` |
| `SEED` | RNG seed |
| `A`, `B` | The two elements the bot researches |
| `CAP` | Maximum number of towers the bot builds |
| `AUTO=1` | Turn on auto waves (off by default, as in the game) |
| `MODS` | Challenge modifiers, comma-separated (for example `glass,frugal`) |
| `V=1` | Print one line per wave |

Results vary by about 15 waves between seeds, so run several. Current targets
are in [docs/game-design.md](docs/game-design.md#balance-targets).

## Project layout

| Path | Contents |
|---|---|
| `src/sim/` | Game state and rules. No three.js or DOM |
| `src/data/` | Elements, damage matrix, towers, items, perks, boss spoils |
| `src/world/` | three.js scene, camera, map themes (`maps/`), tower and creep models, effects |
| `src/ui/` | DOM HUD |
| `src/audio/` | Synthesized sound effects and music playlist |
| `src/main.js` | Menu, settings, input and the fixed-step game loop |
| `src/online/`, `src/meta/` | Account client, run uploads; profile, records and achievements |
| `worker/` | Online API: accounts, run verification by replay, leaderboards |
| `server/` | Node server that runs `worker/` in production (SQLite, run logs, verify queue) |
| `migrations/` | Database schema |
| `Dockerfile`, `compose.yaml`, `deploy/` | Production image, service and nginx site |
| `tools/` | Balance bot, data and model importers, the creep rigging script, benchmarks, API tests and the deploy script |
| `public/models/`, `public/icons/`, `public/music/` | Generated or imported models, icons and music (see the credits below) |
| `third_party/youtd2/` | MIT-licensed YouTD 2 data tables |

## Documentation

- [Architecture](docs/architecture.md): layers, simulation, damage pipeline, rendering.
- [Game design](docs/game-design.md): rules, economy, waves and balance targets.
- [YouTD port](docs/youtd-port.md): data pipeline, licensing and port status.
- [Online](docs/online.md): accounts, run verification, leaderboards and deployment.
- [AGENTS.md](AGENTS.md): conventions and verification steps for contributors.

## Credits and licensing

- Tower and item data come from the MIT-licensed tables of
  [YouTD 2](https://github.com/Praytic/youtd2), copied to `third_party/youtd2/`
  with their license. YouTD 2 art, icons and text (CC-BY-NC) are not used.
  In-game descriptions are written from the ported mechanics.
- Item and interface icons are AI-generated pixel-art sprites from the
  [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) (CC0 1.0).
  See [docs/pixel-icon-credits.md](docs/pixel-icon-credits.md).
- Towers and creeps use 3D models made for this game: concept art and extra side
  and back views generated with an OpenAI image model, turned into 3D with
  [TRELLIS](https://github.com/microsoft/TRELLIS) (MIT) from all views at once. Held
  weapons are built separately and joined to the hand, and creeps are rigged and
  animated, in [Blender](https://www.blender.org). Tower icons are cut out of the
  same concept art.
  See [docs/ai-model-credits.md](docs/ai-model-credits.md) and [docs/ai-creep-credits.md](docs/ai-creep-credits.md).
- Music generated for this game with Google's Lyria 3 Pro model (Gemini app).
  See [docs/music-credits.md](docs/music-credits.md).
- Lightning, meteor and ice crystal effects are adapted from
  [LinearAbiltyCastingThreeJS](https://github.com/achrefelouafi/LinearAbiltyCastingThreeJS) (MIT).
  Other projectiles, impacts and status effects are made for this game; sound
  effects are synthesised in the browser with Web Audio.
- Built with [three.js](https://threejs.org) (MIT). Fonts Cinzel, Cinzel Decorative
  and Inter from Google Fonts (SIL Open Font License).
- YouTD is the original Warcraft III custom map. This project is a fan
  recreation and is not affiliated with Blizzard Entertainment.

## Contact

Questions, bug reports or feedback: [0xtrungtran@gmail.com](mailto:0xtrungtran@gmail.com).