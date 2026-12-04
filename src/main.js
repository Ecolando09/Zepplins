// Zepplins: start-up. Milestone 4: the first voyage. The plotting table on the atlas globe, the
// airship flying the pencilled course through the prevailing winds, and mooring at the far end;
// with mouse and keys, touch, and a gamepad.
import './style.css';
import { createGlobe } from './render/globe.js';
import { createOverlay } from './render/overlay.js';
import { loadFonts } from './render/fonts.js';
import { createWorldData } from './render/worldData.js';
import { createPlot } from './sim/plot.js';
import { createGame, mastsFrom, windAt } from './sim/game.js';
import { MOOR_NM, TELEGRAPH } from './sim/data/ships.js';
import { distance } from './sim/geo.js';
import * as geo from './sim/geo.js';
import { createTools } from './input/tools.js';
import { attachPointer } from './input/pointer.js';
import { attachKeys } from './input/keys.js';
import { createGamepad, isPsg1Pad } from './input/gamepad.js';
import { createTable } from './ui/table.js';
import { createBridge } from './ui/bridge.js';

const params = new URLSearchParams(location.search);
const PLOT_KEY = 'zepplins.plot';
const GAME_KEY = 'zepplins.game';
const AUTOSAVE_S = 6 * 3600; // game time between autosaves under way

const load = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const store = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private browsing: not kept */ } };

async function start() {
  const canvas = document.getElementById('globe');
  const worldBase = new URL('world/', document.baseURI).href;
  const globe = createGlobe(canvas, {
    worldBase,
    styleKey: params.get('style') || undefined,
    noWorkers: params.has('noworkers'),
  });
  const overlay = createOverlay(document.getElementById('pencil'), globe);
  const plot = createPlot(load(PLOT_KEY));
  let overlayDirty = true;
  let saveTimer = null;
  plot.onChange(() => {
    overlayDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store(PLOT_KEY, plot), 150);
  });

  const gazetteer = await fetch(new URL('gazetteer.json', worldBase)).then((r) => r.json());
  const places = gazetteer.places;
  let terrain = null;
  createWorldData(worldBase).terrain().then((t) => { terrain = t; overlayDirty = true; }).catch(() => {});
  loadFonts(document.fonts, document.baseURI).then(() => { overlayDirty = true; });

  // ---------------------------------------------------------------- the game
  const game = createGame({ masts: mastsFrom(gazetteer), saved: load(GAME_KEY) });
  game.setCourse(plot.course);
  plot.onChange(() => game.setCourse(plot.course));
  let savedAt = game.t;
  const saveGame = () => { store(GAME_KEY, game); savedAt = game.t; };
  window.addEventListener('pagehide', () => { store(PLOT_KEY, plot); saveGame(); });

  let table = null;
  const tools = createTools({
    globe, plot, overlay, places,
    onChange: () => { overlayDirty = true; },
    onPin: (id) => table?.openNote(id),
  });
  table = createTable(document.getElementById('table'), { plot, tools, globe });
  table.onWinds(() => { overlayDirty = true; });

  // The view follows the ship under way until the player moves the globe themselves.
  let tracking = game.mode === 'flying';
  const findShip = () => {
    tracking = true;
    globe.centreOn(game.ship, game.mode === 'flying' && globe.view.dist > 1.8 ? 1.6 : undefined);
  };
  for (const name of ['drag']) {
    const f = globe[name];
    globe[name] = (...a) => { tracking = false; return f(...a); };
  }
  const bridge = createBridge(document.getElementById('table'), { game, plot, globe, table, onCentreShip: findShip });
  game.onEvent((e) => {
    overlayDirty = true;
    if (e.type === 'castOff') { saveGame(); findShip(); }
    if (e.type === 'moored') { plot.clearCourse(); saveGame(); }
    if (e.type === 'gaveUp') { saveGame(); globe.centreOn(game.ship); }
    if (e.type === 'railHome') { plot.clearCourse(); saveGame(); globe.centreOn(game.ship); }
  });
  if (game.mode === 'port' && !load(GAME_KEY)) globe.centreOn(game.ship, 1.9); // a first visit starts over the home port

  // one set of ship's orders for the keys and the pad
  const ship = {
    telegraph: (i) => game.setTelegraph(i),
    telegraphStep: (d) => game.setTelegraph(game.ship.telegraph + d),
    faster: () => game.faster(),
    slower: () => game.slower(),
    realtime: () => game.setCompression(1),
    action: () => bridge.action(),
    toggleHeadingMode: () => game.setHeadingMode(game.ship.headingMode === 'follow' ? 'hold' : 'follow'),
    turn: (d) => { if (game.ship.headingMode === 'hold') game.turnHold(d); },
    find: findShip,
    toggleWinds: () => table.setWinds(!table.winds),
    position: () => ({ lat: game.ship.lat, lon: game.ship.lon }),
  };

  let pointerAt = null; // last mouse position over the globe, for Delete
  canvas.addEventListener('pointermove', (e) => { pointerAt = [e.offsetX, e.offsetY]; });
  canvas.addEventListener('pointerleave', () => { pointerAt = null; });
  const setInput = (kind, gp) => {
    table.setInput(kind);
    if (gp && isPsg1Pad(gp)) document.body.classList.add('psg1');
    overlayDirty = true;
  };
  const keys = attachKeys({ globe, tools, plot, ship, onInput: setInput, pointerAt: () => pointerAt });
  attachPointer(canvas, { globe, tools, onInput: setInput, spaceHeld: keys.spaceHeld });
  const pad = createGamepad({
    globe, tools, plot, ship, onInput: setInput,
    ui: {
      active: () => table.noteOpen || bridge.logPageOpen,
      confirm: () => { if (bridge.logPageOpen) bridge.closeLogPage(); else document.activeElement?.blur(); },
    },
  });
  const toolClass = () => document.body.classList.toggle('tool-hand', tools.tool === 'hand');
  tools.onChange(toolClass);
  toolClass();
  window.addEventListener('resize', () => { globe.resize(); overlay.resize(); overlayDirty = true; });

  // ---------------------------------------------------------------- drawing
  const isSea = (lat, lon) => !terrain || terrain.height(lat, lon) <= 0;
  function world() {
    const flying = game.mode === 'flying';
    let mast = null;
    if (flying) {
      const m = game.nearestMast(game.ship);
      if (m && m.nm < 40) mast = { lat: m.mast.lat, lon: m.mast.lon, radius: MOOR_NM };
    }
    return {
      ship: game.ship,
      track: flying ? game.voyage.track : null,
      engraved: game.engraved,
      windAt: (lat, lon) => windAt(lat, lon, game.t),
      isSea,
      showWind: table.winds,
      mast,
    };
  }
  const drawOverlay = () => overlay.draw(plot, { ...tools.state(), crosshair: table.input === 'pad' }, world());

  /** Keep the view on the ship (and, in the Follow view, looking along its heading). */
  function follow(dt) {
    if (!tracking || game.mode !== 'flying') return;
    const v = globe.view;
    const sh = game.ship;
    if (distance(v, sh) > 0.01) globe.centreOn(sh);
    if (v.mode === 'follow') {
      const d = ((((sh.heading - v.heading) % 360) + 540) % 360) - 180;
      if (Math.abs(d) > 0.2) globe.turn(d * Math.min(1, dt * 2));
    }
  }

  const fps = params.has('fps') ? fpsMeter() : null;
  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.25, (now - lastFrame) / 1000); // a hidden tab does not jump ahead
    pad.poll(now);
    if (game.mode === 'flying' && !bridge.logPageOpen) {
      game.step(dt * game.compression);
      overlayDirty = true;
      if (game.t - savedAt > AUTOSAVE_S) saveGame();
    }
    follow(dt);
    if (globe.dirty) {
      globe.render();
      overlayDirty = true;
      document.body.classList.toggle('close', globe.view.mode === 'chart' && globe.nmAcross() < 2500);
    }
    if (overlayDirty) {
      overlayDirty = false;
      drawOverlay();
    }
    bridge.update();
    fps?.tick(now - lastFrame, globe);
    lastFrame = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (params.has('debug')) {
    window.__game = {
      globe, plot, tools, overlay, table, bridge, game, geo, ready: true, TELEGRAPH,
      redraw: () => { globe.dirty = true; overlayDirty = true; },
      /** Draw now (tests: headless browsers may not run animation frames on time). */
      drawNow: () => { follow(1); globe.render(); drawOverlay(); bridge.update(true); },
      /** Run the game clock on by some seconds of game time (plan section 10: tests step directly). */
      step: (seconds) => { game.step(seconds); follow(1); overlayDirty = true; bridge.update(true); },
    };
  }
}

/** ?fps: a small readout of frames a second and the tile cache, for checking on real devices. */
function fpsMeter() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);padding:4px 8px;font:14px monospace;color:#efe4c8;background:rgba(20,14,8,.75);border-radius:4px;pointer-events:none;z-index:9';
  document.body.append(el);
  let n = 0;
  let acc = 0;
  return {
    tick(dt, globe) {
      n++;
      acc += dt;
      if (acc < 500) return;
      const s = globe.stats();
      el.textContent = `${Math.round((n * 1000) / acc)} fps · ${s.textures} tiles (${Math.round(s.bytes / 1e6)} MB) · ${s.nmAcross} nm across`;
      n = 0;
      acc = 0;
    },
  };
}

if (params.has('sheet')) import('./sheet.js');
else start();
