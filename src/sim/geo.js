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
