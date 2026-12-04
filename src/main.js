// Zepplins: start-up. Milestone 3: the plotting table on the atlas globe, with mouse and keys,
// touch, and a gamepad.
import './style.css';
import { createGlobe } from './render/globe.js';
import { createOverlay } from './render/overlay.js';
import { loadFonts } from './render/fonts.js';
import { createPlot } from './sim/plot.js';
import * as geo from './sim/geo.js';
import { createTools } from './input/tools.js';
import { attachPointer } from './input/pointer.js';
import { attachKeys } from './input/keys.js';
import { createGamepad, isPsg1Pad } from './input/gamepad.js';
import { createTable } from './ui/table.js';

const params = new URLSearchParams(location.search);
const SAVE_KEY = 'zepplins.plot';

function loadPlot() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { return null; }
}

function start() {
  const canvas = document.getElementById('globe');
  const worldBase = new URL('world/', document.baseURI).href;
  const globe = createGlobe(canvas, {
    worldBase,
    styleKey: params.get('style') || undefined,
    noWorkers: params.has('noworkers'),
  });
  const overlay = createOverlay(document.getElementById('pencil'), globe);
  const plot = createPlot(loadPlot());
  let overlayDirty = true;
  let saveTimer = null;
  const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(plot)); } catch { /* private browsing: the course just isn't kept */ } };
  plot.onChange(() => {
    overlayDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 150);
  });
  window.addEventListener('pagehide', save); // and straight away when the page is being left

  const places = [];
  fetch(new URL('gazetteer.json', worldBase)).then((r) => r.json()).then((g) => places.push(...g.places)).catch(() => {});
  loadFonts(document.fonts, document.baseURI).then(() => { overlayDirty = true; });

  let table = null;
  const tools = createTools({
    globe, plot, overlay, places,
    onChange: () => { overlayDirty = true; },
    onPin: (id) => table?.openNote(id),
  });
  table = createTable(document.getElementById('table'), { plot, tools, globe });

  let pointerAt = null; // last mouse position over the globe, for Delete
  canvas.addEventListener('pointermove', (e) => { pointerAt = [e.offsetX, e.offsetY]; });
  canvas.addEventListener('pointerleave', () => { pointerAt = null; });
  const setInput = (kind, gp) => {
    table.setInput(kind);
    if (gp && isPsg1Pad(gp)) document.body.classList.add('psg1');
    overlayDirty = true;
  };
  const keys = attachKeys({ globe, tools, plot, onInput: setInput, pointerAt: () => pointerAt });
  attachPointer(canvas, { globe, tools, onInput: setInput, spaceHeld: keys.spaceHeld });
  const pad = createGamepad({ globe, tools, plot, onInput: setInput, uiActive: () => table.noteOpen });
  const toolClass = () => document.body.classList.toggle('tool-hand', tools.tool === 'hand');
  tools.onChange(toolClass);
  toolClass();
  window.addEventListener('resize', () => { globe.resize(); overlay.resize(); overlayDirty = true; });

  const drawOverlay = () => overlay.draw(plot, { ...tools.state(), crosshair: table.input === 'pad' });
  const fps = params.has('fps') ? fpsMeter() : null;
  let lastFrame = performance.now();
  function frame(now) {
    pad.poll(now);
    if (globe.dirty) {
      globe.render();
      overlayDirty = true;
      document.body.classList.toggle('close', globe.view.mode === 'chart' && globe.nmAcross() < 2500);
    }
    if (overlayDirty) {
      overlayDirty = false;
      drawOverlay();
    }
    fps?.tick(now - lastFrame, globe);
    lastFrame = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (params.has('debug')) {
    window.__game = {
      globe, plot, tools, overlay, table, geo, ready: true,
      redraw: () => { globe.dirty = true; overlayDirty = true; },
      /** Draw now (tests: headless browsers may not run animation frames on time). */
      drawNow: () => { globe.render(); drawOverlay(); },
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
