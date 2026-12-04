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
