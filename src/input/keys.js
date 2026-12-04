// Keys. Arrows turn the globe, Page Up / Page Down zoom, Tab switches Chart and Follow, comma and
// full stop turn the Follow view, Home shows the whole globe. Tools: Space hand, W pencil,
// R ruler (again: great circle or rhumb line), C compass, P protractor, M pin, E rubber.
// Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Escape drops what is half drawn, Delete removes
// what is under the pointer. The ship: 0 to 4 engine telegraph (Stop to Full), + and − time
// compression, Backspace real time, Enter cast off / moor / close the log page, F follow the
// course or hold a heading, A and D turn the held heading, G find the ship, V wind arrows.
const TOOL_KEYS = { ' ': 'hand', h: 'hand', w: 'pencil', r: 'ruler', c: 'compass', p: 'protractor', m: 'pin', e: 'rubber' };

export function attachKeys({ globe, tools, plot, ship = null, onInput = () => {}, pointerAt = () => null }) {
  const held = new Set();
  let space = false;
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); tools.cancel(); plot.undo(); onInput('mouse'); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); plot.redo(); onInput('mouse'); }
      return;
    }
    if (e.altKey) return;
    onInput('mouse');
    if (k === 'Tab') {
      e.preventDefault();
      globe.setMode(globe.view.mode === 'chart' ? 'follow' : 'chart');
      return;
    }
    if (k === 'Home') { globe.centreOn(globe.view, 4.6); return; }
    if (k === 'Escape') { tools.cancel(); return; }
    if (ship) {
      if (k >= '0' && k <= '4') { ship.telegraph(+k); return; }
      if (k === '+' || k === '=') { ship.faster(); return; }
      if (k === '-' || k === '_') { ship.slower(); return; }
      if (k === 'Backspace') { e.preventDefault(); ship.realtime(); return; }
      if (k === 'Enter') { e.preventDefault(); ship.action(); return; }
      if (k === 'f') { ship.toggleHeadingMode(); return; }
      if (k === 'a') { ship.turn(-5); return; }
      if (k === 'd') { ship.turn(5); return; }
      if (k === 'g') { ship.find(); return; }
      if (k === 'v') { ship.toggleWinds(); return; }
    }
    if (k === 'Delete') {
      const at = pointerAt();
      if (at) { e.preventDefault(); tools.secondary(at[0], at[1], 'mouse'); }
      return;
    }
    if (k === ' ') { e.preventDefault(); if (!e.repeat) { space = true; tools.setTool('hand'); } return; }
    if (TOOL_KEYS[k] && !e.repeat) {
      if (k === 'r' && tools.tool === 'ruler') tools.setRhumb(!tools.rhumb);
      else tools.setTool(TOOL_KEYS[k]);
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', ',', '.'].includes(k)) {
      e.preventDefault();
      held.add(k);
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    held.delete(k);
    if (k === ' ') space = false;
  });
  window.addEventListener('blur', () => { held.clear(); space = false; });
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (held.size) {
      const px = 420 * dt; // screen pixels a second
      if (held.has('ArrowLeft')) globe.drag(px, 0);
      if (held.has('ArrowRight')) globe.drag(-px, 0);
      if (held.has('ArrowUp')) globe.drag(0, px);
      if (held.has('ArrowDown')) globe.drag(0, -px);
      if (held.has('PageUp')) globe.zoom(Math.exp(-1.6 * dt));
      if (held.has('PageDown')) globe.zoom(Math.exp(1.6 * dt));
      if (held.has(',')) globe.turn(-60 * dt);
      if (held.has('.')) globe.turn(60 * dt);
      const at = pointerAt();
      if (at) tools.hover(at[0], at[1], 'mouse');
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return { spaceHeld: () => space };
}
