// Renders tools/icons/icon.svg to the PNG icons the website and the Android apps use.
// Usage: npm run icons (needs Chromium; already in cloud sessions). The PNGs are checked in.
//   public/icon-192.png, public/icon-512.png      web app manifest (Add to Home screen)
//   public/icon-maskable-512.png                  the same with room round it, for round masks
//   public/apple-touch-icon.png (180)             iPhone and iPad home screen
//   public/share.png (1200 x 630)                 the picture shown when the link is shared
//   android/res/mipmap-*/ic_launcher.png          the apps' launcher icons
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('../../', import.meta.url).pathname;
const svg = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const square = (size, inset = 0, round = 0) => `<body style="margin:0;background:${inset ? '#2a1d12' : 'transparent'}">
  <div style="width:${size}px;height:${size}px;display:grid;place-items:center;overflow:hidden;border-radius:${round}px">
    <img src="${dataUrl}" style="width:${size - inset * 2}px;height:${size - inset * 2}px;border-radius:${round}px"></div></body>`;
const share = `<body style="margin:0;width:1200px;height:630px;background:radial-gradient(circle at 30% 40%,#3a2a1a,#140d07);display:flex;align-items:center;gap:56px;padding:0 80px;box-sizing:border-box;font-family:serif">
  <img src="${dataUrl}" style="width:440px;height:440px;border-radius:36px;box-shadow:0 20px 60px rgba(0,0,0,.6)">
  <div style="color:#efe4c8"><div style="font-size:104px;letter-spacing:14px;font-variant:small-caps">Zepplins</div>
  <div style="font-size:38px;font-style:italic;color:#d8c79c;margin-top:12px;line-height:1.3">Plot an airship's course across<br>a globe drawn like a 1900s atlas</div></div></body>`;

const jobs = [
  ['public/icon-192.png', 192, square(192)],
  ['public/icon-512.png', 512, square(512)],
  ['public/icon-maskable-512.png', 512, square(512, 52)],
  ['public/apple-touch-icon.png', 180, square(180)],
  ['public/share.png', [1200, 630], share],
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]].map(([d, n]) => [`android/res/mipmap-${d}/ic_launcher.png`, n, square(n, 0, Math.round(n * 0.18))]),
];

const browser = await chromium.launch();
for (const [file, size, html] of jobs) {
  const [w, h] = Array.isArray(size) ? size : [size, size];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  mkdirSync(dirname(root + file), { recursive: true });
  await page.screenshot({ path: root + file, omitBackground: true });
  await page.close();
  console.log(`saved ${file}`);
}
await browser.close();
