import { describe, it, expect } from 'vitest';
import { toVec, fromVec, distance, initialHeading, destination, wrapLon, EARTH_RADIUS_NM } from './geo.js';

const near = (a, b, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('coordinate convention', () => {
  it('maps the reference points to the documented axes', () => {
    const [x0, y0, z0] = toVec({ lat: 0, lon: 0 });
    near(x0, 0); near(y0, 0); near(z0, 1);
    const [x1, , z1] = toVec({ lat: 0, lon: 90 });
    near(x1, 1); near(z1, 0);
    near(toVec({ lat: 90, lon: 0 })[1], 1);
  });
  it('round-trips positions', () => {
    for (const p of [{ lat: 12.5, lon: -170 }, { lat: -63, lon: 45 }, { lat: 0, lon: 179.9 }]) {
      const q = fromVec(toVec(p));
      near(q.lat, p.lat, 1e-9); near(q.lon, p.lon, 1e-9);
    }
  });
  it('wraps longitude', () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-190)).toBe(170);
    expect(wrapLon(180)).toBe(180);
  });
});

describe('great circles', () => {
  it('a quarter of the way round the world is 5,400 nm', () => {
    near(distance({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }), 5400, 1e-6);
    near(distance({ lat: 0, lon: 0 }, { lat: 90, lon: 0 }), 5400, 1e-6);
  });
  it('one degree of latitude is 60 nm', () => {
    near(distance({ lat: 10, lon: 20 }, { lat: 11, lon: 20 }), 60, 1e-6);
    near(EARTH_RADIUS_NM * 2 * Math.PI, 21600, 1e-6);
  });
  it('crosses the 180° line the short way', () => {
    near(distance({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }), 120, 1e-6);
    near(initialHeading({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }), 90, 1e-9);
  });
  it('headings to the poles', () => {
    near(initialHeading({ lat: 40, lon: 10 }, { lat: 90, lon: 0 }), 0, 1e-9);
    near(initialHeading({ lat: 40, lon: 10 }, { lat: -90, lon: 0 }), 180, 1e-9);
  });
  it('destination inverts distance and heading', () => {
    const a = { lat: 34, lon: -120 };
    const b = destination(a, 57, 1400);
    near(distance(a, b), 1400, 1e-6);
    near(initialHeading(a, b), 57, 1e-6);
  });
});

import { finalHeading, intermediate, greatCirclePoints, rhumbHeading, rhumbDistance, rhumbPoints, circlePoints, crossTrack, angleAt } from './geo.js';

describe('tools maths', () => {
  it('final heading: along the equator it stays east; over the pole it flips', () => {
    near(finalHeading({ lat: 0, lon: 0 }, { lat: 0, lon: 40 }), 90, 1e-9);
    // north-east from mid-latitudes, a great circle bends towards the east
    expect(finalHeading({ lat: 40, lon: -70 }, { lat: 50, lon: 0 })).toBeGreaterThan(initialHeading({ lat: 40, lon: -70 }, { lat: 50, lon: 0 }));
  });
  it('the half-way point is half the distance from each end', () => {
    const a = { lat: 10, lon: -40 };
    const b = { lat: 50, lon: 30 };
    const m = intermediate(a, b, 0.5);
    near(distance(a, m), distance(a, b) / 2, 1e-6);
    near(distance(m, b), distance(a, b) / 2, 1e-6);
  });
  it('great-circle points are evenly spaced and end at both ends', () => {
    const a = { lat: 0, lon: 170 };
    const b = { lat: 20, lon: -160 };
    const pts = greatCirclePoints(a, b, 100);
    near(pts[0].lat, a.lat); near(pts.at(-1).lon, b.lon, 1e-9);
    let sum = 0;
    for (let i = 1; i < pts.length; i++) { const d = distance(pts[i - 1], pts[i]); expect(d).toBeLessThanOrEqual(100 + 1e-9); sum += d; }
    near(sum, distance(a, b), 1e-6);
  });
  it('rhumb lines: due east along a parallel, longer than the great circle off the equator', () => {
    const a = { lat: 60, lon: 0 };
    const b = { lat: 60, lon: 90 };
    near(rhumbHeading(a, b), 90, 1e-9);
    near(rhumbDistance(a, b), 90 * 60 * Math.cos(Math.PI / 3), 1e-6); // 2,700 nm along the 60th parallel
    expect(rhumbDistance(a, b)).toBeGreaterThan(distance(a, b));
    near(rhumbDistance({ lat: 0, lon: 0 }, { lat: 30, lon: 0 }), 1800, 1e-6);
    near(rhumbHeading({ lat: 0, lon: 0 }, { lat: -30, lon: 0 }), 180, 1e-9);
  });
  it('rhumb points keep one heading and cross the 180° line', () => {
    const a = { lat: 20, lon: 170 };
    const b = { lat: 35, lon: -165 };
    const h = rhumbHeading(a, b);
    const pts = rhumbPoints(a, b, 50);
    for (let i = 1; i < pts.length; i++) near(rhumbHeading(pts[i - 1], pts[i]), h, 1e-6);
    near(pts.at(-1).lat, b.lat, 1e-9); near(pts.at(-1).lon, b.lon, 1e-9);
  });
  it('a circle on the globe is every point at its radius', () => {
    for (const p of circlePoints({ lat: 70, lon: 20 }, 500, 24)) near(distance({ lat: 70, lon: 20 }, p), 500, 1e-6);
  });
  it('cross-track: a point north of an eastward equator leg is to the left', () => {
    const r = crossTrack({ lat: 1, lon: 5 }, { lat: 0, lon: 0 }, { lat: 0, lon: 10 });
    near(r.cross, -60, 1e-6);
    near(r.along, 300, 1e-3);
    expect(crossTrack({ lat: 0, lon: -3 }, { lat: 0, lon: 0 }, { lat: 0, lon: 10 }).along).toBeLessThan(0);
  });
  it('angle at a vertex', () => {
    near(angleAt({ lat: 0, lon: 0 }, { lat: 10, lon: 0 }, { lat: 0, lon: 10 }), 90, 1e-9);
    near(angleAt({ lat: 0, lon: 0 }, { lat: 0, lon: -10 }, { lat: 0, lon: 10 }), 180, 1e-9);
  });
});
