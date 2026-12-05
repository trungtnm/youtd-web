# Public release audit

Date: 2026-12-05. Scope: everything tracked in the repository at
`0f4e870` (main), plus the full git history (86 commits on all refs, including the
`plans/` folder tracked until 2026-11-03). The repository is private; this audit
lists what must change, or be decided, before it could be made public.

## Verdict

The game's shipped assets are safe to publish: the art, models, icons and music were
made for this game or come from CC0 / MIT sources with credits in place, and no
Warcraft III, Blizzard or YouTD 2 art, audio or text is in the tree or the history.
No secrets were found. The blockers are about **personal and infrastructure data in
the docs and the git history**, and a **missing license**.

### Blocking items

| # | Item | Where | Why it blocks | Fix |
|---|---|---|---|---|
| B1 | Production server's public IP | `deploy/nginx/youtd.0xtrungtran.com.conf:17` and `deploy/nginx/beta-youtd.0xtrungtran.com.conf:16` (`listen <ip>:443`); formerly `docs/online.md`; in history since `81f8068` | Publishes the origin address behind the Cloudflare proxy, so anyone can reach the server directly and bypass Cloudflare | Removed from `docs/online.md` in this PR. The two nginx files still bind to it: replace with `listen 443 ssl` or a placeholder that the deploy fills in (an infrastructure change, left to the owner). Also in history: before going public either rewrite history (`git filter-repo --replace-text`) or treat the IP as known: restrict the origin's ports 80/443 to Cloudflare's address ranges |
| B2 | Personal email in commit metadata | 36 commits authored and committed as `trungtran <<personal email>>` | Every clone exposes the address | Owner decision: accept, or rewrite authorship to a GitHub noreply address with `git filter-repo --mailmap` before publishing |
| B3 | Work email in history | `0xtrungtran@gmail.com` in the README and in-game contact text, commits `31c7d0b` to `9d5e8a2` (current tree uses a different address) | An employer-domain address published with a hobby project | Owner decision: accept, or rewrite with `git filter-repo --replace-text` |
| B4 | No license file | repository root (`package.json` is `private: true`, no `license` field) | Public code without a license is "all rights reserved"; visitors cannot tell what they may do with it | Choose a license for the project's own code (third-party parts keep theirs) and add `LICENSE` |

### Should fix before going public (not blocking)

| # | Item | Where | Note |
|---|---|---|---|
| S1 | Server layout and username | `docs/online.md` (paths under `/home/trungtran/projects/youtd`, SSH alias `ctb-1`), `compose.yaml`, `package.json` (`deploy:beta`), `tools/deploy-vps.sh` | Not secret, but it maps the production machine. Replace with `$YOUTD_HOME` / `<deploy-user>` placeholders in docs |
| S2 | Personal domain | `index.html`, `public/robots.txt`, `public/sitemap.xml`, `public/llms.txt`, `deploy/nginx/*.conf`, README | The live site is already public, so this only links the repo to it. Keep if intended |
| S3 | Project name "YouTD Reforged" | everywhere | "YouTD" is the original map's name (geX and the YouTD community; YouTD 2 uses it too). "Reforged" echoes Blizzard's product name *Warcraft III: Reforged*. Low risk for a non-commercial fan project with the disclaimer already in the README and `index.html`, but a rename would remove the association |
| S4 | A few franchise-flavoured tower and item names | data from YouTD 2 (see A13) | "Lich King", "Death Knight", "Serpent Ward", "Claws of Attack", "Artifact of Skadi" and similar echo Warcraft III and Dota names. Short names are not copyrightable and come from an MIT table, but renaming the handful most tied to a franchise is cheap |
| S5 | `plans/` folder in history | commits up to `4fd8161` | Includes an internal security review of the (since fixed) online code and local machine paths. Nothing secret; remove with history rewrite if B2/B3 rewrite happens anyway |

## Assets

Verdicts: **safe** (may be published as is), **needs attribution** (safe once the
credit is present; noted where it already is), **must replace**.

| # | Asset | Files | Source | License | Verdict |
|---|---|---|---|---|---|
| A1 | Tower 3D models | `public/models/ai/towers/` (235 GLB) | Made for this game: concepts by an OpenAI image model (`gpt-image-2`) from per-family prompts and one style sheet; 3D by TRELLIS (MIT) run locally; weapons joined in Blender | Output owned by the project under OpenAI's terms; TRELLIS MIT | **Safe.** The image briefs forbade Warcraft, Blizzard, Dota and other franchise designs. Credited in `docs/ai-model-credits.md` and in game |
| A2 | Creep 3D models | `public/models/ai/creeps/` (25 GLB) | Same pipeline, rigged and animated headless in Blender | As A1 | **Safe.** Credited in `docs/ai-creep-credits.md` |
| A3 | Tower icons | `public/icons/ai/` (235 WebP) | Cut out of the A1 concept images | As A1 | **Safe** |
| A4 | Item and interface pixel icons | `public/icons/pixel/atlas.png` (698 sprites) | [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) by Angais, AI-generated sprites | CC0 1.0 (the dataset card adds notes on the generating model's community license) | **Safe.** Credited voluntarily in `docs/pixel-icon-credits.md` |
| A5 | Music | `public/music/` (7 MP3) | Generated for this game by the owner with Google Lyria 3 Pro in the Gemini app | Google's generative AI terms; SynthID watermark | **Safe** for this non-commercial use. Prompts and processing in `docs/music-credits.md` |
| A6 | Sound effects | none (code) | Synthesised at runtime with Web Audio (`src/audio/audio.js`) | Project code | **Safe** |
| A7 | Fonts | none in the repo | Cinzel, Cinzel Decorative, Inter from Google Fonts (CDN link in `index.html`) | SIL Open Font License | **Safe.** Credited in README and in game |
| A8 | Lightning, meteor and ice effects | `src/world/fx-lightning.js`, `fx-meteor.js`, `fx-spikes.js`, `fx-noise.js` | Adapted from [LinearAbiltyCastingThreeJS](https://github.com/achrefelouafi/LinearAbiltyCastingThreeJS) | MIT, notice in `third_party/linear-ability-casting/LICENSE` and file headers | **Needs attribution: present** |
| A9 | Terrain, maps, other effects, procedural stand-in models | `src/world/` | Built in code for this game; no texture files are loaded besides A1-A4 | Project code | **Safe** |
| A10 | Link preview and app icons | `public/og-image.jpg`, `favicon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | A screenshot of this game with title text; a simple drawn diamond | Project | **Safe** |
| A11 | README media | `docs/media/` (hero GIF, 4 WebP screenshots) | Captured from the running game for this README | Project | **Safe** |
| A12 | Libraries | `package.json` | three.js, ws, Vite, wrangler and their dependencies | MIT / Apache-2.0 (npm packages, not vendored) | **Safe** |

### Data and text

| # | Item | Where | Source | License | Verdict |
|---|---|---|---|---|---|
| A13 | Tower, item, aura, autocast and ability property tables (stats, names, families, tiers, rarities, elements, per-level modifiers, original author handles) | `third_party/youtd2/*.csv` → `src/data/youtd/generated.js` | [YouTD 2](https://github.com/Praytic/youtd2) at commit `d7532f3`, itself based on the YouTD Warcraft III map by geX and the YouTD community | MIT (Copyright 2023 Icob2Games), license and source commit kept in `third_party/youtd2/` | **Needs attribution: present** (README, `docs/youtd-port.md`, `third_party/youtd2/README.md`). See S4 for names |
| A14 | Tower and item behaviors | `src/data/youtd/ports/*.js`, `item-ports*.js` | Re-implemented by hand from YouTD 2's behavior scripts as data for this game's ability engine | YouTD 2 code is MIT | **Safe** (attribution as A13) |
| A15 | In-game ability and item descriptions | `src/catalog/` (generated) | Written from the ported mechanics. The description columns in the YouTD 2 tables are translation keys (for example `OKJ6`), not text, and the importer reads only English names. YouTD 2's text, art and icon assets (CC-BY-NC 4.0) are not used | Project | **Safe** |
| A16 | Waves, creep races, specials, difficulties, economy, perks, boss spoils, achievements, modifiers | `src/sim/waves.js`, `src/data/*.js` | Designed for this game; YouTD supplied the genre conventions (elements, attack and armor types, mass/normal/air/boss waves), which are game mechanics, not protected expression | Project | **Safe** |
| A17 | Mentions of Warcraft III and YouTD | README, `index.html`, `public/llms.txt` | Describing what the game remakes, with a non-affiliation note | Nominative use | **Safe** |

Nothing in the tree or history is **must replace**.

### Assets that exist only in git history

If the repository is made public with its history, these are published too. All
were removed from the tree but were properly licensed and credited in the same commits.

| Asset | Removed in | License | Verdict |
|---|---|---|---|
| 496 icons from game-icons.net (`public/icons/gi/`, earlier `public/icons/towers/`), credit headers in each SVG and `docs/icon-credits.md` | 2026-11-15 | CC BY 3.0 | **Safe** |
| 131 models from Poly Pizza (`public/models/`), listed in `docs/model-credits.md` | 2026-11-15 | CC0 1.0 or CC BY 3.0 | **Safe** |
| Six Kevin MacLeod tracks from incompetech.com (`public/music/`) | 2026-11-11 | CC BY 4.0 | **Safe** |
| Meshy trial: only the prompt script `tools/meshy-prompts.mjs`; no Meshy model was committed | 2026-11-15 | n/a | **Safe** |
| `plans/` research notes (for example a mechanics survey of youtd.best that states it reproduces no names or text) | 2026-11-03 | n/a | **Safe** (see S5) |

## Secrets and personal data

Method: `gitleaks` 8 on the working tree and on the full history of all refs
(`gitleaks git --log-opts=--all`), then pattern searches of every added line in history
for IPv4 addresses, e-mail addresses and private paths, and a review of commit
authors and committers.

| Check | Result |
|---|---|
| API keys, tokens, private keys, passwords (gitleaks, tree and all history) | **None found** |
| Local secret files (`.env`, `.dev.vars`, `.data/`, `.wrangler/`) | Ignored by `.gitignore`; no leak found in history |
| `wrangler.jsonc` | Placeholder database id `00000000-…` only |
| IP addresses | Production VPS public IP (B1). A test header value `10.255.0.1` in `tools/play-load.mjs` is harmless |
| E-mail addresses | Commit email (B2); work email in history (B3); public contact `0xtrungtran@gmail.com` in the README (intended); bot `t-ocbot@users.noreply.github.com`; tests use `example.com` only |
| Hostnames and paths | Personal domain and its beta (S2); server paths and SSH alias (S1); `/Users/trungtran/...` paths only inside the old `plans/` files |
| AI co-author trailers | 46 commits carry `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; consistent with the README's account of how the game was built |

## Suggested order

1. Restrict the origin to Cloudflare's address ranges, or rewrite the IP out of history (B1; the current docs no longer contain it).
2. Decide on B2 and B3; if either is "rewrite", do one `git filter-repo` pass that also
   drops `plans/` (S5), then force-push and have every clone re-cloned.
3. Add a `LICENSE` (B4).
4. Generalise the deploy docs (S1) and decide on the name and the handful of names (S3, S4).
5. Re-run `gitleaks git --log-opts=--all` and the pattern searches above before
   changing the repository's visibility.
