import { describe, it, expect } from 'vitest';
import { FACES, faceOf, toFace, fromFace, tileAt, tileProjection, levelPxPerNm } from './cube.js';
import { toVec, distance } from '../sim/geo.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('cube faces', () => {
  it('every face is right-handed (right × up = outward normal)', () => {
    for (const F of FACES) expect(cross(F.r, F.u).map((x) => x + 0)).toEqual(F.n.map((x) => x + 0));
  });
  it('face centres', () => {
    expect(faceOf(toVec({ lat: 0, lon: 0 }))).toBe(0);
    expect(faceOf(toVec({ lat: 0, lon: 90 }))).toBe(1);
    expect(faceOf(toVec({ lat: 0, lon: 180 }))).toBe(2);
    expect(faceOf(toVec({ lat: 0, lon: -90 }))).toBe(3);
    expect(faceOf(toVec({ lat: 89, lon: 0 }))).toBe(4);
    expect(faceOf(toVec({ lat: -89, lon: 0 }))).toBe(5);
  });
  it('round-trips through face coordinates', () => {
    for (const p of [{ lat: 12, lon: 33 }, { lat: -60, lon: -120 }, { lat: 70, lon: 179 }]) {
      const v = toVec(p);
      const f = faceOf(v);
      const [a, b] = toFace(f, v);
      expect(Math.abs(a)).toBeLessThanOrEqual(1 + 1e-9);
      const w = fromFace(f, a, b);
      for (let i = 0; i < 3; i++) expect(w[i]).toBeCloseTo(v[i], 12);
    }
  });
  it('east is to the right and north is up on the equator faces', () => {
    for (const lon of [0, 90, 180, -90]) {
      const f = faceOf(toVec({ lat: 0, lon }));
      const [a0, b0] = toFace(f, toVec({ lat: 0, lon }));
      const [a1] = toFace(f, toVec({ lat: 0, lon: lon + 5 }));
      const [, b1] = toFace(f, toVec({ lat: 5, lon }));
      expect(a1).toBeGreaterThan(a0);
      expect(b1).toBeGreaterThan(b0);
    }
  });
});

describe('tiles', () => {
  it('a point lands inside its own tile, and back', () => {
    const p = { lat: 41.3, lon: -17.2 };
    for (let level = 0; level <= 5; level++) {
      const t = tileAt(p, level);
      const proj = tileProjection(t.face, level, t.tx, t.ty);
      const [x, y] = proj.forward(p.lat, p.lon);
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(512);
      expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(512);
      const q = proj.inverse(x, y);
      expect(distance(p, q)).toBeLessThan(1e-6);
    }
  });
  it('neighbouring tiles share their edge', () => {
    const a = tileProjection(0, 3, 2, 2);
    const b = tileProjection(0, 3, 3, 2);
    const p = a.inverse(512, 100);
    const [x, y] = b.forward(p.lat, p.lon);
    expect(x).toBeCloseTo(0, 6); expect(y).toBeCloseTo(100, 6);
  });
  it('level 5 is about 3 pixels per nautical mile', () => {
    expect(levelPxPerNm(5)).toBeGreaterThan(2.5);
    expect(levelPxPerNm(5)).toBeLessThan(3.5);
    const p = tileProjection(0, 5, 16, 16);
    expect(p.pxPerNm()).toBeCloseTo(levelPxPerNm(5), 1);
  });
});
