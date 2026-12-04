// Cutting the world's features into the cube-sphere tile pyramid (plan section 10, "Tiles").
// Each tile holds its features already projected, simplified for its level and clipped to
// it (with a small overlap), in tile pixels × 8 as whole numbers, each line or ring stored
// as its first point and then the steps between points. The browser does no projection.
import { toVec } from '../../src/sim/geo.js';
import { FACES, TILE_PX, MAX_LEVEL, toFace, levelPxPerNm } from '../../src/render/cube.js';
import { simplify } from './lines.mjs';

export const Q = 8; // coordinate units per pixel
const BUF = 16; // overlap around each tile, pixels (more than the widest stroke, so cut edges never show)
const MIN_DOT = 0.2; // how far round the globe a face's projection is used

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const lerpV = (a, b, t) => norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);

/** Clip a closed ring of unit vectors to the cap dot(v, n) >= c (Sutherland–Hodgman). */
function clipRingCap(ring, n, c) {
  const out = [];
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    const da = dot(a, n) - c;
    const db = dot(b, n) - c;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) out.push(lerpV(a, b, da / (da - db)));
  }
  return out;
}

/** Split an open line of unit vectors into the runs inside the cap. */
function clipLineCap(line, n, c) {
  const runs = [];
  let cur = null;
  for (let k = 0; k < line.length; k++) {
    const v = line[k];
    const d = dot(v, n) - c;
    if (d >= 0) {
      if (!cur) {
        cur = [];
        if (k > 0) {
          const u = line[k - 1];
          const du = dot(u, n) - c;
          cur.push(lerpV(u, v, du / (du - d)));
        }
        runs.push(cur);
      }
      cur.push(v);
    } else if (cur) {
      const u = line[k - 1];
      const du = dot(u, n) - c;
      cur.push(lerpV(u, v, du / (du - d)));
      cur = null;
    }
  }
  return runs.filter((r) => r.length > 1);
}

/** Clip a ring of [x, y] to a rectangle (Sutherland–Hodgman, one edge at a time). */
function clipRingRect(ring, x0, y0, x1, y1) {
  let pts = ring;
  const edges = [
    (p) => p[0] - x0, (p) => x1 - p[0], (p) => p[1] - y0, (p) => y1 - p[1],
  ];
  for (const f of edges) {
    if (!pts.length) break;
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % pts.length];
      const da = f(a);
      const db = f(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    pts = out;
  }
  return pts;
}

/** Clip an open line of [x, y] to a rectangle: the runs inside it (Liang–Barsky per segment). */
function clipLineRect(line, x0, y0, x1, y1) {
  const runs = [];
  let cur = null;
  for (let k = 1; k < line.length; k++) {
    const [ax, ay] = line[k - 1];
    const [bx, by] = line[k];
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    let ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
      else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (!ok) { cur = null; continue; }
    const s = [ax + dx * t0, ay + dy * t0];
    const e = [ax + dx * t1, ay + dy * t1];
    if (!cur || t0 > 0) runs.push((cur = [s]));
    cur.push(e);
    if (t1 < 1) cur = null;
  }
  return runs.filter((r) => r.length > 1);
}

const bbox = (pts) => {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

/** First point, then steps, in whole units of 1/Q pixel; repeated points dropped. */
function encode(pts, ox, oy) {
  const out = [];
  let px = 0;
  let py = 0;
  for (let k = 0; k < pts.length; k++) {
    const x = Math.round((pts[k][0] - ox) * Q);
    const y = Math.round((pts[k][1] - oy) * Q);
    if (k > 0 && x === px && y === py) continue;
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

/** Face-wide pixel coordinates at a level, from equal-angle coordinates. */
const facePx = (a, b, level) => {
  const s = (2 ** level * TILE_PX) / 2;
  return [(a + 1) * s, (1 - b) * s];
};

/**
 * Cut all layers into tiles. `layers` describes each layer:
 *   { name, type: 'ring' | 'line', items: [{ geom, attrs, levels: [min, max] }] }
 * where geom is a list of rings (each [[lat, lon]...]) for 'ring' (one polygon, holes
 * included) or one [[lat, lon]...] line for 'line'. Labels and points are passed apart.
 * Returns Map tileKey → tile object.
 */
export function cutTiles({ layers, points, paths, furniture, log = console.log }) {
  const tiles = new Map();
  const tileOf = (face, level, tx, ty) => {
    const key = `${face}/${level}/${tx}/${ty}`;
    let t = tiles.get(key);
    if (!t) tiles.set(key, (t = { k: key }));
    return t;
  };
  const push = (t, name, entry) => (t[name] || (t[name] = [])).push(entry);

  for (let face = 0; face < 6; face++) {
    const n = FACES[face].n;
    let t0 = Date.now();
    for (const layer of layers) {
      for (const item of layer.items) {
        // project once per face
        let parts; // for rings: one polygon as a list of rings; for lines: a list of runs
        if (layer.type === 'ring') {
          parts = item.geom.map((r) => clipRingCap(r.map(([lat, lon]) => toVec({ lat, lon })), n, MIN_DOT)).filter((r) => r.length > 2);
          if (!parts.length) continue;
          // a polygon whose outer ring is cut away keeps no meaning; holes may vanish alone
          if (item.geom.length && parts.length < item.geom.length && !clipRingCap(item.geom[0].map(([lat, lon]) => toVec({ lat, lon })), n, MIN_DOT).length) continue;
        } else {
          parts = clipLineCap(item.geom.map(([lat, lon]) => toVec({ lat, lon })), n, MIN_DOT);
          if (!parts.length) continue;
        }
        const ab = parts.map((p) => p.map((v) => toFace(face, v, 0)));
        const [lmin, lmax] = item.levels ?? [0, MAX_LEVEL];
        for (let level = lmin; level <= lmax; level++) {
          const N = 2 ** level;
          const geoms = [];
          for (const p of ab) {
            let px = p.map(([a, b]) => facePx(a, b, level));
            px = simplify(px, level >= 3 ? 0.3 : 0.4);
            const bb = bbox(px);
            if (layer.type === 'ring' && (px.length < 3 || (bb[2] - bb[0] < 0.8 && bb[3] - bb[1] < 0.8))) continue;
            if (layer.type === 'line' && px.length < 2) continue;
            geoms.push({ px, bb });
          }
          if (!geoms.length) continue;
          // the tiles this item touches
          const all = [Math.min(...geoms.map((g) => g.bb[0])), Math.min(...geoms.map((g) => g.bb[1])), Math.max(...geoms.map((g) => g.bb[2])), Math.max(...geoms.map((g) => g.bb[3]))];
          const tx0 = Math.max(0, Math.floor((all[0] - BUF) / TILE_PX));
          const tx1 = Math.min(N - 1, Math.floor((all[2] + BUF) / TILE_PX));
          const ty0 = Math.max(0, Math.floor((all[1] - BUF) / TILE_PX));
          const ty1 = Math.min(N - 1, Math.floor((all[3] + BUF) / TILE_PX));
          for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
            const x0 = tx * TILE_PX - BUF;
            const y0 = ty * TILE_PX - BUF;
            const x1 = (tx + 1) * TILE_PX + BUF;
            const y1 = (ty + 1) * TILE_PX + BUF;
            const enc = [];
            if (layer.type === 'ring') {
              for (const g of geoms) {
                if (g.bb[2] < x0 || g.bb[0] > x1 || g.bb[3] < y0 || g.bb[1] > y1) continue;
                const c = clipRingRect(g.px, x0, y0, x1, y1);
                if (c.length > 2) enc.push(encode(c, tx * TILE_PX, ty * TILE_PX));
              }
            } else {
              for (const g of geoms) {
                if (g.bb[2] < x0 || g.bb[0] > x1 || g.bb[3] < y0 || g.bb[1] > y1) continue;
                for (const run of clipLineRect(g.px, x0, y0, x1, y1)) enc.push(encode(run, tx * TILE_PX, ty * TILE_PX));
              }
            }
            if (!enc.length) continue;
            const t = tileOf(face, level, tx, ty);
            if (layer.type === 'ring') push(t, layer.name, [...(item.attrs ?? []), enc]);
            else for (const e of enc) if (e.length >= 4) push(t, layer.name, [...(item.attrs ?? []), e]);
          }
        }
      }
    }

    // points (places, spot heights): kept if within reach of the tile, for their label
    for (const p of points) {
      const ab = toFace(face, toVec(p), MIN_DOT);
      if (!ab) continue;
      for (let level = p.level; level <= MAX_LEVEL; level++) {
        const [x, y] = facePx(ab[0], ab[1], level);
        forTilesNear(level, x, y, x, y, 110, (tx, ty) => {
          push(tileOf(face, level, tx, ty), 'pt', [Math.round((x - tx * TILE_PX) * Q), Math.round((y - ty * TILE_PX) * Q), ...p.attrs]);
        });
      }
    }

    // path labels: the whole path, unclipped, so letters crossing tile edges match
    for (const l of paths) {
      const vs = l.pts.map(([lat, lon]) => toFace(face, toVec({ lat, lon }), MIN_DOT));
      if (vs.some((v) => !v)) continue;
      const [lmin, lmax] = l.levels;
      for (let level = lmin; level <= lmax; level++) {
        const px = vs.map(([a, b]) => facePx(a, b, level));
        const bb = bbox(px);
        const reach = l.h ? l.h * levelPxPerNm(level) * 1.2 : 60;
        forTilesNear(level, bb[0], bb[1], bb[2], bb[3], reach, (tx, ty) => {
          push(tileOf(face, level, tx, ty), 'lab', [...l.attrs, encode(px, tx * TILE_PX, ty * TILE_PX)]);
        });
      }
    }

    // furniture: cartouche and roses
    for (const f of furniture) {
      const ab = toFace(face, toVec(f), MIN_DOT);
      if (!ab) continue;
      for (let level = 0; level <= MAX_LEVEL; level++) {
        const [x, y] = facePx(ab[0], ab[1], level);
        const r = f.nm * levelPxPerNm(level) * 0.75;
        forTilesNear(level, x - r, y - r, x + r, y + r, 4, (tx, ty) => {
          push(tileOf(face, level, tx, ty), 'fur', [f.kind, Math.round((x - tx * TILE_PX) * Q), Math.round((y - ty * TILE_PX) * Q), f.nm]);
        });
      }
    }
    log(`    face ${face} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    t0 = Date.now();
  }
  return tiles;
}

function forTilesNear(level, x0, y0, x1, y1, m, fn) {
  const N = 2 ** level;
  const a = Math.max(0, Math.floor((x0 - m) / TILE_PX));
  const b = Math.min(N - 1, Math.floor((x1 + m) / TILE_PX));
  const c = Math.max(0, Math.floor((y0 - m) / TILE_PX));
  const d = Math.min(N - 1, Math.floor((y1 + m) / TILE_PX));
  for (let ty = c; ty <= d; ty++) for (let tx = a; tx <= b; tx++) fn(tx, ty);
}

/** Decode one stored line or ring back to tile pixels (the painter has its own copy). */
export function decode(arr) {
  const out = [];
  let x = 0;
  let y = 0;
  for (let k = 0; k < arr.length; k += 2) {
    x += arr[k];
    y += arr[k + 1];
    out.push([x / Q, y / Q]);
  }
  return out;
}

export { clipRingRect, clipLineRect, clipRingCap, clipLineCap, encode };

/**
 * The whole world as one flat latitude-longitude "tile" (`width` × width/2 pixels), with
 * what a tile at `level` would hold: for the whole-world review sheet.
 */
export function cutEquirect({ layers, points, paths, furniture, width, level = 1 }) {
  const H = width / 2;
  const fx = (lon) => ((lon + 180) / 360) * width;
  const fy = (lat) => ((90 - lat) / 180) * H;
  // a line in pixels, broken where it jumps across the date line
  const runs = (pts) => {
    const out = [];
    let cur = null;
    for (const [lat, lon] of pts) {
      const p = [fx(lon), fy(lat)];
      if (cur && Math.abs(p[0] - cur.at(-1)[0]) > width / 2) cur = null;
      if (!cur) out.push((cur = []));
      cur.push(p);
    }
    return out.filter((r) => r.length > 1);
  };
  const t = {};
  const push = (name, entry) => (t[name] || (t[name] = [])).push(entry);
  for (const layer of layers) {
    for (const item of layer.items) {
      const [a, b] = item.levels ?? [0, MAX_LEVEL];
      if (level < a || level > b) continue;
      if (layer.type === 'ring') {
        const rings = item.geom.map((r) => simplify(r.map(([lat, lon]) => [fx(lon), fy(lat)]), 0.4)).filter((r) => r.length > 2);
        if (rings.length) push(layer.name, [...(item.attrs ?? []), rings.map((r) => encode(r, 0, 0))]);
      } else {
        for (const r of runs(item.geom)) push(layer.name, [...(item.attrs ?? []), encode(simplify(r, 0.4), 0, 0)]);
      }
    }
  }
  for (const p of points) if (p.level <= level) push('pt', [Math.round(fx(p.lon) * Q), Math.round(fy(p.lat) * Q), ...p.attrs]);
  for (const l of paths) {
    if (level < l.levels[0] || level > l.levels[1]) continue;
    let prev = null;
    const px = l.pts.map(([lat, lon]) => {
      let x = fx(lon);
      if (prev !== null) while (x - prev > width / 2) x -= width;
      if (prev !== null) while (prev - x > width / 2) x += width;
      prev = x;
      return [x, fy(lat)];
    });
    push('lab', [...l.attrs, encode(px, 0, 0)]);
  }
  for (const f of furniture) push('fur', [f.kind, Math.round(fx(f.lon) * Q), Math.round(fy(f.lat) * Q), f.nm]);
  return t;
}
