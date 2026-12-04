// Milestone 2 browser test: the tiled atlas globe (plan section 13, milestone 2).
// Checks: no console errors; the whole globe is painted quickly; zooming in to the closest
// view (400 nm across) brings in the sharpest tiles with no gaps; the tilted Follow view
// works; drag, wheel, keys and a two-finger pinch change the view; texture memory stays
// under its limit. Saves screenshots at desktop, phone and PSG1 sizes to tools/tests/out/.
// Usage: node tools/tests/globe.mjs [url]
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
const check = (ok, msg) => { if (!ok) failures.push(msg); };

/** Render until every wanted tile is painted (or give up after `ms`). Returns the stats. */
async function settle(page, ms = 20000) {
  const t0 = Date.now();
  for (;;) {
    const s = await page.evaluate(() => { window.__game.globe.render(); return window.__game.globe.stats(); });
    if (s.holes === 0 && s.pending === 0 && s.textures >= 24) return { ...s, ms: Date.now() - t0, settled: true };
    if (Date.now() - t0 > ms) return { ...s, ms: Date.now() - t0, settled: false };
    await page.waitForTimeout(80);
  }
}

try {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 844, height: 390 }], ['psg1', { width: 620, height: 540 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    const t0 = Date.now();
    await page.goto(`${base}?debug`);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });

    const whole = await settle(page);
    const loadMs = Date.now() - t0;
    console.log(`${name} whole globe: ${loadMs} ms, ${whole.textures} tiles, ${Math.round(whole.bytes / 1e6)} MB, workers ${whole.workers}`);
    check(whole.settled, `${name}: whole globe never finished painting (${JSON.stringify(whole)})`);
    // plan: usable in under 4 s on a normal connection; this browser paints in software, so allow some slack
    check(loadMs < 6000, `${name}: whole globe took ${loadMs} ms`);
    await page.screenshot({ path: `${out}globe-${name}-whole.png` });

    // closest view over the home waters
    await page.evaluate(() => window.__game.globe.centreOn({ lat: 43, lon: -9 }, 1.0001));
    const close = await settle(page);
    console.log(`${name} closest: ${close.nmAcross} nm across, level ${close.maxLevel}, holes ${close.holes}, ${close.ms} ms, ${Math.round(close.bytes / 1e6)} MB`);
    check(close.settled && close.holes === 0, `${name}: closest view left gaps (${JSON.stringify(close)})`);
    // a tall screen needs the sharpest tiles (level 5); a short one is already sharp at level 4
    const need = viewport.height >= 700 ? 5 : 4;
    check(close.maxLevel >= need, `${name}: closest view stopped at level ${close.maxLevel}, wanted ${need}`);
    check(Math.abs(close.nmAcross - 400) < 30, `${name}: closest view is ${close.nmAcross} nm across, not 400`);
    await page.screenshot({ path: `${out}globe-${name}-close.png` });

    // tilted Follow view
    await page.evaluate(() => { const g = window.__game.globe; g.centreOn({ lat: 40, lon: 0 }, 1.6); g.setMode('follow'); g.view.heading = 30; });
    const follow = await settle(page);
    check(follow.settled && follow.holes === 0, `${name}: follow view left gaps (${JSON.stringify(follow)})`);
    await page.screenshot({ path: `${out}globe-${name}-follow.png` });

    if (name === 'desktop') {
      // inputs: drag, wheel, keys, Tab, and a two-finger pinch (made from pointer events)
      await page.evaluate(() => { const g = window.__game.globe; g.setMode('chart'); g.centreOn({ lat: 20, lon: 10 }, 3); });
      const v = () => page.evaluate(() => ({ ...window.__game.globe.view }));
      let before = await v();
      await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.move(520, 460, { steps: 6 }); await page.mouse.up();
      let after = await v();
      check(after.lon !== before.lon && after.lat !== before.lat, 'drag did not turn the globe');
      before = after;
      await page.mouse.wheel(0, -500); await page.waitForTimeout(100);
      after = await v();
      check(after.dist < before.dist, 'wheel did not zoom in');
      before = after;
      await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
      after = await v();
      check(after.lon !== before.lon, 'arrow key did not turn the globe');
      before = after;
      await page.keyboard.down('PageUp'); await page.waitForTimeout(300); await page.keyboard.up('PageUp');
      after = await v();
      check(after.dist < before.dist, 'Page Up did not zoom in');
      await page.keyboard.press('Tab');
      check((await v()).mode === 'follow', 'Tab did not switch to the Follow view');
      await page.keyboard.press('Tab');
      check((await v()).mode === 'chart', 'Tab did not switch back to the Chart view');
      before = await v();
      await page.evaluate(() => {
        const c = document.getElementById('globe');
        const ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
        c.setPointerCapture = () => {};
        ev('pointerdown', 1, 600, 400); ev('pointerdown', 2, 680, 400);
        for (let i = 1; i <= 8; i++) { ev('pointermove', 1, 600 - i * 15, 400); ev('pointermove', 2, 680 + i * 15, 400); }
        ev('pointerup', 1, 480, 400); ev('pointerup', 2, 800, 400);
      });
      after = await v();
      check(after.dist < before.dist, 'pinch did not zoom in');

      // a spin across the globe: frame times, and memory after visiting several places
      const frames = await page.evaluate(async () => {
        const g = window.__game.globe;
        const ms = [];
        for (const [lat, lon] of [[43, -9], [33, 67], [-25, 109], [15, -6], [60, 150], [-40, -120]]) {
          g.centreOn({ lat, lon }, 1.05);
          for (let i = 0; i < 20; i++) {
            const t = performance.now(); g.render(); ms.push(performance.now() - t);
            await new Promise((r) => setTimeout(r, 30));
          }
        }
        ms.sort((a, b) => a - b);
        return { median: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], stats: g.stats() };
      });
      console.log(`frame time: median ${frames.median.toFixed(1)} ms, 95% ${frames.p95.toFixed(1)} ms; cache ${frames.stats.textures} tiles, ${Math.round(frames.stats.bytes / 1e6)} MB; paint median ${frames.stats.paintMsMedian} ms`);
      check(frames.stats.bytes < 250e6, `texture memory ${Math.round(frames.stats.bytes / 1e6)} MB is over 250 MB`);
      check(frames.stats.failed === 0, `${frames.stats.failed} tiles failed to paint`);
    }
    check(!errors.length, `${name}: console errors: ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
  server?.close();
}
if (failures.length) {
  console.error('GLOBE TEST FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`globe test passed; screenshots in ${out}`);
