// The gamepad (plan section 12): a fixed crosshair in the middle of the screen is the pencil
// point and the globe moves under it.
//   Left stick: turn the globe (slower when close)   Right stick up / down: zoom
//   D-pad ◀ ▶: previous / next tool                   A: use the tool at the crosshair
//   B: cancel; held, rub out what is under the crosshair
//   Y: Chart or Follow view                            SELECT: jump to the next waypoint
// The browser numbers buttons by position (0 bottom, 1 right, 2 left, 3 top). An Xbox-style pad
// has A at the bottom; the PSG1 (Nintendo style) has A on the right and B at the bottom.
const DEAD = 0.18;
const HOLD_MS = 600;

export const isPsg1Pad = (gp) => /psg1/i.test(gp?.id || '');

/** Which browser button is which printed button, for this pad. */
export function padButtons(gp) {
  return isPsg1Pad(gp)
    ? { A: 1, B: 0, X: 3, Y: 2, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 }
    : { A: 0, B: 1, X: 2, Y: 3, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
}

export function createGamepad({ globe, tools, plot, onInput = () => {}, uiActive = () => false }) {
  let prev = []; // buttons pressed last frame
  let bDown = 0; // when B went down
  let bUsed = false;
  let selectIndex = -1;
  let pad = null;
  let last = performance.now();
  const centre = () => [globe.width / 2, globe.height / 2];

  function poll(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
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
    const any = down.some(Boolean) || lx || ly || ry;
    if (any) onInput('pad', gp);
    if (uiActive()) { prev = down; return; } // a menu or the note box has the pad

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
    if (pressed(B.SELECT) && plot.course.length) {
      selectIndex = (selectIndex + 1) % plot.course.length;
      globe.centreOn(plot.course[selectIndex]);
      movedGlobe = true;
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
