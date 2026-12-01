# 01 · Zepplins: the build plan

Written 2026-12-01 for the session that builds the game (Opus 5.5). Nothing is built yet: this repository holds only this plan. Read all of it before writing code.

The owner's request, word for word:

> plotting a course like silent hunter 4 but with zepplin over a globe of a fictional world to the style of an 1900s atlas

The game is called **Zepplins** (the owner's spelling; keep it exactly, in the title, the page title and the address). It goes on **play.latlas.lol**, at `https://play.latlas.lol/zepplins/`.

## 0. Rules for the builder

- **The owner is not a programmer.** Explain results in plain language, say what was and wasn't tested, and end every report with the deploy command (section 10).
- **Branch.** Commit and push to the branch your session is assigned. Do not open a pull request unless asked.
- **No server access.** SSH from a cloud session is blocked; the owner runs server commands. A cloud session also cannot open `play.latlas.lol` unless the owner adds that host to the environment's network settings, so say plainly when the live site was not checked.
- **Original work only.** Silent Hunter 4 is the reference for how plotting *feels* (a chart, drawing tools, waypoints, time compression, officers' reports). Do not copy its screens, art, sounds, text or name. Period atlases are the reference for the *look*; do not copy any real map, publisher name or real place name.
- **Look at your own screenshots.** The atlas look is judged by eye. Every milestone that changes how something looks ends with screenshots you have opened and checked against the style checklist in section 6.
- **Build in the order of section 11.** Each milestone ends with something the owner can open and try.
- **First commit:** a `CLAUDE.md` holding these rules, the test commands and the deploy command, so later sessions start with them.

## 1. The game in short

You are the captain and navigator of a passenger and mail airship in a world that never existed, around its year 1908. The whole game happens on a desk globe drawn like a turn-of-the-century atlas: cream paper, pastel countries with darker borders, hachured mountains, engraved lettering, steamship lines dotted across pale seas. You take a contract in port, plot a course across the globe with a ruler, compass and pencil, cast off, and run the clock forward while wind, weather, mountains and your fuel decide whether the plan was good. The far side of the globe is half blank and marked *Unexplored*; flying there inks it in.

**What the player does, minute to minute:** reads the map and the weather, draws a route, sets speed and height, speeds up time, and reacts when something changes. There is no stick flying.

**Five things the game must get right, in order:**

1. **Plotting on a sphere feels good.** Rotating, zooming, dropping and dragging waypoints, and measuring are smooth and exact with mouse and with touch.
2. **The globe looks like a real 1900s atlas** at every zoom, with crisp ink. Not a texture that blurs when you zoom in.
3. **Wind matters.** An airship cruises at 40 to 65 knots and winds blow 15 to 40, so the route with the wind beats the short route. This is what makes plotting a game.
4. **Time compression.** A three-day ocean crossing takes about a minute when nothing happens, and the clock slows by itself when something does.
5. **The atlas grows.** Flown routes are inked onto the globe as airship lines, and surveyed coasts replace sketched ones.

**Not in this game (version 1):** combat, multiplayer, accounts, first-person views, hand flying, real-world geography.

## 2. How one voyage plays

1. **In port.** The harbour-master's ledger lists contracts: mail to a city 1,400 nautical miles away within four days; nine passengers who pay less if the flight is rough; a survey of an uncharted coast. Pick one.
2. **Load-out.** One weight budget shared by fuel, ballast water, and payload. More fuel means less cargo. The engineer shows still-air range for the fuel chosen.
3. **Plot.** Spin the globe. The printed wind arrows show the prevailing winds for the season; the morning's telegrams show actual wind at stations with a wireless set. Click to drop waypoints. The pencil line between them follows the great circle (the true shortest path, which curves on the globe's graticule). Use the ruler for distance, the compass to draw your range as a circle, the protractor for bearings. The navigator's slate shows distance, estimated time and estimated fuel for the plan, with and without the forecast wind.
4. **Cast off.** Set engines to Cruise on the telegraph, pick a flight level, raise time compression.
5. **Under way.** The airship follows the pencilled course, leaving a red ink track of where it really went. Telegrams arrive (gale warning, a low moving north-east at 20 knots). The clock drops to slow by itself for warnings, waypoints, sighting land and low fuel. Re-plot when the plan no longer works: go around the storm, drop to a lower level for a better wind, slow down to stretch fuel, or divert to another mooring mast.
6. **Arrive.** Within 5 miles, at Slow, below 1,000 feet and with surface wind inside the limit, the Moor button appears. The log page shows the plan against the flown track, time, fuel left and pay. The route is engraved on the globe as a dotted airship line with its distance.

## 3. The plotting table

These are the tools, each a brass or ivory object in a tray. Everything drawn is graphite pencil on the map; the flown track is red ink.

| Tool | What it does on the globe | Key |
| --- | --- | --- |
| Hand | Drag to spin the globe, wheel or pinch to zoom, double-click to centre | Space |
| Course pencil | Click to add a waypoint at the end; click a leg to insert one; drag to move; right-click or long-press to delete. Each leg is labelled with distance and first heading | W |
| Ruler | Click two points: great-circle distance in nautical miles, heading at the start and at the end, and time at the current speed. A second mode draws the rhumb line (constant compass heading) to show the difference | R |
| Compass | Click a centre and drag a radius: a true circle on the sphere, labelled in miles. A one-click option draws "range at current speed" around the ship | C |
| Protractor | Click three points for the angle, or one point and a drag for a bearing line from it | P |
| Pin | A marker with a short note | M |
| Rubber | Removes any pencil mark; Undo and Redo work on everything drawn | E, Ctrl+Z |

Around the globe:

- **Engine telegraph:** Stop, Slow, Half, Cruise, Full.
- **Heading dial:** Follow course (the default: the ship steers along the pencilled legs and crabs into the wind to stay on them) or Hold heading (steer one compass heading; the wind pushes you off the line).
- **Altimeter and flight level:** Low, Middle, High, plus the hand valve and ballast release.
- **Chronometer:** date, ship's time, and time compression from 1× to 4096× in doublings (keys `+` and `-`, `Backspace` for 1×).
- **Gauges:** fuel, lifting gas, ballast.
- **Officers' reports** (one click each): Navigator (time and distance to the next waypoint and to the end; range at this speed), Engineer (fuel burn, hours left, damage), Weather officer (wind at the ship now, last telegrams, forecast).
- **Log and telegrams:** a paper strip of dated messages. Clicking one centres the globe on what it is about.

Time compression drops to 8× for a waypoint reached, a new telegram, land sighted, a weather warning, or arrival within 30 miles; and to 1× for an alarm (fuel, gas, storm, terrain). The player can turn each of these off in settings.

## 4. The airship

A map-scale model: position (latitude, longitude), true heading, height, airspeed, fuel, gas, ballast, damage. Ground velocity is air velocity plus wind. All numbers live in one data file so they are easy to tune.

Starting figures (tune by play-testing):

| Class | When | Cruise / Full (knots) | Still-air range at Cruise | Ceiling | Payload |
| --- | --- | --- | --- | --- | --- |
| Packet | Start | 38 / 45 | 900 nm | 4,000 ft | 1 ton |
| Clipper | Mid game | 50 / 58 | 2,400 nm | 6,000 ft | 4 tons |
| Liner | Late | 62 / 70 | 5,500 nm | 8,000 ft | 12 tons |
| Expedition | Late | 55 / 62 | 7,500 nm | 10,000 ft | 6 tons |

- **Fuel** burns roughly with the cube of airspeed, so Slow goes much farther per ton than Full. Against a headwind there is a best speed; the engineer's report shows range at each telegraph setting for the wind now.
- **Height.** Three flight levels with different winds (section 5). Climbing costs ballast; descending costs gas; both are finite until the next port. Every ship has a ceiling that drops as gas is lost. Mountains higher than the ceiling have to be flown around or through a pass; the atlas prints spot heights and pass heights. Flying into ground that is higher than the ship ends the voyage.
- **Trouble:** engine failure (lower top speed), a leaking gas cell, ice at high latitude and height (weight goes up), lightning (valving gas inside a thunderstorm risks fire). Each has a clear warning and a clear thing to do.
- **Losing a voyage:** out of fuel, forced down, or wrecked. The crew is rescued, the contract and some reputation are lost, the repair bill is paid, and play continues from the last port. No permanent death unless the owner asks for a hard mode.

## 5. Wind and weather

- **Prevailing winds (printed on the atlas).** Belts by latitude that shift with the season: easterly trades either side of the equator, a calm belt between them, westerlies in the middle latitudes, easterlies near the poles. Around 10 to 20 knots in the trades and 15 to 35 in the westerlies. Engraved as small arrows on the seas, as period atlases did.
- **Moving weather.** A handful of lows and highs drift around the globe; wind circles them. Deep lows carry gales to 60 knots and thunderstorm cells. Everything comes from the world seed and the clock, so the same save always has the same weather and tests can repeat.
- **Flight levels.** Wind is stronger with height (about ×1.0, ×1.4, ×1.8) and turns slightly, so changing level is a real choice.
- **What the player knows.** Not the whole truth. Actual wind is shown only at stations with a telegraph or wireless (as wind arrows with feathers for strength, updated every six game hours) and at the ship itself. Storm warnings arrive as telegrams with a position, a direction and a speed, and the player can pin and track them. Forecasts get less accurate the further ahead they look.
- **Fog and sea ice** at some ports and coasts by season; they block mooring or force a diversion.

## 6. The world and the look

### The world (a fixed, authored-feeling world, generated once)

The world is made by a generator in `tools/worldgen/` with a fixed seed, then checked in. Every player sees the same atlas. A hand-edited overrides file can rename anything or move a city, and wins over the generator. Design targets for the generator:

- Earth-sized (so 1° of latitude is 60 nautical miles and real airship figures make sense).
- Five to seven continents. One **home continent**, densely settled and fully charted, where the game starts. One wide ocean, 4,000 to 5,000 nm across, for the big crossing. An island chain that makes stepping-stones. A great inland sea. A mountain spine higher than every ship's ceiling with two or three passes. A desert interior and a jungle interior marked *Unexplored*. Two polar ice caps with a printed limit of drift ice.
- 14 to 20 nations, three or four of them empires with colonies in their colour overseas.
- 250 to 400 named places; 6 to 8 mooring masts at the start, 40 to 60 by the end.
- Names from four or five invented naming languages, one per region, so neighbouring names sound related. Check every name against a list of well-known real places and a rude-word list, and reject matches.
- Railways, steamship routes with distances, telegraph cables, lighthouses, ocean currents: these make it read as an atlas and several double as navigation aids.

### The look (style checklist)

Reference: general-reference atlases and terrestrial globes of about 1895 to 1910. Check every screenshot against this list.

- **Paper:** warm cream with faint grain and light foxing; never pure white, never pure black ink (use a dark sepia-black).
- **Countries:** flat pastel washes (rose, straw yellow, sage green, buff, lilac, pale orange) with a darker band of the same colour hugging the inside of each border. Colonies share their empire's colour.
- **Sea:** pale blue-green tint, three or four fine lines following the coast and fading outward, soundings and currents in places.
- **Relief:** brown hachures (short strokes running downhill) forming ranges, with spot heights in feet.
- **Lettering:** countries in widely spaced capitals; capitals of countries in small capitals; towns in upright roman; all water names in italic; ocean names in large spaced italics curving across the sea; ranges in spaced italics along the range. Sizes step with importance.
- **Line work:** graticule every 10° (finer when zoomed in) with degrees numbered; tropics and polar circles dashed and named; railways as a line with cross ticks; steamship routes as fine dashes with a distance; cables as dots; international borders as dash-dot.
- **Furniture:** a title cartouche printed in an empty ocean, a compass rose, scale bars in nautical and statute miles, a reference (legend) box, a fictional publisher's line.
- **The globe as an object:** faint gore seams every 30° of longitude, slightly yellowed varnish with a soft highlight, a brass meridian ring and wooden stand when zoomed right out, a dim lamplit study behind it.
- **Unexplored regions:** coast drawn as a dotted, slightly wrong line; interior left blank with the word *Unexplored*; rivers trailing off as dashes.
- **The player's marks:** graphite pencil for plans, red ink for the flown track, blue pencil for weather notes.
- **Fonts** (all open licence, self-hosted from npm, none loaded from another site): Old Standard TT for most lettering, Playfair Display SC or IM Fell English SC for spaced capitals, IM Fell English for flavour text, Pinyon Script for the cartouche. Confirm each licence when adding it.
- **The airship:** a small silver model with fins and gondola floating above the globe with a soft shadow; an engraved icon when zoomed far out.
- **Interface:** brass, ivory, mahogany and paper, drawn with CSS and SVG. Controls must also be readable: do not rely on colour alone, keep text at 14 px or more, respect reduced-motion.

## 7. Career

- **Contracts:** mail (deadline, light), passengers (pay falls with rough weather and lateness), freight (heavy, so less fuel), survey (fly a marked coast or region to chart it), relief (medicine to an outpost), and records (first ocean crossing, a polar flight, around the world).
- **Money** buys fuel, gas, repairs, instruments (wireless set, drift sight, sextant, radio compass), ship upgrades and new ships. **Renown** opens longer contracts and mooring rights in other nations. The player can pay to build a mooring mast at a new city, which extends the network.
- **Chapters that teach one thing each:** (1) a coastal mail run: waypoints and the telegraph; (2) wind: the long way round is faster; (3) a mountain crossing: flight levels and passes; (4) the ocean: range, fuel and a storm; (5) an expedition into the blank part of the map; (6) around the world. After that, free play.
- **Navigation difficulty** (a setting; build the second one last):
  - *Assisted* (default): the ship's true position is always shown.
  - *Navigator:* the map shows where the navigator *thinks* the ship is, with a circle of doubt that grows. It shrinks when a charted landmark is sighted, when the sky allows a sun or star sight, or when the player crosses two wireless bearings with the protractor.
- **Saves:** in the browser (`localStorage`, keys starting `zepplins.`), versioned, autosaved on arrival and every few game hours, with export to and import from a file.

## 8. Screen, controls, sound

- **Layout:** the globe fills the screen. Tool tray top right, log and telegrams top left, telegraph, heading dial, altimeter and chronometer bottom left, gauges and officers bottom right. Panels fold away.
- **Views:** *Chart* (straight down, north up, the plotting view) and *Follow* (tilted behind the airship with the globe curving to a horizon). `Tab` switches.
- **Devices:** desktop with mouse and keyboard, and phones and tablets in landscape with touch (drag, pinch, tap, long-press; every tool usable without a keyboard; buttons at least 44 px). Gamepad later.
- **Screens:** title, port (ledger, load-out, outfitter), the plotting and flight screen, arrival log page, gazetteer (search a place and jump to it), settings, a short how-to.
- **Sound** (all made in code with Web Audio, no sound files): engine drone that follows the telegraph, wind, the telegraph bell, morse for telegrams, pencil scratch, a ticking chronometer that speeds up with time compression. One mute key (`M` is taken by Pin; use `N` or a button).

## 9. Technical design

### Stack

Plain JavaScript modules, **Vite** and **Three.js**, the same as the owner's other game (Lego Sky, repository `Ecolando09/Airplane-Game`), so both are built and served the same way. No UI framework. Small helpers where useful: `d3-geo`, `d3-geo-voronoi`, `d3-contour`, `simplex-noise` (world generator), `@fontsource/*` (fonts), `vitest` (logic tests). Playwright and Chromium are already installed in cloud sessions; do not install them again. Vite `base: './'` so the game works under `/zepplins/`. No server code in version 1.

### Layout

```
index.html
src/
  main.js              start-up and game flow
  sim/                 game logic only: no DOM, no Three.js, runs in Node for tests
    geo.js             sphere maths (the single home of the coordinate conventions)
    rng.js  clock.js   seeded random numbers; game time and compression
    world.js           questions about the world: height, land or sea, nation, nearest place
    wind.js            prevailing winds, moving weather, forecast
    airship.js         the flight model            autopilot.js   following the course
    nav.js             Navigator mode: estimated position and fixes
    contracts.js  economy.js  save.js
    data/ships.js      every tunable number
  render/
    globe.js           Three.js scene, camera, the tiled sphere
    tiles.js           tile cache and worker pool
    painter.js         draws one map tile with Canvas 2D (runs in a worker)
    style.js           every colour, width, font and size of the atlas look
    overlay.js         pencil course, tools, wind arrows, storms, the red track
    airshipModel.js
  ui/                  instruments, tool tray, panels (DOM and SVG)
  audio/
tools/
  worldgen/            Node scripts: seed and overrides in, public/world/ out
  tests/               Playwright scripts (.mjs)
public/world/          generated and checked in
deploy/                install-zepplins.sh and the web server snippets
docs/plans/
```

### Sphere maths (`sim/geo.js`)

Write down one convention (longitude east-positive −180 to 180, latitude −90 to 90, how that maps to Three.js x, y, z) and use it everywhere, including the generator. Needed functions: great-circle distance, first and last heading, destination from a start, heading and distance; a point part-way along a great circle; cross-track distance from a leg; rhumb-line heading and distance; where two bearing lines cross (for wireless fixes); points of a circle of a given radius; moving a position by a ground velocity for a time step. Unit-test all of them against hand-checked values (a quarter of the way round the world is 5,400 nm; the poles; crossing the 180° line).

### The simulation

- Separate from drawing. Fixed steps of game time (about 10 s up to 256×, 60 s above), several steps per frame at high compression. Seeded random numbers only, so a save replays the same.
- `?debug` puts the game on `window.__game` with a `step(seconds)` function. Tests step the simulation directly instead of waiting for frames, because headless machines draw slowly.

### World data (made by `tools/worldgen/`, checked in under `public/world/`)

1. **Shape.** Plates from a spherical Voronoi diagram decide where continents and mountain chains go; layered noise sampled on the sphere adds detail. Work on a height grid of about 4096 × 2048, then keep a smaller one (about 2048 × 1024, heights rounded to 50 ft) for the game's terrain checks. Keep land mostly between 70° north and south and put ice caps over the poles, which hides the worst distortion of a latitude-longitude grid.
2. **Lines.** Coastlines and lake shores by contouring at sea level, then smoothed. Rivers by letting water run downhill and keeping the big ones. Coast lines for the sea (contours of distance from land). Hachure strokes from the slope of the height grid.
3. **People.** Capitals, then nations grown outward over land with mountains and rivers as natural borders; colours assigned so neighbours differ; cities at river mouths, harbours and crossings; railways joining them; steamship routes and cables between ports.
4. **Names and labels.** Generated names, then label positions worked out here, not in the browser: every label is a path in latitude and longitude plus text, size class and the zoom levels it shows at. Lettering then follows parallels and features wherever it is on the globe.
5. **Charted or not.** Every feature carries a region id and a "known from the start" flag; unexplored regions get a second, deliberately wrong, sketch coastline.
6. **Tiles.** Cut everything into a cube-sphere pyramid: six faces, levels 0 to 5 (add 6 if the closest zoom needs it; the target is about 400 nm across the screen with sharp lines). Each tile holds its features already simplified for that level, in tile coordinates, so the browser does no map projection when painting. Use the equal-angle cube mapping so sizes vary little across a face, and scale line widths and letter sizes by the local stretch. Keep labels from straddling cube face edges.
7. **Packing.** Do not ship thousands of small files. Levels 0 to 2 go in one base pack loaded at start; deeper tiles are grouped into one pack per level-2 tile (96 packs) fetched when first needed. Start with compact JSON (integer coordinates) and let the web server compress it; move to a binary format only if the budget is missed. **Budget:** under 3 MB over the network before the globe is usable, under 25 MB for the whole world.
8. **Other files:** the gazetteer (places with position, size, nation, facilities), the height and nation grids, wind belt settings, the manifest with the seed and a version.
9. **Review sheets.** A debug page (`?sheet=...`) paints a flat whole-world sheet and close-ups with the real painter; a script screenshots them into a folder. The builder checks them, and the owner picks the look from them (milestone 1).

### Drawing the globe

- **A real 3D sphere in Three.js** made of cube-face patches in a quadtree. Each visible patch has a texture painted from its vector tile by `painter.js` using Canvas 2D in a worker (`OffscreenCanvas`), at 512 px (256 on weak phones). Spinning the globe then costs nothing because the tiles are already pictures; zooming in asks for deeper tiles and the ink stays sharp.
- A base sphere always carries the level 0 to 1 picture, so there is never a hole while a tile is being painted, and it hides hairline gaps between patches of different levels.
- **Things that change are never baked into tiles:** the pencil course, tools, waypoints, wind arrows, storms, the red track, pins. Draw these on a 2D canvas laid over the WebGL canvas, projecting sphere points through the camera each frame and hiding points behind the horizon. This keeps pencil lines and their numbers sharp at any zoom.
- **Exploration** repaints only the tiles of the region that was just charted, with a short ink-in animation.
- Known traps: fonts must be loaded inside the worker before any tile is painted (`FontFace` in the worker's own scope), with a main-thread fallback where worker canvases are missing; textures made from `ImageBitmap` ignore Three.js's flip setting, so flip when creating the bitmap; set the texture colour space; turn on mipmaps and anisotropy for the tilted view; keep the tile cache bounded (least recently used) and dispose textures; adjust the camera's near and far planes as it zooms.
- **Targets:** 60 frames a second on a laptop and 30 on a mid-range phone while spinning; a tile painted in under 30 ms; under 250 MB of graphics memory; first usable globe within 4 seconds on broadband.

### Tests

- `vitest` for everything in `src/sim/` (sphere maths, wind, fuel, autopilot, contracts, saves).
- Playwright scripts in `tools/tests/`: the game loads with no console errors; a tool test (drop three waypoints, read the distances); a voyage test (plot, depart, step the simulation, arrive, get paid); a save and reload test; a touch test; a frame-rate and memory test; screenshot sheets for the look. Launch Chromium with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
- One command runs them all; put it in `CLAUDE.md`.

## 10. Hosting on play.latlas.lol

What is true today (read from `Ecolando09/Airplane-Game`, branch `claude/lego-airplane-game-ttd82x`, on 2026-12-01; the live server itself could not be reached from the planning session, so check with the owner before relying on it):

- `play.latlas.lol` is installed and updated by that repository's `deploy/install-play.sh`, which the owner runs on the server as root. It serves `/var/www/play`: a homepage for Lego Sky at `/` and the game at `/legoplane/`.
- **Every Lego Sky deploy runs `rsync -a --delete` into `/var/www/play`, which deletes anything else in that folder.** Zepplins must not be put inside it.
- The script uses nginx when nginx holds ports 80 and 443 (it writes the site file once, at `/etc/nginx/sites-available/play.latlas.lol` or `/etc/nginx/conf.d/play.latlas.lol.conf`, and certbot then edits it for HTTPS), otherwise Caddy (a `play.latlas.lol { ... }` block in `/etc/caddy/Caddyfile`). The owner's main site, `latlas.lol`, uses nginx with certbot, so nginx is the likely case. DNS is at Porkbun, where `play` should already point at the server.
- The owner's habit: after each push, the builder gives one `curl ... | sudo bash` line and the owner runs it.

What to build: `deploy/install-zepplins.sh`, run the same way, which

1. Stops with a clear message if not root, or if no `play.latlas.lol` site is found on the machine (it tells the owner to install Lego Sky's site first).
2. Installs git, rsync and Node.js 18 or newer only if missing (same approach as `install-play.sh`).
3. Gets this repository at the exact commit given as its argument into `/opt/latlas-play/Zepplins` (`git fetch --depth 1 origin <commit>`), then `npm ci` and `npm run build`. The world data is checked in, so the server never runs the generator.
4. Copies `dist/` to **`/var/www/play-sites/zepplins/`** (its own folder, safe from Lego Sky's deploys).
5. Adds Zepplins to the existing site **once**, marked with a comment so a second run changes nothing, after backing the file up, and restores the backup if the web server's own check fails:
   - nginx, inside every `server` block of the play site that has `location /ws`, placed just before it:
     ```
     # zepplins (added by Zepplins/deploy/install-zepplins.sh)
     location = /zepplins { return 301 /zepplins/; }
     location ^~ /zepplins/ {
         root /var/www/play-sites;
         try_files $uri $uri/ =404;
     }
     ```
     Then `nginx -t` and reload. (`root` with the folder named `zepplins` avoids nginx's `alias` plus `try_files` problem.)
   - Caddy, inside the `play.latlas.lol` block before its catch-all `handle`:
     ```
     # zepplins (added by Zepplins/deploy/install-zepplins.sh)
     redir /zepplins /zepplins/
     handle_path /zepplins/* {
         root * /var/www/play-sites/zepplins
         file_server
     }
     ```
     Then `caddy validate` and reload.
6. Long cache for the hashed files under `assets/` and the world packs (name the packs with the world version), no cache for `index.html`.
7. Checks `https://play.latlas.lol/zepplins/` answers 200 and that Lego Sky's `/legoplane/` still answers 200, and prints both results in plain words.

The deploy command to give the owner after every push (the repository is public, so the address works):

```bash
curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/install-zepplins.sh | sudo bash -s -- <commit>
```

Test the script before handing it over: in the cloud session install nginx, put a copy of Lego Sky's `deploy/nginx.conf` in place (and a second copy edited the way certbot leaves it, with a 443 block and a redirect block), run the script twice, and confirm the block is added once, `nginx -t` passes and `curl localhost/zepplins/` returns the page. Do the same for the Caddy case.

**The link from the homepage** lives in the other repository (`Airplane-Game`, `homepage/index.html`), which today is a page about Lego Sky only. Adding a Zepplins card there is a separate small job that needs the owner's go-ahead and a session with that repository. Until then the game is reached by its address. Also set the page title, description, icon and share image for `/zepplins/` here.

## 11. Milestones

Each ends with: tests passing, screenshots checked, a push, and the deploy command. Do not start a milestone before the one above it is accepted.

| # | Milestone | Done when |
| --- | --- | --- |
| 0 | **Skeleton and hosting.** Vite and Three.js project, `CLAUDE.md`, a plain placeholder globe titled Zepplins, the install script tested locally | The owner runs the command and sees the placeholder at `play.latlas.lol/zepplins/`, and Lego Sky still works. Hosting risk is gone before any real work |
| 1 | **The world and the look.** Generator, data files, the painter, review sheets | Whole-world sheet and six close-ups (home coast, mountains, islands, an ocean with routes, a polar cap, an unexplored coast) pass the checklist in section 6. Show the owner two or three colour and lettering variants of one close-up and let them pick. Data within budget |
| 2 | **The globe.** Tiled 3D sphere, camera, both views, mouse and touch | Spin and zoom from whole globe to 400 nm across with sharp ink and no holes; frame-rate, memory and load targets met in the test |
| 3 | **Plotting.** All tools in section 3, undo, the navigator's slate (distance and still-air time), touch | The tool test passes; distances match `geo.js` to the mile; a course survives a reload |
| 4 | **First voyage.** Airship, autopilot, telegraph, chronometer and time compression, fuel, prevailing winds only, mooring, the red track, the arrival log page | The voyage test passes: plot, depart, arrive, with wind changing time and fuel as the slate predicted. **This is the first version worth showing as a game** |
| 5 | **Weather and height.** Moving lows and highs, storms, telegrams and station reports, forecast, flight levels, ceiling, mountains, trouble and losing a voyage | A storm placed on the route forces a re-plot in a test; a ship below a range's height crashes into it and one through the pass does not |
| 6 | **Career.** Port screens, contracts, load-out, money and renown, upgrades and ships, building masts, survey and ink-in, airship lines engraved, chapters 1 to 6, saves with export and import, gazetteer | A new player can go from the title screen through chapter 1 with no outside help (test it with the how-to closed); a save from this milestone loads after later ones |
| 7 | **Navigator mode.** Estimated position, the circle of doubt, landmark, sun and star and wireless fixes | A test voyage in this mode arrives using two wireless fixes plotted with the protractor |
| 8 | **Finish.** Sound, the desk and stand, cartouche title screen, settings, reduced motion, phone tuning, share image and icon | Full test run passes on desktop and phone sizes; the owner has played a full ocean crossing on the live site |

## 12. Risks and what to do about them

- **The tiled globe turns out too slow or too fiddly.** Decide at the end of milestone 2. Fallback: draw the globe as a flat picture of a sphere (orthographic projection with `d3-geo` on a 2D canvas), using the same data and the same style file. It loses the tilted Follow view and the 3D airship but keeps everything else. Keep `painter.js` and `style.js` free of Three.js so this stays possible.
- **The generated world looks like noise, not like geography.** The review sheets in milestone 1 exist for this. Change the generator and the overrides file until the sheets convince; do not move on with an ugly world.
- **The look drifts toward a modern web map.** Re-check the section 6 checklist at every milestone; the common failures are pure black lines, sans-serif lettering, saturated colours and missing sea lines.
- **Wind makes the game frustrating instead of interesting.** Tune in milestone 4 so the starting ship can always complete chapter 1 routes at Cruise, and the slate's forecast is within about 10% of what happens in settled weather.
- **Phones.** Test at 844 × 390 from milestone 2 on, not at the end.
- **The deploy breaks Lego Sky.** The script backs up the site file, checks the web server's configuration before reloading, and tests both addresses afterwards.

## 13. Questions for the owner (the plan assumes the first answer)

1. **Peaceful or armed?** Assumed: peaceful trade, mail and exploration. Silent Hunter is a war game; say so if you want pirates, blockades or a war later.
2. **One world for everyone, or a new random world each game?** Assumed: one fixed world, so the atlas has places you get to know and can rename.
3. **Address.** Assumed: `play.latlas.lol/zepplins/`, reached by its address until you approve a card on the Lego Sky homepage (a change in the other repository).
4. **Which web server runs play.latlas.lol, nginx or Caddy?** The script handles both; knowing saves a round trip. On the server, `ss -tlnp | grep -E ':(80|443) '` shows it.
5. **Devices.** Assumed: computer first, phones and tablets in landscape; no PSG1 or app version yet.
6. **Units.** Assumed: nautical miles, knots and feet, as an English-language atlas of the time would print.
7. **How hard?** Assumed: Assisted navigation by default, no permanent loss of the ship.
8. **Names.** Assumed: the generator names the world, its nations and cities. You can rename anything; tell the builder or edit the overrides file.

## 14. Prompt to start the build session

Copy this into a new session on this repository:

> Read `docs/plans/01-zepplins-plan.md` from start to finish. Ask me the questions in section 13 first, and use the stated assumption for any I don't answer. Then build milestone 0: the project skeleton, `CLAUDE.md`, a placeholder globe, and `deploy/install-zepplins.sh` tested locally against copies of Lego Sky's nginx and Caddy files. Push it and give me the deploy command. After I confirm the page is live, carry on with milestone 1 and show me the review sheets before going further.
