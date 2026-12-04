// The cube-sphere: how the globe is cut into map tiles (plan section 10, "Tiles").
// Shared by the world generator (Node) and the game (browser). No DOM, no Three.js.
//
// Six faces, each looked at from outside the globe with north up where that makes
// sense. On a face, a point's gnomonic coordinates are (dot(p, right), dot(p, up)) /
// dot(p, normal); the equal-angle coordinates used for tiles are a = 4/π · atan(x),
// b = 4/π · atan(y), each −1..1 across the face, so tiles vary little in size.
// A tile is (face, level, tx, ty): the face is split into 2^level × 2^level tiles,
// tx growing east (right) and ty growing down, each TILE_PX pixels square.
import { toVec, fromVec, EARTH_RADIUS_NM } from '../sim/geo.js';

export const TILE_PX = 512;
export const MAX_LEVEL = 5;

export const FACES = [
  { name: '+Z', n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0] }, // centred on 0°, 0°
  { name: '+X', n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0] }, // 0°, 90°E
  { name: '-Z', n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] }, // 0°, 180°
  { name: '-X', n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0] }, // 0°, 90°W
  { name: '+Y', n: [0, 1, 0], r: [1, 0, 0], u: [0, 0, -1] }, // north pole
  { name: '-Y', n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1] }, // south pole
];

const K = 4 / Math.PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Which face a unit vector falls on. */
export function faceOf(v) {
  const ax = Math.abs(v[0]);
  const ay = Math.abs(v[1]);
  const az = Math.abs(v[2]);
  if (ax >= ay && ax >= az) return v[0] > 0 ? 1 : 3;
  if (ay >= az) return v[1] > 0 ? 4 : 5;
  return v[2] > 0 ? 0 : 2;
}

/** Equal-angle coordinates [a, b] of vector v on face f, or null if v is on the far side of it. */
export function toFace(f, v, minDot = 1e-6) {
  const F = FACES[f];
  const d = dot(v, F.n);
  if (d <= minDot) return null;
  return [K * Math.atan(dot(v, F.r) / d), K * Math.atan(dot(v, F.u) / d)];
}

/** Unit vector for equal-angle coordinates (a, b) on face f. */
export function fromFace(f, a, b) {
  const F = FACES[f];
  const x = Math.tan(a / K);
  const y = Math.tan(b / K);
  const v = [F.n[0] + x * F.r[0] + y * F.u[0], F.n[1] + x * F.r[1] + y * F.u[1], F.n[2] + x * F.r[2] + y * F.u[2]];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** The tile (at a level) holding a position. */
export function tileAt({ lat, lon }, level) {
  const v = toVec({ lat, lon });
  const face = faceOf(v);
  const [a, b] = toFace(face, v);
  const n = 2 ** level;
  const clamp = (t) => Math.min(n - 1, Math.max(0, Math.floor(t)));
  return { face, level, tx: clamp(((a + 1) / 2) * n), ty: clamp(((1 - b) / 2) * n) };
}

export const tileKey = (t) => `${t.face}/${t.level}/${t.tx}/${t.ty}`;

/**
 * Projection for one tile: positions to tile pixels and back. Points up to `reach`
 * beyond the face's own edge still project (into negative or > TILE_PX pixels), so
 * features crossing a face edge are drawn continuously up to it.
 */
export function tileProjection(face, level, tx, ty, size = TILE_PX) {
  const n = 2 ** level;
  const toPx = (a, b) => [(((a + 1) / 2) * n - tx) * size, (((1 - b) / 2) * n - ty) * size];
  const proj = {
    kind: 'tile', face, level, tx, ty, size,
    /** Pixel position of a unit vector, or null if it is behind the face. */
    vec(v) {
      const ab = toFace(face, v, 0.05);
      return ab && toPx(ab[0], ab[1]);
    },
    forward(lat, lon) {
      return proj.vec(toVec({ lat, lon }));
    },
    inverseVec(px, py) {
      return fromFace(face, ((tx + px / size) / n) * 2 - 1, 1 - ((ty + py / size) / n) * 2);
    },
    inverse(px, py) {
      return fromVec(proj.inverseVec(px, py));
    },
    /** Pixels per nautical mile near the middle of the tile (it varies a little across a face). */
    pxPerNm() {
      const a = proj.inverseVec(size / 2 - 1, size / 2);
      const b = proj.inverseVec(size / 2 + 1, size / 2);
      return 2 / (Math.acos(Math.min(1, dot(a, b))) * EARTH_RADIUS_NM);
    },
  };
  return proj;
}

/** A plain latitude-longitude sheet of the whole world (for review sheets), width × width/2 pixels. */
export function equirectProjection(width) {
  const h = width / 2;
  const proj = {
    kind: 'equirect', width, height: h, level: 1, size: width,
    forward: (lat, lon) => [((lon + 180) / 360) * width, ((90 - lat) / 180) * h],
    vec: (v) => {
      const { lat, lon } = fromVec(v);
      return proj.forward(lat, lon);
    },
    inverse: (px, py) => ({ lat: 90 - (py / h) * 180, lon: (px / width) * 360 - 180 }),
    inverseVec: (px, py) => toVec(proj.inverse(px, py)),
    pxPerNm: () => width / 21600,
  };
  return proj;
}

/** Pixels per nautical mile at a level, at the middle of a face (for choosing what to draw). */
export function levelPxPerNm(level) {
  return (TILE_PX * 2 ** level) / ((Math.PI / 2) * EARTH_RADIUS_NM);
}
