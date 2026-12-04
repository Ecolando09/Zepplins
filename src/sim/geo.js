// Sphere maths for Zepplins. This file is the single home of the coordinate
// conventions; everything else (the renderer, the world generator) uses these.
//
// Positions:  { lat, lon } in degrees. Latitude −90 (south pole) to 90 (north pole),
//             longitude −180 to 180, east positive.
// Distances:  nautical miles. The world is Earth-sized: 1° of latitude = 60 nm.
// Headings:   degrees true, 0 = north, 90 = east, 0 to 360.
// 3D (unit vectors, and Three.js world space):
//             y points to the north pole,
//             z points out of (lat 0, lon 0),
//             x points out of (lat 0, lon 90 E).
//   x = cos(lat) sin(lon),  y = sin(lat),  z = cos(lat) cos(lon)

export const NM_PER_DEGREE = 60;
export const EARTH_RADIUS_NM = (360 * NM_PER_DEGREE) / (2 * Math.PI); // ≈ 3437.75

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

/** Wrap a longitude into −180..180 (180 itself stays 180). */
export function wrapLon(lon) {
  const w = ((((lon + 180) % 360) + 360) % 360) - 180;
  return w === -180 && lon > 0 ? 180 : w;
}

/** Wrap a heading into 0..360. */
export function wrapHeading(h) {
  return ((h % 360) + 360) % 360;
}

/** Unit vector [x, y, z] for a position. */
export function toVec({ lat, lon }) {
  const la = lat * D2R;
  const lo = lon * D2R;
  const c = Math.cos(la);
  return [c * Math.sin(lo), Math.sin(la), c * Math.cos(lo)];
}

/** Position for a vector (need not be unit length). */
export function fromVec([x, y, z]) {
  const r = Math.hypot(x, y, z);
  return { lat: Math.asin(Math.max(-1, Math.min(1, y / r))) * R2D, lon: Math.atan2(x, z) * R2D };
}

/** Great-circle distance between two positions, in nautical miles. */
export function distance(a, b) {
  const la1 = a.lat * D2R;
  const la2 = b.lat * D2R;
  const dla = la2 - la1;
  const dlo = (b.lon - a.lon) * D2R;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h))) * EARTH_RADIUS_NM;
}

/** Heading to fly at the start of the great circle from a to b, degrees true. */
export function initialHeading(a, b) {
  const la1 = a.lat * D2R;
  const la2 = b.lat * D2R;
  const dlo = (b.lon - a.lon) * D2R;
  const y = Math.sin(dlo) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dlo);
  return wrapHeading(Math.atan2(y, x) * R2D);
}

/** Where you end up flying `dist` nautical miles from `start` on initial heading `heading`. */
export function destination(start, heading, dist) {
  const d = dist / EARTH_RADIUS_NM;
  const h = heading * D2R;
  const la1 = start.lat * D2R;
  const lo1 = start.lon * D2R;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(h));
  const lo2 = lo1 + Math.atan2(Math.sin(h) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return { lat: la2 * R2D, lon: wrapLon(lo2 * R2D) };
}

/** Heading at the end of the great circle from a to b (as you arrive at b), degrees true. */
export function finalHeading(a, b) {
  return wrapHeading(initialHeading(b, a) + 180);
}

/** The point a fraction f (0..1) of the way along the great circle from a to b. */
export function intermediate(a, b, f) {
  const d = distance(a, b) / EARTH_RADIUS_NM;
  if (d < 1e-12) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d);
  const B = Math.sin(f * d) / Math.sin(d);
  const va = toVec(a);
  const vb = toVec(b);
  return fromVec([A * va[0] + B * vb[0], A * va[1] + B * vb[1], A * va[2] + B * vb[2]]);
}

/** Points along the great circle from a to b, no more than `stepNm` apart, both ends included. */
export function greatCirclePoints(a, b, stepNm = 60) {
  const n = Math.max(1, Math.ceil(distance(a, b) / stepNm));
  const out = [];
  for (let i = 0; i <= n; i++) out.push(intermediate(a, b, i / n));
  return out;
}

// Rhumb lines (constant compass heading), on the sphere.
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-89.9999, Math.min(89.9999, lat)) * D2R) / 2));

/** The constant heading of the rhumb line from a to b, degrees true. */
export function rhumbHeading(a, b) {
  const dlo = wrapLon(b.lon - a.lon) * D2R;
  return wrapHeading(Math.atan2(dlo, mercY(b.lat) - mercY(a.lat)) * R2D);
}

/** Length of the rhumb line from a to b, nautical miles (never shorter than the great circle). */
export function rhumbDistance(a, b) {
  const dla = (b.lat - a.lat) * D2R;
  const dlo = wrapLon(b.lon - a.lon) * D2R;
  const dpsi = mercY(b.lat) - mercY(a.lat);
  const q = Math.abs(dpsi) > 1e-12 ? dla / dpsi : Math.cos(a.lat * D2R);
  return Math.hypot(dla, q * dlo) * EARTH_RADIUS_NM;
}

/** Points along the rhumb line from a to b, no more than `stepNm` apart. */
export function rhumbPoints(a, b, stepNm = 60) {
  const n = Math.max(1, Math.ceil(rhumbDistance(a, b) / stepNm));
  const y0 = mercY(a.lat);
  const y1 = mercY(b.lat);
  const dlo = wrapLon(b.lon - a.lon);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    // along a rhumb line, latitude moves evenly with distance, longitude evenly with Mercator y
    const lat = a.lat + (b.lat - a.lat) * f;
    const g = Math.abs(y1 - y0) > 1e-9 ? (mercY(lat) - y0) / (y1 - y0) : f;
    out.push({ lat, lon: wrapLon(a.lon + dlo * g) });
  }
  return out;
}

/** Points of a true circle on the globe: every point `radiusNm` from `centre`. */
export function circlePoints(centre, radiusNm, n = 96) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(destination(centre, (360 * i) / n, radiusNm));
  return out;
}

/**
 * Where p lies against the great-circle leg a → b: `cross` is the distance off the line in
 * nautical miles (positive to the right of the direction of travel), `along` the distance from
 * a along the line to the nearest point (may be < 0 or beyond the leg's end).
 */
export function crossTrack(p, a, b) {
  const d13 = distance(a, p) / EARTH_RADIUS_NM;
  const t13 = initialHeading(a, p) * D2R;
  const t12 = initialHeading(a, b) * D2R;
  const x = Math.asin(Math.max(-1, Math.min(1, Math.sin(d13) * Math.sin(t13 - t12))));
  const at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(x)))) * Math.sign(Math.cos(t13 - t12) || 1);
  return { cross: x * EARTH_RADIUS_NM, along: at * EARTH_RADIUS_NM };
}

/** The angle at `vertex` between the directions to a and to b, 0..180 degrees. */
export function angleAt(vertex, a, b) {
  const d = Math.abs(wrapHeading(initialHeading(vertex, b) - initialHeading(vertex, a)));
  return d > 180 ? 360 - d : d;
}
