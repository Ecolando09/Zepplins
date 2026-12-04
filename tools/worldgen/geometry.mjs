// The map's lines and areas, worked out from the grids: land (real and, for unexplored
// regions, a deliberately wrong sketch), coasts, the lines that follow the coast out to
// sea, nations and their borders, disputed provinces, ice, rivers. Every feature is in
// [lat, lon] degrees and carries the region it belongs to.
import { createNoise3D } from 'simplex-noise';
import { makeRng } from '../../src/sim/rng.js';
import { distance, toVec } from '../../src/sim/geo.js';
import { blur, distanceField, halve, latOf, lonOf, sample } from './grid.mjs';
import { chaikin, contourPolygons, contourLines, splitRing, simplify, toLatLon, atGrid } from './lines.mjs';
import { REGIONS } from './layout.mjs';

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Distances (nm) of the fine lines that follow the coast out to sea: "far" for the
// whole-world levels (0 to 2), "near" for close views (3 to 5).
export const LINING = { far: [12, 28, 50], near: [4, 9, 16, 26] };

const ringToLL = (ring, W, H, passes = 2) => toLatLon(chaikin(simplify(ring, 0.35), true, passes), W, H);
const lineToLL = (line, W, H, passes = 2) => toLatLon(chaikin(simplify(line, 0.35), false, passes), W, H);

export function makeGeometry(world, log = console.log) {
  const { T, coarse, rivers: rawRivers, people, seed } = world;
  const { W, H } = T;
  const N = W * H;
  const rng = makeRng(seed, 'geometry');
  const noise = createNoise3D(rng);
  const noise2 = createNoise3D(rng);
  const cw = coarse.W;
  const ch = coarse.H;
  let t = Date.now();
  const step = (name) => { log(`    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); t = Date.now(); };

  // ---------------------------------------------------------------- the sketch coast of unexplored regions
  // How far (nm) each coarse cell is inside an unexplored region: the sketch error grows from 0 at its edge.
  const inside = distanceField(cw, ch, (i) => coarse.region[i] === 0 && coarse.land[i] > 0);
  const warpAmp = 3.2; // degrees
  const blurred = blur(T.land, W, H, Math.round(W / 512), 2);
  const shown = new Float32Array(N); // the land field as first printed: real where charted, sketch elsewhere
  for (let y = 0; y < H; y++) {
    const lat = latOf(y, H);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (T.region[i] === 0) { shown[i] = T.land[i]; continue; }
      const lon = lonOf(x, W);
      const w = smoothstep(0, 220, sample(inside, cw, ch, lat, lon));
      if (w <= 0) { shown[i] = T.land[i]; continue; }
      const [px, py, pz] = toVec({ lat, lon });
      // a broad error (the whole coast a little out) plus a closer one (capes and bays in the wrong place)
      const dLat = warpAmp * (0.6 * noise(px * 1.6, py * 1.6, pz * 1.6) + 0.5 * noise(px * 6, py * 6, pz * 6));
      const dLon = (warpAmp * (0.6 * noise2(px * 1.6, py * 1.6, pz * 1.6) + 0.5 * noise2(px * 6, py * 6, pz * 6))) / Math.max(0.3, Math.cos((lat * Math.PI) / 180));
      const warped = sample(blurred, W, H, lat + dLat, lon + dLon) + 0.04;
      shown[i] = T.land[i] * (1 - w) + warped * w;
    }
  }
  step('sketch field');

  // ---------------------------------------------------------------- land areas, per region
  // Each region's mask is grown by a cell so neighbouring regions overlap instead of leaving a hairline.
  const regionNear = (r) => {
    const m = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (T.region[i] === r) m[i] = 1;
    for (let pass = 0; pass < 1; pass++) {
      const g = Uint8Array.from(m);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (m[i]) continue;
        if (m[y * W + ((x + 1) % W)] || m[y * W + ((x - 1 + W) % W)] || (y > 0 && m[i - W]) || (y < H - 1 && m[i + W])) g[i] = 1;
      }
      m.set(g);
    }
    return m;
  };
  const land = []; // { region, kind: 'real' | 'sketch', rings: [[[lat, lon]...]...] } – each entry one polygon (outer ring + holes)
  const polys = (field, mask) => {
    const f = new Float32Array(N);
    for (let i = 0; i < N; i++) f[i] = mask[i] ? field[i] : Math.min(field[i], -0.05);
    return contourPolygons(f, W, H, 0)
      .map((poly) => poly.filter((ring) => ring.length > 6).map((ring) => ringToLL(ring, W, H)))
      .filter((poly) => poly.length);
  };
  for (const R of REGIONS) {
    const mask = regionNear(R.id);
    for (const rings of polys(T.land, mask)) land.push({ region: R.id, kind: 'real', rings });
    if (!R.known) for (const rings of polys(shown, mask)) land.push({ region: R.id, kind: 'sketch', rings });
  }
  step(`land (${land.length} polygons)`);

  // ---------------------------------------------------------------- coasts
  const regionAt = (gx, gy) => T.region[Math.min(H - 1, Math.max(0, Math.floor(gy))) * W + ((Math.floor(gx) % W) + W) % W];
  const coast = []; // { region, kind: 'real' | 'sketch' | 'hidden', pts }
  const addCoast = (field, pick) => {
    for (const poly of contourPolygons(field, W, H, 0)) {
      for (const ring of poly) {
        if (ring.length < 7) continue;
        // cut the ring wherever it passes from one region to another
        const runs = [];
        let cur = null;
        let curR = -1;
        for (let k = 0; k + 1 < ring.length; k++) {
          const [a, b] = [ring[k], ring[k + 1]];
          const onEdge = (p) => p[0] <= 1e-6 || p[1] <= 1e-6 || p[0] >= W - 1e-6 || p[1] >= H - 1e-6;
          if (onEdge(a) && onEdge(b)) { cur = null; continue; }
          const r = regionAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          if (!cur || r !== curR) { runs.push((cur = { r, pts: [a] })); curR = r; }
          cur.pts.push(b);
        }
        if (runs.length > 1 && runs[0].r === runs.at(-1).r && runs[0].pts[0] === ring[0] && runs.at(-1).pts.at(-1) === ring.at(-1)) {
          const last = runs.pop();
          runs[0].pts = last.pts.concat(runs[0].pts.slice(1));
        }
        const closed = runs.length === 1 && runs[0].pts.length === ring.length;
        for (const run of runs) {
          const kind = pick(run.r);
          if (!kind || run.pts.length < 2) continue;
          const pts = closed ? ringToLL(run.pts, W, H) : lineToLL(run.pts, W, H);
          coast.push({ region: run.r, kind, pts });
        }
      }
    }
  };
  addCoast(shown, (r) => (r === 0 ? 'real' : 'sketch'));
  addCoast(T.land, (r) => (r === 0 ? null : 'hidden'));
  step(`coasts (${coast.length} lines)`);

  // ---------------------------------------------------------------- lining: lines following the coast out to sea
  const lining = [];
  {
    // Worked out on a half-size grid (about 10 nm cells) for the far lines, full size for the near ones.
    const fromShown = (field, w, h) => distanceField(w, h, (i) => field[i] > 0);
    const half = halve(shown, W, H);
    const dFar = fromShown(half, W / 2, H / 2);
    const dNear = fromShown(shown, W, H);
    const make = (D, w, h, d, set) => {
      for (const line of contourLines(D, w, h, d, ([x, y]) => Math.abs(90 - (y / h) * 180) < 75)) {
        if (line.length < 5) continue;
        lining.push({ set, d, pts: lineToLL(line, w, h) });
      }
    };
    for (const d of LINING.far) make(dFar, W / 2, H / 2, d, 'far');
    for (const d of LINING.near) make(dNear, W, H, d, 'near');
  }
  step(`lining (${lining.length} lines)`);

  // ---------------------------------------------------------------- nations, borders and disputed provinces (coarse grid)
  const nations = [];
  const borders = [];
  const disputed = [];
  {
    const P = people;
    const n = cw * ch;
    const ext = new Int16Array(n).fill(-1);
    const q = [];
    for (let i = 0; i < n; i++) {
      if (coarse.land[i] > 0 && coarse.region[i] === 0) {
        ext[i] = P.nationOfCell(i);
        if (ext[i] >= 0) q.push(i);
      }
    }
    // Carry each nation a few cells out to sea, so its wash reaches the coast (the painter clips it to the land).
    const dist = new Uint8Array(n);
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      if (dist[i] >= 4) continue;
      const x = i % cw;
      const y = (i - x) / cw;
      for (const j of [y * cw + ((x + 1) % cw), y * cw + ((x - 1 + cw) % cw), i - cw, i + cw]) {
        if (j < 0 || j >= n || ext[j] >= 0 || coarse.land[j] > 0) continue;
        ext[j] = ext[i];
        dist[j] = dist[i] + 1;
        q.push(j);
      }
    }
    // Borders are drawn on a finer grid than the provinces were made on, read through a
    // small warp, so they wander like real borders instead of running in smooth curves.
    const fw = Math.min(W, 2048);
    const fh = fw / 2;
    const fid = new Int16Array(fw * fh);
    for (let y = 0; y < fh; y++) {
      const lat = latOf(y, fh);
      for (let x = 0; x < fw; x++) {
        const lon = lonOf(x, fw);
        const [px, py, pz] = toVec({ lat, lon });
        const wl = 0.28 * noise(px * 9, py * 9, pz * 9) + 0.14 * noise(px * 27, py * 27, pz * 27) + 0.08 * noise(px * 75, py * 75, pz * 75);
        const wo = 0.28 * noise2(px * 9, py * 9, pz * 9) + 0.14 * noise2(px * 27, py * 27, pz * 27) + 0.08 * noise2(px * 75, py * 75, pz * 75);
        const cy = Math.max(0, Math.min(ch - 1, Math.round(((90 - (lat + wl)) / 180) * ch - 0.5)));
        const cx = ((Math.round(((lon + wo / Math.max(0.3, Math.cos((lat * Math.PI) / 180)) + 180) / 360) * cw - 0.5) % cw) + cw) % cw;
        fid[y * fw + x] = ext[cy * cw + cx];
      }
    }
    const idAround = (gx, gy) => {
      const ids = new Set();
      const cx = Math.round(gx - 0.5);
      const cy = Math.round(gy - 0.5);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const y = cy + dy;
        if (y < 0 || y >= fh) continue;
        ids.add(fid[y * fw + (((cx + dx) % fw) + fw) % fw]);
      }
      return ids;
    };
    const landAt = ([gx, gy]) => sample(coarse.land, cw, ch, 90 - (gy / fh) * 180, (gx / fw) * 360 - 180);
    for (const nat of P.nations) {
      const m = new Float32Array(fw * fh);
      for (let i = 0; i < fw * fh; i++) m[i] = fid[i] === nat.id ? 1 : 0;
      const f = blur(m, fw, fh, 1, 1);
      const rings = contourPolygons(f, fw, fh, 0.5).map((poly) => poly.filter((r) => r.length > 4).map((r) => ringToLL(r, fw, fh, 2))).filter((p) => p.length);
      nations.push({ id: nat.id, colour: nat.colour, polys: rings });
      const keep = (g) => {
        if (landAt(g) < -0.04) return false;
        for (const other of idAround(g[0], g[1])) if (other > nat.id) return true;
        return false;
      };
      for (const line of contourLines(f, fw, fh, 0.5, keep)) {
        if (line.length < 3) continue;
        const mid = line[Math.floor(line.length / 2)];
        const other = Math.max(...[...idAround(mid[0], mid[1])].filter((k) => k !== nat.id));
        borders.push({ a: nat.id, b: other, pts: lineToLL(line, fw, fh, 2) });
      }
    }
    for (const d of P.disputed) {
      const m = new Float32Array(n);
      for (let i = 0; i < n; i++) m[i] = P.prov[i] === d ? 1 : 0;
      const f = blur(m, cw, ch, 1, 1);
      for (const poly of contourPolygons(f, cw, ch, 0.5)) disputed.push({ prov: d, rings: poly.map((r) => ringToLL(r, cw, ch, 3)) });
    }
  }
  step(`nations (${nations.length}), borders (${borders.length}), disputed (${disputed.length})`);

  // ---------------------------------------------------------------- polar ice and the limit of drift ice
  const ice = [];
  const drift = [];
  const iceEdge = [];
  {
    const f = new Float32Array(cw * ch);
    const g = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      const lat = latOf(y, ch);
      for (let x = 0; x < cw; x++) {
        const [px, py, pz] = toVec({ lat, lon: lonOf(x, cw) });
        const wob = noise(px * 3, py * 3, pz * 3) * 2.2 + noise2(px * 9, py * 9, pz * 9) * 0.6;
        const lim = lat > 0 ? 77 : 71;
        f[y * cw + x] = Math.abs(lat) - (lim + wob);
        g[y * cw + x] = Math.abs(lat) - ((lat > 0 ? 66 : 60) + 2.5 * noise2(px * 2, py * 2, pz * 2));
      }
    }
    for (const poly of contourPolygons(f, cw, ch, 0)) ice.push({ rings: poly.map((r) => ringToLL(r, cw, ch, 3)) });
    // the ice's edge as lines (the rings also run along the grid's edge, which is not an edge at all)
    for (const line of contourLines(f, cw, ch, 0)) if (line.length > 4) iceEdge.push({ pts: lineToLL(line, cw, ch, 3) });
    for (const line of contourLines(g, cw, ch, 0, (p) => atGrid(coarse.land, cw, ch, p) < 0)) {
      if (line.length > 4) drift.push({ pts: lineToLL(line, cw, ch, 3) });
    }
  }
  step(`ice (${ice.length}), drift limit (${drift.length})`);

  // ---------------------------------------------------------------- rivers
  // Split each river into runs of one width class and one state: solid where charted; in an
  // unexplored region the lower reaches trail off as dashes and the rest stays hidden until flown.
  const rivers = [];
  {
    const riverFlow = world.riverFlow;
    const cls = (f) => (f > riverFlow * 30 ? 3 : f > riverFlow * 8 ? 2 : f > riverFlow * 2.5 ? 1 : 0);
    const regionLL = ([lat, lon]) => coarse.region[Math.max(0, Math.min(ch - 1, Math.round(((90 - lat) / 180) * ch - 0.5))) * cw + (((Math.round(((lon + 180) / 360) * cw - 0.5)) % cw) + cw) % cw];
    for (const r of rawRivers) {
      const pts = r.pts;
      const state = new Array(pts.length);
      let upstream = 0; // nm walked upstream from the mouth inside unexplored land
      for (let k = pts.length - 1; k >= 0; k--) {
        const reg = regionLL(pts[k]);
        if (k < pts.length - 1) {
          const d = distance({ lat: pts[k][0], lon: pts[k][1] }, { lat: pts[k + 1][0], lon: pts[k + 1][1] });
          upstream = reg === 0 ? 0 : upstream + d;
        }
        state[k] = reg === 0 ? 'solid' : upstream < 260 ? 'dash' : 'hidden';
      }
      let run = null;
      for (let k = 0; k < pts.length; k++) {
        const c = cls(r.flow[k]);
        const s = state[k];
        if (!run || run.w !== c || run.s !== s) {
          if (run) run.raw.push(pts[k]);
          rivers.push((run = { w: c, s, region: regionLL(pts[k]), raw: [] }));
        }
        run.raw.push(pts[k]);
      }
    }
    for (const r of rivers) {
      // a little meander, then smoothing, so the coarse grid's steps do not show
      const m = r.raw.map(([lat, lon], k) => {
        if (k === 0 || k === r.raw.length - 1) return [lat, lon];
        const [px, py, pz] = toVec({ lat, lon });
        return [lat + 0.06 * noise(px * 40, py * 40, pz * 40), lon + 0.06 * noise2(px * 40, py * 40, pz * 40)];
      });
      r.pts = chaikin(m, false, 3).map(([a, b]) => [Math.round(a * 1e4) / 1e4, Math.round(b * 1e4) / 1e4]);
      delete r.raw;
    }
  }
  step(`rivers (${rivers.length} runs)`);

  return { shown, land, coast, lining, nations, borders, disputed, ice, iceEdge, drift, rivers };
}
