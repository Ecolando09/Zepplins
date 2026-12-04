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
npm run test:all       # all of the above in order
```

Browser tests save screenshots in `tools/tests/out/` (not committed). Open and check them.
`?debug` on the page puts the game on `window.__game`.

## Deploy

After pushing, give the owner this command with the pushed commit's full id:

```bash
curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/install-zepplins.sh | bash -s -- <commit>
```

It runs on the server as root, builds that commit, copies it to `/var/www/play-sites/zepplins/`
and adds a `/zepplins/` section (between `# zepplins begin` and `# zepplins end`) to the
play.latlas.lol nginx or Caddy site, once. To test it locally, see `deploy/README.md`.
