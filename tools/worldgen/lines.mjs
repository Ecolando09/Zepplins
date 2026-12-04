// Turning grids into map lines: contours (via d3-contour) as rings and polylines of
// [lat, lon] points, smoothing, and dropping the artificial pieces along the grid's edges.
import { contours } from 'd3-contour';
import { gridToLatLon, sample } from './grid.mjs';

/** Rings (closed, as [[lat, lon], ...]) where `field` >= threshold. Each polygon's rings together, outer first. */
export function contourPolygons(field, W, H, threshold) {
  const [mp] = contours().size([W, H]).thresholds([threshold])(field);
  return mp.coordinates.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x, y])));
}

const onEdge = ([x, y], W, H) => x <= 1e-6 || y <= 1e-6 || x >= W - 1e-6 || y >= H - 1e-6;

/**
 * Open lines along the contour, leaving out the pieces that run along the grid's
 * edge (the 180° meridian and the poles) and pieces for which `keep(midpoint)` says no.
 * Points stay in grid coordinates.
 */
export function contourLines(field, W, H, threshold, keep = () => true) {
  const lines = [];
  for (const poly of contourPolygons(field, W, H, threshold)) {
    for (const ring of poly) lines.push(...splitRing(ring, W, H, keep));
  }
  return lines;
}

/** A closed ring (first point repeated last) cut into the runs whose pieces pass `keep`. */
export function splitRing(ring, W, H, keep = () => true) {
  const runs = [];
  let cur = null;
  let broken = false;
  for (let k = 0; k + 1 < ring.length; k++) {
    const a = ring[k];
    const b = ring[k + 1];
    const ok = !(onEdge(a, W, H) && onEdge(b, W, H)) && keep([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    if (ok) {
      if (!cur) runs.push((cur = [a]));
      cur.push(b);
    } else {
      broken = true;
      cur = null;
    }
  }
  if (!broken) return runs; // the whole ring, still closed
  // the run that ends at the ring's end continues into the run that starts at its start
  if (runs.length > 1 && runs[0][0] === ring[0] && runs[runs.length - 1].at(-1) === ring.at(-1)) {
    const last = runs.pop();
    runs[0] = last.concat(runs[0].slice(1));
  }
  return runs.filter((r) => r.length > 2);
}

/** Chaikin smoothing (closed rings keep closed). */
export function chaikin(pts, closed, passes = 2) {
  let p = pts;
  for (let k = 0; k < passes; k++) {
    const out = [];
    const n = p.length;
    if (!closed) out.push(p[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = p[i];
      const b = p[(i + 1) % n];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push(p[n - 1]);
    p = out;
  }
  return p;
}

/** Grid points to [lat, lon], rounded to 1e-4°. */
export function toLatLon(pts, W, H) {
  return pts.map(([x, y]) => {
    const { lat, lon } = gridToLatLon(x, y, W, H);
    return [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4];
  });
}

/** Value of a grid at a grid-coordinate point (d3-contour corners → cell centres). */
export const atGrid = (field, W, H, [x, y]) => {
  const { lat, lon } = gridToLatLon(x, y, W, H);
  return sample(field, W, H, lat, lon);
};

/** Ramer–Douglas–Peucker simplification of [x, y] points with a tolerance. */
export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s];
    const [bx, by] = pts[e];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let best = -1;
    let bi = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      let d;
      if (l2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > best) { best = d; bi = i; }
    }
    if (best > t2) {
      keep[bi] = 1;
      stack.push([s, bi], [bi, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
