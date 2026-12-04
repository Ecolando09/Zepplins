// Milestone 5 browser test: the PSG1 and phone apps' copies of the game, and the one career they
// share through the app's save bridge (plan section 12). What a cloud session can check:
//   - the PSG1 build at 620 x 540, served as the app serves it, with the network cut off: PSG1
//     mode from the start, light settings, and a whole voyage played with the app's own buttons
//     (window.zepplinsPad), time and fuel as the slate predicted;
//   - the phone build with the network cut off, opening the same career through a stand-in for
//     the app's save bridge, and offering a newer app when the server has one;
//   - the website in the app (the same bridge) opening that career too; a save from a newer
//     version is not opened or overwritten, and says so;
//   - the website's manifest and icons, and "Get the Android app" on Android browsers.
// It cannot check the real PSG1 or a real phone: the owner does (see the milestone report).
// Needs npm run build, build:app and build:psg1 first (run-all.mjs does them).
// Usage: node tools/tests/apps.mjs
import { createRequire } from 'node:module';
import { mkdirSync, existsSync } from 'node:fs';
import { serveDist } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const here = new URL('../../', import.meta.url).pathname;
for (const d of ['dist', 'dist-app', 'dist-psg1']) {
  if (!existsSync(`${here}${d}/index.html`)) { console.error(`No ${d}/: run npm run build, build:app and build:psg1 first`); process.exit(1); }
}
const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const web = await serveDist(0);
const psg1 = await serveDist(0, { dir: 'dist-psg1', prefix: '/' });
const phone = await serveDist(0, { dir: 'dist-app', prefix: '/' });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); return ok; };
const pause = (page, ms = 80) => page.waitForTimeout(ms);
const close = (a, b, share) => Math.abs(a - b) <= Math.abs(b) * share;
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 15; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';

/** A context like one of the apps: the save bridge stand-in, holding `store`; the network cut off except `allow`. */
async function appContext({ viewport, ua, store = {}, allow, fake = {} }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, userAgent: ua, hasTouch: !!fake.touch });
  await context.addInitScript((data) => {
    const m = new Map(Object.entries(data));
    // as the app's @JavascriptInterface: synchronous get and set of strings
    window.ZepplinsSave = { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, dump: () => Object.fromEntries(m) };
  }, store);
  const blocked = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (fake[url]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fake[url]) });
    if (allow.some((a) => url.startsWith(a)) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    blocked.push(url);
    return route.abort('internetdisconnected');
  });
  context.blocked = blocked;
  return context;
}
async function open(context, url, label) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  page.errors = errors;
  page.label = label;
  return page;
}
const career = (page) => page.evaluate(() => {
  const { game } = window.__game;
  return { mode: game.mode, port: game.port?.name, engraved: game.engraved.length, t: game.t };
});
const dump = (page) => page.evaluate(() => window.ZepplinsSave.dump());

let store = {};
try {
  // ================================================================ the PSG1 app's copy, offline, played with the app's buttons
  {
    const context = await appContext({
      viewport: { width: 620, height: 540 },
      ua: `${ANDROID_UA} ZepplinsApp/1 ZepplinsPSG1/1`,
      allow: [psg1.url],
    });
    const page = await open(context, `${psg1.url}/index.html?debug`, 'psg1');
    const look = await page.evaluate(() => ({
      psg1: document.body.classList.contains('psg1'),
      viewport: document.querySelector('meta[name=viewport]').content,
      light: window.__game.globe.light,
      ratio: window.__game.globe.renderer.getPixelRatio(),
      strip: getComputedStyle(document.querySelector('.strip')).display,
      tray: getComputedStyle(document.querySelector('.tray')).display,
      helm: getComputedStyle(document.querySelector('.helm')).display,
      manifest: !!document.querySelector('link[rel=manifest]'),
      where: window.ZepplinsSave ? 'bridge' : 'none',
    }));
    check(look.psg1, 'psg1: the PSG1 build did not start in PSG1 mode');
    check(/width=620/.test(look.viewport), `psg1: the page is not fixed at 620 px wide (${look.viewport})`);
    check(look.light && look.ratio <= 1.25, `psg1: not on the lighter settings (light ${look.light}, pixel ratio ${look.ratio})`);
    check(look.strip === 'block' && look.tray === 'none' && look.helm === 'none', `psg1: the screen is not the PSG1 layout (strip ${look.strip}, tray ${look.tray}, helm ${look.helm})`);
    check(!look.manifest, 'psg1: the app copy links a web app manifest');

    // the app's buttons, as MainActivity passes them: window.zepplinsPad.set(buttons, axes, true)
    const state = { b: new Array(17).fill(0), a: [0, 0, 0, 0] };
    const send = () => page.evaluate(([b, a]) => window.zepplinsPad.set(b, a, true), [state.b, state.a]);
    const PAD = { A: 1, B: 0, X: 3, Y: 2, L: 4, R: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 }; // the standard order MainActivity uses
    const press = async (i) => { state.b[i] = 1; await send(); await pause(page, 120); state.b[i] = 0; await send(); await pause(page, 120); };
    const stick = async (x, y) => { state.a[0] = x; state.a[1] = y; await send(); };
    const screenOf = (p) => page.evaluate((p) => { window.__game.drawNow(); const s = window.__game.globe.project(p); return [s.x, s.y]; }, p);
    const steerTo = async (p) => {
      for (let i = 0; i < 160; i++) {
        const [x, y] = await screenOf(p);
        const dx = x - 310;
        const dy = y - 270;
        const n = Math.hypot(dx, dy);
        if (n < 6) break;
        const k = Math.max(0.6, Math.min(1, n / 120));
        await stick((dx / n) * k, (dy / n) * k);
        await pause(page, 60);
        await stick(0, 0);
        await pause(page, 30);
      }
      await stick(0, 0);
    };
    const to = await page.evaluate(() => window.__game.game.masts.find((m) => m.name === 'Skausyuld'));
    await press(PAD.B); // wakes the pad
    await press(PAD.SELECT); // to the ship
    await press(PAD.A); // waypoint 1
    await steerTo(to);
    await press(PAD.A); // waypoint 2, on the mast
    const course = await page.evaluate(() => window.__game.plot.course);
    const dEnd = course[1] ? await page.evaluate(([a, b]) => window.__game.geo.distance(a, b), [course[1], to]) : 999;
    check(course.length === 2 && dEnd < 1, `psg1: plotted ${course.length} waypoints, the last ${dEnd.toFixed(1)} nm from the mast`);
    await pause(page, 600);
    const forecast = await page.evaluate(() => window.__game.bridge.forecast);
    await press(PAD.START);
    await page.screenshot({ path: `${out}apps-psg1-helm.png` });
    await press(PAD.A); // cast off
    let s = await page.evaluate(() => ({ mode: window.__game.game.mode, menu: window.__game.bridge.menu.open() }));
    check(s.mode === 'flying' && !s.menu, `psg1: START, A: ${s.mode}, menu ${s.menu}`);
    await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 600 && g.game.voyage && !g.game.voyage.final; i++) g.step(600); });
    const v = await page.evaluate(() => ({ ...window.__game.game.voyage, track: null }));
    if (check(v.final, 'psg1: never reached the mast')) {
      const hours = (v.finalT - v.departed) / 3600;
      const fuel = v.fuelStart - v.finalFuel;
      check(close(hours, forecast.wind.hours, 0.03) && close(fuel, forecast.wind.fuel, 0.03), `psg1: flew ${hours.toFixed(2)} h / ${fuel.toFixed(3)} t; the slate predicted ${forecast.wind.hours.toFixed(2)} h / ${forecast.wind.fuel.toFixed(3)} t`);
      console.log(`psg1 app: predicted ${forecast.wind.hours.toFixed(2)} h / ${forecast.wind.fuel.toFixed(3)} t, flew ${hours.toFixed(2)} h / ${fuel.toFixed(3)} t`);
    }
    await press(PAD.DOWN); await press(PAD.DOWN); // to Slow
    await page.evaluate(() => window.__game.step(60));
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}apps-psg1-arriving.png` });
    await press(PAD.START);
    await press(PAD.A); // moor
    s = await career(page);
    check(s.mode === 'port' && s.port === 'Skausyuld', `psg1: START, A over the mast left the ship ${s.mode} at ${s.port}`);
    await page.screenshot({ path: `${out}apps-psg1-log.png` });
    await press(PAD.A); // close the log page
    // Back on the phone/PSG1: with nothing open the app is left; with the helm open, it closes
    await press(PAD.START);
    check(await page.evaluate(() => window.zepplinsBack() === true && !window.__game.bridge.menu.open()), 'psg1: Back did not close the helm');
    check(await page.evaluate(() => window.zepplinsBack() === false), 'psg1: Back with nothing open did not let the app close');
    store = await dump(page);
    const saved = JSON.parse(store['zepplins.game'] || 'null');
    check(saved?.format === 1 && saved.data?.port, 'psg1: the career was not saved through the app bridge');
    check(!context.blocked.length, `psg1: the PSG1 copy tried to reach the network: ${context.blocked.join(', ')}`);
    check(!page.errors.length, `psg1: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }

  // ================================================================ the phone app's copy, offline: the same career
  {
    const context = await appContext({
      viewport: { width: 844, height: 390 },
      ua: `${ANDROID_UA} ZepplinsApp/1`,
      store,
      allow: [phone.url],
      fake: { 'https://play.latlas.lol/zepplins/downloads/zepplins.json': { versionCode: 2, versionName: '1.1', size: 1 }, touch: true },
    });
    const page = await open(context, `${phone.url}/index.html?debug`, 'phone');
    const s = await career(page);
    check(s.mode === 'port' && s.port === 'Skausyuld' && s.engraved === 1, `phone: the offline copy opened ${s.mode} at ${s.port} with ${s.engraved} airship lines, not the PSG1's career`);
    check(!(await page.evaluate(() => document.body.classList.contains('psg1'))), 'phone: the phone copy is in PSG1 mode');
    await page.waitForSelector('.notices .getapp', { timeout: 5000 }).catch(() => {});
    check(/newer app/.test((await page.textContent('.notices').catch(() => '')) || ''), 'phone: no offer of the newer app the server has');
    check(!(await page.evaluate(() => !!document.querySelector('link[rel=manifest]'))), 'phone: the app copy links a web app manifest');
    const painted = await page.waitForFunction(() => window.__game.globe.stats().textures >= 8, null, { timeout: 20000 }).then(() => true, () => false);
    check(painted, 'phone: the offline copy painted no map tiles');
    await page.evaluate(() => window.__game.drawNow());
    await page.screenshot({ path: `${out}apps-phone-offline.png` });
    // a move here is saved through the bridge too
    await page.evaluate(() => { const { plot, game } = window.__game; plot.addWaypoint(game.ship); plot.addWaypoint({ lat: 51, lon: 3 }); });
    await page.click('.helm .go');
    await page.evaluate(() => window.__game.step(1200));
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    store = await dump(page);
    check(JSON.parse(store['zepplins.game']).data.mode === 'flying', 'phone: casting off was not saved through the bridge');
    check(context.blocked.every((u) => u.startsWith('https://play.latlas.lol/')), `phone: unexpected requests: ${context.blocked.join(', ')}`);
    check(!page.errors.length, `phone: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }

  // ================================================================ the live site inside the app: the same career again
  {
    const context = await appContext({ viewport: { width: 1280, height: 800 }, ua: `${ANDROID_UA} ZepplinsApp/1`, store, allow: [web.url] });
    const page = await open(context, `${web.url}/zepplins/?debug`, 'site in app');
    const s = await career(page);
    check(s.mode === 'flying', `site in app: opened ${s.mode}, not the voyage begun offline`);
    check(!page.errors.length, `site in app: console errors: ${page.errors.join(' | ')}`);
    await context.close();
  }

  // ================================================================ a save from a newer version
  {
    const future = JSON.stringify({ format: 99, saved: 0, data: { version: 99 } });
    const context = await appContext({ viewport: { width: 1280, height: 800 }, ua: `${ANDROID_UA} ZepplinsApp/1`, store: { 'zepplins.game': future }, allow: [web.url] });
    const page = await open(context, `${web.url}/zepplins/?debug`, 'newer');
    const s = await career(page);
    check(s.mode === 'port' && s.port === 'Skaldby', `newer: did not start afresh (${s.mode} at ${s.port})`);
    check(/newer Zepplins/.test((await page.textContent('.notices').catch(() => '')) || ''), 'newer: no note about the newer save');
    await page.evaluate(() => { const { plot, game } = window.__game; plot.addWaypoint(game.ship); plot.addWaypoint({ lat: 45, lon: -5 }); });
    await page.click('.helm .go');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    check((await dump(page))['zepplins.game'] === future, 'newer: the newer save was written over');
    await page.screenshot({ path: `${out}apps-newer-save.png` });
    await context.close();
  }

  // ================================================================ the website: manifest, icons, the Android app link
  {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, userAgent: ANDROID_UA, isMobile: true, hasTouch: true });
    const page = await open(context, `${web.url}/zepplins/?debug`, 'android browser');
    const link = await page.getAttribute('.notices .getapp a', 'href').catch(() => null);
    check(link === './downloads/zepplins.apk', `android browser: no "Get the Android app" link (${link})`);
    const m = await page.evaluate(async () => {
      const href = document.querySelector('link[rel=manifest]')?.href;
      const man = await fetch(href).then((r) => r.json());
      const icons = await Promise.all(man.icons.map((i) => fetch(new URL(i.src, href)).then((r) => r.status)));
      const apple = await fetch(document.querySelector('link[rel=apple-touch-icon]').href).then((r) => r.status);
      return { name: man.name, display: man.display, start: man.start_url, icons, apple };
    });
    check(m.name === 'Zepplins' && m.display === 'fullscreen' && m.start === './', `website: manifest ${JSON.stringify(m)}`);
    check(m.icons.every((st) => st === 200) && m.apple === 200, `website: icons missing (${m.icons}, apple ${m.apple})`);
    check(!page.errors.length, `android browser: console errors: ${page.errors.join(' | ')}`);
    await page.screenshot({ path: `${out}apps-android-browser.png` });
    await context.close();
  }
} finally {
  await browser.close();
  web.close(); psg1.close(); phone.close();
}
if (failures.length) {
  console.error('APPS TEST FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`apps test passed; screenshots in ${out}`);
