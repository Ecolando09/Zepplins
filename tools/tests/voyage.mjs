// Milestone 4 browser test: the first voyage (plan section 13). Plot a course from the home mast
// to another, cast off, run the clock, arrive and moor, with the mouse and keys, with touch, and
// with a pretend PSG1 pad. Checks that the prevailing wind changes the time and fuel, and that
// the voyage takes the time and fuel the navigator's slate predicted; the red track, the log
// page, the engraved airship line, saving across a reload, running out of fuel and giving up.
// Usage: node tools/tests/voyage.mjs [url]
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
const pause = (page, ms = 80) => page.waitForTimeout(ms);
const close = (a, b, share) => Math.abs(a - b) <= Math.abs(b) * share;

async function open(context, label) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}?debug`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  page.errors = errors;
  page.label = label;
  return page;
}
const state = (page) => page.evaluate(() => {
  const { game, bridge } = window.__game;
  const v = game.voyage;
  return {
    mode: game.mode, port: game.port?.name, t: game.t, compression: game.compression,
    ship: { ...game.ship }, fuelCap: game.shipClass().fuel,
    voyage: v ? { final: !!v.final, finalT: v.finalT, finalFuel: v.finalFuel, departed: v.departed, fuelStart: v.fuelStart, track: v.track.length, next: v.next } : null,
    engraved: game.engraved.length, log: game.log.map((l) => l.text), forecast: bridge.forecast, logPage: bridge.logPageOpen,
    goText: document.querySelector('.helm .go').textContent, goHidden: document.querySelector('.helm .go').hidden, goDisabled: document.querySelector('.helm .go').disabled,
    status: document.querySelector('.helm .status').textContent,
  };
});
const screenOf = (page, p) => page.evaluate((p) => { window.__game.drawNow(); const s = window.__game.globe.project(p); return [s.x, s.y]; }, p);
const mast = (page, name) => page.evaluate((n) => window.__game.game.masts.find((m) => m.name === n), name);
/** Run the game on until the ship reaches its last waypoint (or `maxH` game hours). */
const flyToEnd = (page, maxH = 100) => page.evaluate((maxH) => { const g = window.__game; for (let i = 0; i < maxH * 6 && g.game.voyage && !g.game.voyage.final; i++) g.step(600); }, maxH);

/** The voyage took the time and fuel the slate's forecast (made before casting off) gave. */
function checkAgainstForecast(who, forecast, s) {
  const hours = (s.voyage.finalT - s.voyage.departed) / 3600;
  const fuel = s.voyage.fuelStart - s.voyage.finalFuel;
  check(close(hours, forecast.wind.hours, 0.03), `${who}: the voyage took ${hours.toFixed(2)} h; the slate predicted ${forecast.wind.hours.toFixed(2)} h`);
  check(close(fuel, forecast.wind.fuel, 0.03), `${who}: the voyage used ${fuel.toFixed(3)} t; the slate predicted ${forecast.wind.fuel.toFixed(3)} t`);
  check(!close(forecast.wind.hours, forecast.still.hours, 0.03), `${who}: the wind made no difference to the time (${forecast.wind.hours.toFixed(2)} h against ${forecast.still.hours.toFixed(2)} h in still air)`);
  check(!close(forecast.wind.fuel, forecast.still.fuel, 0.03), `${who}: the wind made no difference to the fuel`);
  console.log(`${who}: predicted ${forecast.wind.hours.toFixed(2)} h / ${forecast.wind.fuel.toFixed(3)} t (still air ${forecast.still.hours.toFixed(2)} h), flew ${hours.toFixed(2)} h / ${fuel.toFixed(3)} t`);
}

try {
  // ================================================================ mouse and keys
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await open(context, 'mouse');
    let s = await state(page);
    check(s.mode === 'port' && s.port === 'Skaldby', `mouse: the career starts ${s.mode} at ${s.port}, not moored at Skaldby`);
    check(s.goDisabled && /Plot a course/.test(s.status), 'mouse: Cast off is offered with no course');
    const from = await mast(page, 'Skaldby');
    const to = await mast(page, 'Skausyuld');
    await page.evaluate(() => window.__game.globe.centreOn({ lat: 45, lon: -8 }, 1.9));
    await pause(page, 1500);
    await page.keyboard.press('w');
    for (const p of [from, { lat: 44.5, lon: -9 }, to]) { const [x, y] = await screenOf(page, p); await page.mouse.click(x, y); await pause(page); }
    const course = await page.evaluate(() => window.__game.plot.course);
    check(course.length === 3, `mouse: plotted ${course.length} waypoints`);
    const dEnd = await page.evaluate(([a, b]) => window.__game.geo.distance(a, b), [course[2], to]);
    check(dEnd < 1, `mouse: the last waypoint is ${dEnd.toFixed(1)} nm from the Skausyuld mast (it should snap to it)`);
    await pause(page, 600);
    await page.evaluate(() => window.__game.drawNow());
    s = await state(page);
    const forecast = s.forecast;
    check(forecast && !forecast.wind.short, 'mouse: the slate has no forecast for the course');
    const slateTime = await page.textContent('.slate [data-v="time-wind"]');
    check(slateTime && /h/.test(slateTime), `mouse: the slate shows no time with the wind (${slateTime})`);
    await page.screenshot({ path: `${out}voyage-desktop-plotted.png` });

    await page.click('.helm .go');
    s = await state(page);
    check(s.mode === 'flying' && s.ship.telegraph === 3, `mouse: Cast off left the ship ${s.mode} with the telegraph at ${s.ship.telegraph}`);
    for (let i = 0; i < 8; i++) await page.keyboard.press('+');
    s = await state(page);
    check(s.compression === 256, `mouse: eight presses of + gave ${s.compression}×, not 256×`);
    await page.keyboard.press('Backspace');
    check((await state(page)).compression === 1, 'mouse: Backspace did not bring the clock to 1×');
    await page.keyboard.press('4');
    check((await state(page)).ship.telegraph === 4, 'mouse: key 4 did not ring Full');
    await page.click('.telegraph [data-tel="3"]');
    check((await state(page)).ship.telegraph === 3, 'mouse: clicking Cruise did not ring Cruise');
    await page.evaluate(() => window.__game.step(3600 * 6));
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}voyage-desktop-flying.png` });
    for (const t of ['eng', 'wx']) {
      await page.click(`.slate [data-tab="${t}"]`);
      check((await page.textContent('.slate .slate-body')).length > 40, `mouse: the ${t} report is empty`);
    }
    await page.click('.slate [data-tab="nav"]');
    await flyToEnd(page);
    s = await state(page);
    check(s.voyage?.final, 'mouse: the ship never reached the last waypoint');
    check(s.voyage?.track > 20, `mouse: the red track has only ${s.voyage?.track} points`);
    check(s.log.some((l) => /Waypoint 2 passed/.test(l)), 'mouse: no log entry for waypoint 2');
    if (s.voyage?.final) checkAgainstForecast('mouse', forecast, s);
    check(s.goDisabled && /Slow/.test(s.status), `mouse: at Cruise over the mast, the Moor button should wait for Slow ("${s.status}")`);
    await page.keyboard.press('1');
    await page.evaluate(() => window.__game.step(60));
    s = await state(page);
    check(!s.goDisabled && /Moor at Skausyuld/.test(s.goText), `mouse: at Slow over the mast there is no Moor button ("${s.goText}", "${s.status}")`);
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}voyage-desktop-arriving.png` });
    await page.click('.helm .go');
    s = await state(page);
    check(s.logPage, 'mouse: no log page after mooring');
    check(s.mode === 'port' && s.port === 'Skausyuld' && s.engraved === 1, `mouse: after mooring: ${s.mode} at ${s.port}, ${s.engraved} engraved lines`);
    check(s.ship.fuel === s.fuelCap, 'mouse: not refuelled at the mast');
    await page.screenshot({ path: `${out}voyage-desktop-log.png` });
    await page.keyboard.press('Enter');
    check(!(await state(page)).logPage, 'mouse: Enter did not close the log page');

    // the career survives a reload
    await pause(page, 300);
    await page.reload();
    await page.waitForFunction(() => window.__game?.ready);
    s = await state(page);
    check(s.mode === 'port' && s.port === 'Skausyuld' && s.engraved === 1, `mouse: after a reload: ${s.mode} at ${s.port}, ${s.engraved} engraved lines`);

    // out of fuel, far out to the west, and giving up
    await page.evaluate(() => {
      const { plot, game, geo } = window.__game;
      const a = game.ship;
      plot.addWaypoint(a);
      plot.addWaypoint(geo.destination(a, 260, 1500));
    });
    await pause(page, 600);
    s = await state(page);
    check(s.forecast?.wind.short, 'mouse: the slate does not warn that 1,500 nm into the westerlies is beyond the fuel');
    check(/Not enough fuel/.test(await page.textContent('.slate')), 'mouse: no fuel warning on the slate');
    await page.click('.helm .go');
    await page.evaluate(() => { const g = window.__game; g.game.setCompression(4096); for (let i = 0; i < 100 && g.game.ship.fuel > 0; i++) g.step(3600); g.step(600); });
    s = await state(page);
    check(s.ship.fuel === 0 && s.compression === 1 && s.log.some((l) => /Out of fuel/.test(l)), 'mouse: running out of fuel raised no alarm');
    check(/Give up/.test(s.status), `mouse: out of fuel, the helm does not say what to do ("${s.status}")`);
    await page.click('.helm .giveup');
    await page.click('.helm .giveup');
    s = await state(page);
    check(s.mode === 'port' && s.port === 'Skausyuld', `mouse: giving up left the ship ${s.mode} at ${s.port}`);
    // and from a mast away from home she can always be sent home by rail
    check(/home by rail/.test(await page.textContent('.helm .giveup')), 'mouse: no rail home offered at Skausyuld');
    await page.click('.helm .giveup');
    await page.click('.helm .giveup');
    s = await state(page);
    check(s.mode === 'port' && s.port === 'Skaldby' && s.log.some((l) => /by rail/.test(l)), `mouse: sent home by rail, but the ship is ${s.mode} at ${s.port}`);
    check(!page.errors.length, `mouse: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }

  // ================================================================ touch (a phone on its side)
  {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await open(context, 'touch');
    const from = await mast(page, 'Skaldby');
    const to = await mast(page, 'Skausyuld');
    await page.evaluate(() => window.__game.globe.centreOn({ lat: 45, lon: -7.5 }, 1.75));
    await pause(page, 1500);
    const cdp = await context.newCDPSession(page);
    const tap = async ([x, y]) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await pause(page, 40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await pause(page, 60);
    };
    await page.tap('[data-tool="pencil"]');
    await tap(await screenOf(page, from));
    await tap(await screenOf(page, to));
    await page.tap('.telegraph [data-tel="2"]'); // Half: slower, but cheaper on fuel
    await pause(page, 600);
    let s = await state(page);
    const forecast = s.forecast;
    check(forecast?.telegraph === 2 && !forecast.wind.short, `touch: no forecast at Half for Skaldby to Skausyuld (${JSON.stringify(forecast)})`);
    await page.tap('.helm .go');
    await page.tap('.tc-up'); await page.tap('.tc-up');
    s = await state(page);
    check(s.mode === 'flying' && s.compression === 4 && s.ship.telegraph === 2, `touch: after Half, Cast off and two taps on +: ${s.mode}, ${s.compression}×, telegraph ${s.ship.telegraph}`);
    await flyToEnd(page);
    s = await state(page);
    if (check(s.voyage?.final, 'touch: never reached Skausyuld')) checkAgainstForecast('touch', forecast, s);
    await page.tap('.telegraph [data-tel="1"]');
    await page.evaluate(() => window.__game.step(60));
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}voyage-phone-arriving.png` });
    await page.tap('.helm .go');
    s = await state(page);
    check(s.logPage && s.port === 'Skausyuld', `touch: tapping Moor: log page ${s.logPage}, at ${s.port}`);
    await page.screenshot({ path: `${out}voyage-phone-log.png` });
    await page.tap('.logpage .continue');
    check(!(await state(page)).logPage, 'touch: Continue did not close the log page');
    // nothing on screen overlaps, in port and under way
    const boxes = await page.evaluate(() => ['.tray-tools', '.slate', '.helm', '.logstrip'].map((q) => { const e = document.querySelector(q); const b = e.getBoundingClientRect(); return { q, l: b.left, t: b.top, r: b.right, b: b.bottom, shown: !e.hidden && b.width > 0 }; }).filter((b) => b.shown));
    for (const b of boxes) check(b.l >= 0 && b.t >= 0 && b.r <= 844 && b.b <= 390, `touch: ${b.q} runs off the screen`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]; const b = boxes[j];
      check(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `touch: ${a.q} overlaps ${b.q}`);
    }
    check(!page.errors.length, `touch: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }

  // ================================================================ gamepad only (a pretend PSG1 pad, at the PSG1 app's size)
  {
    const context = await browser.newContext({ viewport: { width: 620, height: 540 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      window.__pad = { id: 'psg1_gamepad', index: 0, connected: true, mapping: '', timestamp: 0, buttons, axes: [0, 0, 0, 0] };
      navigator.getGamepads = () => [window.__pad];
    });
    const page = await open(context, 'pad');
    const btn = (i, on) => page.evaluate(([i, on]) => { const b = window.__pad.buttons[i]; b.pressed = on; b.value = on ? 1 : 0; }, [i, on]);
    const press = async (i) => { await btn(i, true); await pause(page, 120); await btn(i, false); await pause(page, 120); };
    const axes = (x, y) => page.evaluate(([x, y]) => { window.__pad.axes[0] = x; window.__pad.axes[1] = y; }, [x, y]);
    const PAD = { A: 1, B: 0, X: 3, Y: 2, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
    /** Steer the crosshair onto a place with the left stick, as a player watching the screen would. */
    const steerTo = async (p) => {
      for (let i = 0; i < 160; i++) {
        const [x, y] = await screenOf(page, p);
        const dx = x - 310;
        const dy = y - 270;
        if (Math.hypot(dx, dy) < 6) break;
        const k = Math.min(1, Math.hypot(dx, dy) / 120);
        const n = Math.hypot(dx, dy);
        await axes((dx / n) * Math.max(0.6, k), (dy / n) * Math.max(0.6, k));
        await pause(page, 60);
        await axes(0, 0);
        await pause(page, 30);
      }
      await axes(0, 0);
    };
    await press(PAD.B); // wakes the pad (B cancels nothing)
    await press(PAD.SELECT); // the crosshair to the ship, at its mast
    await press(PAD.A); // waypoint 1, on the ship
    const to = await mast(page, 'Skausyuld');
    await steerTo(to);
    await press(PAD.A); // waypoint 2, snapped to the mast
    let s = await state(page);
    const course = await page.evaluate(() => window.__game.plot.course);
    check(course.length === 2, `pad: plotted ${course.length} waypoints`);
    const dEnd = course[1] ? await page.evaluate(([a, b]) => window.__game.geo.distance(a, b), [course[1], to]) : 999;
    check(dEnd < 1, `pad: the last waypoint is ${dEnd.toFixed(1)} nm from the mast`);
    await pause(page, 600);
    s = await state(page);
    const forecast = s.forecast;
    await press(PAD.START); // the helm opens, the clock waits, Cast off is highlighted
    let m = await page.evaluate(() => ({ open: window.__game.bridge.menu.open(), focus: document.querySelector('.padfocus')?.textContent, psg1: document.body.classList.contains('psg1') }));
    check(m.psg1, 'pad: PSG1 mode did not come on with the PSG1 pad');
    check(m.open === 'helm' && m.focus === 'Cast off', `pad: START opened ${m.open} with "${m.focus}" highlighted`);
    await page.screenshot({ path: `${out}voyage-psg1-helm.png` });
    await press(PAD.A); // cast off, and the helm closes
    for (let i = 0; i < 4; i++) await press(PAD.R);
    await press(PAD.UP); // Cruise to Full
    s = await state(page);
    check(s.mode === 'flying' && s.compression === 16 && s.ship.telegraph === 4, `pad: START, R ×4, ▲: ${s.mode}, ${s.compression}×, telegraph ${s.ship.telegraph}`);
    await press(PAD.DOWN); // back to Cruise, as planned
    await press(PAD.L);
    check((await state(page)).compression === 8, 'pad: L did not halve the clock');
    await flyToEnd(page);
    s = await state(page);
    if (check(s.voyage?.final, 'pad: never reached the mast')) checkAgainstForecast('pad', forecast, s);
    await press(PAD.DOWN); await press(PAD.DOWN); // Cruise → Half → Slow
    await page.evaluate(() => window.__game.step(60));
    await press(PAD.START); // the helm, with Moor highlighted
    m = await page.evaluate(() => ({ open: window.__game.bridge.menu.open(), focus: document.querySelector('.padfocus')?.textContent }));
    check(m.open === 'helm' && /Moor at Skausyuld/.test(m.focus || ''), `pad: over the mast, START opened ${m.open} with "${m.focus}" highlighted`);
    await press(PAD.A); // moor
    s = await state(page);
    check(s.logPage && s.port === 'Skausyuld', `pad: START over the mast at Slow: log page ${s.logPage}, at ${s.port}`);
    await page.screenshot({ path: `${out}voyage-psg1-log.png` });
    await press(PAD.A);
    check(!(await state(page)).logPage, 'pad: A did not close the log page');
    // X opens the officers' slate; the D-pad walks its tabs; A picks one; X closes it
    await press(PAD.X);
    await press(PAD.RIGHT);
    await press(PAD.A);
    m = await page.evaluate(() => ({ open: window.__game.bridge.menu.open(), tab: document.querySelector('.slate [data-tab].on')?.dataset.tab }));
    check(m.open === 'slate' && m.tab === 'eng', `pad: X, ▶, A: ${m.open} open on the ${m.tab} tab, not the engineer's`);
    await page.screenshot({ path: `${out}voyage-psg1-slate.png` });
    await press(PAD.X);
    check(!(await page.evaluate(() => window.__game.bridge.menu.open())), 'pad: X did not close the slate');
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}voyage-psg1-port.png` });
    check(!page.errors.length, `pad: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  server?.close();
}
if (failures.length) {
  console.error('VOYAGE TEST FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`voyage test passed; screenshots in ${out}`);
