// Makes the Zepplins world and writes it to public/world/ (plan section 10, "World data").
//   node tools/worldgen/index.mjs            the full world (about a minute and a half)
//   node tools/worldgen/index.mjs --quick    a half-size world for trying things out
// Output: manifest.json, gazetteer.json, heights.png and packs-<version>/ (base.json for
// levels 0 to 2, and one pack per level-2 tile for levels 3 to 5).
import { mkdirSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { gzipSync, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorld } from './build.mjs';
import { makeGeometry, LINING } from './geometry.mjs';
import { makeLabels } from './labels.mjs';
import { cutTiles, cutEquirect } from './tiler.mjs';
import { halve } from './grid.mjs';
import { SEED, WORLD_VERSION, REGIONS } from './layout.mjs';
import { MAX_LEVEL } from '../../src/render/cube.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const quick = process.argv.includes('--quick');
const outDir = join(root, 'public', 'world');
const log = console.log;

const t0 = Date.now();
log(`Making the world (seed ${SEED}, version ${WORLD_VERSION}${quick ? ', quick' : ''})`);
const world = buildWorld({ W: quick ? 2048 : 4096 });
log('  lines');
const geo = makeGeometry(world);
log('  labels');
const labels = makeLabels(world, geo);
const P = world.people;

// ---------------------------------------------------------------- layers for the tiler
const ALL = [0, MAX_LEVEL];
const layers = [
  { name: 'land', type: 'ring', items: geo.land.map((l) => ({ geom: l.rings, attrs: [l.region, l.kind === 'real' ? 0 : 1] })) },
  { name: 'ice', type: 'ring', items: geo.ice.map((l) => ({ geom: l.rings })) },
  { name: 'nat', type: 'ring', items: geo.nations.flatMap((n) => n.polys.map((rings) => ({ geom: rings, attrs: [n.id, n.colour] }))) },
  { name: 'disp', type: 'ring', items: geo.disputed.map((d) => ({ geom: d.rings, attrs: [d.prov] })) },
  { name: 'lin', type: 'line', items: geo.lining.map((l) => ({ geom: l.pts, attrs: [l.d], levels: l.set === 'far' ? [0, 2] : [3, MAX_LEVEL] })) },
  { name: 'coast', type: 'line', items: geo.coast.map((c) => ({ geom: c.pts, attrs: [c.region, ['real', 'sketch', 'hidden'].indexOf(c.kind)] })) },
  { name: 'bord', type: 'line', items: geo.borders.map((b) => ({ geom: b.pts, attrs: [b.a, b.b] })) },
  { name: 'iceE', type: 'line', items: geo.iceEdge.map((d) => ({ geom: d.pts })) },
  { name: 'drift', type: 'line', items: geo.drift.map((d) => ({ geom: d.pts })) },
  { name: 'riv', type: 'line', items: geo.rivers.map((r) => ({ geom: r.pts, attrs: [r.w, ['solid', 'dash', 'hidden'].indexOf(r.s), r.region], levels: [[3, 2, 1, 0][r.w], MAX_LEVEL] })) },
  { name: 'rail', type: 'line', items: P.railways.map((r) => ({ geom: r.pts, levels: [2, MAX_LEVEL] })) },
  { name: 'route', type: 'line', items: P.routes.map((r) => ({ geom: r.pts, levels: [1, MAX_LEVEL] })) },
  { name: 'cable', type: 'line', items: P.cables.map((r) => ({ geom: r.pts, levels: [2, MAX_LEVEL] })) },
];

const cityById = new Map(P.cities.map((c) => [c.id, c]));
const flags = (c) => (c ? ['port', 'naval', 'fort', 'coaling', 'light', 'mast'].map((f, k) => (c[f] ? 'pnfclm'[k] : '')).join('') : '');
const points = labels.points.map((p) => ({ lat: p.lat, lon: p.lon, level: p.level, attrs: [p.cls, p.text, p.side, flags(cityById.get(p.id))] }));
const paths = labels.paths.map((l) => ({ pts: l.pts, h: l.h ?? 0, levels: l.levels ?? [l.level, MAX_LEVEL], attrs: [l.cls, l.text, l.h ?? 0] }));

log('  tiles');
const tiles = cutTiles({ layers, points, paths, furniture: labels.furniture });

// ---------------------------------------------------------------- packs
rmSync(outDir, { recursive: true, force: true });
const packDir = join(outDir, `packs-${WORLD_VERSION}`);
mkdirSync(packDir, { recursive: true });
const base = {};
const packs = new Map();
for (const [key, t] of tiles) {
  const [face, level, tx, ty] = key.split('/').map(Number);
  delete t.k;
  if (level <= 2) { base[key] = t; continue; }
  const s = 2 ** (level - 2);
  const pk = `${face}-${Math.floor(tx / s)}-${Math.floor(ty / s)}`;
  if (!packs.has(pk)) packs.set(pk, {});
  packs.get(pk)[key] = t;
}
let raw = 0;
let zipped = 0;
let biggest = [0, ''];
const write = (name, obj) => {
  const s = JSON.stringify(obj);
  writeFileSync(join(packDir, name), s);
  const z = gzipSync(s, { level: 9 }).length;
  raw += s.length;
  zipped += z;
  if (z > biggest[0]) biggest = [z, name];
  return z;
};
const baseZ = write('base.json', base);
for (const [pk, obj] of packs) write(`${pk}.json`, obj);

// The whole world as one flat sheet, for the review sheet only (never loaded by the game).
mkdirSync(join(outDir, 'review'), { recursive: true });
writeFileSync(join(outDir, 'review', 'world-4096.json'), JSON.stringify(cutEquirect({ layers, points, paths, furniture: labels.furniture, width: 4096, level: 1 })));

// ---------------------------------------------------------------- heights (2048 × 1024, feet / 50 in red and green)
let hW = world.T.W;
let hH = world.T.H;
let hgt = world.T.height;
while (hW > 2048) { hgt = halve(hgt, hW, hH); hW /= 2; hH /= 2; }
const heightsPng = png(hW, hH, (x, y) => {
  const v = Math.max(0, Math.min(65535, Math.round(hgt[y * hW + x] / 50)));
  return [v >> 8, v & 255, 0];
});
writeFileSync(join(outDir, 'heights.png'), heightsPng);

// ---------------------------------------------------------------- gazetteer
const gazetteer = {
  version: WORLD_VERSION,
  nations: P.nations.map((n) => ({ id: n.id, name: n.name, colour: n.colour, alliance: n.alliance, empire: !!n.empire, capital: n.capitalCity })),
  places: P.cities.map((c) => ({ id: c.id, name: c.name, lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), kind: c.kind, nation: c.nation, flags: flags(c) })),
  peaks: P.peaks.map((p) => ({ lat: +p.lat.toFixed(3), lon: +p.lon.toFixed(3), ft: p.ft, region: p.region })),
  havens: P.havens.map((h) => ({ name: h.name, lat: +h.lat.toFixed(3), lon: +h.lon.toFixed(3), region: h.region, hidden: true })),
  routes: P.routes.map((r) => ({ from: r.from, to: r.to, nm: r.nm })),
  seas: labels.names.seas,
  ranges: labels.names.ranges,
  regions: REGIONS.map((r) => ({ id: r.id, key: r.key, known: r.known })),
};
writeFileSync(join(outDir, 'gazetteer.json'), JSON.stringify(gazetteer));

const manifest = {
  version: WORLD_VERSION,
  seed: SEED,
  made: new Date().toISOString().slice(0, 10),
  packs: `packs-${WORLD_VERSION}`,
  maxLevel: MAX_LEVEL,
  basePack: 'base.json',
  lining: LINING,
  heights: { file: 'heights.png', width: hW, height: hH, scaleFt: 50 },
  regions: gazetteer.regions,
};
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1));

const dirSize = (d) => readdirSync(d).reduce((s, f) => s + (f === 'review' ? 0 : statSync(join(d, f)).isDirectory() ? dirSize(join(d, f)) : statSync(join(d, f)).size), 0);
const mb = (b) => `${(b / 1e6).toFixed(2)} MB`;
const startZ = baseZ + heightsPng.length + gzipSync(JSON.stringify(gazetteer)).length;
log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${tiles.size} tiles in ${packs.size + 1} packs`);
log(`  on disk ${mb(dirSize(outDir))}; compressed over the network ${mb(zipped + heightsPng.length)} in all`);
log(`  before the globe is usable (base pack, heights, gazetteer): ${mb(startZ)} (budget 3 MB); whole world budget 25 MB`);
log(`  biggest pack ${biggest[1]} ${mb(biggest[0])} compressed; raw JSON ${mb(raw)}`);

// ---------------------------------------------------------------- a small PNG writer (RGB, 8 bits)
function png(w, h, px) {
  const rowLen = w * 3 + 1;
  const data = Buffer.alloc(rowLen * h);
  for (let y = 0; y < h; y++) {
    data[y * rowLen] = 1; // "sub" filter: each byte minus the one to its left
    let prev = [0, 0, 0];
    for (let x = 0; x < w; x++) {
      const c = px(x, y);
      for (let k = 0; k < 3; k++) data[y * rowLen + 1 + x * 3 + k] = (c[k] - prev[k]) & 255;
      prev = c;
    }
  }
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(tb));
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(data, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
