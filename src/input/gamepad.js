// The gamepad (plan section 12): a fixed crosshair in the middle of the screen is the pencil
// point and the globe moves under it.
//   Left stick: turn the globe (slower when close)   Right stick up / down: zoom
//   D-pad ◀ ▶: previous / next tool                   A: use the tool at the crosshair
//   B: cancel; held, rub out what is under the crosshair
//   Y: Chart or Follow view                            SELECT: the ship, then each waypoint
//   D-pad ▲ ▼: engine telegraph up / down              L / R: time compression down / up
//   START: the helm (pauses the clock; Cast off / Moor is highlighted, so START then A casts off)
//   X: the officers' slate                             Right stick left / right: turn the held heading
// With the helm or the slate open, the D-pad (or a flick of the left stick) moves a highlight
// between its buttons, A presses, B (or START, or X for the slate) closes it.
// The browser numbers buttons by position (0 bottom, 1 right, 2 left, 3 top). An Xbox-style pad
// has A at the bottom; the PSG1 (Nintendo style) has A on the right and B at the bottom.
const DEAD = 0.18;
const HOLD_MS = 600;

import { isPsg1Pad } from '../ui/psg1.js';

export { isPsg1Pad };

/** Which browser button is which printed button, for this pad. */
export function padButtons(gp) {
  return isPsg1Pad(gp)
    ? { A: 1, B: 0, X: 3, Y: 2, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 }
    : { A: 0, B: 1, X: 2, Y: 3, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
}

/**
 * ui.active() / ui.confirm(): a page that any of A, B or START closes (the log page, the pin note).
 * menu: { open() → 'helm' | 'slate' | null, show(name), close(), nav: PadNav } — the panels the
 * pad walks.
 */
export function createGamepad({ globe, tools, plot, ship = null, onInput = () => {}, ui = { active: () => false, confirm: () => {} }, menu = null }) {
  let prev = []; // buttons pressed last frame
  let bDown = 0; // when B went down
  let bUsed = false;
  let selectIndex = -1;
  let stick = [0, 0]; // the left stick last frame, for flicks through a menu
  let pad = null;
  let last = performance.now();
  const centre = () => [globe.width / 2, globe.height / 2];

  function poll(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    // the PSG1 app passes its built-in buttons to the page instead (window.zepplinsPad)
    const appPad = window.zepplinsPad;
    if (appPad && (appPad.app || now - appPad.t < 5000)) pads.unshift(appPad);
    const gp = pads.find((p) => p.connected !== false && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > DEAD))) || pads.find((p) => p.connected !== false);
    if (!gp) { prev = []; return; }
    pad = gp;
    const B = padButtons(gp);
    const down = gp.buttons.map((b) => b.pressed || b.value > 0.5);
    const pressed = (i) => down[i] && !prev[i];
    const releasedB = (i) => !down[i] && prev[i];
    const ax = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); };
    const lx = ax(0);
    const ly = ax(1);
    const ry = ax(3);
    const rx = ax(2);
    const any = down.some(Boolean) || lx || ly || ry || rx;
    if (any) onInput('pad', gp);
    if (ui.active()) {
      // the log page or the note box has the pad: A, B or START closes it
      if (pressed(B.A) || pressed(B.B) || pressed(B.START)) ui.confirm();
      prev = down;
      return;
    }
    if (menu?.open()) {
      const open = menu.open();
      menu.nav.sync();
      const flick = (v, was) => (Math.abs(v) > 0.6 && Math.abs(was) <= 0.6 ? Math.sign(v) : 0);
      const fx = flick(lx, stick[0]);
      const fy = flick(ly, stick[1]);
      stick = [lx, ly];
      if (pressed(B.LEFT) || fx < 0) menu.nav.move(-1, 0);
      if (pressed(B.RIGHT) || fx > 0) menu.nav.move(1, 0);
      if (pressed(B.UP) || fy < 0) menu.nav.move(0, -1);
      if (pressed(B.DOWN) || fy > 0) menu.nav.move(0, 1);
      if (pressed(B.A)) {
        const big = menu.nav.current?.classList.contains('go');
        menu.nav.press();
        if (big) menu.close(); // cast off or moored: back to the globe
      }
      if (pressed(B.B) || (pressed(B.START) && open === 'helm') || (pressed(B.X) && open === 'slate')) menu.close();
      else if (pressed(B.START)) menu.show('helm');
      else if (pressed(B.X)) menu.show('slate');
      if (pressed(B.L) && ship) ship.slower();
      if (pressed(B.R) && ship) ship.faster();
      prev = down;
      return;
    }
    stick = [lx, ly];

    const [cx, cy] = centre();
    let movedGlobe = false;
    if (lx || ly) {
      // the crosshair moves over the map: the map moves the other way
      const speed = 520 * dt;
      globe.drag(-lx * Math.abs(lx) * speed, -ly * Math.abs(ly) * speed);
      movedGlobe = true;
    }
    if (ry) { globe.zoom(Math.exp(ry * 1.8 * dt)); movedGlobe = true; }
    if (pressed(B.LEFT)) tools.nextTool(-1);
    if (pressed(B.RIGHT)) tools.nextTool(1);
    if (pressed(B.Y)) globe.setMode(globe.view.mode === 'chart' ? 'follow' : 'chart');
    if (pressed(B.SELECT)) {
      // the ship first, then each waypoint in turn
      const stops = [...(ship ? [ship.position()] : []), ...plot.course];
      if (stops.length) {
        selectIndex = (selectIndex + 1) % stops.length;
        if (ship && selectIndex === 0) ship.find();
        else globe.centreOn(stops[selectIndex]);
        movedGlobe = true;
      }
    }
    if (ship) {
      if (pressed(B.UP)) ship.telegraphStep(1);
      if (pressed(B.DOWN)) ship.telegraphStep(-1);
      if (pressed(B.L)) ship.slower();
      if (pressed(B.R)) ship.faster();
      if (menu) {
        if (pressed(B.START)) menu.show('helm');
        if (pressed(B.X)) menu.show('slate');
      } else {
        if (pressed(B.START)) ship.action();
        if (pressed(B.X)) ship.toggleHeadingMode();
      }
      if (rx) ship.turn(rx * 40 * dt);
    }
    if (pressed(B.A)) tools.press(cx, cy, 'pad');
    else if (down[B.A] && movedGlobe) tools.move(cx, cy, 'pad');
    else if (releasedB(B.A)) tools.release(cx, cy, 'pad');
    else if (movedGlobe) tools.hover(cx, cy, 'pad');
    if (pressed(B.B)) { bDown = now; bUsed = false; }
    if (down[B.B] && !bUsed && now - bDown > HOLD_MS) { bUsed = true; tools.secondary(cx, cy, 'pad'); }
    if (releasedB(B.B) && !bUsed) tools.cancel();
    prev = down;
  }

  return {
    poll,
    get pad() { return pad; },
  };
}
