// Review sheets (plan section 10, item 9): the real painter on flat paper, for checking
// the look and for the owner to choose between styles.
//   ?sheet=world            the whole world, flat (latitude-longitude), at whole-globe detail
//   ?sheet=<close-up name>  a block of real globe tiles, e.g. ?sheet=home&style=B
//   ?sheet=index            a list of them
// Tools/tests/sheets.mjs screenshots them all into a folder.
import '@fontsource/old-standard-tt/400.css';
import '@fontsource/old-standard-tt/400-italic.css';
import '@fontsource/old-standard-tt/700.css';
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import '@fontsource/im-fell-english-sc/400.css';
import '@fontsource/playfair-display-sc/400.css';
import '@fontsource/pinyon-script/400.css';
import { paintTile } from './render/painter.js';
import { STYLES, DEFAULT_STYLE } from './render/style.js';
import { tileAt, tileProjection, equirectProjection, TILE_PX } from './render/cube.js';

// The six close-ups the plan asks for (milestone 1), each a block of tiles on one cube face.
export const CLOSEUPS = {
  home: { title: 'The home coast', at: [43, -9], level: 4, cols: 3, rows: 2 },
  mountains: { title: 'The great range and its passes', at: [33, 67], level: 4, cols: 3, rows: 2 },
  islands: { title: 'The island chain', at: [32, -90], level: 4, cols: 3, rows: 2 },
  ocean: { title: 'An ocean with steamship routes', at: [15, -6], level: 3, cols: 3, rows: 2 },
  polar: { title: 'The northern ice', at: [80, -20], level: 3, cols: 3, rows: 2 },
  unexplored: { title: 'An unexplored coast', at: [-25, 109], level: 4, cols: 3, rows: 2 },
};

const params = new URLSearchParams(location.search);
const name = params.get('sheet') || 'index';
const styleKey = (params.get('style') || DEFAULT_STYLE).toUpperCase();
const style = STYLES[styleKey] || STYLES[DEFAULT_STYLE];

document.title = `Zepplins: review sheet ${name}${name === 'index' ? '' : ` (${style.title})`}`;
document.body.innerHTML = '';
document.body.className = 'sheet-page';
Object.assign(document.body.style, { overflow: 'auto', background: '#2b2119', color: '#efe4c8', margin: '0', padding: '16px', font: "15px 'Old Standard TT', Georgia, serif" });

async function fonts() {
  const want = [
    "16px 'Old Standard TT'", "italic 16px 'Old Standard TT'", "16px 'IM Fell English'", "italic 16px 'IM Fell English'",
    "16px 'IM Fell English SC'", "16px 'Playfair Display SC'", "16px 'Pinyon Script'",
  ];
  await Promise.all(want.map((f) => document.fonts.load(f).catch(() => null)));
}

async function heights(manifest) {
  const img = new Image();
  img.src = `world/${manifest.heights.file}`;
  await img.decode();
  const { width: w, height: h } = manifest.heights;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const ft = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) ft[i] = ((d[i * 4] << 8) | d[i * 4 + 1]) * manifest.heights.scaleFt;
  return {
    height(lat, lon) {
      const fx = ((lon + 180) / 360) * w - 0.5;
      const fy = Math.max(0, Math.min(h - 1.001, ((90 - lat) / 180) * h - 0.5));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const xa = ((x0 % w) + w) % w;
      const xb = (xa + 1) % w;
      const a = ft[y0 * w + xa] * (1 - tx) + ft[y0 * w + xb] * tx;
      const b = ft[(y0 + 1) * w + xa] * (1 - tx) + ft[(y0 + 1) * w + xb] * tx;
      return a * (1 - ty) + b * ty;
    },
  };
}

const packs = new Map();
async function pack(manifest, file) {
  if (!packs.has(file)) packs.set(file, fetch(`world/${manifest.packs}/${file}`).then((r) => (r.ok ? r.json() : {})));
  return packs.get(file);
}
async function tileData(manifest, face, level, tx, ty) {
  if (level <= 2) return (await pack(manifest, manifest.basePack))[`${face}/${level}/${tx}/${ty}`];
  const s = 2 ** (level - 2);
  return (await pack(manifest, `${face}-${Math.floor(tx / s)}-${Math.floor(ty / s)}.json`))[`${face}/${level}/${tx}/${ty}`];
}

function caption(text) {
  const p = document.createElement('p');
  p.textContent = text;
  p.style.margin = '0 0 10px';
  document.body.append(p);
}

async function start() {
  if (name === 'index') {
    caption('Zepplins review sheets. Pick one; add &style=A, B or C to compare looks.');
    const ul = document.createElement('ul');
    for (const k of ['world', ...Object.keys(CLOSEUPS)]) {
      for (const s of Object.keys(STYLES)) {
        const li = document.createElement('li');
        li.innerHTML = `<a style="color:#e9c98a" href="?sheet=${k}&style=${s}">${k}, style ${s} (${STYLES[s].title})</a>`;
        ul.append(li);
      }
    }
    document.body.append(ul);
    window.__sheetReady = true;
    return;
  }
  const manifest = await (await fetch('world/manifest.json')).json();
  const [terrain] = await Promise.all([heights(manifest), fonts()]);
  const canvas = document.createElement('canvas');
  canvas.id = 'sheet';
  const ctx = canvas.getContext('2d');
  const t0 = performance.now();
  const times = [];

  if (name === 'world') {
    const width = 4096;
    const data = await (await fetch('world/review/world-4096.json')).json();
    canvas.width = width;
    canvas.height = width / 2;
    caption(`The whole world, flat, as printed at whole-globe detail · style ${style.name} (${style.title})`);
    document.body.append(canvas);
    paintTile(ctx, data, { proj: equirectProjection(width), level: 1, style, terrain });
  } else {
    const c = CLOSEUPS[name];
    if (!c) throw new Error(`no sheet called ${name}`);
    const centre = tileAt({ lat: c.at[0], lon: c.at[1] }, c.level);
    const n = 2 ** c.level;
    const tx0 = Math.max(0, Math.min(n - c.cols, centre.tx - Math.floor(c.cols / 2)));
    const ty0 = Math.max(0, Math.min(n - c.rows, centre.ty - Math.floor(c.rows / 2)));
    canvas.width = c.cols * TILE_PX;
    canvas.height = c.rows * TILE_PX;
    caption(`${c.title} · ${c.cols * c.rows} tiles at level ${c.level} · style ${style.name} (${style.title})`);
    document.body.append(canvas);
    for (let j = 0; j < c.rows; j++) {
      for (let i = 0; i < c.cols; i++) {
        const tx = tx0 + i;
        const ty = ty0 + j;
        const data = (await tileData(manifest, centre.face, c.level, tx, ty)) || {};
        const t = performance.now();
        ctx.save();
        ctx.translate(i * TILE_PX, j * TILE_PX);
        ctx.beginPath();
        ctx.rect(0, 0, TILE_PX, TILE_PX);
        ctx.clip();
        paintTile(ctx, data, {
          proj: tileProjection(centre.face, c.level, tx, ty), level: c.level, style, terrain, tileOrigin: [tx * TILE_PX, ty * TILE_PX],
        });
        ctx.restore();
        times.push(performance.now() - t);
      }
    }
  }
  window.__sheetReady = true;
  window.__sheetTimes = { total: performance.now() - t0, tiles: times };
}

start().catch((e) => {
  caption(`Could not draw the sheet: ${e.message}`);
  console.error(e);
  window.__sheetReady = true;
});
