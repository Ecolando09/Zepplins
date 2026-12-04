// Where every label goes (plan section 10, "Names and labels"): worked out here, not in
// the browser. Two kinds:
//  - point labels (places, spot heights): a position, text, class, the side of the symbol
//    the text sits on, and the first zoom level it shows at. Collisions are settled level
//    by level, so a label that does not fit waits for a closer zoom.
//  - path labels: text along a path of [lat, lon] points. Area labels (nations, seas,
//    ranges, "Unexplored") have a letter height in nautical miles and a range of levels;
//    river names and route distances have a fixed pixel size and a first level.
import { distance, toVec, fromVec, destination, initialHeading } from '../../src/sim/geo.js';
import { levelPxPerNm, MAX_LEVEL } from '../../src/render/cube.js';
import { LABEL, labelWidth, AREA_LABEL_PX } from '../../src/render/style.js';
import { latOf, lonOf } from './grid.mjs';
import { CONTINENTS, SEAS, RANGES, REGIONS, CARTOUCHE, ROSES } from './layout.mjs';

const D2R = Math.PI / 180;
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Levels at which an area label of letter height h (nm) is between the smallest and largest print size. */
function areaLevels(h) {
  let min = -1;
  let max = -1;
  for (let L = 0; L <= MAX_LEVEL; L++) {
    const px = h * levelPxPerNm(L);
    if (px >= AREA_LABEL_PX.min && px <= AREA_LABEL_PX.max) {
      if (min < 0) min = L;
      max = L;
    }
  }
  return min < 0 ? null : [min, max];
}

/** Local flat map around a centre: positions to (east, north) nautical miles and back. */
function tangent(centre) {
  return {
    to: (p) => {
      const d = distance(centre, p);
      const h = initialHeading(centre, p) * D2R;
      return [d * Math.sin(h), d * Math.cos(h)];
    },
    from: ([x, y]) => destination(centre, Math.atan2(x, y) / D2R, Math.hypot(x, y)),
  };
}

/** A gently bowed path of `len` nm through `centre`, at `angle` (radians from east, anticlockwise). */
function arcPath(centre, len, angle, bow = 0.05, n = 11) {
  const T = tangent(centre);
  const pts = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1) - 0.5;
    const along = t * len;
    const off = bow * len * (1 - 4 * t * t) * (centre.lat >= 0 ? 1 : -1);
    const x = along * Math.cos(angle) - off * Math.sin(angle);
    const y = along * Math.sin(angle) + off * Math.cos(angle);
    const p = T.from([x, y]);
    pts.push([+p.lat.toFixed(4), +p.lon.toFixed(4)]);
  }
  return pts;
}

/** A path along a parallel, centred on [lat, lon], `len` nm long. */
function parallelPath(lat, lon, len, n = 13) {
  const span = len / (60 * Math.max(0.2, Math.cos(lat * D2R)));
  return Array.from({ length: n }, (_, k) => [lat, +(lon + (k / (n - 1) - 0.5) * span).toFixed(4)]);
}

const langNear = (lat, lon) => {
  let best = 0;
  let bd = 1e9;
  for (const c of CONTINENTS) for (const [a, b] of c.discs) {
    const d = distance({ lat, lon }, { lat: a, lon: b });
    if (d < bd) { bd = d; best = c.lang; }
  }
  return best;
};

export function makeLabels(world, geometry) {
  const { people: P, coarse, namer } = world;
  const { W, H } = coarse;
  const points = [];
  const paths = [];
  const names = { seas: [], ranges: [], rivers: [] };

  // ---------------------------------------------------------------- nations
  for (const nat of P.nations) {
    // The nation's home land (not its colonies): the biggest connected group of its provinces' cells.
    const cells = [];
    for (let i = 0; i < W * H; i++) if (coarse.land[i] > 0 && P.nationOfCell(i) === nat.id && P.contOf[i] === P.contOf[P.cities[nat.capitalCity].cell]) cells.push(i);
    if (cells.length < 4) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const i of cells) {
      const v = toVec({ lat: latOf(Math.floor(i / W), H), lon: lonOf(i % W, W) });
      sx += v[0]; sy += v[1]; sz += v[2];
    }
    const centre = fromVec([sx, sy, sz].map((c) => c / Math.hypot(sx, sy, sz)));
    const T = tangent(centre);
    const xy = cells.map((i) => T.to({ lat: latOf(Math.floor(i / W), H), lon: lonOf(i % W, W) }));
    // principal axis, kept within 40° of the horizontal so the name stays readable
    let cxx = 0;
    let cyy = 0;
    let cxy = 0;
    let mx = 0;
    let my = 0;
    for (const [x, y] of xy) { mx += x; my += y; }
    mx /= xy.length; my /= xy.length;
    for (const [x, y] of xy) { cxx += (x - mx) ** 2; cyy += (y - my) ** 2; cxy += (x - mx) * (y - my); }
    let angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    angle = Math.max(-0.7, Math.min(0.7, angle));
    const along = xy.map(([x, y]) => (x - mx) * Math.cos(angle) + (y - my) * Math.sin(angle)).sort((a, b) => a - b);
    const across = xy.map(([x, y]) => -(x - mx) * Math.sin(angle) + (y - my) * Math.cos(angle)).sort((a, b) => a - b);
    const q = (arr, f) => arr[Math.floor(f * (arr.length - 1))];
    const len = q(along, 0.92) - q(along, 0.08);
    const thick = q(across, 0.9) - q(across, 0.1);
    const text = nat.name.toUpperCase();
    const perEm = labelWidth(text, 'nation', 1);
    const h = Math.max(10, Math.min(110, (0.78 * len) / perEm, 0.4 * thick));
    const lv = areaLevels(h);
    if (!lv) continue;
    const mid = T.from([mx + ((q(along, 0.92) + q(along, 0.08)) / 2) * Math.cos(angle), my + ((q(along, 0.92) + q(along, 0.08)) / 2) * Math.sin(angle)]);
    paths.push({ cls: 'nation', text, h: Math.round(h * 10) / 10, levels: lv, nation: nat.id, pts: arcPath(mid, perEm * h, angle, 0.04) });
  }

  // ---------------------------------------------------------------- oceans and seas
  const seaH = { ocean: 85, sea: 42, inland: 24 };
  for (const s of SEAS) {
    const name = namer.make(s.lang, 'word');
    const text = s.kind === 'ocean' ? `${name} Ocean` : `${name} Sea`;
    let h = seaH[s.kind];
    const maxLen = s.span * 60 * Math.cos(s.at[0] * D2R);
    h = Math.min(h, maxLen / labelWidth(text, s.kind, 1));
    names.seas.push({ name: text, at: s.at, kind: s.kind });
    paths.push({ cls: s.kind, text, h: Math.round(h * 10) / 10, levels: areaLevels(h) ?? [0, 0], pts: parallelPath(s.at[0], s.at[1], labelWidth(text, s.kind, h)) });
  }

  // ---------------------------------------------------------------- mountain ranges
  for (const r of RANGES) {
    const [la, lo] = r.path[Math.floor(r.path.length / 2)];
    const name = namer.make(langNear(la, lo), 'word');
    const text = `${name} ${r.peak > 12000 ? 'Mountains' : 'Mts.'}`;
    const h = r.peak > 12000 ? 34 : 22;
    names.ranges.push({ name: text, id: r.id });
    // follow the range's own path, stretched or cut to the text's length around its middle
    const pts = resample(r.path, 40);
    const total = pathNm(pts);
    const want = labelWidth(text, 'range', h);
    const cut = trimToLength(pts, Math.min(total, want * 1.05));
    paths.push({ cls: 'range', text, h, levels: areaLevels(h), pts: total >= want ? cut : stretch(pts, want) });
  }

  // ---------------------------------------------------------------- "Unexplored"
  for (const R of REGIONS) {
    if (R.known) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let n = 0;
    for (let i = 0; i < W * H; i++) {
      if (coarse.region[i] !== R.id || coarse.land[i] <= 0) continue;
      const v = toVec({ lat: latOf(Math.floor(i / W), H), lon: lonOf(i % W, W) });
      sx += v[0]; sy += v[1]; sz += v[2]; n++;
    }
    if (n < 10) continue;
    const c = fromVec([sx, sy, sz].map((x) => x / Math.hypot(sx, sy, sz)));
    const h = Math.min(40, Math.sqrt(n) * 21 * 0.18);
    paths.push({ cls: 'unexplored', text: 'Unexplored', h, levels: areaLevels(h), region: R.id, pts: parallelPath(+c.lat.toFixed(3), +c.lon.toFixed(3), labelWidth('Unexplored', 'unexplored', h)) });
  }

  // ---------------------------------------------------------------- rivers (pixel-sized, close views)
  {
    const runs = geometry.rivers.filter((r) => r.s === 'solid' && r.w >= 2 && pathNm(r.pts) > 160).sort((a, b) => b.w - a.w || pathNm(b.pts) - pathNm(a.pts));
    const used = [];
    for (const r of runs.slice(0, 60)) {
      const m = r.pts[Math.floor(r.pts.length * 0.45)];
      if (used.some((u) => distance(u, { lat: m[0], lon: m[1] }) < 250)) continue;
      used.push({ lat: m[0], lon: m[1] });
      const name = namer.make(langNear(m[0], m[1]), 'word');
      names.rivers.push(name);
      paths.push({ cls: 'river', text: name, level: r.w >= 3 ? 3 : 4, pts: trimToLength(r.pts, 150, 0.45) });
    }
  }

  // ---------------------------------------------------------------- steamship route distances
  for (const r of P.routes) {
    if (r.nm < 250) continue;
    paths.push({ cls: 'route', text: `${fmt(r.nm)} nm`, level: r.nm > 900 ? 2 : 3, pts: trimToLength(r.pts, 90, 0.5) });
  }

  // ---------------------------------------------------------------- places and spot heights, placed level by level
  const want = [];
  for (const c of P.cities) {
    const cls = c.kind === 'capital' ? 'capital' : c.kind === 'city' ? 'city' : 'town';
    want.push({
      id: c.id, lat: c.lat, lon: c.lon, text: cls === 'capital' ? c.name.toUpperCase() : c.name, cls,
      desired: cls === 'capital' ? 1 : cls === 'city' ? 2 : 3, sym: cls === 'capital' ? 4 : cls === 'city' ? 3.5 : 2.5,
    });
  }
  P.peaks.forEach((p, k) => {
    if (p.region !== 0) return;
    want.push({ id: `peak${k}`, lat: p.lat, lon: p.lon, text: fmt(p.ft), cls: 'peak', desired: k < 12 ? 3 : 4, sym: 2.5, peak: true });
  });
  placePoints(want, points);

  // ---------------------------------------------------------------- furniture
  const furniture = [
    { kind: 'cartouche', lat: CARTOUCHE.at[0], lon: CARTOUCHE.at[1], nm: CARTOUCHE.widthNm },
    ...ROSES.map((r) => ({ kind: 'rose', lat: r.at[0], lon: r.at[1], nm: r.sizeNm })),
  ];

  return { points, paths, furniture, names };
}

// ---------------------------------------------------------------- path helpers
function pathNm(pts) {
  let d = 0;
  for (let k = 1; k < pts.length; k++) d += distance({ lat: pts[k - 1][0], lon: pts[k - 1][1] }, { lat: pts[k][0], lon: pts[k][1] });
  return d;
}

/** Points every so often along a path (by great circle). */
function resample(pts, n) {
  const total = pathNm(pts);
  const out = [];
  for (let k = 0; k < n; k++) out.push(pointAt(pts, (k / (n - 1)) * total));
  return out;
}

function pointAt(pts, at) {
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = { lat: pts[k - 1][0], lon: pts[k - 1][1] };
    const b = { lat: pts[k][0], lon: pts[k][1] };
    const d = distance(a, b);
    if (acc + d >= at || k === pts.length - 1) {
      const p = destination(a, initialHeading(a, b), Math.max(0, Math.min(d, at - acc)));
      return [+p.lat.toFixed(4), +p.lon.toFixed(4)];
    }
    acc += d;
  }
  return pts[0];
}

/** The stretch of a path `len` nm long centred at fraction `at` of its length. */
function trimToLength(pts, len, at = 0.5) {
  const total = pathNm(pts);
  if (total <= len) return pts;
  const s = Math.max(0, Math.min(total - len, at * total - len / 2));
  return Array.from({ length: 9 }, (_, k) => pointAt(pts, s + (k / 8) * len));
}

/** A path extended at both ends along its end directions to `len` nm. */
function stretch(pts, len) {
  const total = pathNm(pts);
  const extra = (len - total) / 2;
  const a = { lat: pts[0][0], lon: pts[0][1] };
  const a2 = { lat: pts[1][0], lon: pts[1][1] };
  const b = { lat: pts.at(-1)[0], lon: pts.at(-1)[1] };
  const b2 = { lat: pts.at(-2)[0], lon: pts.at(-2)[1] };
  const s = destination(a, initialHeading(a2, a), extra);
  const e = destination(b, initialHeading(b2, b), extra);
  return [[+s.lat.toFixed(4), +s.lon.toFixed(4)], ...pts, [+e.lat.toFixed(4), +e.lon.toFixed(4)]];
}

// ---------------------------------------------------------------- point label placement
// Sides tried in order: right, left, above right, below right, above left, below left, above, below.
const SIDES = ['E', 'W', 'NE', 'SE', 'NW', 'SW', 'N', 'S'];

/** The label's box relative to its point, in pixels: [x0, y0, x1, y1] (y down). */
export function labelBox(side, w, h, sym) {
  const g = sym + 2;
  switch (side) {
    case 'E': return [g, -h / 2, g + w, h / 2];
    case 'W': return [-g - w, -h / 2, -g, h / 2];
    case 'NE': return [g * 0.7, -g * 0.7 - h, g * 0.7 + w, -g * 0.7];
    case 'SE': return [g * 0.7, g * 0.7, g * 0.7 + w, g * 0.7 + h];
    case 'NW': return [-g * 0.7 - w, -g * 0.7 - h, -g * 0.7, -g * 0.7];
    case 'SW': return [-g * 0.7 - w, g * 0.7, -g * 0.7, g * 0.7 + h];
    case 'N': return [-w / 2, -g - h, w / 2, -g];
    default: return [-w / 2, g, w / 2, g + h];
  }
}

function placePoints(want, out) {
  const placed = []; // { item, side, level }
  const pending = [...want].sort((a, b) => a.desired - b.desired || (a.cls === 'capital' ? -1 : 0));
  for (let L = 0; L <= MAX_LEVEL; L++) {
    const s = levelPxPerNm(L);
    const px = (p, ref) => [(p.lon - ref.lon) * 60 * Math.cos(ref.lat * D2R) * s, -(p.lat - ref.lat) * 60 * s];
    const boxes = (ref) => {
      // every placed symbol and label near `ref`, in pixels around it
      const out = [];
      for (const q of placed) {
        if (Math.abs(q.item.lat - ref.lat) * 60 * s > 400) continue;
        const [x, y] = px(q.item, ref);
        if (Math.abs(x) > 400) continue;
        const r = q.item.sym;
        out.push([x - r, y - r, x + r, y + r]);
        const b = labelBox(q.side, q.w, q.h, q.item.sym);
        out.push([x + b[0], y + b[1], x + b[2], y + b[3]]);
      }
      return out;
    };
    const hit = (b, list) => list.some((o) => b[0] < o[2] + 1 && b[2] > o[0] - 1 && b[1] < o[3] + 1 && b[3] > o[1] - 1);
    for (let k = 0; k < pending.length; k++) {
      const it = pending[k];
      if (it.desired > L) continue;
      const w = labelWidth(it.text, it.cls);
      const h = LABEL[it.cls].px * 1.05;
      const others = boxes(it);
      const me = [-it.sym, -it.sym, it.sym, it.sym];
      if (hit(me, others)) continue; // even the symbol does not fit yet
      const side = (it.peak ? ['S', 'E', 'W', 'N'] : SIDES).find((sd) => !hit(labelBox(sd, w, h, it.sym), others));
      if (!side) continue;
      placed.push({ item: it, side, w, h, level: L });
      pending.splice(k--, 1);
    }
  }
  for (const q of placed) {
    out.push({ id: q.item.id, lat: q.item.lat, lon: q.item.lon, text: q.item.text, cls: q.item.cls, side: q.side, level: q.level });
  }
}
