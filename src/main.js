// Zepplins, milestone 0: a placeholder globe that can be turned and zoomed.
import './style.css';
import { createGlobe } from './render/globe.js';

const canvas = document.getElementById('globe');
// ?sheet=... shows a review sheet of the atlas instead of the game (see sheet.js).
const reviewSheet = new URLSearchParams(location.search).has('sheet');

async function start() {
  // The texture is lettered with the atlas font, so wait for it before painting.
  try {
    await Promise.all([
      document.fonts.load("22px 'Old Standard TT'"),
      document.fonts.load("italic 22px 'Old Standard TT'"),
    ]);
  } catch {
    /* fall back to Georgia */
  }
  const globe = createGlobe(canvas);
  attachInput(canvas, globe);

  let dirty = true;
  const markDirty = () => (dirty = true);
  canvas.addEventListener('pointermove', markDirty);
  canvas.addEventListener('wheel', markDirty, { passive: true });
  canvas.addEventListener('dblclick', markDirty);
  window.addEventListener('resize', () => {
    globe.resize();
    dirty = true;
  });
  function frame() {
    if (dirty) {
      globe.render();
      dirty = false;
    }
    requestAnimationFrame(frame);
  }
  frame();

  if (new URLSearchParams(location.search).has('debug')) {
    window.__game = { globe, ready: true, redraw: markDirty };
  }
}

/** Mouse and touch: drag to spin, wheel or pinch to zoom, double-click to zoom in. */
function attachInput(el, globe) {
  const pointers = new Map();
  let pinch = 0;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.classList.add('dragging');
  });
  el.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) {
      globe.drag(e.clientX - p.x, e.clientY - p.y);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX;
      p.y = e.clientY;
      const after = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch && before > 0) globe.zoom(before / after);
      pinch = after;
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    pinch = 0;
    if (!pointers.size) el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    globe.zoom(Math.exp(e.deltaY * 0.0015));
  }, { passive: false });
  el.addEventListener('dblclick', () => globe.zoom(0.6));
}

if (reviewSheet) import('./sheet.js');
else start();
