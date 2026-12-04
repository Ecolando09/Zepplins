// Shape of the world: land and sea, heights in feet, and which region each cell is in.
import { createNoise3D } from 'simplex-noise';
import { makeRng } from '../../src/sim/rng.js';
import { toVec } from '../../src/sim/geo.js';
import { cellVectors, latOf } from './grid.mjs';
import { CONTINENTS, ISLANDS, RANGES, PASSES, INLAND_SEA, REGIONS, STRAITS } from './layout.mjs';

const D2R = Math.PI / 180;

function noises(seed) {
  const rng = makeRng(seed, 'noise');
  return Array.from({ length: 10 }, () => createNoise3D(rng));
}

const fbm = (n, x, y, z, oct, f = 1) => {
  let s = 0;
  let a = 1;
  let norm = 0;
  for (let o = 0; o < oct; o++) {
    s += a * n(x * f, y * f, z * f);
    norm += a;
    a *= 0.5;
    f *= 2;
  }
  return s / norm;
};
const ridged = (n, x, y, z, oct, f = 1) => {
  let s = 0;
  let a = 1;
  let norm = 0;
  for (let o = 0; o < oct; o++) {
    const r = 1 - Math.abs(n(x * f, y * f, z * f));
    s += a * r * r;
    norm += a;
    a *= 0.5;
    f *= 2;
  }
  return s / norm;
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A disc as a unit vector and cos-free radius in radians. */
const disc = ([lat, lon, r]) => ({ v: toVec({ lat, lon }), r: r * D2R });
const angle = (a, b0, b1, b2) => Math.acos(Math.max(-1, Math.min(1, a[0] * b0 + a[1] * b1 + a[2] * b2)));

/** Angular distance (radians) from unit vector p to the great-circle arc a→b. */
function arcDistance(p, a, b) {
  // normal of the arc's great circle
  let n0 = a[1] * b[2] - a[2] * b[1];
  let n1 = a[2] * b[0] - a[0] * b[2];
  let n2 = a[0] * b[1] - a[1] * b[0];
  const nl = Math.hypot(n0, n1, n2) || 1;
  n0 /= nl; n1 /= nl; n2 /= nl;
  const s = p[0] * n0 + p[1] * n1 + p[2] * n2;
  // foot of the perpendicular on the great circle
  let f0 = p[0] - s * n0;
  let f1 = p[1] - s * n1;
  let f2 = p[2] - s * n2;
  const fl = Math.hypot(f0, f1, f2) || 1;
  f0 /= fl; f1 /= fl; f2 /= fl;
  const ab = angle(a, b[0], b[1], b[2]);
  const af = angle(a, f0, f1, f2);
  const fb = angle(b, f0, f1, f2);
  if (af + fb <= ab + 1e-9) return Math.asin(Math.min(1, Math.abs(s)));
  return Math.min(angle(p, a[0], a[1], a[2]), angle(p, b[0], b[1], b[2]));
}

export function makeTerrain(W, H, seed) {
  const N = noises(seed);
  const { X, Y, Z } = cellVectors(W, H);
  const land = new Float32Array(W * H); // > 0 on land; the coast is where it crosses 0
  const height = new Float32Array(W * H); // feet; negative is sea
  const region = new Uint8Array(W * H);

  const discs = CONTINENTS.flatMap((c) => c.discs.map(([la, lo, r]) => disc([la, lo, r * 1.14]))).concat(ISLANDS.map(disc));
  const islandDiscs = ISLANDS.map(disc);
  const ranges = RANGES.map((r) => {
    const pts = r.path.map(([lat, lon]) => toVec({ lat, lon }));
    // a bounding cap so far-away cells skip the range
    const c = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
    const cl = Math.hypot(...c);
    const centre = c.map((x) => x / cl);
    const reach = Math.max(...pts.map((p) => angle(centre, p[0], p[1], p[2]))) + 4 * r.width * D2R;
    return { ...r, pts, centre, reach, w: r.width * D2R };
  });
  const passes = PASSES.map((p) => ({ ...p, v: toVec({ lat: p.at[0], lon: p.at[1] }) }));
  const straits = STRAITS.map((st) => ({ pts: st.path.map(([lat, lon]) => toVec({ lat, lon })), w: st.width * D2R }));
  const sea = { v: toVec({ lat: INLAND_SEA.at[0], lon: INLAND_SEA.at[1] }), r: INLAND_SEA.radius * D2R };
  const regionCaps = REGIONS.filter((r) => r.caps).map((r) => ({ id: r.id, caps: r.caps.map(disc) }));

  const q = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const lat = latOf(y, H);
    const alat = Math.abs(lat);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const px = X[i];
      const py = Y[i];
      const pz = Z[i];
      // Warp the space a little so the discs come out as natural shapes.
      const wx = fbm(N[0], px, py, pz, 3, 1.8);
      const wy = fbm(N[1], px, py, pz, 3, 1.8);
      const wz = fbm(N[2], px, py, pz, 3, 1.8);
      q[0] = px + 0.2 * wx; q[1] = py + 0.2 * wy; q[2] = pz + 0.2 * wz;
      const ql = Math.hypot(q[0], q[1], q[2]);
      q[0] /= ql; q[1] /= ql; q[2] /= ql;

      let c = -1;
      for (const d of discs) {
        const v = 1 - angle(q, d.v[0], d.v[1], d.v[2]) / d.r;
        if (v > c) c = v;
      }
      // Islands get a sharper, rounder shape of their own (they are small).
      let isle = -1;
      for (const d of islandDiscs) {
        const v = 1 - angle([px, py, pz], d.v[0], d.v[1], d.v[2]) / d.r;
        if (v > isle) isle = v;
      }
      const detail = fbm(N[3], q[0], q[1], q[2], 7, 3.2);
      const fine = fbm(N[4], px, py, pz, 5, 26);
      let L = 0.72 * c + 0.34 * detail + 0.09 * fine + 0.05;
      if (isle > -0.5) L = Math.max(L, 0.6 * isle + 0.12 * fine + 0.1 * detail);
      if (alat > 66) L -= (alat - 66) * 0.06; // keep the polar seas clear (ice is drawn over them)

      // The inland sea.
      const s = 1 - angle(q, sea.v[0], sea.v[1], sea.v[2]) / sea.r;
      if (s > -0.2) L = Math.min(L, 0.09 - 1.4 * s + 0.12 * detail);
      for (const st of straits) {
        let d = 1e9;
        for (let k = 0; k + 1 < st.pts.length; k++) d = Math.min(d, arcDistance(q, st.pts[k], st.pts[k + 1]));
        const w = st.w * (0.75 + 0.5 * (0.5 + 0.5 * fbm(N[8], px, py, pz, 2, 9)));
        if (d < 3 * w) L = Math.min(L, -0.1 + 0.1 * (d / w) + 0.05 * fine);
      }
      land[i] = L;

      // Heights.
      let h;
      if (L <= 0) {
        h = Math.max(-18000, L * 14000);
      } else {
        const inland = smooth(0, 0.5, L);
        h = 150 + 1400 * inland * (0.6 + 0.4 * fbm(N[5], px, py, pz, 3, 3));
        h += 2600 * smooth(0.04, 0.4, L) * Math.pow(Math.max(0, ridged(N[6], px, py, pz, 5, 5) - 0.35), 1.6) * 3;
        for (const r of ranges) {
          if (angle([px, py, pz], r.centre[0], r.centre[1], r.centre[2]) > r.reach) continue;
          let d = 1e9;
          for (let k = 0; k + 1 < r.pts.length; k++) d = Math.min(d, arcDistance([px, py, pz], r.pts[k], r.pts[k + 1]));
          const g = Math.exp(-((d / r.w) ** 2));
          if (g < 0.01) continue;
          const rough = 0.5 + 0.5 * ridged(N[7], px, py, pz, 5, 14);
          h += r.peak * g * rough * smooth(0, 0.12, L);
        }
        for (const p of passes) {
          const dp = angle([px, py, pz], p.v[0], p.v[1], p.v[2]) / D2R;
          const f = Math.exp(-((dp / 1.25) ** 4));
          if (f > 0.001) h = h * (1 - f) + Math.min(h, p.height - 600 + 600 * smooth(0, 1.25, dp)) * f;
        }
      }
      height[i] = h;

      // Region: the first unexplored region whose (warped) caps hold this cell.
      let reg = 0;
      for (const rc of regionCaps) {
        let m = -1;
        for (const d of rc.caps) m = Math.max(m, 1 - angle(q, d.v[0], d.v[1], d.v[2]) / d.r);
        if (m > 0) { reg = rc.id; break; }
      }
      region[i] = reg;
    }
  }
  return { W, H, land, height, region };
}
