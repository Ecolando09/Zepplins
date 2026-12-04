// Saves every review sheet as a picture (plan section 10, item 9), with the real painter.
// Usage: node tools/tests/sheets.mjs [folder] [names...]   (needs `npm run build` first)
// Default folder tools/tests/out/sheets/. Fails if a sheet shows an error or paints nothing.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serveDist } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const out = args[0] && !/^[a-z]+(:[A-C])?$/.test(args[0]) ? args.shift() : new URL('./out/sheets/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
// name or name:STYLE; by default every close-up in style A, the world sheet, and the home coast in all three styles
const wanted = args.length ? args : ['world:A', 'home:A', 'mountains:A', 'islands:A', 'ocean:A', 'polar:A', 'unexplored:A', 'home:B', 'home:C'];

const server = await serveDist();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
try {
  for (const w of wanted) {
    const [name, style = 'A'] = w.split(':');
    const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${server.url}/zepplins/?sheet=${name}&style=${style}`);
    await page.waitForFunction(() => window.__sheetReady, null, { timeout: 120000 });
    const info = await page.evaluate(() => {
      const c = document.getElementById('sheet');
      if (!c) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4 * 997) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
      return { colours: seen.size, times: window.__sheetTimes };
    });
    if (!info) failures.push(`${w}: no sheet drawn`);
    else if (info.colours < 6) failures.push(`${w}: sheet looks empty (${info.colours} colours)`);
    if (errors.length) failures.push(`${w}: errors: ${errors.join(' | ')}`);
    const file = `${out}/${name}-${style}.png`.replace(/\/\//g, '/');
    // the canvas's own pixels (a screenshot would cut it to the window)
    const url = info && (await page.evaluate(() => document.getElementById('sheet').toDataURL('image/png')));
    if (url) writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    const tiles = info?.times?.tiles ?? [];
    console.log(`${w}: saved ${file}${tiles.length ? `, slowest tile ${Math.max(...tiles).toFixed(0)} ms` : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`FAILED:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('Review sheets: all drawn.');
