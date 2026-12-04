// Zepplins: start-up. Milestone 2: the tiled atlas globe, with mouse, touch and keys.
import './style.css';
import { createGlobe } from './render/globe.js';

const canvas = document.getElementById('globe');
const params = new URLSearchParams(location.search);

function start() {
  const globe = createGlobe(canvas, {
    worldBase: new URL('world/', document.baseURI).href,
    styleKey: params.get('style') || undefined,
    noWorkers: params.has('noworkers'),
  });
  attachPointer(canvas, globe);
  attachKeys(globe);
  window.addEventListener('resize', () => globe.resize());

  const fps = params.has('fps') ? fpsMeter() : null;
  let lastFrame = performance.now();
  function frame(now) {
    if (globe.dirty) {
      globe.render();
      document.body.classList.toggle('close', globe.view.mode === 'chart' && globe.nmAcross() < 2500);
    }
    fps?.tick(now - lastFrame, globe);
    lastFrame = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (params.has('debug')) window.__game = { globe, ready: true, redraw: () => (globe.dirty = true) };
}

/** Mouse and touch: drag to spin, wheel or pinch to zoom, double-click or double-tap to centre and zoom in. */
function attachPointer(el, globe) {
  const pointers = new Map();
  let gesture = null; // two fingers: their distance and angle last time
  const local = (e) => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey });
    el.classList.add('dragging');
    gesture = null;
  });
  el.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) {
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      // right button (or shift) drag turns the Follow view
      if ((p.button === 2 || p.shift) && globe.view.mode === 'follow') globe.turn(-dx * 0.3);
      else globe.drag(dx, dy);
    } else if (pointers.size === 2) {
      p.x = e.clientX;
      p.y = e.clientY;
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const r = el.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left;
      const my = (a.y + b.y) / 2 - r.top;
      if (gesture && d > 0) {
        globe.zoom(gesture.d / d, mx, my);
        if (globe.view.mode === 'follow') globe.turn(((gesture.ang - ang) * 180) / Math.PI);
        globe.drag(mx - gesture.mx, my - gesture.my);
      }
      gesture = { d, ang, mx, my };
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    gesture = null;
    if (!pointers.size) el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    globe.zoom(Math.exp(dy * 0.0015), x, y);
  }, { passive: false });
  el.addEventListener('dblclick', (e) => {
    const p = globe.pick(...local(e));
    if (p) globe.centreOn(p, 1 + (globe.view.dist - 1) * 0.5);
  });
}

/** Keys: arrows spin, Page Up / Page Down zoom, Tab switches Chart and Follow, Q / E turn, Home shows the whole globe. */
function attachKeys(globe) {
  const held = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      globe.setMode(globe.view.mode === 'chart' ? 'follow' : 'chart');
      return;
    }
    if (e.key === 'Home') { globe.centreOn(globe.view, 4.6); return; }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'q', 'e', 'Q', 'E'].includes(e.key)) {
      e.preventDefault();
      held.add(e.key.toLowerCase());
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (held.size) {
      const px = 420 * dt; // screen pixels a second
      if (held.has('arrowleft')) globe.drag(px, 0);
      if (held.has('arrowright')) globe.drag(-px, 0);
      if (held.has('arrowup')) globe.drag(0, px);
      if (held.has('arrowdown')) globe.drag(0, -px);
      if (held.has('pageup')) globe.zoom(Math.exp(-1.6 * dt));
      if (held.has('pagedown')) globe.zoom(Math.exp(1.6 * dt));
      if (held.has('q')) globe.turn(-60 * dt);
      if (held.has('e')) globe.turn(60 * dt);
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** ?fps: a small readout of frames a second and the tile cache, for checking on real devices. */
function fpsMeter() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;right:8px;bottom:8px;padding:4px 8px;font:14px monospace;color:#efe4c8;background:rgba(20,14,8,.75);border-radius:4px;pointer-events:none;z-index:9';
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
