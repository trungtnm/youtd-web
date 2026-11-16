# Architecture

YouTD Reforged is a browser tower-defense game built with three.js and Vite. The
code is plain JavaScript ES modules with no framework. The game server runs every
run; the browser draws it from a stream (see [Client and server](#client-and-server)).

## Layers

| Layer | Path | Responsibility |
|---|---|---|
| Data | `src/data/` | The rules' definitions: elements, damage matrix, towers, items, perks, boss spoils, modifiers, achievements, icons. Server and tools only |
| Simulation | `src/sim/` | Headless, deterministic game state and rules. No DOM, no three.js. Runs in Node only: the play server, the balance bot and replays |
| Catalog | `src/catalog/` | What the client shows: names, colours, costs, shown stats and description text, generated from `src/data/` (`npm run make:catalog`), plus the music list and pixel icon cells |
| Shared | `src/shared/` | Code both sides use and that holds no rules: the map layout, deterministic math, the event emitter, the seeded PRNG, modifier text |
| Stream | `src/net/` | `schema.js` (message layouts), `game-view.js` (the browser's copy of a run), `play.js` (the socket client) |
| Play server | `server/play/` | Runs each run in a thread, encodes its stream, keeps command logs. See [online.md](online.md) |
| World | `src/world/` | three.js scene, camera, post-processing, procedural models, effects |
| Meta | `src/meta/` | Profile shape and validation, achievement unlocks (client and server); `run-record.js` folds a finished run into a profile (server) |
| UI | `src/ui/` | DOM HUD (`hud.js`), end-of-run summary (`end-screen.js`), in-run scoreboard on Tab (`scoreboard.js`, reads `stats.groups` and per-tower `dmgBySize`), Hall of Records (`hall.js`), account panel (`account.js`), leaderboards (`boards.js`), shared helpers (`util.js`) |
| Online | `src/online/` | Browser client of the account API: account state and the server profile (`online.js`), fetch helpers (`api.js`) |
| Server | `worker/`, `server/` | Accounts, profiles, leaderboards, run recording (`worker/`, a Worker-style module) run by a Node server in Docker that also serves the static files and the play socket (`server/`). See [online.md](online.md) |
| Audio | `src/audio/audio.js` | Synthesized sound effects and the licensed music playlist |
| Entry | `src/main.js` | Menu, settings, input routing, the run lifecycle over the play socket, the frame loop |

The simulation emits events (`Game extends Emitter`). On the server the encoder
turns them and the state into the stream; in the browser `GameView` rebuilds the
same field and event names, and the world and the HUD subscribe to it and read it
each frame. Every player action goes through `game.command(op, args)` (see
[Ticks, commands and replays](#ticks-commands-and-replays)), so it is logged and
can be replayed; in the browser `command` sends it to the server and returns
nothing, and its effect arrives with the following slices.

## Client and server

The browser bundle holds no rules: no file from `src/sim/` or `src/data/`, no
effect definitions, drop or wave tables, seeds or random state. `vite.config.js`
has a build guard (`rule-guard`) that fails the production bundle when a view
module imports `src/sim/`, `src/data/` or `server/`, when strings found only in
rule code appear in it, or when it holds a source map.

- Display data comes from `src/catalog/`: per tower the scalar stats, cost,
  research level, ready description lines (`modLines`, `abilLines`), actives, the
  reveal radius and the ring drawn around a selected tower; per item its lines;
  spoil, perk, special and achievement texts. `CATALOG_ID`, a hash of the
  generated file, is checked by the socket upgrade, so a page from an older
  deploy is told to reload.
- The state stream (`src/net/schema.js`): `init` carries the whole visible state;
  every 100 ms a `slice` carries the tick reached, changed top-level fields,
  changed tower cards (rule answers included: `upErr`, `trainCost`, `itemActs`,
  ability lines with their current numbers), a creep block (distance and speed
  when the view's estimate drifts, health, shield and status when they change)
  and the events of those ticks with uids in place of objects. Cosmetic floods
  (damage numbers, attacks, misses) have a budget per slice; nothing the HUD
  counts depends on them. `server/play/encode.js` builds every message from these
  lists, never by serialising objects.
- `GameView` (`src/net/game-view.js`) plays the stream 150 ms behind the newest
  slice, longer (up to 600 ms) when slices arrive unevenly, so a late slice does not
  stop the creeps: it dispatches each event at its tick, moves creeps along their
  routes between updates, aims towers and flies their shots locally (the `impact`
  event is the view's own) and answers the `Game` methods the HUD calls
  (`wavePreview`, `upgradeCheck`, `effectiveArmor`, a local `buildCheck` for the
  placement preview) from stream fields.
- A field the HUD or the world starts reading has to be added to `schema.js`
  (and to the encoder's builders); `npm run test:stream` compares every listed
  field of the view with the real `Game` over whole bot runs.
- `window.__youtd.game` is the `GameView`. On the dev server, `/?local=1` runs the
  game in the page through the same encoder and view (`src/dev/local-play.js`,
  loaded behind `import.meta.env.DEV`); `window.__youtd.sim` is then the `Game`,
  which the benches script.

## Simulation (`src/sim/`)

- `game.js`: the `Game` class. Economy, waves, towers, creeps, projectiles, damage
  pipeline, items, perks, training, boss spoils, invisible creeps.
- `abilities.js`: shared ability engine. Tower actives (mana, cooldown, autocast),
  passive procs (`attack`, `hit`, `kill`, `periodic`), timed tower buffs, creep
  debuffs, and one effect executor (`applyEffect`) used by towers and items alike.
- `waves.js`: wave generation (size, race, armor, champions, specials) and the
  creep health curve.
- `../shared/map-layout.js`: grid (28x20 tiles of 2 world units; the ground path is a four-lane serpentine with three U-turns; creeps leak 103 tiles in, at the start of `LEAK_ZONE`), the crystal position (`NEXUS`),, ground and air routes,
  buildable tiles. Shared by the simulation and the world.
- `rng.js`: the seeded PRNG (from `src/shared/visual-rng.js`; its position is part
  of the state hash, and `mix(v)` folds in the server's entropy), `waveRng` (the
  separate wave stream) and the event emitter.
- `dmath.js` (re-exports `src/shared/dmath.js`): deterministic `sq`, `dist`, `dpow`, `dexp`, `dlog`, `datan2` built
  from IEEE-exact operations. `Math.pow`, `Math.hypot`, `Math.atan2`, `Math.exp`,
  `Math.log` and `**` may differ between engines in the last bit, which would make
  a replay drift. `npm run check:sim` fails on them (and on `Math.random`, clocks
  and browser APIs) anywhere in `src/sim/`, `src/data/` and `src/shared/`.
- `replay.js`: `checkLog`, `cleanCfg` and `replayLog(log, { build, entropyFor })`,
  which replays a run log and compares it with its checkpoints.
- `sim-build.js`: generated by `tools/sim-build.mjs` (runs before `dev` and
  `build`): a hash of every file in `src/sim/`, `src/data/` and `src/shared/`. A
  log records it; a run held across a change of it cannot be resumed.

### Ticks, commands and replays

The simulation advances in fixed ticks of `TICK` = 1/60 s (`game.step()`). The
play server steps each run `6 x speed` ticks every 100 ms, so the speed changes
how many ticks run, never their length. A finished run stops ticking. Server runs
also take `waveSeed` (waves from their own stream) and `entropy` (folded into the
random stream every `ENTROPY_EVERY` = 6 ticks); without them a run depends on its
seed alone, as the balance bot and old logs expect.

Player actions are commands: `game.command(op, args, slot)` checks the shape
(`validCommand`: known op, exact argument keys and types), appends
`[tick, slot, op, args]` to `game.log` and applies it. Arguments are ids
(`tower` uid, `item` uid, tower id, element), never object references. Ops:
`build upgrade sell research reroll wave priority cast autocast castItem itemAuto
equip unequip use transmute autoTransmute perk train trainMax spoil autoWave
finish abandon continue`. A command naming a tower another player owns, or one
that no longer exists, is a no-op on every machine. With `game.inputDelay > 0`
(networked play) commands are queued for a later tick instead of applied at once.

Every 600 ticks `game.stateHash()` (FNV-1a over the RNG position, ids, economy,
towers, creeps) is stored in `game.hashes`. `game.exportLog(SIM_BUILD)` returns
`{ v, build, seed, waveSeed?, entropy?, cfg, cmds, hashes, end: { tick, hash, phase } }`; a replay
from the same seed, settings and commands must reach every checkpoint. The same
log replays to the same hash in Node, Chrome, Firefox and WebKit. A 65-wave run
is about 200k ticks and replays in about 1 s in Node.

### Players

`game.players` holds each player's economy: gold, tomes, research, item stash,
random-mode draft, boss spoils, income and interest bonuses, auto transmute.
Lives, waves, creeps and the map are shared. Towers have an `owner` slot; bounty,
drops, item purchases and interest go to the owner. Every player gets their own
boss spoil offer and wave income. A solo game is one player, slot 0.
`game.local` is the player this client shows: `game.gold`, `game.stash`,
`game.research` and the other economy fields on `Game` read and write
`game.local`, for the HUD and the tools. `new Game({ players: 2 })` starts a
shared-lane game; no networked mode uses it yet.

### Run ledger and summary

`Game.stats` records what the end screen and achievements need without touching
the RNG: waves cleared in order (`wavesCleared`; `level` is the last wave
*called*), every leak with its portal damage, boss kills, gold and tomes spent by
purpose, early calls, transmutes and the peak number of uniques carried. Each
tower keeps `dmgSplit`, its damage by attack type or `spell`, filled in
`applyRaw`. Sold towers stay in `stats.soldTowers` by reference, so hits that land
after the sale still count.

`summary()` turns this into plain data: the old totals plus `outcome` (`won`,
`lost`, `abandoned` or `running`, derived from `phase`), `continued` (a won run
kept going), `towerLedger` and `mvp`, damage and portal-damage breakdowns,
`lives`, `maxLives` and `livesAtVictory`. A finished run (`isOver()`) accepts no
more commands; `abandon()` ends a run in progress.

`cfg.god` (testing) and `cfg.modifiers` (challenge modifiers from `MODIFIERS`)
are set at construction. `maxLives` drives the lives caps, `livesLost` scaling,
the Mend offer and the HUD bar, so Glass Portal never feeds power to towers.

### Damage pipeline

`resolveHit` → miss checks → crit/multicrit → `damage()` → `damageMultiplier()`
(attack type vs armor matrix, armor reduction, race/size bonuses, curse and
vulnerability debuffs) → shields → `applyRaw` (health, experience credit) → `kill`.
Spell damage skips the armor matrix and uses spell damage and spell crit stats.

### Auras and triggers

`recalcAll()` rebuilds aura bonuses whenever towers, items or aura levels change.
Auras can target any stat; different auras stack and copies of the same aura count
once. Proc triggers (`attack`, `hit`, `kill`, `periodic`, `enter`, `crit`, `cast`,
`death`) are dispatched from `game.js` into `runProcs` in `abilities.js`.

### Tower power

`computeStats(t)` gathers modifiers from the tower definition (per-level YouTD
modifiers), items, oils, perks, buffs and auras. Damage is multiplied by a level
factor of `0.35 + 0.13 * level` (plus `0.05` per level above 20, up to the cap of
30), so untrained towers are weak and levels are the main power source.

## Data (`src/data/`)

- `constants.js`: elements, rarities, attack and armor types, damage matrix,
  creep sizes, difficulties, economy (`ECON`), experience curve, level cap (30).
- `towers.js`: builds `TOWERS`, `FAMILIES`, `TOWER_LIST` from the YouTD data
  (see [youtd-port.md](youtd-port.md)).
- `items.js`: builds `ITEMS` from the YouTD data, including oils and consumables.
- `youtd/generated.js`: generated from `third_party/youtd2` by
  `tools/import-youtd2.mjs`. Do not edit by hand.
- `youtd/mods.js`: maps YouTD `MOD_*` ids to stat channels.
- `youtd/tower-ports.js`: hand-ported tower behaviors.
- `tower-perks.js`, `boss-spoils.js`, `tower-skills.js` (effect descriptions),
  `pixel-icon-map.js` (curated Pixel Art Atlas sprite per tower family, item and
  interface icon; `npm run import:pixel-icons` builds `public/icons/pixel/atlas.png`,
  the generated cell table `src/catalog/pixel-icons.js` and the interface icon
  classes in `src/pixel-icons.css`), `pixel-cells.js` (the CSS that places a
  tower's or item's cell). The music list is `src/catalog/music-tracks.js`.
- `achievements.js`: the achievement catalog (each with `test`, `counter` or
  `collect` over a run summary) and the `UNLOCKS` catalog of titles, modifiers
  and crests with the achievement that grants each.

## Meta (`src/meta/`)

- `profile.js`: the profile shape (versioned, `PROFILE_VERSION`), from the
  catalog. `sanitize()` rebuilds every loaded or imported profile from the
  default shape, keeping only typed values and catalog ids, so bad data cannot
  pollute prototypes or reach the DOM. The browser keeps a copy of the server's
  profile and, on the Hall's "This browser" tab, the profile older versions
  recorded locally (`localStorage` key `youtd-reforged-profile`; import and export
  capped at 256 KB). History entries may carry `unverified: true`.
- `achievements.js`: `progressOf()`, `unlockedSet()`, `rewardsOf()` (client and
  server). Abandoned runs earn nothing before 10 cleared waves.
- `run-record.js` (server and tools): `applyRun(profile, sum, runState)` folds a
  run into a profile in place and `evaluateRun()` judges achievements with the
  tests in `src/data/achievements.js`. A game is recorded once per `runState`; a
  later call for the same game adds only the difference. God mode runs are never
  recorded.

## World (`src/world/`)

- `world.js`: renderer, EffectComposer (scene, bloom, grade, SMAA on low-DPI
  screens only). Bloom is `lite-bloom.js`: two small blur levels whose textures the
  grade pass adds back while it also tone-maps and converts to sRGB, so the chain
  has no separate bloom blend or output pass (full-screen passes are the main GPU
  cost on tile-based GPUs). Adaptive resolution (`_adaptResolution`) steps the
  pixel ratio down by 0.125 (to 1 at most) when frames stay under about 54 fps and
  back up to the preset cap with headroom. RTS camera with velocity-based panning and grab-pan,
  picking, per-frame sync of towers, creeps and projectiles. `QUALITY` presets
  (Settings, Graphics quality) set the pixel-ratio cap (1 / 1.25 / 1.5), the bloom
  buffer scale, whether creeps cast shadow-map shadows (High only; Low and
  Medium draw blob shadows instead) and how often the shadow map is redrawn
  (`shadowEvery`: every 2nd / 3rd / 4th frame on High / Medium / Low; towers and
  props stand still, so only moving parts show the lag). Low also hides the maps'
  full-screen haze sheets (`env.haze`: the dusk ground fog and the other maps'
  mist) and draws the flagstone road with its lite material (`liteRoad`, see
  `maps/`). `World.setQuality(name)` applies one live. The nexus glow reads portal integrity clamped to 0..1.
- `creep-crowd.js`: draws every creep that uses a curated model. Each model's move
  clip is baked once (when the model loads) into half-float vertex textures, and
  all creeps of that model draw as one `InstancedMesh` per material whose shader
  blends the two baked frames around each creep's clip time. A creep keeps an
  empty anchor in its transform tree, so knockback, squash, yaw, flight bob and the
  death topple still drive it; the crowd copies the anchor's world matrix each
  frame. A model without clips (the AI creeps) bakes to one frame and moves
  through its rigid pivot, the anchor's parent. Hit flash is a per-instance value, unseen creeps draw through an additive
  ghost layer and gilded challenge creeps through a gold layer. The gallery does
  not set the crowd (`setCreepCrowd`) and clones models as before;
  `world.setCrowd(false)` does the same in game for debugging.
- `creep-overlays.js`: health and shield bars and blob shadows for all creeps as a
  few instanced meshes, rebuilt from the synced creeps every frame.
- `tower-batcher.js`: `models.js` merges each tower's static meshes per material
  (`mergeStatic`, cached per tower kind) and the batcher moves those into one
  shared `BatchedMesh` per material, so all daises and static tower bodies cost a
  handful of draw calls. Animated parts stay ordinary meshes in the tower group
  and are drawn through `instance-proxies.js`.
- `instance-proxies.js`: towers and creeps register their group; every plain
  (non-skinned) mesh in it is taken off the render layers but keeps animating in
  the scene graph, and just before each render (`scene.onBeforeRender`) its world
  matrix is copied into one `InstancedMesh` per geometry, current material and
  shadow setting. Covers spinning gems and runes, halos, curated tower model
  meshes, crests and champion/boss rings, crowns and halos. A group that leaves
  the scene is dropped automatically. `world.proxies.setEnabled(false)` draws them
  one by one again, for visual comparison.
- `environment.js`: registry of map themes (`MAPS`, `DEFAULT_MAP`). Builds the
  chosen map plus the shared placement grid, disposes it on a switch, animates it
  each frame, and exposes the active map's `terrainHeight` for effects.
  `mergeStaticProps` runs once per map build: it samples the map's own `update`
  at several times, merges props whose world matrix never changes into one mesh
  per material, and merges props that only ride along with their top-level map
  object (bobbing islets, drifting rocks) in that object's space. Shader,
  transparent and skinned meshes and the nexus crystal and rings are left alone.
  Before merging, `simplifyMaterials` swaps the scenery's standard materials for
  Lambert ones (same colour, maps and flags): the matte low-poly props look the
  same and the ground, which fills most of the screen, shades far cheaper. Metals
  (metalness 0.5 and up), patched shaders and the nexus keep theirs. The sky dome
  gets `renderOrder` 1 so it is drawn after the opaque scene and only shades the
  pixels the ground leaves uncovered.
  `World.setMap(id)` swaps the scenery and applies the map's lighting, fog,
  exposure, grade tints and portal colours; the player picks the map on the
  setup screen and the menu backdrop follows the choice.
- `maps/`: one module per theme, all built around the same gameplay layout, so
  the map never affects balance. `shared.js` documents the module interface and
  holds the common helpers (noise, road distance, instancing, direction ribbon,
  air lane, grid overlay, rift shader). The flagstone roads of the dusk, frost, sky
  and elements maps are patched standard materials that paint the stones in world
  space; their mesh is `roadStripGeometry`, flat strips along the route and entry
  road, so the stone shader only runs where the road is. The map returns the mesh
  as `env.road`, and `environment.js` pairs its material with `roadLiteMaterial`
  (`env.roadMaterials`): Lambert lighting and, through `STONE_CELLS`, a 2x2 instead
  of 3x3 stone-cell search. Themes: `isle.js` (Twilight Isle, the
  original lake island), `dusk.js` (Dusk Battlefield: walled field, flagstone
  road drawn by a shader in the road's distance field, ruins, braziers, autumn
  woods, sunset sky, ground fog, embers), `frost.js` (Frozen Night), `sky.js`
  (Sky Island) and `elements.js` (Elemental Realms, one region per element along
  the road).
- `models.js`: procedural tower and creep models built from primitives,
  `buildCrest()` for level-cap towers (`world.crest`, synced per frame), and the
  tower dais. Daises grow with rarity (steps, bronze or gold trim, corner posts,
  burning obelisks for uniques). Towers come in one size class per rarity
  (`towerScale`, a unique about 1.8 times a common, plus 5% per upgrade tier);
  curated models are first fitted to the same visual mass (the geometric mean of
  height and width, `fitted` in `glb-models.js`), so tall thin and wide flat
  models read alike. Rarity also shows on the model: an element rim light for
  uncommons and rares, a gold one for uniques, orbiting gems for rares, gold
  motes and a floating crown for uniques (`towerRim`, `towerOrnaments`), and a
  build fanfare scaled by rarity (`fx.buildFanfare`). Curated models without
  clips breathe and squash on attack (`anim.life`, driven in `world.js`).
- `ai-models.js` (generated by `npm run import:ai`): the AI tower set in
  `public/models/ai/towers/`, one model per family with the yaw that turns it to
  face +Z, and the matching icons in `public/icons/ai/`, which `towerIcon` in
  `src/ui/util.js` shows. A family without a model gets a procedural stand-in.
- `ai-creep-models.js` (generated by `npm run import:ai-creeps`): the AI creep set
  in `public/models/ai/creeps/`, per race and category (mass, normal, champion,
  air, boss) with its gait, yaw and crystal attack. `models.js` maps a creep to
  its category (`creepKind`: challenge to boss, challengeMass to mass) and looks it
  up with `slotOf`, which falls back from mass and champion to normal.
- `glb-models.js`: loads the tower and creep models (`public/models/ai/`) and
  fits them where the procedural model would stand. Towers play their idle clip and an attack clip on each shot;
  creeps play a walk or fly clip at their current speed. The procedural model
  stands in until a file arrives. Meshes without normals (TRELLIS output) get
  smooth normals at load, averaged per position so UV seams do not crease. AI
  creeps are rigged in Blender with Walk or Fly and Attack clips (see
  `docs/ai-creep-credits.md`), so they take the clip path. A creep model without
  clips is moved rigidly: `attachCreepGlb` hangs it from a pivot (at the feet for
  walkers, the body centre for flyers) and marks them `anim.rigid`; `poseRigid`
  sets the pivot each frame by gait (biped, quad, flap, buzz, hover) and category
  tempo, and `world.js` adds the raid wind-up and dive, the flyer fall or hover
  dissolve on death, and dust under stomping bosses.
- `fx.js`: the effects facade the world calls (`ring`, `zone`, `lightning`,
  `beam`, `nova`, `spellFlavor`, `meteorCast`, ...), GPU particle systems, gibs,
  decals and floating combat text. Nearly everything draws through one of the
  batches below, so effects cost a fixed handful of draw calls however many play.
- `fx-projectiles.js`: every projectile head in one lit `InstancedMesh` (glowing
  in its own colour, stretched along the path for darts) and every trail in one
  camera-facing ribbon mesh. A landed shot's trail lingers and fades. Raider shots
  at the nexus (`fx.bolt`) fly through the same batch. Tower shots add one
  instanced mesh per shot kind (made on first use, hidden while none flies) that
  turns by the kind's motion (tumble, point along the path, flutter).
- `shot-kinds.js`: reads the shot kind from the tower definition (`def.shot`) and
  `shotCoverage()` lists families per kind. The kind is picked in
  `src/data/shot-kinds.js` (keyword rules on the family's first tier name, then
  element and damage type, then a small override table), which also sets
  `def.shotSpeed`: the simulation flies a tower's shots at its kind's speed, slow for
  heavy throws (stone, bomb, magma about 12–13 units/s) so they read in flight and
  fast for arrows and bullets (30–42).
- `fx-shots.js`: the shot kinds (procedural head geometry, glow, flight arc and
  weave, in-flight particles, landing effect). Landings reuse the particle, gib,
  decal and ground-ring pools.
- `fx-status.js`: status looks drawn from shared pools: a rim-glow shell per
  slowed, poisoned, burning or cursed creep (one instanced mesh), stun stars (one
  instanced mesh), rings and sparkles under towers that sit in an aura or hold a
  timed buff, and the pulse a tower gives when it casts. `world.js` feeds it each
  frame. Burn is a fire-element tower's DoT; the simulation has no burn flag.
- `fx-ground.js`: shockwave rings, flash discs and lingering zones (and the
  meteor's target marker) as one instanced shader on ground quads; the kind
  picks the shape. Scorch marks go to the decal batch.
- `fx-spikes.js`: instanced shards that erupt outward from a point, wait for the
  wave front, overshoot, hold and sink. One pool for ice (novas, frost spells),
  one for roots (root novas, nature spells).
- `fx-lightning.js`: every live lightning bolt in one instanced batch (two draw
  calls). The bolt's shape, strand fan and flicker are computed in the vertex
  shader from each instance's endpoints, birth time and colour. Beams use the
  same batch with no kinks and a tight fan.
- `fx-meteor.js`: the meteor's cratered rock with lava seams that open as it
  falls, and the molten crack network left on the ground at impact.
- `fx-noise.js`: GLSL hashes, simplex noise and fbm shared by those shaders.
  `fx-lightning.js`, `fx-meteor.js`, `fx-noise.js` and the eruption in
  `fx-spikes.js` adapt code from LinearAbiltyCastingThreeJS (MIT,
  `third_party/linear-ability-casting/LICENSE`).

## UI scaling

All HUD sizes in `src/style.css` are written as `calc(var(--s) * Npx)`.
`main.js` sets `--s` from the window size (1600x900 is the design size) times
the player's "Interface size" setting.

## Tools

- `tools/balance.js`: headless bot that plays the simulation and prints the wave
  it reached. Configure with environment variables (see `AGENTS.md`). It plays
  through `game.command` at fixed ticks like the game, so `LOG=run.json` writes a
  replayable log.
- `tools/replay.js` (`npm run replay -- run.json`): replays a run log and prints
  whether it matches its checkpoints, with the time it took.
- `tools/test-replay.mjs` (`npm run test:replay`): replays solo and two-player
  logs, checks tower ownership, and checks that edited, injected and malformed
  logs are rejected.
- `tools/check-sim.mjs` (`npm run check:sim`): fails on non-deterministic code in
  `src/sim/`, `src/data/` and `src/shared/`, on a stale `src/sim/sim-build.js` and
  on a stale `src/catalog/generated.js`.
- `tools/make-catalog.mjs` (`npm run make:catalog`, run before `dev` and `build`):
  writes `src/catalog/generated.js` from `src/data/`.
- `tools/bot.js`: the greedy bot the balance bot and the stream test play with.
- `tools/test-stream.mjs` (`npm run test:stream`): bot runs through the encoder,
  JSON and a `GameView`; the view must match the game at every slice, no message
  may hold the seed or random state, and traffic and encoding cost are printed.
- `tools/test-play.mjs` (`npm run test:play`): the play server end to end over
  real sockets (see [online.md](online.md)).
- `tools/play-load.mjs` (`npm run load:play`): fills the play server with bots at
  3x and prints thread CPU, slice time, memory, traffic and API latency.
- `tools/carry-bench.js`: ranks every top-tier tower as a single carry with a
  fixed support setup (4 control towers, a buff aura, oils, perks) against a
  boss, a mass wave and an air wave. The score is the largest creep health
  multiple the setup kills without a leak. Use it to compare spell and attack
  carries; the balance bot never trains and rarely builds a real carry.
- `tools/perf-bench.mjs` (`npm run bench`): drives local Google Chrome over the
  DevTools protocol against the dev server (`/?local=1`, the in-page game), fills
  the field with towers and a crowd, and prints per-frame simulation, render and HUD time, draw calls and
  triangles per quality preset.
- `tools/import-youtd2.mjs`: regenerates `src/data/youtd/generated.js`.
