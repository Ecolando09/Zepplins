// Milestone 3 browser test: the plotting tools (plan section 3) with the mouse and keys, with
// touch, and with a gamepad (a pretend PSG1 pad), at desktop, phone and PSG1 sizes.
// Checks: waypoints land where they are put; leg distances and the slate match geo.js to the
// mile; moving, inserting and deleting waypoints; undo and redo; ruler (both kinds), compass,
// protractor, bearing line, pin with a note, rubber; the course survives a reload; no errors.
// Usage: node tools/tests/tools.mjs [url]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { serveDist } from './serve.mjs';

const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const server = process.argv[2] ? null : await serveDist();
const base = process.argv[2] || `${server.url}/zepplins/`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); return ok; };
const pause = (page, ms = 60) => page.waitForTimeout(ms);

async function open(context, name) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}?debug`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  page.errors = errors;
  page.label = name;
  return page;
}

/** The game's own numbers, read in the page. */
const read = (page) => page.evaluate(() => {
  const { plot, geo } = window.__game;
  const course = plot.course.map((p) => ({ ...p }));
  const legs = [];
  for (let i = 1; i < course.length; i++) legs.push(geo.distance(course[i - 1], course[i]));
  return {
    course, legs, marks: JSON.parse(JSON.stringify(plot.marks)),
    slateLegs: [...document.querySelectorAll('.slate [data-leg]')].map((td) => td.textContent),
    slateTotal: document.querySelector('.slate .slate-body [data-v="total"]')?.textContent || document.querySelector('.slate .slate-sum [data-v="total"]')?.textContent || '',
    tool: window.__game.tools.tool,
  };
});
const nm = (v) => `${Math.round(v).toLocaleString('en-GB')} nm`;
const screenOf = (page, p) => page.evaluate((p) => { window.__game.drawNow(); const s = window.__game.globe.project(p); return [s.x, s.y]; }, p);
const pickAt = (page, x, y) => page.evaluate(([x, y]) => window.__game.globe.pick(x, y), [x, y]);
const distNm = (page, a, b) => page.evaluate(([a, b]) => window.__game.geo.distance(a, b), [a, b]);
const pxPerNm = (page) => page.evaluate(() => window.__game.globe.pxPerNm());

/** The course's numbers match geo.js to the mile, in the slate too. */
async function checkNumbers(page, who) {
  await page.waitForTimeout(150); // the slate is written on the next frame
  const r = await read(page);
  const total = r.legs.reduce((s, d) => s + d, 0);
  check(r.slateLegs.length === r.legs.length, `${who}: slate shows ${r.slateLegs.length} legs, course has ${r.legs.length}`);
  r.legs.forEach((d, i) => check(r.slateLegs[i] === nm(d), `${who}: leg ${i + 1} on the slate is ${r.slateLegs[i]}, geo.js says ${nm(d)}`));
  if (r.legs.length) check(r.slateTotal === nm(total), `${who}: slate total ${r.slateTotal}, geo.js says ${nm(total)}`);
  return r;
}

/** A waypoint (or mark point) is where the pointer was, or snapped to something within reach. */
async function near(page, p, x, y, tolPx, what) {
  const q = await pickAt(page, x, y);
  const d = await distNm(page, p, q);
  const tol = tolPx / (await pxPerNm(page));
  return check(d <= tol, `${page.label}: ${what} is ${d.toFixed(1)} nm from where it was put (allowed ${tol.toFixed(1)})`);
}

async function settleGlobe(page, at, dist) {
  await page.evaluate(([at, dist]) => window.__game.globe.centreOn(at, dist), [at, dist]);
  for (let i = 0; i < 100; i++) {
    const s = await page.evaluate(() => { window.__game.globe.render(); return window.__game.globe.stats(); });
    if (s.pending === 0 && s.holes === 0) break;
    await pause(page, 100);
  }
  await page.evaluate(() => window.__game.drawNow());
}

try {
  // ================================================================ mouse and keys
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    let page = await open(context, 'mouse');
    await settleGlobe(page, { lat: 42, lon: -10 }, 1.45);
    await page.keyboard.press('w');
    check((await read(page)).tool === 'pencil', 'W did not choose the course pencil');
    const clicks = [[480, 420], [700, 330], [860, 520]];
    for (const [x, y] of clicks) { await page.mouse.click(x, y); await pause(page); }
    let r = await checkNumbers(page, 'mouse');
    check(r.course.length === 3, `mouse: 3 clicks made ${r.course.length} waypoints`);
    for (let i = 0; i < Math.min(3, r.course.length); i++) await near(page, r.course[i], ...clicks[i], 12, `waypoint ${i + 1}`);

    // drag waypoint 2 somewhere else
    let [sx, sy] = await screenOf(page, r.course[1]);
    await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 60, sy + 50, { steps: 6 }); await page.mouse.up();
    r = await read(page);
    check(r.course.length === 3, 'mouse: dragging a waypoint changed how many there are');
    await near(page, r.course[1], sx + 60, sy + 50, 12, 'the dragged waypoint');
    // a click on leg 1 puts a waypoint into it
    const mid = await page.evaluate((c) => window.__game.geo.intermediate(c[0], c[1], 0.5), r.course);
    [sx, sy] = await screenOf(page, mid);
    await page.mouse.click(sx, sy);
    r = await read(page);
    check(r.course.length === 4, `mouse: a click on a leg gave ${r.course.length} waypoints, not 4`);
    if (r.course[1]) check((await distNm(page, r.course[1], mid)) < 15 / (await pxPerNm(page)), 'mouse: the inserted waypoint is not on the leg');
    // right-click deletes it; undo and redo
    [sx, sy] = await screenOf(page, r.course[1]);
    await page.mouse.click(sx, sy, { button: 'right' });
    check((await read(page)).course.length === 3, 'mouse: right-click did not delete the waypoint');
    await page.keyboard.press('Control+z');
    check((await read(page)).course.length === 4, 'mouse: Ctrl+Z did not bring the waypoint back');
    await page.keyboard.press('Control+y');
    check((await read(page)).course.length === 3, 'mouse: Ctrl+Y did not delete it again');
    await page.mouse.click(820, 420); // a fourth waypoint, for the numbers
    await checkNumbers(page, 'mouse after edits');

    // a drag on empty map with the pencil turns the globe and adds nothing
    const lonBefore = await page.evaluate(() => window.__game.globe.view.lon);
    await page.mouse.move(640, 650); await page.mouse.down(); await page.mouse.move(600, 640, { steps: 6 }); await page.mouse.up();
    check((await read(page)).course.length === 4, 'mouse: dragging the map with the pencil added a waypoint');
    check((await page.evaluate(() => window.__game.globe.view.lon)) !== lonBefore, 'mouse: dragging the map with the pencil did not turn the globe');
    await page.mouse.move(600, 640); await page.mouse.down(); await page.mouse.move(640, 650, { steps: 6 }); await page.mouse.up();

    // ruler by dragging, then by two clicks in rhumb mode
    await page.keyboard.press('r');
    await page.mouse.move(400, 600); await page.mouse.down(); await page.mouse.move(620, 680, { steps: 6 }); await page.mouse.up();
    r = await read(page);
    const ruler = r.marks.find((m) => m.kind === 'ruler');
    if (check(ruler, 'mouse: dragging the ruler drew nothing')) {
      await near(page, ruler.a, 400, 600, 12, 'the ruler start');
      await near(page, ruler.b, 620, 680, 12, 'the ruler end');
    }
    await page.keyboard.press('r'); // again: rhumb line
    check(await page.evaluate(() => window.__game.tools.rhumb), 'mouse: R twice did not switch the ruler to the rhumb line');
    await page.mouse.click(300, 250); await page.mouse.move(420, 240); await page.mouse.click(420, 240);
    r = await read(page);
    check(r.marks.filter((m) => m.kind === 'ruler').length === 2 && r.marks.some((m) => m.kind === 'ruler' && m.rhumb), 'mouse: two clicks did not draw a rhumb-line ruler');
    // compass: drag out a radius; the circle's radius is the distance dragged
    await page.keyboard.press('c');
    await page.mouse.move(950, 300); await page.mouse.down(); await page.mouse.move(1010, 360, { steps: 6 }); await page.mouse.up();
    r = await read(page);
    const circle = r.marks.find((m) => m.kind === 'compass');
    if (check(circle, 'mouse: the compass drew nothing')) {
      const want = await distNm(page, await pickAt(page, 950, 300), await pickAt(page, 1010, 360));
      check(Math.abs(circle.radius - want) < 12 / (await pxPerNm(page)), `mouse: compass radius ${circle.radius.toFixed(1)} nm, dragged ${want.toFixed(1)} nm`);
    }
    await page.click('.chip.range');
    check((await read(page)).marks.some((m) => m.kind === 'compass' && m.range && Math.round(m.radius) === 900), 'mouse: "Range circle" did not draw the 900 nm circle');
    // protractor: three clicks, then a drag for a bearing line
    await page.keyboard.press('p');
    for (const [x, y] of [[300, 330], [380, 250], [430, 360]]) { await page.mouse.click(x, y); await pause(page, 30); }
    await page.mouse.move(520, 220); await page.mouse.down(); await page.mouse.move(600, 160, { steps: 6 }); await page.mouse.up();
    r = await read(page);
    check(r.marks.some((m) => m.kind === 'protractor' && m.a && m.b), 'mouse: three clicks did not draw an angle');
    check(r.marks.some((m) => m.kind === 'bearing'), 'mouse: a protractor drag did not draw a bearing line');
    // pin with a note, then the rubber takes it away
    await page.keyboard.press('m');
    await page.mouse.click(700, 200);
    await page.waitForSelector('.pin-note:not([hidden])');
    await page.keyboard.type('Gas at the mast');
    await page.keyboard.press('Enter');
    r = await read(page);
    const pin = r.marks.find((m) => m.kind === 'pin');
    check(pin?.note === 'Gas at the mast', `mouse: the pin's note is "${pin?.note}"`);
    await page.screenshot({ path: `${out}tools-desktop.png` });
    await page.keyboard.press('e');
    const before = r.marks.length;
    [sx, sy] = await screenOf(page, pin.at);
    await page.mouse.click(sx, sy);
    check((await read(page)).marks.length === before - 1, 'mouse: the rubber did not take the pin away');
    await page.keyboard.press('Control+z');
    check((await read(page)).marks.length === before, 'mouse: undo did not bring the pin back');
    await page.keyboard.press('Escape');

    // the course survives a reload
    const saved = await read(page);
    await pause(page, 300);
    await page.reload();
    await page.waitForFunction(() => window.__game?.ready);
    const again = await read(page);
    check(JSON.stringify(again.course) === JSON.stringify(saved.course), 'mouse: the course changed after a reload');
    check(JSON.stringify(again.marks) === JSON.stringify(saved.marks), 'mouse: the marks changed after a reload');
    await checkNumbers(page, 'after reload');
    check(!page.errors.length, `mouse: console errors: ${page.errors.join(' | ')}`);
    console.log(`mouse and keys: ${again.course.length} waypoints, ${again.marks.length} marks, kept after reload`);
    await context.close();
  }

  // ================================================================ touch (a phone on its side)
  {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await open(context, 'touch');
    await settleGlobe(page, { lat: 42, lon: -10 }, 1.45);
    const cdp = await context.newCDPSession(page);
    const touch = async (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
    const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await pause(page, 40); await touch('touchEnd', []); await pause(page, 60); };
    const drag = async (x0, y0, x1, y1, hold = 0) => {
      await touch('touchStart', [[x0, y0]]);
      if (hold) await pause(page, hold);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', [[x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8]]); await pause(page, 16); }
      await touch('touchEnd', []);
      await pause(page, 60);
    };
    await page.tap('[data-tool="pencil"]');
    const taps = [[420, 180], [560, 140], [640, 260]];
    for (const [x, y] of taps) await tap(x, y);
    let r = await checkNumbers(page, 'touch');
    check(r.course.length === 3, `touch: 3 taps made ${r.course.length} waypoints`);
    for (let i = 0; i < Math.min(3, r.course.length); i++) await near(page, r.course[i], ...taps[i], 24, `waypoint ${i + 1} (touch)`);
    // drag a waypoint with a finger
    let [sx, sy] = await screenOf(page, r.course[2]);
    await drag(sx, sy, sx + 50, sy + 30);
    r = await read(page);
    await near(page, r.course[2], sx + 50, sy + 30, 24, 'the waypoint dragged by finger');
    // a finger drag on empty map turns the globe and adds nothing
    const lon0 = await page.evaluate(() => window.__game.globe.view.lon);
    await drag(700, 120, 640, 110);
    check((await read(page)).course.length === 3, 'touch: a finger drag on the map added a waypoint');
    check((await page.evaluate(() => window.__game.globe.view.lon)) !== lon0, 'touch: a finger drag did not turn the globe');
    // a long press deletes a waypoint
    [sx, sy] = await screenOf(page, (await read(page)).course[0]);
    await touch('touchStart', [[sx, sy]]); await pause(page, 800); await touch('touchEnd', []); await pause(page, 60);
    check((await read(page)).course.length === 2, 'touch: a long press did not rub out the waypoint');
    // two fingers pinch to zoom, and add nothing
    const d0 = await page.evaluate(() => window.__game.globe.view.dist);
    await touch('touchStart', [[380, 200], [460, 200]]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[380 - i * 12, 200], [460 + i * 12, 200]]); await pause(page, 16); }
    await touch('touchEnd', []);
    await pause(page, 60);
    check((await page.evaluate(() => window.__game.globe.view.dist)) < d0, 'touch: pinching out did not zoom in');
    check((await read(page)).course.length === 2, 'touch: pinching added or removed a waypoint');
    // ruler by finger drag; undo button
    await page.tap('[data-tool="ruler"]');
    await drag(360, 200, 480, 230);
    check((await read(page)).marks.some((m) => m.kind === 'ruler'), 'touch: a finger drag with the ruler drew nothing');
    await page.tap('.tool.undo');
    check(!(await read(page)).marks.some((m) => m.kind === 'ruler'), 'touch: the Undo button did not take the ruler away');
    await page.tap('.tool.redo');
    await page.tap('[data-tool="compass"]');
    await tap(600, 200); await tap(640, 230);
    check((await read(page)).marks.some((m) => m.kind === 'compass' && m.radius > 1), 'touch: two taps with the compass drew no circle');
    await checkNumbers(page, 'touch at the end');
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}tools-phone.png` });
    // nothing overlaps: tray, slate and help line stay apart and on screen
    const boxes = await page.evaluate(() => ['.tray-tools', '.slate', '.hint'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { s, l: b.left, t: b.top, r: b.right, b: b.bottom }; }));
    for (const b of boxes) check(b.l >= 0 && b.t >= 0 && b.r <= 844 && b.b <= 390, `touch: ${b.s} runs off the screen`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]; const b = boxes[j];
      check(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `touch: ${a.s} overlaps ${b.s}`);
    }
    check(!page.errors.length, `touch: console errors: ${page.errors.join(' | ')}`);
    console.log(`touch: ${(await read(page)).course.length} waypoints, ${(await read(page)).marks.length} marks`);
    await context.close();
  }

  // ================================================================ gamepad (a pretend PSG1 pad, at the PSG1 app's size)
  {
    const context = await browser.newContext({ viewport: { width: 620, height: 540 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      window.__pad = { id: 'psg1_gamepad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: '', timestamp: 0, buttons, axes: [0, 0, 0, 0] };
      navigator.getGamepads = () => [window.__pad];
    });
    const page = await open(context, 'pad');
    await settleGlobe(page, { lat: 42, lon: -10 }, 1.45);
    const btn = (i, on) => page.evaluate(([i, on]) => { const b = window.__pad.buttons[i]; b.pressed = on; b.value = on ? 1 : 0; window.__pad.timestamp++; }, [i, on]);
    const press = async (i, hold = 120) => { await btn(i, true); await pause(page, hold); await btn(i, false); await pause(page, 120); };
    const stick = async (x, y, ms) => { await page.evaluate(([x, y]) => { window.__pad.axes[0] = x; window.__pad.axes[1] = y; }, [x, y]); await pause(page, ms); await page.evaluate(() => { window.__pad.axes[0] = 0; window.__pad.axes[1] = 0; }); await pause(page, 100); };
    const PAD = { A: 1, B: 0, Y: 2, SELECT: 8, LEFT: 14, RIGHT: 15 }; // the PSG1's numbering
    const centre = [310, 270];

    await press(PAD.A); // the first press wakes the pad up (on the PSG1 it appears only then)
    check(await page.evaluate(() => document.body.classList.contains('pad') && document.body.classList.contains('psg1')), 'pad: pad and PSG1 mode did not come on');
    let r = await read(page);
    check(r.tool === 'pencil', `pad: the starting tool is ${r.tool}`);
    // that first A press already dropped waypoint 1 at the crosshair; two more after moving
    check(r.course.length === 1, `pad: A dropped ${r.course.length} waypoints, not 1`);
    if (r.course[0]) await near(page, r.course[0], ...centre, 20, 'the pad waypoint 1');
    await stick(1, -0.4, 400);
    await press(PAD.A);
    await stick(0.3, 1, 400);
    await press(PAD.A);
    r = await checkNumbers(page, 'pad');
    check(r.course.length === 3, `pad: three presses of A made ${r.course.length} waypoints`);
    check(r.legs.every((d) => d > 5), 'pad: the stick did not move the crosshair between waypoints');
    // hold A on a waypoint and steer: it moves
    await press(PAD.SELECT); // jump to the ship
    await press(PAD.SELECT); // on to waypoint 1
    await press(PAD.SELECT); // and on to waypoint 2
    const w2 = (await read(page)).course[1];
    await btn(PAD.A, true); await pause(page, 100);
    await stick(-0.8, 0, 300);
    await btn(PAD.A, false); await pause(page, 120);
    r = await read(page);
    check(r.course.length === 3 && (await distNm(page, r.course[1], w2)) > 5, 'pad: holding A on a waypoint and steering did not move it');
    // hold B to rub it out
    await btn(PAD.B, true); await pause(page, 800); await btn(PAD.B, false); await pause(page, 120);
    check((await read(page)).course.length === 2, 'pad: holding B did not rub out the waypoint under the crosshair');
    // D-pad ▶ to the ruler; A, steer, A measures
    await press(PAD.RIGHT);
    check((await read(page)).tool === 'ruler', 'pad: D-pad ▶ did not move to the ruler');
    await press(PAD.A);
    await stick(0, 1, 350);
    await press(PAD.A);
    check((await read(page)).marks.some((m) => m.kind === 'ruler' && m.b), 'pad: A, steer, A did not draw a ruler');
    // Y switches the view
    await press(PAD.Y);
    check((await page.evaluate(() => window.__game.globe.view.mode)) === 'follow', 'pad: Y did not switch to the Follow view');
    await press(PAD.Y);
    await checkNumbers(page, 'pad at the end');
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}tools-psg1.png` });
    check(!page.errors.length, `pad: console errors: ${page.errors.join(' | ')}`);
    console.log(`gamepad: ${(await read(page)).course.length} waypoints, ${(await read(page)).marks.length} marks`);
    await context.close();
  }
} finally {
  await browser.close();
  server?.close();
}
if (failures.length) {
  console.error('TOOLS TEST FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`tools test passed; screenshots in ${out}`);
