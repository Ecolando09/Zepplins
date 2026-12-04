# CLAUDE.md: Zepplins

A course-plotting airship game on a globe of a fictional world drawn like a 1900s atlas.
Live at https://play.latlas.lol/zepplins/. The full plan is `docs/plans/01-zepplins-plan.md`:
read it before starting work, and build in the order of its section 13.

## Rules (from section 0 of the plan)

- **The owner is not a programmer.** Explain results in plain language, say what was and
  wasn't tested, and end every report with the deploy command (below).
- **Branch.** Commit and push to the branch your session is assigned. No pull request unless asked.
- **No server access.** SSH from a cloud session is blocked; the owner runs server commands.
  A cloud session usually cannot open play.latlas.lol either: say plainly when the live site
  was not checked.
- **Original work only.** Silent Hunter 4 is the reference for how plotting *feels*; do not
  copy its screens, art, sounds, text or name. Period atlases are the reference for the
  *look*; no real map, publisher name or real place name.
- **Look at your own screenshots** against the style checklist (plan section 6) whenever
  something visible changes.
- **Three ways to play, always.** From milestone 3 on, everything works with mouse and
  keyboard, touch, and gamepad (plan section 12).
- **Never touch** `/var/www/play` (Lego Sky's deploys wipe it) or the Android signing key in
  `/etc/latlas-play/`.

## Owner's decisions (2026-12-04)

- Server: **nginx** (the install script still handles Caddy).
- A Zepplins card on the play.latlas.lol homepage: **yes, now** (lives in `Ecolando09/Airplane-Game`, `homepage/`).
- Play Solana store listing for the PSG1 app: **no**.
- Tone of pirates and war: **grittier** than the plan first said (see plan section 8, Tone).

## Commands

```bash
npm ci                 # install
npm run dev            # local dev server
npm test               # logic tests (vitest): src/sim and deploy/site-block
npm run build          # build the website into dist/
npm run test:e2e       # browser tests (Playwright, already installed in cloud sessions); needs a build first
npm run test:all       # all of the above in order (includes the review sheets)
npm run world          # remake the world into public/world/ (about 50 s; same seed gives the same files)
npm run sheets         # save the review sheets as pictures in tools/tests/out/sheets/ (needs a build)
```

The world: `tools/worldgen/` (layout.mjs is the hand-made design: continents, ranges, regions,
nations). Its output in `public/world/` is checked in; after changing the generator, run
`npm run world`, check the sheets, and commit both. Bump `WORLD_VERSION` in layout.mjs when the
world changes after release (it names the packs folder, so browsers fetch the new one).
The look: `src/render/style.js` (variants A, B, C; the owner chose **B, Antique**, the default) and `src/render/painter.js`.
The globe (milestone 2): `src/render/globe.js` picks tiles by how big they show on screen, `tiles.js`
keeps painted tiles (worker pool, memory limit), `tileWorker.js` paints them. Keys: arrows, Page Up/Down,
Tab (Chart/Follow), Q/E, Home. `?fps` shows frame rate and tile memory; `?noworkers` paints on the page.
`tools/tests/globe.mjs` checks load time, gaps, sharpness at the closest zoom, input and memory.
Plotting (milestone 3): `src/sim/plot.js` (course and marks, undo/redo, saved in localStorage
`zepplins.plot`), `src/render/overlay.js` (the pencil layer over the globe), `src/input/tools.js`
(the tools, behind press/move/release/secondary/cancel), `pointer.js` (mouse and touch), `keys.js`,
`gamepad.js` (crosshair; PSG1 has A = button 1, B = button 0), `src/ui/table.js` (tray, slate, hints).
Keys: W pencil, R ruler (again: rhumb), C compass, P protractor, M pin, E rubber, Space hand,
Ctrl+Z / Ctrl+Y, Escape; comma and full stop turn the Follow view. Ship numbers: `src/sim/data/ships.js`.
`tools/tests/tools.mjs` plots with mouse, touch (CDP touch events) and a pretend PSG1 pad.
The first voyage (milestone 4): `src/sim/clock.js` (game time from 14 April 1908, compression 1-4096×),
`wind.js` (prevailing belts), `airship.js` (speed, fuel burn), `autopilot.js` (crab into the wind),
`game.js` (port/flying, cast off, waypoints, mooring, give up, rail home, the forecast `predict()`, save
in localStorage `zepplins.game`). `src/ui/bridge.js` is the helm, log strip, officers' slate and the
arrival log page. Keys: 0-4 telegraph, + / - clock, Backspace 1×, Enter cast off/moor, F follow/hold,
A/D turn, G find ship, V winds. Pad: D-pad ▲▼ telegraph, L/R clock, START cast off/moor, X heading mode.
`tools/tests/voyage.mjs` flies Skaldby to Skausyuld with mouse, touch and pad and checks time and fuel
against the slate's forecast (within 3%). `?debug` adds `__game.step(seconds)` to run the clock.
Review sheets in the browser: `?sheet=index`, `?sheet=world`, `?sheet=home&style=B`, etc.
Milestone 1 review pictures for the owner are in `docs/review/m1/`.

Browser tests save screenshots in `tools/tests/out/` (not committed). Open and check them.
`?debug` on the page puts the game on `window.__game`.

## Deploy

After pushing, give the owner this command with the pushed commit's full id:

```bash
curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/install-zepplins.sh | bash -s -- <commit>
```

If the owner has set up automatic updates (`deploy/auto-update.sh`, see `deploy/README.md`), the
server installs each push to the followed branch within about 5 minutes by itself; still give the
command (it is harmless to run twice). A session on a new branch must tell the owner to run
`zepplins-auto-update branch <branch>` once, or the server keeps following the old one.

The install command runs on the server as root, builds that commit, copies it to `/var/www/play-sites/zepplins/`
and adds a `/zepplins/` section (between `# zepplins begin` and `# zepplins end`) to the
play.latlas.lol nginx or Caddy site, once. To test it locally, see `deploy/README.md`.
