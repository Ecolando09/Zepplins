// Runs the world simulation steps (no drawing): terrain, rivers, people.
// Returns everything later steps (lines, labels, tiles) need.
import { makeTerrain } from './terrain.mjs';
import { makeRivers } from './hydro.mjs';
import { makePeople } from './people.mjs';
import { makeNamer } from './names.mjs';
import { halve, latOf } from './grid.mjs';
import { SEED } from './layout.mjs';

export function buildWorld({ W = 4096, seed = SEED, log = console.log } = {}) {
  const H = W / 2;
  let t = Date.now();
  const step = (name) => { log(`  ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); t = Date.now(); };
  const T = makeTerrain(W, H, seed);
  step('terrain');

  // Coarse grids for rivers and people (about 21 nm cells).
  let land = T.land; let height = T.height; let w = W; let h = H;
  while (w > 1024) { land = halve(land, w, h); height = halve(height, w, h); w /= 2; h /= 2; }
  const f = W / w;
  const region = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) region[y * w + x] = T.region[(y * f + (f >> 1)) * W + x * f + (f >> 1)];

  // Rain: wet at the equator and in the westerlies, dry in the horse latitudes and the desert, wettest in the jungle.
  const rain = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const a = Math.abs(latOf(y, h));
    const base = 0.35 + 0.9 * Math.exp(-((a / 12) ** 2)) + 0.6 * Math.exp(-(((a - 50) / 12) ** 2)) - 0.2 * Math.exp(-(((a - 27) / 6) ** 2));
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      rain[i] = Math.max(0.05, base * (region[i] === 1 ? 0.15 : region[i] === 2 ? 1.8 : 1));
    }
  }
  const riverFlow = 45;
  const rivers = makeRivers(w, h, land, height, rain, riverFlow);
  // flow per coarse cell, for people (river towns)
  const flow = new Float32Array(w * h);
  for (const r of rivers) r.pts.forEach(([la, lo], k) => {
    const y = Math.round(((90 - la) / 180) * h - 0.5);
    const x = Math.round(((lo + 180) / 360) * w - 0.5);
    flow[y * w + ((x % w) + w) % w] = Math.max(flow[y * w + ((x % w) + w) % w], r.flow[k]);
  });
  step(`rivers (${rivers.length})`);

  const namer = makeNamer(seed);
  const people = makePeople({ W: w, H: h, land, height, region, flow, riverFlow, namer, seed });
  step(`people (${people.provinces.length} provinces, ${people.cities.length} places, ${people.railways.length} railways, ${people.routes.length} routes)`);
  return { seed, T, coarse: { W: w, H: h, land, height, region }, rivers, riverFlow, people, namer };
}
