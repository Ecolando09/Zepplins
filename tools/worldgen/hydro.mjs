// Rivers: rain falls on the land, runs downhill (depressions are filled first so
// everything reaches the sea), and where enough water gathers there is a river.
import { latOf, lonOf } from './grid.mjs';

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k; const v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k; const v = this.v;
    const top = v[0];
    const lk = k.pop(); const lv = v.pop();
    if (k.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1;
        let m = i; let mk = lk;
        if (l < k.length && k[l] < mk) { m = l; mk = k[l]; }
        if (r < k.length && k[r] < mk) { m = r; mk = k[r]; }
        if (m === i) break;
        k[i] = k[m]; v[i] = v[m]; i = m;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

/**
 * @param land   landness at W × H (> 0 is land)
 * @param height feet at W × H
 * @param rain   relative rainfall at W × H
 * @returns rivers: [{ pts: [[lat, lon]...] from source to mouth, flow: [...] per point }]
 */
export function makeRivers(W, H, land, height, rain, minFlow) {
  const N = W * H;
  const filled = new Float32Array(N);
  const recv = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const heap = new Heap();
  const order = [];
  const nb = (i, f) => {
    const x = i % W;
    const y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        f(yy * W + ((x + dx + W) % W));
      }
    }
  };
  for (let i = 0; i < N; i++) {
    if (land[i] <= 0) {
      done[i] = 1;
      filled[i] = 0;
      // water cells next to land seed the flood
      let coast = false;
      nb(i, (j) => { if (land[j] > 0) coast = true; });
      if (coast) heap.push(0, i);
    }
  }
  while (heap.size) {
    const i = heap.pop();
    nb(i, (j) => {
      if (done[j]) return;
      done[j] = 1;
      filled[j] = Math.max(height[j], filled[i] + 0.5);
      recv[j] = i;
      order.push(j);
      heap.push(filled[j], j);
    });
  }
  // Water gathers from the highest cells down.
  const flow = new Float32Array(N);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    const y = Math.floor(i / W);
    flow[i] += rain[i] * Math.cos((latOf(y, H) * Math.PI) / 180);
    if (recv[i] >= 0 && land[recv[i]] > 0) flow[recv[i]] += flow[i];
  }
  // Heads: river cells with no river cell flowing into them.
  const isRiver = (i) => land[i] > 0 && flow[i] >= minFlow;
  const hasUp = new Uint8Array(N);
  for (const i of order) if (isRiver(i) && recv[i] >= 0) hasUp[recv[i]] = 1;
  const taken = new Uint8Array(N);
  const heads = order.filter((i) => isRiver(i) && !hasUp[i]).sort((a, b) => flow[b] - flow[a]);
  const rivers = [];
  const pos = (i) => [latOf(Math.floor(i / W), H), lonOf(i % W, W)];
  // Longest (strongest) first, so tributaries stop where they join.
  const byMouthFlow = [];
  for (const h of heads) {
    const cells = [h];
    let i = h;
    while (recv[i] >= 0 && land[i] > 0 && !taken[i]) {
      i = recv[i];
      cells.push(i);
      if (land[i] <= 0 || taken[i]) break;
    }
    byMouthFlow.push({ cells, mouthFlow: flow[cells[cells.length - 2] ?? h] });
  }
  for (const r of byMouthFlow) {
    const cells = [];
    for (const c of r.cells) {
      cells.push(c);
      if (taken[c] || land[c] <= 0) break;
      taken[c] = 1;
    }
    if (cells.length < 4) continue;
    rivers.push({ pts: cells.map(pos), flow: cells.map((c) => flow[c]) });
  }
  return rivers;
}
