// The painter: draws one map tile (or a whole-world review sheet) from its vector data,
// in the look of a 1900s atlas (plan section 6, style checklist). Canvas 2D only, so it can
// run in a worker later. Tile coordinates are pixels × 8 (see tools/worldgen/tiler.mjs).
//
//   paintTile(ctx, tile, { proj, level, style, explored, terrain })
// proj: tileProjection(...) or equirectProjection(...) from cube.js
// style: one of STYLES from style.js
// explored: Set of unexplored region ids the player has flown over (their real coast shows)
// terrain: { height(lat, lon) } in feet, for the hachures (optional)
import { toVec, destination } from '../sim/geo.js';
import { LABEL } from './style.js';
import { levelPxPerNm } from './cube.js';

const Q = 8;
const D2R = Math.PI / 180;
const KNOWN = new Set([0]);

// ---------------------------------------------------------------- small helpers
function decode(arr) {
  const out = new Array(arr.length / 2);
  let x = 0;
  let y = 0;
  for (let k = 0; k < arr.length; k += 2) {
    x += arr[k];
    y += arr[k + 1];
    out[k / 2] = [x / Q, y / Q];
  }
  return out;
}
function ringsPath(rings, path = new Path2D()) {
  for (const r of rings) {
    const p = decode(r);
    path.moveTo(p[0][0], p[0][1]);
    for (let k = 1; k < p.length; k++) path.lineTo(p[k][0], p[k][1]);
    path.closePath();
  }
  return path;
}
function linePath(arr, path = new Path2D()) {
  const p = decode(arr);
  path.moveTo(p[0][0], p[0][1]);
  for (let k = 1; k < p.length; k++) path.lineTo(p[k][0], p[k][1]);
  return path;
}
function hashInt(a, b, c, d) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Smooth value noise on the sphere (for foxing), continuous across tiles.
function vnoise(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const c = (i, j, k) => hashInt(xi + i, yi + j, zi + k, 7);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}
function hexMix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}
const font = (style, kind, px, italic = false) => `${italic ? 'italic ' : ''}${px.toFixed(2)}px ${style.fonts[kind]}`;

/** Pixels per nautical mile at a point of the sheet (finite difference through the projection). */
function scaleAt(proj, x, y) {
  const a = proj.inverseVec(x - 1, y);
  const b = proj.inverseVec(x + 1, y);
  const d = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * (21600 / (2 * Math.PI));
  return 2 / Math.max(1e-9, d);
}
/** Screen angle of north at a point (radians, 0 = up). */
function northAt(proj, x, y) {
  const p = proj.inverse(x, y);
  const q = proj.forward(Math.min(89.9, p.lat + 0.05), p.lon);
  if (!q) return 0;
  return Math.atan2(q[0] - x, -(q[1] - y));
}

// ---------------------------------------------------------------- the painter
export function paintTile(ctx, tile, opts) {
  const { proj, level, style: S, explored = new Set(), terrain } = opts;
  const W = proj.kind === 'equirect' ? proj.width : proj.size;
  const H = proj.kind === 'equirect' ? proj.height : proj.size;
  const k = Math.min(1.25, 0.7 + level * 0.12); // line weight grows a little with zoom
  const isKnown = (r) => KNOWN.has(r) || explored.has(r);
  const T = tile || {};

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. sea
  ctx.fillStyle = S.sea;
  ctx.fillRect(0, 0, W, H);

  // 2. land: the real land where charted, the sketch where not; kept as a clip for what lies on land
  const known = new Path2D();
  const sketch = new Path2D();
  for (const [region, kind, rings] of T.land || []) {
    if (kind === 0 && isKnown(region)) ringsPath(rings, known);
    if (kind === 1 && !isKnown(region)) ringsPath(rings, sketch);
  }
  ctx.fillStyle = S.unexplored;
  ctx.fill(sketch, 'evenodd');
  ctx.fillStyle = S.land;
  ctx.fill(known, 'evenodd');

  // 3. polar ice
  if (T.ice) {
    const p = new Path2D();
    for (const [rings] of T.ice) ringsPath(rings, p);
    ctx.fillStyle = S.ice;
    ctx.fill(p, 'evenodd');
  }

  // 4. nations: a flat wash and a darker band inside each border, on charted land only
  ctx.save();
  ctx.clip(known, 'evenodd');
  const bandPx = Math.max(1.6, Math.min(7, S.bandNm * (proj.kind === 'equirect' ? proj.pxPerNm() : levelPxPerNm(level))));
  for (const [, colour, rings] of T.nat || []) {
    const p = ringsPath(rings);
    const c = S.nations[colour % S.nations.length];
    ctx.globalAlpha = S.nationAlpha;
    ctx.fillStyle = c;
    ctx.fill(p, 'evenodd');
    ctx.save();
    ctx.clip(p, 'evenodd');
    ctx.globalAlpha = S.band;
    ctx.strokeStyle = hexMix(c, S.border, 0.35);
    ctx.lineWidth = bandPx * 2;
    ctx.stroke(p);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // disputed provinces: fine red hatching
  for (const [, rings] of T.disp || []) {
    const p = ringsPath(rings);
    ctx.save();
    ctx.clip(p, 'evenodd');
    ctx.strokeStyle = S.red;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let d = -H; d < W + H; d += 5) { ctx.moveTo(d, 0); ctx.lineTo(d - H, H); }
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // 5. hachures (relief), from the height grid
  if (terrain) hachures(ctx, opts, W, H);
  ctx.restore(); // end of the charted-land clip

  // 6. lining: fine lines following the coast out to sea, fading outward
  if (T.lin) {
    const ds = [...new Set(T.lin.map((l) => l[0]))].sort((a, b) => a - b);
    for (const [d, arr] of T.lin) {
      const i = ds.indexOf(d);
      ctx.strokeStyle = S.lining;
      ctx.globalAlpha = [0.75, 0.5, 0.33, 0.22][i] ?? 0.2;
      ctx.lineWidth = (i === 0 ? 0.7 : 0.55) * k;
      ctx.stroke(linePath(arr));
    }
    ctx.globalAlpha = 1;
  }
  // the drift-ice limit: a dashed line with its name now and then
  if (T.drift) {
    ctx.setLineDash([5, 3]);
    ctx.strokeStyle = S.iceLine;
    ctx.lineWidth = 0.8 * k;
    for (const [arr] of T.drift) ctx.stroke(linePath(arr));
    ctx.setLineDash([]);
  }
  if (T.iceE) {
    // the edge of the ice: a firm line with short strokes reaching into the ice
    ctx.strokeStyle = S.iceLine;
    ctx.lineWidth = 0.9 * k;
    for (const [arr] of T.iceE) {
      const pts = decode(arr);
      ctx.stroke(linePath(arr));
      ctx.globalAlpha = 0.6;
      iceTicks(ctx, pts, 3.2, 3 + level * 0.6);
      ctx.globalAlpha = 1;
    }
  }

  // 7. coasts
  for (const [region, kind, arr] of T.coast || []) {
    if (kind === 0 || (kind === 2 && isKnown(region))) {
      ctx.strokeStyle = S.coast;
      ctx.lineWidth = 1.05 * k;
      ctx.stroke(linePath(arr));
    } else if (kind === 1 && !isKnown(region)) {
      ctx.strokeStyle = S.coast;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.1 * k;
      ctx.setLineDash([0.1, 2.6 * k]);
      ctx.stroke(linePath(arr));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  // 8. rivers
  for (const [w, s, region, arr] of T.riv || []) {
    if (s === 2 && !isKnown(region)) continue;
    ctx.strokeStyle = S.river;
    ctx.lineWidth = [0.45, 0.7, 1.0, 1.4][w] * k;
    if (s === 1 && !isKnown(region)) ctx.setLineDash([3, 2.5]);
    ctx.stroke(linePath(arr));
    ctx.setLineDash([]);
  }

  // 9. borders (dash-dot), clipped to the land
  if (T.bord) {
    ctx.save();
    ctx.clip(known, 'evenodd');
    ctx.strokeStyle = S.border;
    ctx.lineWidth = 0.9 * k;
    ctx.lineCap = 'butt';
    ctx.setLineDash([6 * k, 2 * k, 1.2 * k, 2 * k]);
    for (const [, , arr] of T.bord) ctx.stroke(linePath(arr));
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 10. railways: a line with cross ticks (plain line when far out)
  for (const [arr] of T.rail || []) {
    ctx.strokeStyle = S.rail;
    ctx.lineWidth = 0.8 * k;
    ctx.stroke(linePath(arr));
    if (level >= 3) ticks(ctx, decode(arr), 6, 2.2 * k, 0.7 * k);
  }

  // 11. steamship routes (fine dashes) and cables (dots)
  ctx.strokeStyle = S.route;
  ctx.lineWidth = 0.7 * k;
  ctx.setLineDash([4 * k, 3 * k]);
  for (const [arr] of T.route || []) ctx.stroke(linePath(arr));
  ctx.strokeStyle = S.cable;
  ctx.lineWidth = 1.2 * k;
  ctx.setLineDash([0.1, 3.2 * k]);
  for (const [arr] of T.cable || []) ctx.stroke(linePath(arr));
  ctx.setLineDash([]);

  // 12. graticule
  graticule(ctx, opts, W, H);

  // 13. furniture: the cartouche and compass roses
  for (const [kind, x, y, nm] of T.fur || []) {
    const px = x / Q;
    const py = y / Q;
    const s = scaleAt(proj, px, py);
    const rot = northAt(proj, px, py);
    if (kind === 'cartouche') cartouche(ctx, S, px, py, nm * s, s, rot);
    else rose(ctx, S, px, py, nm * s, rot);
  }

  // 14. path labels (nations, seas, ranges, rivers, route distances)
  for (const [cls, text, h, arr] of T.lab || []) pathLabel(ctx, S, cls, text, h, decode(arr), level);

  // 15. places and spot heights
  places(ctx, S, T.pt || [], level);

  // 16. paper: grain and foxing over everything
  paper(ctx, opts, W, H);
  ctx.restore();
}

// ---------------------------------------------------------------- hachures
function hachures(ctx, { proj, level, style: S, terrain, tileOrigin = [0, 0] }, W, H) {
  const sp = level <= 1 ? 3.2 : 4.2; // spacing, pixels
  const [ox, oy] = tileOrigin; // the tile's place on its face (pixels), so strokes line up across tiles
  const x0 = Math.floor((ox - sp) / sp);
  const x1 = Math.ceil((ox + W + sp) / sp);
  const y0 = Math.floor((oy - sp) / sp);
  const y1 = Math.ceil((oy + H + sp) / sp);
  const pxNm = proj.kind === 'equirect' ? proj.pxPerNm() : levelPxPerNm(level);
  const stepNm = Math.max(1.5, Math.min(12, sp / pxNm));
  const band = [1500, 1500, 1000, 700, 450, 300][Math.min(5, level)]; // feet between rows of strokes
  // The height grid is about 10 nm a cell; close in, a made-up roughness (always the same at
  // the same place) thins and thickens the strokes so the ranges get spurs and gullies.
  // It changes only how many strokes there are, never which way they point.
  const rough = level >= 3 ? 0.9 : level === 2 ? 0.5 : 0;
  const height = terrain.height;
  const roughAt = (lat, lon) => {
    const v = toVec({ lat, lon });
    return vnoise(v[0] * 180, v[1] * 180, v[2] * 180) * 0.6 + vnoise(v[0] * 420, v[1] * 420, v[2] * 420) * 0.4;
  };
  const strokes = [[], [], [], []]; // by strength, so each batch is one stroke() call
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const jx = (hashInt(gx, gy, level, 1) - 0.5) * sp * 0.7;
      const jy = (hashInt(gx, gy, level, 2) - 0.5) * sp * 0.7;
      const x = gx * sp - ox + jx;
      const y = gy * sp - oy + jy;
      if (x < -sp || y < -sp || x > W + sp || y > H + sp) continue;
      const p = proj.inverse(x, y);
      const h0 = height(p.lat, p.lon);
      if (h0 < 400) continue;
      const hn = height(Math.min(89.9, p.lat + stepNm / 60), p.lon);
      const hs = height(Math.max(-89.9, p.lat - stepNm / 60), p.lon);
      const c = Math.max(0.05, Math.cos(p.lat * D2R));
      const he = height(p.lat, p.lon + stepNm / 60 / c);
      const hw = height(p.lat, p.lon - stepNm / 60 / c);
      const gN = (hn - hs) / (2 * stepNm); // feet per nm, northward
      const gE = (he - hw) / (2 * stepNm);
      const slope = Math.hypot(gN, gE);
      // light from the north-west: slopes facing away from it are cut darker
      const facingLight = (gE * 0.7071 - gN * 0.7071) / (slope || 1); // downhill · north-west
      const shade = 1 - 0.45 * facingLight;
      const r = rough ? 1 + rough * (roughAt(p.lat, p.lon) - 0.5) * 2 : 1;
      if (slope * shade * r < 34) continue;
      const s = Math.min(1, (slope * shade * r - 34) / 100);
      if (hashInt(gx, gy, level, 3) > 0.25 + s * 1.4) continue; // gentle slopes get fewer strokes
      // strokes stand in rows between contours, with a thin gap at each contour, as engravers cut them
      if ((h0 / band) % 1 > 0.8) continue;
      // downhill direction on the sheet
      const down = destination(p, (Math.atan2(-gE, -gN) / D2R + 360) % 360, 1);
      const q = proj.forward(down.lat, down.lon);
      if (!q) continue;
      let dx = q[0] - x;
      let dy = q[1] - y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const len = sp * (0.55 + 0.45 * s);
      strokes[Math.min(3, Math.floor(s * 4))].push(x - dx * len * 0.5, y - dy * len * 0.5, x + dx * len * 0.5, y + dy * len * 0.5);
    }
  }
  ctx.strokeStyle = S.hachure;
  ctx.lineCap = 'round';
  strokes.forEach((list, i) => {
    if (!list.length) return;
    ctx.globalAlpha = 0.35 + i * 0.17;
    ctx.lineWidth = 0.45 + i * 0.28;
    ctx.beginPath();
    for (let j = 0; j < list.length; j += 4) {
      ctx.moveTo(list[j], list[j + 1]);
      ctx.lineTo(list[j + 2], list[j + 3]);
    }
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
}

// Short strokes on one side of the ice edge, varying in length, like engraved pack ice.
function iceTicks(ctx, pts, every, len) {
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  let carry = 0;
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const l = Math.hypot(bx - ax, by - ay);
    if (!l) continue;
    const ux = (bx - ax) / l;
    const uy = (by - ay) / l;
    let s = carry;
    while (s < l) {
      const x = ax + ux * s;
      const y = ay + uy * s;
      const r = len * (0.4 + 0.6 * hashInt(Math.round(x * 4), Math.round(y * 4), n++, 9));
      ctx.moveTo(x, y);
      ctx.lineTo(x - uy * r, y + ux * r);
      s += every;
    }
    carry = s - l;
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- railway ticks
function ticks(ctx, pts, every, half, width) {
  ctx.lineWidth = width;
  ctx.beginPath();
  let carry = every / 2;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    let s = carry;
    while (s < len) {
      const x = ax + ux * s;
      const y = ay + uy * s;
      ctx.moveTo(x - uy * half, y + ux * half);
      ctx.lineTo(x + uy * half, y - ux * half);
      s += every;
    }
    carry = s - len;
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- graticule
function graticule(ctx, { proj, level, style: S }, W, H) {
  const step = level <= 2 ? 10 : level <= 4 ? 5 : 2;
  const res = level <= 2 ? 1 : level <= 4 ? 0.25 : 0.1;
  const inside = (p) => p && p[0] > -40 && p[1] > -40 && p[0] < W + 40 && p[1] < H + 40;
  // which part of the globe the sheet covers (so close-ups do not trace the whole world)
  let la0 = -90;
  let la1 = 90;
  let lo0 = -180;
  let lo1 = 180;
  if (proj.kind === 'tile') {
    const corners = [[0, 0], [W, 0], [0, H], [W, H], [W / 2, 0], [W / 2, H], [0, H / 2], [W, H / 2], [W / 2, H / 2]].map(([x, y]) => proj.inverse(x, y));
    la0 = Math.min(...corners.map((c) => c.lat)) - 1;
    la1 = Math.max(...corners.map((c) => c.lat)) + 1;
    const pole = Math.abs(proj.inverse(W / 2, H / 2).lat) > 60 && (la1 > 88 || la0 < -88 || level <= 1);
    if (!pole && level >= 2) {
      const c = corners[8].lon;
      const span = Math.max(...corners.map((q) => Math.abs((((q.lon - c + 540) % 360) - 180)))) + 1;
      lo0 = c - span;
      lo1 = c + span;
    }
    if (la1 > 88 || la0 < -88) { lo0 = -180; lo1 = 180; }
  }
  const trace = (fn, a, b) => {
    ctx.beginPath();
    let pen = false;
    for (let t = a; t <= b + 1e-9; t += res) {
      const p = fn(t);
      if (!p || !inside(p)) { pen = false; continue; }
      if (pen) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
      pen = true;
    }
    ctx.stroke();
  };
  ctx.strokeStyle = S.graticule;
  ctx.lineWidth = 0.5;
  ctx.globalAlpha = 0.55;
  const fl = (v, s) => Math.floor(v / s) * s;
  for (let lon = fl(lo0, step); lon <= lo1; lon += step) {
    const lim = lon % 30 === 0 ? 80 : 75;
    trace((lat) => proj.forward(lat, lon), Math.max(-lim, la0), Math.min(lim, la1));
  }
  for (let lat = Math.max(-80, fl(la0, step)); lat <= Math.min(80, la1); lat += step) trace((lon) => proj.forward(lat, lon), lo0, lo1);
  // tropics and polar circles, dashed and named
  ctx.setLineDash([6, 4]);
  ctx.globalAlpha = 0.7;
  const special = [[23.44, 'Tropic of the North'], [-23.44, 'Tropic of the South'], [66.56, 'Arctic Circle'], [-66.56, 'Antarctic Circle']];
  for (const [lat] of special) if (lat >= la0 && lat <= la1) trace((lon) => proj.forward(lat, lon), lo0, lo1);
  ctx.setLineDash([]);
  // numbers: degrees along the equator and every 30th parallel for meridians, along every 30th meridian for parallels
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = S.graticule;
  const px = level <= 2 ? 8.5 : 9.5;
  ctx.font = font(S, 'roman', px);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  const numStep = level <= 2 ? 30 : 10;
  const along = level <= 2 ? [0, 30, -30, 60, -60] : null;
  for (let lon = fl(lo0, step); lon <= lo1; lon += step) {
    if (lon % (level <= 2 ? 30 : numStep) !== 0) continue;
    const lats = along || rangeStep(Math.max(-80, fl(la0, numStep)), Math.min(80, la1), numStep);
    for (const lat of lats) {
      if (Math.abs(lat) >= 70 && lon % 30 !== 0) continue; // the meridians crowd together near the poles
      const p = proj.forward(lat, lon);
      if (!inside(p)) continue;
      const w = ((lon + 540) % 360) - 180;
      ctx.fillText(`${Math.abs(w)}°${w === 0 || Math.abs(w) === 180 ? '' : w > 0 ? 'E' : 'W'}`, p[0] + 2, p[1] - 1);
    }
  }
  ctx.textBaseline = 'top';
  for (let lat = Math.max(-80, fl(la0, step)); lat <= Math.min(80, la1); lat += step) {
    if (lat === 0) continue;
    if (lat % (level <= 2 ? 10 : numStep) !== 0) continue;
    const lons = level <= 2 ? rangeStep(-180, 150, 30) : rangeStep(fl(lo0, numStep), lo1, numStep);
    for (const lon of lons) {
      if (Math.abs(lat) >= 70 && lon % 30 !== 0) continue;
      const p = proj.forward(lat, lon);
      if (!inside(p)) continue;
      ctx.fillText(`${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`, p[0] + 2, p[1] + 1);
    }
  }
  // names of the tropics and circles, on the meridians 15° either side of every 90th
  ctx.font = font(S, 'italic', px + 0.5, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const [lat, name] of special) {
    for (const lon of level <= 2 ? [-165, -75, 15, 105] : rangeStep(fl(lo0, 10) + 5, lo1, 20)) {
      const p = proj.forward(lat, lon);
      const q = proj.forward(lat, lon + 0.5);
      if (!inside(p) || !q) continue;
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(Math.atan2(q[1] - p[1], q[0] - p[0]));
      ctx.fillText(name, 0, -2);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
const rangeStep = (a, b, s) => {
  const out = [];
  for (let v = a; v <= b; v += s) out.push(v);
  return out;
};

// ---------------------------------------------------------------- lettering along a path
function pathLabel(ctx, S, cls, text, h, pts, level) {
  const c = LABEL[cls];
  if (!c || pts.length < 2) return;
  // read left to right
  if (pts.at(-1)[0] < pts[0][0]) pts = [...pts].reverse();
  const seg = [0];
  for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = seg.at(-1);
  let size;
  if (h) size = total / (text.length * (c.w + c.track)); // area labels fill their path
  else size = c.px;
  if (size < 5) return;
  const italic = c.font === 'italic';
  const fam = cls === 'nation' ? 'caps' : italic ? 'italic' : c.font;
  ctx.font = font(S, fam, size, italic);
  const track = c.track * size;
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const len = widths.reduce((a, b) => a + b, 0) + track * (text.length - 1);
  let s = (total - len) / 2;
  const colour = {
    nation: S.lettering.nation, ocean: S.lettering.water, sea: S.lettering.water, inland: S.lettering.water,
    range: S.lettering.range, unexplored: S.lettering.land, river: S.river, route: S.route,
  }[cls] ?? S.lettering.land;
  ctx.fillStyle = colour;
  ctx.globalAlpha = cls === 'nation' ? 0.85 : cls === 'route' ? 0.9 : 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lift = cls === 'river' || cls === 'route' ? -size * 0.6 : 0; // sit beside the line, not on it
  const at = (d) => {
    let i = 1;
    while (i < seg.length - 1 && seg[i] < d) i++;
    const t = (d - seg[i - 1]) / Math.max(1e-6, seg[i] - seg[i - 1]);
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax)];
  };
  [...text].forEach((ch, i) => {
    const mid = s + widths[i] / 2;
    const [x, y, a] = at(Math.max(0, Math.min(total, mid)));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    if (cls === 'river' || cls === 'route') {
      ctx.strokeStyle = S.paper;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 2.5;
      ctx.strokeText(ch, 0, lift);
      ctx.globalAlpha = 1;
    }
    ctx.fillText(ch, 0, lift);
    ctx.restore();
    s += widths[i] + track;
  });
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- places
function places(ctx, S, pts, level) {
  for (const [xq, yq, cls, text, side, flags] of pts) {
    const x = xq / Q;
    const y = yq / Q;
    const c = LABEL[cls];
    ctx.fillStyle = S.ink;
    ctx.strokeStyle = S.ink;
    let sym = 2.5;
    if (cls === 'capital') {
      sym = 4;
      ctx.lineWidth = 0.9;
      ctx.fillStyle = S.paper;
      ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = S.red;
      ctx.beginPath(); ctx.arc(x, y, 1.9, 0, 7); ctx.fill();
    } else if (cls === 'city') {
      sym = 3.5;
      ctx.lineWidth = 0.8;
      ctx.fillStyle = S.paper;
      ctx.beginPath(); ctx.arc(x, y, 2.9, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = S.ink;
      ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
    } else if (cls === 'town') {
      ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill();
    } else if (cls === 'peak') {
      ctx.beginPath(); ctx.moveTo(x, y - 2.6); ctx.lineTo(x + 2.4, y + 1.6); ctx.lineTo(x - 2.4, y + 1.6); ctx.closePath(); ctx.fill();
    }
    // facilities, close in: a mooring mast (red, upright) and a naval anchor mark
    if (flags && level >= 3) {
      if (flags.includes('m')) {
        ctx.strokeStyle = S.red;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x - sym - 3, y + 2); ctx.lineTo(x - sym - 3, y - 7);
        ctx.moveTo(x - sym - 5.5, y - 7); ctx.lineTo(x - sym - 0.5, y - 7);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(x - sym - 3, y - 8.4, 1.3, 0, 7); ctx.stroke();
      }
      if (flags.includes('n')) {
        ctx.strokeStyle = S.ink;
        ctx.lineWidth = 0.8;
        const ax = x + sym + 2;
        const ay = y + sym + 3;
        ctx.beginPath();
        ctx.moveTo(ax, ay - 3); ctx.lineTo(ax, ay + 3);
        ctx.moveTo(ax - 2, ay - 1.5); ctx.lineTo(ax + 2, ay - 1.5);
        ctx.moveTo(ax - 2.5, ay + 1.5); ctx.quadraticCurveTo(ax, ay + 4.5, ax + 2.5, ay + 1.5);
        ctx.stroke();
      }
      if (flags.includes('l') && level >= 4) {
        ctx.fillStyle = S.red;
        star(ctx, x + sym + 1, y - sym - 1, 2.2);
      }
    }
    if (!text) continue;
    const px = c.px;
    const italic = c.font === 'italic';
    ctx.font = font(S, italic ? 'italic' : c.font, px, italic);
    const w = ctx.measureText(text).width + c.track * px * text.length;
    const g = sym + 2;
    let tx;
    let ty;
    const hh = px * 1.05;
    switch (side) {
      case 'E': tx = x + g; ty = y; break;
      case 'W': tx = x - g - w; ty = y; break;
      case 'NE': tx = x + g * 0.7; ty = y - g * 0.7 - hh / 2; break;
      case 'SE': tx = x + g * 0.7; ty = y + g * 0.7 + hh / 2; break;
      case 'NW': tx = x - g * 0.7 - w; ty = y - g * 0.7 - hh / 2; break;
      case 'SW': tx = x - g * 0.7 - w; ty = y + g * 0.7 + hh / 2; break;
      case 'N': tx = x - w / 2; ty = y - g - hh / 2; break;
      default: tx = x - w / 2; ty = y + g + hh / 2;
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(c.track * px).toFixed(2)}px`;
    ctx.strokeStyle = S.paper;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.4;
    ctx.strokeText(text, tx, ty);
    ctx.globalAlpha = 1;
    ctx.fillStyle = cls === 'peak' ? S.hachure : S.lettering.land;
    ctx.fillText(text, tx, ty);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- furniture
function cartouche(ctx, S, x, y, w, s, rot) {
  if (w < 60) return;
  const h = w * 0.78;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = S.paper;
  ctx.strokeStyle = S.ink;
  // frame: a heavy and a fine rule, with corner flourishes
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = Math.max(1, w / 260);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = Math.max(0.5, w / 700);
  const m = w * 0.025;
  ctx.strokeRect(-w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = sx * (w / 2 - m);
    const cy = sy * (h / 2 - m);
    ctx.beginPath();
    ctx.arc(cx, cy, m * 1.6, 0, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - sx * m * 0.6, cy + sy * m * 3.5);
    ctx.bezierCurveTo(cx - sx * m * 2.5, cy + sy * m * 2, cx - sx * m * 2, cy - sy * m * 0.5, cx + sx * m * 3.5, cy - sy * m * 0.6);
    ctx.stroke();
  }
  ctx.fillStyle = S.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const line = (txt, fam, size, yy, italic = false, spacing = 0) => {
    ctx.font = font(S, fam, size, italic);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing * size}px`;
    ctx.fillText(txt, 0, yy);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
  const u = w / 100;
  line('THE GENERAL ATLAS', 'caps', 4.2 * u, -h / 2 + 12 * u, false, 0.25);
  line('Zepplins', 'script', 15 * u, -h / 2 + 30 * u);
  line('of the World and its Air Routes', 'flavour', 3.8 * u, -h / 2 + 37 * u, true);
  ctx.fillRect(-18 * u, -h / 2 + 40.5 * u, 36 * u, 0.25 * u);
  line('FOURTH EDITION · 1908', 'caps', 3 * u, -h / 2 + 46 * u, false, 0.2);
  // scale bars: nautical and statute miles, true at this latitude
  const bar = (miles, nmPerUnit, yy, label) => {
    const steps = 5;
    const L = (miles * nmPerUnit * s) / steps;
    const x0 = -(L * steps) / 2;
    ctx.lineWidth = Math.max(0.5, u * 0.15);
    for (let i = 0; i < steps; i++) {
      ctx.fillStyle = i % 2 ? S.paper : S.ink;
      ctx.fillRect(x0 + i * L, yy, L, 1.1 * u);
      ctx.strokeRect(x0 + i * L, yy, L, 1.1 * u);
    }
    ctx.fillStyle = S.ink;
    ctx.font = font(S, 'roman', 2.4 * u);
    for (let i = 0; i <= steps; i++) ctx.fillText(String((miles / steps) * i), x0 + i * L, yy - 0.6 * u);
    ctx.font = font(S, 'italic', 2.6 * u, true);
    ctx.fillText(label, 0, yy + 4.2 * u);
  };
  bar(500, 1, -h / 2 + 55 * u, 'Nautical Miles');
  bar(500, 0.868976, -h / 2 + 66 * u, 'Statute Miles');
  ctx.fillStyle = S.ink;
  line('Engraved and published by Marrow, Quill & Co., Kestrelbury', 'flavour', 2.6 * u, h / 2 - 5 * u, true);
  ctx.restore();
}

function rose(ctx, S, x, y, d, rot) {
  if (d < 30) return;
  const r = d / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = S.ink;
  ctx.lineWidth = Math.max(0.5, r / 140);
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, 7); ctx.stroke();
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const l = i % 8 === 0 ? 0.1 : i % 2 === 0 ? 0.05 : 0.03;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * r * 0.72, -Math.cos(a) * r * 0.72);
    ctx.lineTo(Math.sin(a) * r * (0.72 - l), -Math.cos(a) * r * (0.72 - l));
    ctx.stroke();
  }
  const point = (a, len, wid) => {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.sin(a) * len, -Math.cos(a) * len);
      ctx.lineTo(Math.sin(a + side * wid) * len * 0.28, -Math.cos(a + side * wid) * len * 0.28);
      ctx.closePath();
      ctx.fillStyle = side < 0 ? S.ink : S.paper;
      ctx.fill();
      ctx.stroke();
    }
  };
  for (let i = 0; i < 8; i++) point(((i + 0.5) / 8) * Math.PI * 2 - Math.PI / 8 + Math.PI / 8, r * 0.42, 0.35);
  for (let i = 0; i < 4; i++) point((i / 4) * Math.PI * 2, r * 0.7, 0.3);
  ctx.fillStyle = S.ink;
  ctx.font = font(S, 'caps', r * 0.16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r * 0.9);
  ctx.restore();
}

// ---------------------------------------------------------------- paper
function paper(ctx, { proj, level, style: S, tileOrigin = [0, 0], seedKey = 0 }, W, H) {
  // foxing: soft brown blotches from a smooth noise on the globe, so they run on across tiles
  const n = 24;
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n + 1, n + 1) : Object.assign(document.createElement('canvas'), { width: n + 1, height: n + 1 });
  const g = c.getContext('2d');
  const img = g.createImageData(n + 1, n + 1);
  const base = parseInt(S.paperDark.slice(1), 16);
  const [r0, g0, b0] = [(base >> 16) & 255, (base >> 8) & 255, base & 255];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const v = proj.inverseVec((i / n) * W, (j / n) * H);
    const f = vnoise(v[0] * 9 + 3, v[1] * 9 + 1, v[2] * 9) * 0.65 + vnoise(v[0] * 40, v[1] * 40, v[2] * 40) * 0.35;
    const a = Math.max(0, (f - 0.55) / 0.45) ** 1.5;
    const o = (j * (n + 1) + i) * 4;
    img.data[o] = r0; img.data[o + 1] = g0; img.data[o + 2] = b0;
    img.data[o + 3] = Math.round(255 * Math.min(1, a * 2.2) * S.foxing * (level <= 1 ? 0.55 : 1)); // gentler on the whole-globe tiles
  }
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(c, 0, 0, n + 1, n + 1, -W / (2 * n), -H / (2 * n), W + W / n, H + H / n);
  ctx.restore();
  // grain: fine specks
  const rng = rngFrom(Math.floor(tileOrigin[0] * 7919 + tileOrigin[1] * 104729 + level * 13 + seedKey));
  ctx.save();
  ctx.fillStyle = S.paperDark;
  const count = Math.round((W * H) / 180);
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = S.grain * (0.4 + rng());
    const s = 0.4 + rng() * 0.9;
    ctx.fillRect(rng() * W, rng() * H, s, s);
  }
  ctx.restore();
}
