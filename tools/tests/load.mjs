// Milestone 0 browser test: the built game loads with no console errors, the
// globe is drawn, dragging and zooming change the view, and screenshots are
// saved to tools/tests/out/ for a person (or Claude) to look at.
// Usage: node tools/tests/load.mjs [url]   (default: serves dist/ itself)
import { createRequire } from 'node:module';
// Playwright is installed globally in cloud sessions (not a project dependency).
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { serveDist } from './serve.mjs';

const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const server = process.argv[2] ? null : await serveDist();
const base = process.argv[2] || `${server.url}/zepplins/`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
try {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 844, height: 390 }], ['psg1', { width: 620, height: 540 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${base}?debug`);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}${name}.png` });

    const title = await page.title();
    if (title !== 'Zepplins') failures.push(`${name}: title is "${title}"`);
    // The globe covers the middle of the screen: the centre pixel is paper/sea, not the dark study.
    const centre = await page.evaluate(() => {
      const c = document.getElementById('globe');
      const g = document.createElement('canvas');
      g.width = c.width; g.height = c.height;
      const x = g.getContext('2d');
      window.__game.globe.render();
      x.drawImage(c, 0, 0);
      return [...x.getImageData(c.width / 2, c.height / 2, 1, 1).data];
    });
    if (!(centre[0] > 140 && centre[1] > 140 && centre[2] > 110)) failures.push(`${name}: centre of screen is not the globe (${centre})`);

    if (name === 'desktop') {
      const before = await page.evaluate(() => ({ ...window.__game.globe.view }));
      await page.mouse.move(640, 400);
      await page.mouse.down();
      await page.mouse.move(540, 450, { steps: 5 });
      await page.mouse.up();
      await page.mouse.wheel(0, -600);
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => ({ ...window.__game.globe.view }));
      if (after.lon === before.lon) failures.push('drag did not turn the globe');
      if (!(after.dist < before.dist)) failures.push('wheel did not zoom in');
      await page.screenshot({ path: `${out}desktop-zoomed.png` });
    }
    if (errors.length) failures.push(`${name}: console errors: ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
  server?.close();
}
if (failures.length) {
  console.error('FAIL\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`PASS load test (screenshots in ${out})`);
