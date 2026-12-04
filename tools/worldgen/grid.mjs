// Helpers for latitude-longitude grids: W × H cells, row 0 at the north pole,
// column 0 at 180°W. Cell (x, y) covers lon x/W·360−180 … and lat 90−y/H·180 ….
import { toVec } from '../../src/sim/geo.js';

export const lonOf = (x, W) => ((x + 0.5) / W) * 360 - 180;
export const latOf = (y, H) => 90 - ((y + 0.5) / H) * 180;
export const xOf = (lon, W) => ((lon + 180) / 360) * W - 0.5;
export const yOf = (lat, H) => ((90 - lat) / 180) * H - 0.5;

/** Grid coordinates (as d3-contour gives them, cell corners) to a position. */
export const gridToLatLon = (gx, gy, W, H) => ({ lat: 90 - (gy / H) * 180, lon: (gx / W) * 360 - 180 });

/** Unit vectors of every cell centre, as three Float32Arrays. */
export function cellVectors(W, H) {
  const X = new Float32Array(W * H);
  const Y = new Float32Array(W * H);
  const Z = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const lat = latOf(y, H);
    for (let x = 0; x < W; x++) {
      const [a, b, c] = toVec({ lat, lon: lonOf(x, W) });
      const i = y * W + x;
      X[i] = a; Y[i] = b; Z[i] = c;
    }
  }
  return { X, Y, Z };
}

/** Bilinear sample of a grid at a position (wraps east-west). */
export function sample(field, W, H, lat, lon) {
  const fx = xOf(lon, W);
  const fy = Math.max(0, Math.min(H - 1.001, yOf(lat, H)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const xa = ((x0 % W) + W) % W;
  const xb = (xa + 1) % W;
  const y1 = Math.min(H - 1, y0 + 1);
  const a = field[y0 * W + xa] * (1 - tx) + field[y0 * W + xb] * tx;
  const b = field[y1 * W + xa] * (1 - tx) + field[y1 * W + xb] * tx;
  return a * (1 - ty) + b * ty;
}

/** Box blur (radius r cells, repeated `passes` times), wrapping east-west. */
export function blur(field, W, H, r, passes = 2) {
  let src = Float32Array.from(field);
  let dst = new Float32Array(W * H);
  const n = 2 * r + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[row + ((k % W) + W) % W];
      for (let x = 0; x < W; x++) {
        dst[row + x] = s / n;
        s += src[row + ((x + r + 1) % W)] - src[row + ((x - r) % W + W) % W];
      }
    }
    [src, dst] = [dst, src];
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[Math.min(H - 1, Math.max(0, k)) * W + x];
      for (let y = 0; y < H; y++) {
        dst[y * W + x] = s / n;
        s += src[Math.min(H - 1, y + r + 1) * W + x] - src[Math.max(0, y - r) * W + x];
      }
    }
    [src, dst] = [dst, src];
  }
  return src;
}

/** Halve a grid by averaging 2 × 2 cells. */
export function halve(field, W, H) {
  const w = W / 2;
  const h = H / 2;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 2 * y * W + 2 * x;
      out[y * w + x] = (field[i] + field[i + 1] + field[i + W] + field[i + W + 1]) / 4;
    }
  }
  return out;
}

/**
 * Distance (nautical miles) from every cell to the nearest cell where `isSource`
 * is true, by a two-pass chamfer that accounts for meridians converging. Wraps east-west.
 */
export function distanceField(W, H, isSource) {
  const D = new Float32Array(W * H).fill(1e9);
  for (let i = 0; i < W * H; i++) if (isSource(i)) D[i] = 0;
  const dy = (180 / H) * 60;
  const dxRow = new Float32Array(H);
  for (let y = 0; y < H; y++) dxRow[y] = Math.max(0.05, Math.cos((latOf(y, H) * Math.PI) / 180)) * (360 / W) * 60;
  const relax = (i, j, d) => {
    if (D[j] + d < D[i]) D[i] = D[j] + d;
  };
  for (let iter = 0; iter < 2; iter++) {
    for (let y = 0; y < H; y++) {
      const dx = dxRow[y];
      const dd = Math.hypot(dx, dy);
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const xl = (x - 1 + W) % W;
        relax(i, y * W + xl, dx);
        if (y > 0) {
          relax(i, (y - 1) * W + x, dy);
          relax(i, (y - 1) * W + xl, dd);
          relax(i, (y - 1) * W + ((x + 1) % W), dd);
        }
      }
      for (let x = W - 1; x >= 0; x--) relax(y * W + x, y * W + ((x + 1) % W), dx);
    }
    for (let y = H - 1; y >= 0; y--) {
      const dx = dxRow[y];
      const dd = Math.hypot(dx, dy);
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        const xr = (x + 1) % W;
        relax(i, y * W + xr, dx);
        if (y < H - 1) {
          relax(i, (y + 1) * W + x, dy);
          relax(i, (y + 1) * W + xr, dd);
          relax(i, (y + 1) * W + ((x - 1 + W) % W), dd);
        }
      }
      for (let x = 0; x < W; x++) relax(y * W + x, y * W + ((x - 1 + W) % W), dx);
    }
  }
  return D;
}
