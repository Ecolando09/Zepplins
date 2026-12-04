// Mouse and touch on the globe. One finger or the left button uses the chosen tool (with the
// Hand, or a press that moves off empty map, it turns the globe); two fingers turn, zoom and
// rotate; the wheel zooms at the pointer. Right-click or a long press deletes what is there;
// a right or middle drag turns the globe (with Shift, in the Follow view, turns the heading).
const LONG_PRESS_MS = 550;

export function attachPointer(el, { globe, tools, onInput = () => {}, spaceHeld = () => false }) {
  const pointers = new Map();
  let gesture = null; // two fingers: their distance and angle last time
  let mode = null; // what the single pointer is doing: 'tool' | 'pan' | 'right'
  let longTimer = null;
  const local = (e) => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const src = (e) => (e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse');
  const clearLong = () => { clearTimeout(longTimer); longTimer = null; };

  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture?.(e.pointerId);
    const [x, y] = local(e);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: x, sy: y, button: e.button, shift: e.shiftKey, moved: false });
    el.classList.add('dragging');
    onInput(src(e));
    gesture = null;
    if (pointers.size === 1) {
      if (e.button === 2 || e.button === 1) mode = 'right';
      else if (spaceHeld()) mode = 'pan';
      else {
        mode = 'tool';
        tools.press(x, y, src(e));
        if (src(e) === 'touch') {
          longTimer = setTimeout(() => {
            const p = pointers.get(e.pointerId);
            if (p && !p.moved && pointers.size === 1) { tools.secondary(p.sx, p.sy, 'touch'); mode = null; navigator.vibrate?.(20); }
          }, LONG_PRESS_MS);
        }
      }
    } else if (pointers.size === 2) {
      // a second finger: whatever the first one started is dropped
      clearLong();
      if (mode === 'tool') tools.cancel();
      mode = null;
    }
  });

  el.addEventListener('pointermove', (e) => {
    const [x, y] = local(e);
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') { onInput('mouse'); tools.hover(x, y, 'mouse'); }
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.hypot(x - p.sx, y - p.sy) > (src(e) === 'touch' ? 10 : 5)) { p.moved = true; clearLong(); }
    if (pointers.size === 1) {
      if (mode === 'tool') tools.move(x, y, src(e));
      else if (mode === 'pan') globe.drag(dx, dy);
      else if (mode === 'right' && p.moved) {
        if (p.shift && globe.view.mode === 'follow') globe.turn(-dx * 0.3);
        else globe.drag(dx, dy);
      }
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
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const [x, y] = local(e);
    pointers.delete(e.pointerId);
    clearLong();
    if (pointers.size === 0) {
      if (mode === 'tool') {
        if (e.type === 'pointercancel') tools.cancel();
        else tools.release(x, y, src(e));
      } else if (mode === 'right' && !p.moved && e.type !== 'pointercancel') tools.secondary(x, y, 'mouse');
      mode = null;
      el.classList.remove('dragging');
      if (src(e) === 'touch') tools.hover(null);
    }
    gesture = null;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', (e) => { if (!pointers.size && e.pointerType === 'mouse') tools.hover(null); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    globe.zoom(Math.exp(dy * 0.0015), x, y);
    tools.hover(x, y, 'mouse');
  }, { passive: false });
  el.addEventListener('dblclick', (e) => {
    // with the Hand, a double-click centres and looks closer (other tools use clicks themselves)
    if (tools.tool !== 'hand') return;
    const p = globe.pick(...local(e));
    if (p) globe.centreOn(p, 1 + (globe.view.dist - 1) * 0.5);
  });
}
