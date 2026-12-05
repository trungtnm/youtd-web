<div align="center">

# YouTD Reforged

**A 3D browser remake of YouTD, the Warcraft III tower-defense map, built mostly by coding agents.**

235 tower families, 315 items, a 3D model for every tower and creep, and every run played
on the game server and streamed to the browser. An experiment in how far one person can take a
complete game by directing agents.

![JavaScript ES modules](https://img.shields.io/badge/JavaScript-ES%20modules-f7df1e)
![three.js 0.186](https://img.shields.io/badge/three.js-0.186-049ef4)
![Vite 8](https://img.shields.io/badge/build-Vite%208-646cff)
![Node.js server](https://img.shields.io/badge/server-Node.js-5fa04e)
![Built with Claude Code](https://img.shields.io/badge/built%20with-Claude%20Code-d97757)

<img src="docs/media/hero.gif" alt="A wave of creeps walks past a block of trained towers on the Dusk Battlefield map" width="640" />

<sub>Captured from the running game (dev build, sandbox setup).</sub>

</div>

## Why

YouTD is a Warcraft III custom map: a tower-defense game about training a few champion
towers with levels, perks and items, rather than covering the map with towers. This
project rebuilds it as a 3D game that runs in a browser tab, with its full tower and item
roster, and doubles as an experiment: a solo developer setting direction and
making the calls, with coding agents writing the code, porting the data, running the art
pipeline and reviewing each other's work.

## What you get

| | |
|---|---|
| 🏰 **The full roster** | 235 tower families (690 with upgrade tiers) and 315 items from YouTD, with their behavior scripts ported to a shared ability engine. |
| 🧪 **Seven elements** | Research elements with knowledge tomes, then build, upgrade and train towers; perks every 5 levels up to the level-30 cap. |
| 🌊 **Waves with variety** | Mass, normal, air and boss waves across five creep races, random specials (swift, shielded, invisible, splitter and more), challenge waves every 8th wave. |
| 🎚️ **Run setups** | Five difficulties, Build or Random draft, 80 waves, 120 waves or endless, and challenge modifiers that make a run harder for a higher score. |
| 🗺️ **Five map themes** | Sky Island, Elemental Realms, Frozen Night, Dusk Battlefield and Twilight Isle, around the same layout. |
| 🧊 **A 3D model for everything** | 235 tower models and 25 creep models made for this game from concept art, creeps rigged with walk or fly and attack clips. |
| 🏆 **Accounts and leaderboards** | Guest, Google or emailed-link sign-in, a profile kept on the server, 32 achievements, leaderboards and a weekly challenge. |
| 🛡️ **Results you can trust** | The server plays every run and streams it to the browser, so a score comes from the server's own simulation, not from the client. |

## Quick start

Requires Node.js and npm.

```bash
npm install
cp .dev.vars.example .dev.vars   # set TICKET_SECRET and APP_ORIGIN=http://localhost:5317
npm run build && npm run api:dev # the game server: accounts and the play server, port 8787
npm run dev                      # http://localhost:5317 (proxies /api and the play socket)
```

The server plays every run, so the game needs `api:dev` running. For work on the view
alone, `http://localhost:5317/?local=1` runs the game in the page instead. The dev server
also serves `/gallery.html`, a review page showing every tower family and creep with its
3D model. To open the game from another device on your network, run
`npm run dev -- --host 0.0.0.0`.

## Screenshots

| Main menu | A wave on Dusk Battlefield |
|---|---|
| ![Main menu with controls](docs/media/menu.webp) | ![Creeps approach a block of towers](docs/media/wave.webp) |

| Tower panel | Model gallery |
|---|---|
| ![Tower panel with stats, an ability and a perk choice](docs/media/tower-panel.webp) | ![The Nature tower families in the model gallery](docs/media/model-gallery.webp) |

## How it works

Plain JavaScript ES modules, no framework. The rules live in a headless, deterministic
simulation; the browser holds none of them.

```
 Browser                                      Game server (Node, Docker)
 ───────                                      ──────────────────────────
 input ──game.command(op, args)──websocket──▶ play server: one run per thread
                                              src/sim/ (rules, fixed 1/60 s ticks,
 GameView ◀──────── state stream ─────────── seeded RNG, deterministic math)
   │                                            │ command log
   ├─▶ src/world/ (three.js scene, effects)     ▼
   └─▶ src/ui/ (DOM HUD)                      worker/: accounts, profiles,
                                              leaderboards (SQLite)
```

- **Deterministic simulation.** `src/sim/` never touches the DOM or three.js. It uses
  `game.rng` instead of `Math.random`, no clocks, and its own math in place of
  engine-dependent functions, so the same command log replays to the same state in Node,
  Chrome, Firefox and WebKit. `npm run check:sim` fails on any violation.
- **Server-played runs.** Every player action is a logged command. The play server applies
  it on its own tick and streams the resulting state; `GameView` in the browser keeps the
  same field and event names as the simulation, so the HUD and the world do not know the
  difference. `npm run test:stream` checks that the stream rebuilds the game exactly.
- **No rules in the bundle.** A Vite plugin fails the production build if view code imports
  the simulation or data, or if rule-only strings leak into the bundle. The client reads
  display data from a catalog generated from `src/data/`.
- **Ported data.** Tower and item stats come from the MIT-licensed tables of
  [YouTD 2](https://github.com/Praytic/youtd2); each behavior script was re-implemented
  as data for the ability engine ([docs/youtd-port.md](docs/youtd-port.md)).
- **Rendering.** Creeps are drawn as one instanced mesh per model with walk clips baked
  into vertex textures, towers are batched, and effects are batched shaders. The render
  performance pass cut a busy scene from 4,125 draw calls to 580.

More in [docs/architecture.md](docs/architecture.md) and [docs/online.md](docs/online.md).

## Built with coding agents

Most of the code, data ports, tooling and docs were written by coding
agents; the owner set direction, made the design and licensing calls, and
tested the game. The record below comes from the git history and the plan,
report and journal files the agents kept (the `plans/` folder, tracked until
2026-11-03 and kept locally since).

**Who did what**

- **Code: Claude Code (Claude Opus).** 86 commits from 2026-10-02 to
  2026-11-17. 50 are authored by the bot account, and 46 of those carry a
  Claude co-author trailer. The 36 commits under the owner's own git identity
  include agent sessions too (the journals record multi-phase plans implemented
  as a series of commits on a feature branch), so the git author shows whose
  account committed, not who typed.
- **Concept art: an OpenAI image model** (`gpt-image-2`), driven through a
  second agent session that Claude briefed and reviewed. Claude wrote one
  brief per batch, checked contact sheets, and sent rejected images back with
  reasons.
- **3D: TRELLIS** (image to 3D, MIT) on a local Windows GPU machine, and
  **Blender** run headless for joining held weapons and for rigging creeps with
  procedural walk, fly and attack clips. Claude ran this as a resumable
  pipeline: a manifest with one entry per model, an append-only log, a 5-minute
  watchdog per job and a fallback ladder (new seed, lighter settings, redraw,
  then mark failed).
- **Music: Google Lyria 3 Pro** in the Gemini app, generated by the owner from
  written prompts ([docs/music-credits.md](docs/music-credits.md)).
- **No PRs until now.** Work landed on `main` directly or through merged local
  feature branches; review happened inside the agent workflow (below).

**How the work was organised**

- **Plan, then implement.** Larger features started as a plan in
  `plans/<date>-<slug>/` with an outcome, non-goals, acceptance criteria and
  phase files, written before code (end screen and achievements: 8 phases;
  render performance: 5; online accounts; server-run simulation: 6). An
  implementation session then worked through the phases and wrote a journal
  entry with what happened, what went wrong and the decisions taken.
- **Parallel agents split by data.** Porting 690 tower scripts was split across
  one agent per element (fire, ice, storm, nature, iron, astral, darkness) plus
  item-porting agents, each owning its own file
  (`src/data/youtd/ports/<element>.js`) and writing a report that lists every
  approximation it made against the original script.
- **Research agents before decisions.** Separate research passes compared asset
  sources and licenses, and compared Godot, Babylon.js, PlayCanvas and Unity
  when the owner asked whether to leave three.js. Profiling showed the cost was
  draw calls, not the engine, so the project stayed on three.js and cut draw
  calls from 4,125 to 580 instead.
- **Independent review.** A separate reviewer agent reviewed risky changes. The
  plan for achievements went through a four-reviewer red-team pass (15 issues,
  including stored XSS through imported profiles and double-recorded runs).
  The security review of online accounts found that every finished run was
  rejected, that idle logs could drain the replay budget, and a magic-link flaw
  that allowed account sharing. Review of the server-run simulation found a
  session-slot leak and a lost-result race. All were fixed with tests.
- **Rules the agents read and the build enforces.** [AGENTS.md](AGENTS.md)
  holds the layering, determinism and licensing rules. The checks that matter
  are mechanical: `npm run check:sim` rejects non-deterministic code in the
  simulation, a Vite plugin fails the build if view code imports rules, and
  headless tools verify behavior without a person playing.

**How it was tested**

- `tools/balance.js`: a bot plays full runs in Node; balance changes are
  compared over several seeds against the targets in
  [docs/game-design.md](docs/game-design.md#balance-targets).
- `npm run test:replay`, `test:stream`, `test:play`, `test:api`: replay
  determinism, the state stream rebuilding the game exactly, the play server
  end to end over real sockets, and the account API.
- Headless Chrome scripts drive the real game through `window.__youtd` for
  screenshots, the render benchmark and frame-time checks; the owner played
  the builds and decided what was accepted.

## What the experiment taught

- **Agents need checks, not just instructions.** The rules that matter most
  (determinism, layering, fresh generated files) are enforced by scripts and the
  build, not only written in AGENTS.md, so an agent finds out on its own when it
  breaks one.
- **A headless simulation pays for itself.** Keeping the rules free of three.js
  and the DOM made the balance bot, replays, server-side play and stream tests
  possible, and gave agents a way to prove a gameplay change without a human
  playing it.
- **Tests cover what they cover.** Browser end-to-end tests only exercised
  abandoned runs, so a bug that rejected every won or lost run slipped through
  until an independent review caught it.
- **Review by a different agent finds real bugs.** The author agent rarely found
  its own data-loss or abuse cases; a separate reviewer with a security brief
  found several.
- **Measure before rewriting.** The engine-switch question was settled by a
  profile and a research pass instead of a port.
- **Asset licensing and taste need a person.** The art went through several
  sets (CC BY icons from game-icons.net, CC0 and CC BY models from Poly Pizza, a
  Meshy trial, models built in code, then models generated for this game)
  because of license and style decisions only the owner could make.
- **Plans and journals are the agents' memory.** Sessions are short; the plan
  files, reports and journals let the next session pick up exactly where the
  last stopped, including long GPU pipelines that ran for hours.

## FAQ

**Is this the original YouTD?** No. It is a fan remake. Tower and item numbers come from the
MIT-licensed data tables of YouTD 2 (itself based on the Warcraft III map by geX and the YouTD
community); all art, music, effects and description text were made for this game. It is not
affiliated with Blizzard Entertainment or the YouTD authors.

**Why does a run need the server?** The server plays the run and the browser only draws it,
so leaderboard results cannot be forged by a modified client. The cost is that there is no
offline play and an action reaches the game about 100 to 250 ms after the click plus the
network round trip.

**Did an AI write all of it?** Most of it, under direction. The section above lists which
agents did what and what the owner decided. The git history keeps the co-author trailers.

**Can I try it without the server?** On the dev server, `/?local=1` runs the simulation in
the page. It exists for view work and benchmarks and is never part of a production build.

## Limits

- No offline play: a run needs a connection to the game server.
- Built for desktop with a mouse and keyboard; there are no touch controls.
- Some ported tower and item scripts approximate the original behavior, for example an
  averaged slow, or a one-in-three crit chance standing in for "every third attack crits".
- Most browser checks run in Chrome; a Firefox and WebKit pass of the current server-played
  build is still to do (the simulation's replay determinism is checked in all three).
- There is no unit test framework; verification is the headless scripts listed under
  [How it was tested](#built-with-coding-agents) plus playing the game.

## Roadmap

- Versus mode: up to four players racing the same waves on lanes the server runs (planned,
  not started).
- Load-test the play server on the production machine and size its thread and session limits.
- A Firefox and WebKit pass of the server-played build.
- Retire the old client-submitted run path once runs held before the server-played deploy
  have expired.

## Reference

### Commands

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

### Controls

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

### Balance bot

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

### Project layout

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

### Documentation

- [Architecture](docs/architecture.md): layers, simulation, damage pipeline, rendering.
- [Game design](docs/game-design.md): rules, economy, waves and balance targets.
- [YouTD port](docs/youtd-port.md): data pipeline, licensing and port status.
- [Online](docs/online.md): accounts, run verification, leaderboards and deployment.
- [AGENTS.md](AGENTS.md): conventions and verification steps for contributors.

### Credits and licensing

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

### Contact

Questions, bug reports or feedback: [0xtrungtran@gmail.com](mailto:0xtrungtran@gmail.com).

## License

No license has been chosen for this project's own code yet, so it is not open source for
now. Third-party parts keep their own licenses, listed under
[Credits and licensing](#credits-and-licensing).
