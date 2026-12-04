import { describe, it, expect } from 'vitest';
import { encode, decode, clipRingRect, clipLineRect, cutTiles, Q } from './tiler.mjs';
import { tileAt, tileProjection } from '../../src/render/cube.js';

describe('tile encoding', () => {
  it('stores points to an eighth of a pixel and reads them back', () => {
    const pts = [[10.1, 20.2], [11.5, 20.2], [300.875, 1.125]];
    const back = decode(encode(pts, 0, 0));
    back.forEach((p, k) => {
      expect(Math.abs(p[0] - pts[k][0])).toBeLessThanOrEqual(0.5 / Q);
      expect(Math.abs(p[1] - pts[k][1])).toBeLessThanOrEqual(0.5 / Q);
    });
  });
  it('drops repeated points', () => {
    expect(decode(encode([[1, 1], [1, 1], [2, 2]], 0, 0))).toHaveLength(2);
  });
});

describe('clipping', () => {
  it('cuts a ring to a rectangle', () => {
    const r = clipRingRect([[-10, -10], [10, -10], [10, 10], [-10, 10]], 0, 0, 5, 5);
    const xs = r.map((p) => p[0]);
    const ys = r.map((p) => p[1]);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(5);
    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBe(5);
  });
  it('cuts a line into the runs inside a rectangle', () => {
    const runs = clipLineRect([[-5, 1], [5, 1], [5, 20], [5, 2], [15, 2]], 0, 0, 10, 10);
    expect(runs).toHaveLength(2);
    expect(runs[0][0]).toEqual([0, 1]);
    expect(runs[1].at(-1)).toEqual([10, 2]);
  });
});

describe('cutting the world into tiles', () => {
  it('puts a small island into the tile that holds it, where the projection says', () => {
    const at = { lat: 30, lon: -60 };
    const d = 0.5;
    const ring = [[at.lat - d, at.lon - d], [at.lat - d, at.lon + d], [at.lat + d, at.lon + d], [at.lat + d, at.lon - d]];
    const tiles = cutTiles({ layers: [{ name: 'land', type: 'ring', items: [{ geom: [ring], attrs: [0, 0] }] }], points: [], paths: [], furniture: [], log: () => {} });
    for (const level of [0, 3, 5]) {
      const t = tileAt(at, level);
      const tile = tiles.get(`${t.face}/${level}/${t.tx}/${t.ty}`);
      expect(tile?.land?.length).toBe(1);
      const proj = tileProjection(t.face, level, t.tx, t.ty);
      const pts = decode(tile.land[0][2][0]);
      // every corner of the island inside this tile is where the tile's own projection puts it
      for (const [lat, lon] of ring) {
        const [x, y] = proj.forward(lat, lon);
        if (x < 0 || y < 0 || x > 512 || y > 512) continue; // that corner is in the next tile
        const best = Math.min(...pts.map((p) => Math.hypot(p[0] - x, p[1] - y)));
        expect(best).toBeLessThan(0.5);
      }
    }
  });
});
