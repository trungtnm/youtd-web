# Online play

Every run is played on the game server. The browser sends the player's commands
over a WebSocket and draws the run from a stream of its visible state; the rules,
the seeds and the random state stay on the server, which records each result from
its own simulation. Players get an account (a guest at first, then Google or an
emailed link), a profile kept on the server, and leaderboards. A run needs a
connection to the server: without one the menu explains why a run cannot start.

## Pieces

| Part | Path | Role |
|---|---|---|
| Simulation | `src/sim/` | Deterministic; runs on the server only (see [architecture](architecture.md#ticks-commands-and-replays)) |
| Play server | `server/play/` | `host.js` (socket upgrades, sessions, limits, recording), `runner.js` and `worker.js` (play threads: a `Game` per run on a 100 ms clock), `encode.js` (state stream), `store.js` (command logs), `entropy.js` |
| Stream | `src/net/schema.js`, `src/net/game-view.js`, `src/net/play.js` | Message layouts; the browser's read-only copy of the run; the socket client |
| Replay | `src/sim/replay.js` | `checkLog`, `replayLog(log, { build, entropyFor })`: stored logs, the weekly review and uploads from older pages |
| Profile fold | `src/meta/run-record.js` | `applyRun`: a run's summary into the profile, records and achievements |
| Browser client | `src/online/online.js`, `src/online/api.js` | Account state and the server profile |
| UI | `src/ui/account.js`, `src/ui/boards.js`, `src/ui/hall.js`, `src/ui/end-screen.js` | Account panel, leaderboards and weekly challenge, Hall account tab, verification status |
| API | `worker/` | Routes, auth, verification, boards; written as a Cloudflare Worker module (`fetch`, `queue`, `scheduled`) |
| Host | `server/` | Node server that runs `worker/` unchanged and supplies its bindings |
| Schema | `migrations/` | SQLite tables: users, sessions, login tokens, runs, board (with review flags), rate windows, usage |
| Config | `wrangler.jsonc` (default vars), `.dev.vars.example`, `/home/trungtran/projects/youtd/.env` on the VPS | Vars and secrets |
| Deploy | `Dockerfile`, `compose.yaml`, `deploy/nginx/`, `tools/deploy-vps.sh` | Image, service, nginx site, deploy script |

Production is one Docker container on the VPS behind nginx and the Cloudflare
proxy (DNS, TLS to the browser, caching). `server/index.js` serves the Vite
build and `/api/*`, and gives `worker/` what the Workers runtime used to:

| Binding | Node implementation |
|---|---|
| `DB` (D1) | `server/sqlite-d1.js`: one SQLite file (WAL), D1's result shapes and `batch()` transactions |
| `LOGS` (R2) | `server/fs-r2.js`: run logs as files under `data/logs/` |
| `VERIFY` (Queue) | `server/queue.js`: a durable queue in `data/queue.sqlite`; `QUEUE_CONCURRENCY` verifier threads (default 2) replay one run each, off the HTTP thread; at most 4 deliveries per message |
| `ASSETS` | `server/assets.js`: `dist/` with `_headers`, ETags and byte ranges |
| `caches.default` | `server/cache.js`: in memory, for the 30 s board cache |
| Cron | every 15 minutes in the main thread; also takes the daily backup |

The same `worker/` code still runs under `wrangler dev` (`npm run api:dev:wrangler`,
`API_SERVER=wrangler npm run test:api`).

## Trust model

The browser is never trusted for outcomes, and it never holds the rules. The
page is made from `src/catalog/` (names, costs, shown stats, description text)
and draws what the server streams; the production bundle fails to compile if view
code imports `src/sim/`, `src/data/` or `server/` (see
[architecture](architecture.md#client-and-server)). The server runs the `Game`,
applies the player's commands at the next tick of its own clock, and folds the
run's `summary()` into the profile with `applyRun` when it ends. Records, totals,
achievements, unlocks and leaderboard rows come only from those runs.

The randomness of a run cannot be worked out ahead by a player, even one holding
a full copy of the rules: the server draws the seed, a separate wave seed (waves
come from their own stream, so the six-wave preview says nothing about the stream
that rolls crits, drops and perks) and a 32-byte entropy secret, and every 6 ticks
folds `HMAC-SHA256(secret, index)` into the random stream (`Game({ waveSeed,
entropy })`). None of them leaves the server until the run has ended; the stored
log carries them so `npm run replay` reproduces the run. The weekly challenge
derives its wave seed and secret from `TICKET_SECRET` and the week, so everyone
meets the same waves and the same luck.

What a modified client cannot do: change state, issue commands a player could not
(they pass `validCommand` and the same rule checks; a refused one answers with an
error event), learn the seeds or future waves, run the clock past 3x, act on
another account's run (the account comes from the session cookie checked at the
socket upgrade, never from a message), use modifiers its account has not
unlocked, or get God mode runs recorded.

What stays visible, by design: everything the interface shows (names, costs, shown
stats, descriptions, the map, the armor table), everything that happens on screen
(damage numbers, drops, the six-wave preview), and what was published before this
design (the repository history while it was public, and earlier bundles). Patient
observation can still estimate formulas. Bots that play through the normal controls
are not prevented; rate limits and leaderboard review keep them in check.

## Run lifecycle

1. The page opens `/api/play/ws?c=<CATALOG_ID>`. The upgrade needs `Origin` equal to
   `APP_ORIGIN` (403), the catalog the server was made with (409: the page is
   outdated and shows "New version available") and a session cookie, guests
   included (401). The server answers `hello` and says whether it holds a run for
   the account (the menu then offers "Continue run"). Every start and resume
   checks the session again, so a socket outlives neither a sign-out nor a revoked
   session (it closes with 4001); starts are serialised per account.
2. `start { cfg, weekly, god, autoWave }` passes the start checks (`openRun` in
   `worker/runs.js`: settings, unlocked modifiers, 30 starts an hour) and creates
   the run row, so an unfinished start still counts as a run. God mode skips the
   row and is never recorded. A new start ends the account's earlier run as
   abandoned (recorded like any ended run).
3. A play thread creates the `Game`, sends `init` (the whole visible state), and
   every 100 ms applies the commands received since the last slice (stamped with
   the slice's first tick), steps `6 x speed` ticks and sends a `slice`.
   `cmd { op, args }`, `speed { n }` (0 pauses, 1-3) and `leave` (back to the
   menu; the run is held) are the only other messages; the page pauses the run while its settings are open or the tab is
   hidden.
4. Each run's commands go to `DATA_DIR/play/<run>.jsonl` after a header (settings,
   seeds, secret, simulation build), with a tick mark and summary every 5 s and
   when the socket drops.
5. A dropped socket holds the run: no ticks, no CPU. The page shows "Reconnecting",
   retries with backoff and resumes; a reload resumes from memory. A run held 10
   minutes leaves memory, and a resume rebuilds it by replaying its file. A server
   restart saves every live run first and resumes them the same way. A held run's
   file is kept 7 days.
6. When the run ends (victory, defeat, End run, Abandon) the host records it with
   `recordServerRun` (`worker/verify.js`): the log goes to `LOGS` like an upload
   did, the summary is folded into the profile and the boards, and the page gets
   `over { summary, result }` for the end screen. A run continued after victory is
   recorded again when it ends; the profile adds only the difference and the board
   keeps the score at victory.
7. A deploy that changes `src/sim/`, `src/data/` or `src/shared/` changes
   `SIM_BUILD`. Runs held across it cannot be replayed with the new rules: at boot
   they are closed and kept as unverified history from their last saved summary.

Pages from before the play server ran the game in the browser and uploaded a log
that the verifier replayed. `POST /api/runs/start` now answers 410 ("reload the
page"); uploads (`POST /api/runs/submit`) are still accepted and verified for the
tickets those tabs hold, and the new page sends a leftover outbox once. No ticket
can be issued any more, so the last ones expire 7 days after the switch; after
that the upload route, the verify queue and its budget guard can be removed.

## API

All responses are JSON with `Cache-Control: no-store` (boards are cached 30 s),
`X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`. Errors are
`{ error, message }` with an HTTP status. Mutating requests need the header
`X-YouTD: 1` and, when the browser sends `Origin`, that origin must equal
`APP_ORIGIN`.

| Route | Purpose |
|---|---|
| `GET /api/me` | Current user (or null), budget mode, simulation build, catalog id |
| `GET /api/config` | `{ contact }`: the `CONTACT_EMAIL` shown in the game's Contact section (null hides it) |
| `POST /api/auth/guest` | Create a guest account and session if there is none |
| `GET /api/auth/google`, `GET /api/auth/google/callback` | Google sign-in (code flow, PKCE, state cookie). With `?popup=1` the callback answers with a page that posts `{ type: 'signin', result }` on the `youtd-auth` BroadcastChannel and closes; otherwise it redirects to `/?signin=google` or `/?signin=error` |
| `POST /api/auth/email` | Email a sign-in link (always answers ok) |
| `GET /api/auth/email/verify#token=` | Confirm page. The token is in the fragment, so it never reaches the server's logs; the page shows the masked address and its button POSTs, so mail scanners do not use up the link |
| `POST /api/auth/email/peek` | The masked address of a link's token (no side effects) |
| `POST /api/auth/email/verify` | Sign in with the link's token |
| `POST /api/auth/logout` | End the session |
| `GET /api/sessions`, `DELETE /api/sessions/:id` | Signed-in devices |
| `GET /api/profile`, `PUT /api/profile` | Profile and pending runs; change name, title, crest |
| `GET /api/play/ws` (WebSocket) | The play stream; see [Run lifecycle](#run-lifecycle) and `src/net/schema.js` |
| `POST /api/runs/start` | 410: pages from before the play server reload |
| `POST /api/runs/submit`, `GET /api/runs/:id` | Uploads from older pages and their status (until their tickets expire) |
| `GET /api/leaderboard?key=`, `GET /api/leaderboard/weekly` | Top 50, best verified run per player; each entry has a 4-hex `tag` so equal names stay distinct. Cached 30 s at the edge |
| `GET /api/account/export`, `DELETE /api/account` | Download or delete all account data |

Board keys are `recordKey(cfg)` (`medium/build/full+glass`) and
`weekly:<ISO week>`. The weekly challenge uses one set of seeds for everyone, Trial
length, no modifiers, difficulty cycling medium, hard, extreme and mode
alternating build and random.

## Weekly review

Everyone plays the weekly challenge with the same seeds and the same luck, so one
player's commands, played again under another account, give the same run. Two
checks keep copies off the weekly board:

- An upload (from an older page) whose command list equals another account's
  weekly run is refused (409 `duplicate_log`).
- A copy that was retimed or padded with harmless commands still ends with the
  same towers on the same tiles. The verifier hashes the towers standing at the
  end (`towerLayout` in `worker/verify.js`, for server runs and uploads alike) into `runs.layout_hash`. When another
  account's verified run on the same board has that hash, the new run still
  counts for its player's profile, but its board entry is stored with
  `hidden = 1` and a `note` naming the earlier run.

Hidden entries are left off `/api/leaderboard*`, and a better run from the same
player keeps the entry hidden. Only the owner unhides or hides entries, after
looking at the runs. Review the top of a week (the example is week 45 of 2026) with:

```bash
ssh ctb-1
cd /home/trungtran/projects/youtd/current
docker compose exec youtd node server/sql.js "SELECT b.user_id, u.name, b.score, b.hidden, b.note, b.run_id, r.log_ver, r.layout_hash FROM board b JOIN users u ON u.id = b.user_id JOIN runs r ON r.id = b.run_id WHERE b.key = 'weekly:2026-W45' ORDER BY b.score DESC LIMIT 20"
docker compose exec youtd node server/sql.js "UPDATE board SET hidden = 1, note = 'copied run' WHERE key = 'weekly:2026-W45' AND user_id = '<user_id>'"
docker compose exec youtd node server/sql.js "UPDATE board SET hidden = 0, note = NULL WHERE key = 'weekly:2026-W45' AND user_id = '<user_id>'"
# On your machine: fetch a log and replay it.
scp ctb-1:/home/trungtran/projects/youtd/data/logs/<user_id>/<run_id>-<log_ver>.json.gz run.json.gz
gunzip run.json.gz && npm run replay -- run.json
```

Logs of runs holding a board entry (hidden or not) are kept for review. Boards are
cached for 30 s, so a change shows up within that time.

## Accounts and sessions

- Session cookie `sid`: 32 random bytes; the database stores its SHA-256. `HttpOnly`,
  `SameSite=Lax`, 30 days, `Secure` on https. Rotated on every sign-in.
- A new Google id or email upgrades the guest in the browser that signs in, so
  guest progress carries over. A Google id or email that already has an account
  signs into that account (the guest is left behind). A verified Google email
  equal to an account's email links the two, unless that account is already
  linked to a different Google id (then sign-in is refused).
- Magic links: 32-byte tokens, stored hashed, single use, 15 minutes. Only the
  guest of the browser that opens the link is upgraded, never the one that
  requested it.
- Display names are 3 to 20 characters `[A-Za-z0-9 _-]`; the Google name is never
  used.
- The game opens Google sign-in in a popup so the page keeps its state, and falls
  back to a full-page redirect when the browser blocks popups. Popup flows prefix
  their OAuth `state` with `p.`. The email confirm page also posts on the
  `youtd-auth` channel, so other open game tabs pick up the new session.
- `users.named` is set the first time a name is saved (keeping the generated one
  counts). After a sign-in, an account that is not a guest and has no chosen name
  is asked to choose one.
- Online profiles start empty; the profile stored in a browser is never uploaded.
  It stays on the Hall's "This browser" tab.

## Limits and cost

The VPS costs the same however much it is used; the limits below protect its CPU
and the free Brevo quota from abuse.

| Limit | Value | Where |
|---|---|---|
| Play socket | 8 KB a message; 10 messages and 30 commands a second (more are dropped, a socket that keeps flooding is closed); unknown or malformed messages close it; 8 sockets per IP (/64 for IPv6); a client with over 1 MB unsent is dropped and resumes | `server/play/host.js` |
| Play sessions | `PLAY_MAX_SESSIONS` runs playing at once (100; held runs do not count), beyond which a start answers `full`; one run per account; 50,000 commands a run | `server/play/` |
| Play threads | `PLAY_THREADS` (cores minus one, at least one); a run stays on its thread | `server/play/host.js` |
| Upload size | 512 KB gzip, 8 MB unpacked | `worker/logs.js` |
| Log size | 50,000 commands, 4 hours of game time | `src/sim/replay.js` |
| Rate limits per hour | 3 emails per address, 10 per IP; 30 run starts and 60 uploads per user; 20 guests per IP; 30 link lookups per IP (IPv6 counted per /64) | `worker/limits.js` |
| Verification share per month | 2% of the CPU budget per user, 5% per IP (`USER_SHARE`, `IP_SHARE`); past it, runs are history only | `worker/budget.js` |
| Replay concurrency | `QUEUE_CONCURRENCY` verifier threads (2); a replay is bounded by the log size limits | `server/index.js` |
| Request body | 2 MB in the server, 1 MB in nginx | `server/index.js`, `deploy/nginx/` |

Capacity (`npm run load:play`: bots in God mode calling waves early at 3x, so the
field fills with high-level creeps): on the development machine (10 cores, two play
threads) 100 sessions reaching waves 70-86 used at most 45% of a thread, the
longest slice took 60 ms, the server held 512 MB and `/api/me` answered in 1 ms
(p95). Traffic was 21 KB/s per player; the stream test's worst second at 3x is
13 KB. Run the load test on the VPS before raising `PLAY_MAX_SESSIONS`: it must
stay under 60% per thread.

Budget guard (`worker/budget.js`, uploads from older pages only): each replay's CPU is estimated from the work
the replay did (the estimate was needed on Workers, whose clocks do not advance
during pure computation, and keeps the guard independent of the host)
(`replayLog` returns `work`: per tick, 1 plus its creeps, towers and
projectiles) at 1 µs per unit, about 3x the measured 320-350 ns in Node, plus
50 ms charged when the attempt starts (so replays killed by the CPU limit still
count). A 65-wave run is ~3.9M units, ~4 s estimated, ~1.3 s measured. Idle
ticks cost almost nothing, so long idle logs cannot drain the budget. With `CPU_BUDGET_MS` = 30,000,000 (about 8 CPU hours; raise it in `.env` if real players hit it), the month's
estimate decides the mode: below 70% every run is replayed; 70 to 90% only runs
whose claim would set the player's record, reach the top 50, are weekly, or claim
a victory (others become unverified history); above 90% uploads are deferred
until next month. Email sign-in pauses at 90% of `EMAIL_DAILY_CAP` (300, Brevo's
free daily quota). Compare with real CPU (`docker stats youtd-youtd-1`) after
launch and adjust `TICK_COST_MS`.

Retention (cron): stored logs of finished runs are deleted after 90 days unless the
run was rejected or holds a leaderboard entry. Logs are versioned per upload
(`logs/<user>/<run>-<n>.json.gz`, written after the run row commits; older
versions are deleted). Expired tokens, sessions older than 31 days, unused
tickets after 8 days (counted as runs first) and guests with no session and no
runs are deleted.

## Local development

```bash
cp .dev.vars.example .dev.vars   # set TICKET_SECRET; DEV_MAIL_ECHO=1 returns links instead of mailing
npm run build                    # the server serves dist/
npm run api:dev                  # http://localhost:8787 (game, API and play server); data in .data/, migrated on start
npm run test:api                 # end-to-end API tests (own instances on 8787-8789)
npm run test:play                # play server end to end (own instance on 8791)
npm run test:stream              # the stream reproduces the game (no server needed)
npm run load:play                # SESSIONS=100 SECONDS=120 PLAY_THREADS=2
```

`api:dev` restarts when `worker/` or `server/` change. `npm run dev` (Vite, port
5317) proxies `/api`, the play socket included, to 8787. Playing through the
Vite server needs `APP_ORIGIN=http://localhost:5317` in `.dev.vars`, since the
socket's Origin check, the request Origin check and the OAuth redirect use it.
Rebuilding while `api:dev` runs replaces `dist/`; restart `api:dev` afterwards.
Without `api:dev` the menu says the server cannot be reached. `/?local=1` on the
dev server runs the game in the page through the same stream
(`src/dev/local-play.js`, never in a production bundle) for view work and the benches.

## Deploying

Production runs on the VPS `ctb-1` (an SSH alias in `~/.ssh/config`)
at `https://youtd.0xtrungtran.com`. Requests go browser → Cloudflare proxy →
nginx (`deploy/nginx/youtd.0xtrungtran.com.conf`, TLS with a Let's Encrypt
certificate) → the container on `127.0.0.1:3200`.

Every deploy, from a clean working tree:

```bash
npm run test:replay && npm run test:api   # the image build runs check:sim
npm run deploy:vps                        # ships HEAD (git archive), builds on the VPS, backs up, restarts
```

`tools/deploy-vps.sh` unpacks HEAD into `/home/trungtran/projects/youtd/releases/<sha>`, builds the
image `youtd-reforged:<sha>`, backs up the live database, starts the new container
and waits for its health check, then points `/home/trungtran/projects/youtd/current` at the release.
Pending migrations run when the server starts, after their own backup. To roll
back: `cd /home/trungtran/projects/youtd/releases/<old sha> && YOUTD_TAG=<old sha> docker compose up -d`
(a migration is not undone; restore a backup if one must be). Old releases are not
deleted automatically.

Logs: `cd /home/trungtran/projects/youtd/current && docker compose logs -f`.

The public origin is also written into the page metadata: the canonical link,
Open Graph and X card tags and JSON-LD in `index.html`, plus `public/robots.txt`,
`public/sitemap.xml` and `public/llms.txt`. Update them if the domain changes. The
link-preview image is `public/og-image.jpg` (1200x630).

First-time setup on the VPS (done once):

1. As user `trungtran`: `mkdir -p ~/projects/youtd/data ~/projects/youtd/releases`.
   The container runs as the owner of `data/`, so every file stays the user's.
2. `/home/trungtran/projects/youtd/.env`, mode 600, owned by `trungtran`:
   `APP_ORIGIN=https://youtd.0xtrungtran.com`, `MAIL_FROM` (an address on the
   domain verified in Brevo), `MAIL_FROM_NAME`, `TICKET_SECRET` (64 random hex
   chars: `openssl rand -hex 32`), and when available `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET` (Google Cloud OAuth client, web type, redirect URI
   `<APP_ORIGIN>/api/auth/google/callback`, scopes `openid` and `email`) and
   `BREVO_API_KEY` (transactional API key). Optional: `CONTACT_EMAIL`, the address in
   the game's Contact section (default in `wrangler.jsonc`; empty hides it). Never set `DEV_MAIL_ECHO` or
   `GOOGLE_TOKEN_URL` in production; the server refuses to start with them on an
   https origin. After editing, `docker compose up -d` in `/home/trungtran/projects/youtd/current`
   recreates the container with the new values.
3. Cloudflare DNS: `A youtd → <VPS public IP>`, proxied. SSL mode Full (strict).
4. nginx: install the site's port-80 block, `certbot certonly --webroot -w
   /var/www/letsencrypt -d youtd.0xtrungtran.com`, then the full file with
   `<VPS_PUBLIC_IP>` replaced by the server's public address;
   `nginx -t && systemctl reload nginx`. The certbot timer renews it. The file's
   `location = /api/play/ws` block passes the WebSocket upgrade; it must be in
   place before a version with the play server is deployed. The server pings each
   socket every 30 s, so Cloudflare's 100 s idle limit does not cut paused runs.
5. Play capacity: `PLAY_THREADS` and `PLAY_MAX_SESSIONS` in `.env` (defaults: cores
   minus one, and 100); set them from `npm run load:play` run on the VPS.

### Beta

`https://beta-youtd.0xtrungtran.com` runs a second container on the same VPS for
trying a build before it goes to the game: compose project `youtd-beta`, port
3201, home `/home/trungtran/projects/youtd-beta` with its own `.env` and `data/`
(its own accounts, runs and leaderboards). `npm run deploy:beta` ships HEAD there
the same way `deploy:vps` does; production is untouched. nginx sends
`X-Robots-Tag: noindex`, so search engines skip it.

First-time setup, as for production with these differences:

1. `mkdir -p ~/projects/youtd-beta/data ~/projects/youtd-beta/releases`.
2. `.env`: `APP_ORIGIN=https://beta-youtd.0xtrungtran.com`, a `TICKET_SECRET` of
   its own, and `PLAY_THREADS=1`, `PLAY_MAX_SESSIONS=20` so it leaves the cores to
   production. Google sign-in needs the redirect URI
   `https://beta-youtd.0xtrungtran.com/api/auth/google/callback` added to the
   OAuth client.
3. Cloudflare DNS: `A beta-youtd → <VPS public IP>`, proxied. A first-level name
   is covered by Cloudflare's certificate for `*.0xtrungtran.com`; `beta.youtd`
   would not be.
4. nginx: `deploy/nginx/beta-youtd.0xtrungtran.com.conf`, its certificate via
   `certbot certonly --webroot -w /var/www/letsencrypt -d beta-youtd.0xtrungtran.com`;
   fill in `<VPS_PUBLIC_IP>` as for production.

Backups (`/home/trungtran/projects/youtd/data/backups/`): the cron copies the database once a day and
keeps the newest 14 (`BACKUP_KEEP`); every deploy and every pending migration
copies it first; `docker compose exec youtd node server/backup.js` makes one on
demand. Copies are consistent while the server runs (`VACUUM INTO`). They are on
the VPS's own disk, so copy them elsewhere for protection against losing the
machine. Restore: stop the container, replace `data/youtd.sqlite` with a copy
(and remove `youtd.sqlite-wal`/`-shm`), start it. `npm run db:backup` copies the
local development database.

## Multiplayer readiness

Commands carry a player slot, `Game` keeps an economy per player and checks tower
ownership, and the play server already runs every game. A versus or co-op room is
a session with more than one socket: each player's commands carry their slot, and
each socket gets the stream of its own lane.
