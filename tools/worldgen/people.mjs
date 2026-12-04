// Nations, provinces, cities, railways, steamship routes, cables and lighthouses.
// Works on a coarse grid (W × H, about 21 nm cells).
import { makeRng } from '../../src/sim/rng.js';
import { distance, toVec } from '../../src/sim/geo.js';
import { latOf, lonOf, xOf, yOf } from './grid.mjs';
import { NATIONS, CONTINENTS, STRAITS } from './layout.mjs';
import { chaikin, simplify } from './lines.mjs';

const D2R = Math.PI / 180;

export function makePeople({ W, H, land, height, region, flow, riverFlow, namer, seed }) {
  const N = W * H;
  const rng = makeRng(seed, 'people');
  const pos = (i) => ({ lat: latOf(Math.floor(i / W), H), lon: lonOf(i % W, W) });
  const cellAt = (lat, lon) => {
    const x = ((Math.round(xOf(lon, W)) % W) + W) % W;
    const y = Math.max(0, Math.min(H - 1, Math.round(yOf(lat, H))));
    return y * W + x;
  };
  const isLand = (i) => land[i] > 0;
  const known = (i) => isLand(i) && region[i] === 0;
  const nb4 = (i) => {
    const x = i % W;
    const y = (i - x) / W;
    const out = [y * W + ((x + 1) % W), y * W + ((x - 1 + W) % W)];
    if (y > 0) out.push(i - W);
    if (y < H - 1) out.push(i + W);
    return out;
  };
  const coastal = (i) => isLand(i) && nb4(i).some((j) => !isLand(j));
  const nearestCell = (lat, lon, ok) => {
    let best = -1;
    let bd = 1e9;
    const c = cellAt(lat, lon);
    const cx = c % W;
    const cy = Math.floor(c / W);
    for (let r = 0; r < 60 && best < 0; r += 2) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const y = cy + dy;
          if (y < 0 || y >= H) continue;
          const i = y * W + ((cx + dx + W) % W);
          if (!ok(i)) continue;
          const d = distance({ lat, lon }, pos(i));
          if (d < bd) { bd = d; best = i; }
        }
      }
    }
    return best;
  };

  // ---------------------------------------------------------------- continents (which landmass a cell is on)
  const contOf = new Int16Array(N).fill(-1);
  {
    const seeds = CONTINENTS.map((c, k) => ({ k, i: nearestCell(c.discs[0][0], c.discs[0][1], isLand) }));
    const q = [];
    for (const s of seeds) { contOf[s.i] = s.k; q.push(s.i); }
    for (let h = 0; h < q.length; h++) for (const j of nb4(q[h])) if (isLand(j) && contOf[j] < 0) { contOf[j] = contOf[q[h]]; q.push(j); }
  }

  // ---------------------------------------------------------------- provinces
  const prov = new Int32Array(N).fill(-1);
  const seeds = [];
  {
    const cand = [];
    for (let i = 0; i < N; i++) if (known(i)) cand.push(i);
    for (let k = cand.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [cand[k], cand[j]] = [cand[j], cand[k]]; }
    const minD = 170; // nm between province seeds
    const bucket = new Map();
    const key = (p) => `${Math.floor(p.lat / 3)},${Math.floor(p.lon / 3)}`;
    for (const i of cand) {
      const p = pos(i);
      let ok = true;
      for (let a = -1; a <= 1 && ok; a++) for (let b = -2; b <= 2 && ok; b++) {
        const list = bucket.get(`${Math.floor(p.lat / 3) + a},${Math.floor(p.lon / 3) + b}`) || [];
        for (const s of list) if (distance(p, pos(s)) < minD) { ok = false; break; }
      }
      if (!ok) continue;
      seeds.push(i);
      const k = key(p);
      if (!bucket.has(k)) bucket.set(k, []);
      bucket.get(k).push(i);
    }
    // Land masses with no seed (small islands) get one each.
    const seen = new Uint8Array(N);
    for (const s of seeds) seen[s] = 1;
    const compHasSeed = new Uint8Array(N);
    const comp = new Int32Array(N).fill(-1);
    let nc = 0;
    for (let i = 0; i < N; i++) {
      if (!known(i) || comp[i] >= 0) continue;
      const q = [i];
      comp[i] = nc;
      let has = false;
      for (let h = 0; h < q.length; h++) {
        if (seen[q[h]]) has = true;
        for (const j of nb4(q[h])) if (known(j) && comp[j] < 0) { comp[j] = nc; q.push(j); }
      }
      if (!has && q.length >= 2) seeds.push(q[Math.floor(q.length / 2)]);
      compHasSeed[nc] = 1;
      nc++;
    }
    // Grow provinces from their seeds; mountains and rivers make the borders.
    const cost = new Float64Array(N).fill(1e9);
    const open = [];
    seeds.forEach((s, k) => { prov[s] = k; cost[s] = 0; open.push([0, s]); });
    // simple bucketed Dijkstra
    open.sort((a, b) => a[0] - b[0]);
    const heap = new MinHeap();
    for (const [c, s] of open) heap.push(c, s);
    while (heap.size) {
      const [c, i] = heap.popPair();
      if (c > cost[i]) continue;
      for (const j of nb4(i)) {
        if (!known(j)) continue;
        const dh = Math.abs(height[j] - height[i]);
        const step = 1 + dh / 700 + (height[j] > 6000 ? 3 : 0) + (flow[j] > riverFlow * 3 ? 4 : 0);
        if (c + step < cost[j]) { cost[j] = c + step; prov[j] = prov[i]; heap.push(c + step, j); }
      }
    }
  }
  const P = seeds.length;
  const provCells = Array.from({ length: P }, () => []);
  for (let i = 0; i < N; i++) if (prov[i] >= 0) provCells[prov[i]].push(i);
  const centroid = (cells) => {
    let x = 0; let y = 0; let z = 0;
    for (const i of cells) { const v = toVec(pos(i)); x += v[0]; y += v[1]; z += v[2]; }
    const l = Math.hypot(x, y, z) || 1;
    return { lat: Math.asin(y / l) / D2R, lon: Math.atan2(x, z) / D2R };
  };
  const provinces = provCells.map((cells, k) => ({ id: k, cells: cells.length, centre: centroid(cells), cont: contOf[seeds[k]], nation: -1, colonyOf: -1 }));
  const adj = Array.from({ length: P }, () => new Map());
  for (let i = 0; i < N; i++) {
    if (prov[i] < 0) continue;
    for (const j of nb4(i)) if (prov[j] >= 0 && prov[j] !== prov[i]) {
      const a = prov[i]; const b = prov[j];
      adj[a].set(b, (adj[a].get(b) || 0) + 1);
    }
  }

  // ---------------------------------------------------------------- nations
  const nations = NATIONS.map((n, k) => {
    const cont = CONTINENTS.findIndex((c) => c.id === n.continent);
    const capCell = nearestCell(n.capital[0], n.capital[1], (i) => known(i) && prov[i] >= 0 && contOf[i] === cont);
    return { id: k, ...n, cont, lang: CONTINENTS[cont].lang, capitalCell: capCell, capitalProv: prov[capCell], provinces: [] };
  });
  // Colonies first (small: the province and up to two neighbours on the same land).
  for (const n of nations) {
    for (const [lat, lon] of n.colonies || []) {
      const c = nearestCell(lat, lon, (i) => known(i) && prov[i] >= 0 && provinces[prov[i]].nation < 0);
      if (c < 0) continue;
      const p = prov[c];
      const grab = [p, ...[...adj[p].keys()].filter((q) => provinces[q].nation < 0).slice(0, 2)];
      for (const q of grab) { provinces[q].nation = n.id; provinces[q].colonyOf = n.id; }
    }
  }
  // Then every nation grows from its capital over its own continent.
  {
    const heap = new MinHeap();
    const best = new Float64Array(P).fill(1e9);
    for (const n of nations) {
      if (provinces[n.capitalProv].nation >= 0 && provinces[n.capitalProv].colonyOf < 0) continue;
      provinces[n.capitalProv].nation = n.id;
      provinces[n.capitalProv].colonyOf = -1;
      best[n.capitalProv] = 0;
      heap.push(0, n.capitalProv);
    }
    while (heap.size) {
      const [c, p] = heap.popPair();
      if (c > best[p]) continue;
      for (const [q, shared] of adj[p]) {
        if (provinces[q].colonyOf >= 0 || (provinces[q].nation >= 0 && best[q] <= c)) continue;
        const d = distance(provinces[p].centre, provinces[q].centre) * (1 + 6 / (shared + 2));
        // each nation pays a little more the bigger it already is, so sizes even out
        const nc = c + d * (1 + rng() * 0.25);
        if (nc < best[q]) { best[q] = nc; provinces[q].nation = provinces[p].nation; heap.push(nc, q); }
      }
    }
    // Leftover land (islands nobody reached): the nearest nation within 900 nm, else nobody.
    for (const pr of provinces) {
      if (pr.nation >= 0) continue;
      let bn = -1; let bd = 900;
      for (const n of nations) {
        const d = distance(pr.centre, pos(n.capitalCell));
        if (d < bd) { bd = d; bn = n.id; }
      }
      if (bn >= 0 && rng() < 0.5) { pr.nation = bn; pr.colonyOf = bn; }
    }
  }
  for (const pr of provinces) if (pr.nation >= 0) nations[pr.nation].provinces.push(pr.id);
  const nationOfCell = (i) => (prov[i] >= 0 ? provinces[prov[i]].nation : -1);

  // Colours: neighbours differ; colonies wear their empire's colour.
  const nAdj = nations.map(() => new Set());
  for (let p = 0; p < P; p++) for (const q of adj[p].keys()) {
    const a = provinces[p].nation; const b = provinces[q].nation;
    if (a >= 0 && b >= 0 && a !== b) { nAdj[a].add(b); nAdj[b].add(a); }
  }
  const used = [0, 0, 0, 0, 0, 0];
  for (const n of [...nations].sort((a, b) => b.provinces.length - a.provinces.length)) {
    const taken = new Set([...nAdj[n.id]].map((m) => nations[m].colour).filter((c) => c !== undefined));
    const options = [0, 1, 2, 3, 4, 5].filter((c) => !taken.has(c)).sort((a, b) => used[a] - used[b]);
    n.colour = options.length ? options[0] : 0;
    used[n.colour]++;
  }
  for (const n of nations) {
    n.name = namer.make(n.lang, 'nation');
    n.alliance = n.alliance || 0;
  }
  // Disputed provinces: on a border between the two alliances.
  const disputed = [];
  {
    const cand = provinces.filter((pr) => pr.nation >= 0 && pr.colonyOf < 0 && [...adj[pr.id].keys()].some((q) => {
      const a = nations[pr.nation].alliance; const b = provinces[q].nation >= 0 ? nations[provinces[q].nation].alliance : 0;
      return a && b && a !== b;
    }));
    while (disputed.length < 4 && cand.length) {
      const k = Math.floor(rng() * cand.length);
      const pr = cand.splice(k, 1)[0];
      if (disputed.some((d) => distance(provinces[d].centre, pr.centre) < 600)) continue;
      if (pr.id === nations[pr.nation].capitalProv) continue;
      disputed.push(pr.id);
    }
  }
  for (const pr of provinces) pr.name = namer.make(pr.nation >= 0 ? nations[pr.nation].lang : CONTINENTS[Math.max(0, pr.cont)].lang, 'word');

  // ---------------------------------------------------------------- cities
  const score = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!known(i) || prov[i] < 0) { score[i] = -1e9; continue; }
    const p = pos(i);
    let s = 1 + rng() * 1.2;
    const coast = coastal(i);
    const river = flow[i] > riverFlow;
    if (coast) s += 2;
    if (river) s += 1.5;
    if (coast && river) s += 2.5;
    s -= height[i] / 2500;
    if (Math.abs(p.lat) > 58) s -= (Math.abs(p.lat) - 58) * 0.4;
    score[i] = s;
  }
  const cities = [];
  const near = (p, d) => cities.some((c) => distance(p, c) < d);
  const addCity = (i, kind, nation) => {
    const p = pos(i);
    const c = { id: cities.length, lat: p.lat, lon: p.lon, cell: i, kind, nation, port: coastal(i), river: flow[i] > riverFlow, prov: prov[i] };
    cities.push(c);
    return c;
  };
  for (const n of nations) {
    // the best site within 2.5° of the chosen capital position, in the capital province
    const cp = pos(n.capitalCell);
    let best = n.capitalCell; let bs = -1e9;
    for (const i of provCells[n.capitalProv]) {
      if (distance(cp, pos(i)) > 150) continue;
      if (score[i] > bs) { bs = score[i]; best = i; }
    }
    n.capitalCity = addCity(best, 'capital', n.id).id;
  }
  const order = [];
  for (let i = 0; i < N; i++) if (score[i] > -1e8) order.push(i);
  order.sort((a, b) => score[b] - score[a]);
  const homeCont = CONTINENTS.findIndex((c) => c.id === 'home');
  for (const i of order) {
    if (cities.length >= 300) break;
    const p = pos(i);
    const spacing = contOf[i] === homeCont ? 62 : 85;
    if (near(p, spacing)) continue;
    addCity(i, 'town', nationOfCell(i));
  }
  // The biggest towns are cities.
  const towns = cities.filter((c) => c.kind === 'town').sort((a, b) => score[b.cell] - score[a.cell]);
  towns.slice(0, Math.round(towns.length * 0.22)).forEach((c) => (c.kind = 'city'));
  for (const c of cities) {
    const lang = c.nation >= 0 ? nations[c.nation].lang : CONTINENTS[Math.max(0, contOf[c.cell])].lang;
    c.name = namer.make(lang, 'town');
  }

  // Facilities: mooring masts at the start (home continent mostly), naval bases, forts, coaling stations.
  const homeCities = cities.filter((c) => contOf[c.cell] === homeCont).sort((a, b) => (b.kind === 'capital') - (a.kind === 'capital') || score[b.cell] - score[a.cell]);
  homeCities.slice(0, 6).forEach((c) => (c.mast = true));
  const eastEmpire = nations.find((n) => n.continent === 'east' && n.empire);
  if (eastEmpire) cities[eastEmpire.capitalCity].mast = true;
  for (const n of nations.filter((m) => m.empire)) {
    const ports = cities.filter((c) => c.nation === n.id && c.port).sort((a, b) => distance(a, cities[n.capitalCity]) - distance(b, cities[n.capitalCity]));
    if (ports[0]) ports[0].naval = true;
    const colonyPort = cities.find((c) => c.nation === n.id && c.port && provinces[c.prov]?.colonyOf === n.id);
    if (colonyPort) { colonyPort.naval = true; colonyPort.coaling = true; }
  }
  for (const st of STRAITS) {
    const mid = st.path[Math.floor(st.path.length / 2)];
    const c = [...cities].sort((a, b) => distance(a, { lat: mid[0], lon: mid[1] }) - distance(b, { lat: mid[0], lon: mid[1] }))[0];
    if (c) c.fort = true;
  }
  for (const d of disputed) {
    const c = cities.find((x) => x.prov === d);
    if (c) c.fort = true;
  }
  for (const c of cities) if (c.port && provinces[c.prov]?.colonyOf >= 0 && rng() < 0.5) c.coaling = true;

  // ---------------------------------------------------------------- path finding on the grid
  const astar = (from, to, passable, stepCost, maxNodes = 400000) => {
    const goal = pos(to);
    const g = new Map([[from, 0]]);
    const came = new Map();
    const heap = new MinHeap();
    heap.push(0, from);
    let n = 0;
    while (heap.size && n++ < maxNodes) {
      const [, i] = heap.popPair();
      if (i === to) {
        const path = [i];
        let k = i;
        while (came.has(k)) { k = came.get(k); path.push(k); }
        return path.reverse();
      }
      const gi = g.get(i);
      const x = i % W; const y = (i - x) / W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        const j = yy * W + ((x + dx + W) % W);
        if (j !== to && !passable(j)) continue;
        const len = Math.hypot(dx * Math.cos(latOf(y, H) * D2R), dy);
        const ng = gi + len * stepCost(i, j);
        if (ng < (g.get(j) ?? 1e18)) {
          g.set(j, ng);
          came.set(j, i);
          const hp = pos(j);
          heap.push(ng + distance(hp, goal) / ((180 / H) * 60), j);
        }
      }
    }
    return null;
  };
  const toPts = (path) => path.map((i) => { const p = pos(i); return [p.lat, p.lon]; });
  // Grid path → unwrapped (x, y) cell centres, so a line across the date line stays continuous.
  const toXY = (path) => {
    const out = [];
    let prev = null;
    for (const i of path) {
      let x = i % W;
      const y = (i - x) / W;
      if (prev !== null) while (x - prev > W / 2) x -= W;
      if (prev !== null) while (prev - x > W / 2) x += W;
      out.push([x, y]);
      prev = x;
    }
    return out;
  };
  const xyCell = (x, y) => Math.max(0, Math.min(H - 1, Math.round(y))) * W + ((Math.round(x) % W) + W) % W;
  const xyToPts = (xy) => xy.map(([x, y]) => [latOf(y, H), ((lonOf(x, W) + 540) % 360) - 180]);
  // Pull a staircase path tight: keep only the corners that a straight line cannot cut.
  const stringPull = (xy, ok) => {
    const clear = (a, b) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
      for (let k = 1; k < n; k++) if (!ok(xyCell(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n))) return false;
      return true;
    };
    const out = [xy[0]];
    let k = 0;
    while (k < xy.length - 1) {
      let j = Math.min(xy.length - 1, k + 1);
      for (let t = xy.length - 1; t > j; t--) if (clear(xy[k], xy[t])) { j = t; break; }
      out.push(xy[j]);
      k = j;
    }
    return out;
  };
  // Long straight legs get extra points so they bend gently when drawn on the globe.
  const densify = (xy, step = 3) => {
    const out = [xy[0]];
    for (let k = 1; k < xy.length; k++) {
      const [a, b] = [xy[k - 1], xy[k]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let t = 1; t <= n; t++) out.push([a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n]);
    }
    return out;
  };
  const pathLength = (pts) => {
    let d = 0;
    for (let k = 1; k < pts.length; k++) d += distance({ lat: pts[k - 1][0], lon: pts[k - 1][1] }, { lat: pts[k][0], lon: pts[k][1] });
    return d;
  };

  // ---------------------------------------------------------------- railways (within each continent, across borders too)
  const railways = [];
  {
    const railCost = (i, j) => 1 + Math.abs(height[j] - height[i]) / 400 + (height[j] > 5000 ? 6 : 0) + (flow[j] > riverFlow * 2 ? 1 : 0);
    const nodes = cities.filter((c) => c.kind !== 'town' || rng() < 0.65);
    const byCont = new Map();
    for (const c of nodes) {
      const k = contOf[c.cell];
      if (!byCont.has(k)) byCont.set(k, []);
      byCont.get(k).push(c);
    }
    for (const list of byCont.values()) {
      if (list.length < 2) continue;
      const edges = [];
      for (const a of list) {
        const nearest = list.filter((b) => b !== a).map((b) => [distance(a, b), b]).sort((x, y) => x[0] - y[0]).slice(0, 4);
        for (const [d, b] of nearest) if (d < 520 && a.id < b.id) edges.push({ a, b, d });
        for (const [d, b] of nearest) if (d < 520 && b.id < a.id && !edges.some((e) => e.a === b && e.b === a)) edges.push({ a: b, b: a, d });
      }
      edges.sort((x, y) => x.d - y.d);
      const parent = new Map(list.map((c) => [c.id, c.id]));
      const find = (k) => (parent.get(k) === k ? k : find(parent.get(k)));
      for (const e of edges) {
        const ra = find(e.a.id); const rb = find(e.b.id);
        const extra = ra === rb && rng() < 0.12;
        if (ra === rb && !extra) continue;
        const path = astar(e.a.cell, e.b.cell, (i) => isLand(i) && region[i] === 0, railCost, 60000);
        if (!path) continue;
        parent.set(ra, rb);
        railways.push({ pts: xyToPts(chaikin(simplify(toXY(path), 0.6), false, 2)), from: e.a.id, to: e.b.id });
      }
    }
  }

  // ---------------------------------------------------------------- steamship routes and cables
  const routes = [];
  const cables = [];
  {
    const isWater = (i) => !isLand(i);
    // Cells from the nearest land (breadth-first, 4-neighbour), capped at 8.
    const off = new Uint8Array(N).fill(255);
    {
      const q = [];
      for (let i = 0; i < N; i++) if (isLand(i)) { off[i] = 0; q.push(i); }
      for (let h = 0; h < q.length; h++) {
        const d = off[q[h]];
        if (d >= 8) continue;
        for (const j of nb4(q[h])) if (off[j] > d + 1) { off[j] = d + 1; q.push(j); }
      }
    }
    // Steamers stand well off the coast except going in and out of port.
    const seaCost = (i, j) => 1 + Math.max(0, 4 - off[j]) * 0.6;
    const seaLane = (path) => {
      const xy = toXY(path);
      const ok = (i) => isWater(i) && off[i] >= 2;
      // The first and last few cells (the harbour approach) are kept as they are.
      const cut = Math.min(3, Math.floor(xy.length / 3));
      const mid = stringPull(xy.slice(cut, xy.length - cut), ok);
      return xyToPts(chaikin(densify([...xy.slice(0, cut), ...mid, ...xy.slice(xy.length - cut)]), false, 3));
    };
    const ports = cities.filter((c) => c.port && (c.kind !== 'town' || c.naval || c.coaling || c.mast));
    const pairs = new Map();
    const addPair = (a, b, long = false) => { if (a && b && a !== b) pairs.set(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`, a.id < b.id ? [a, b, long] : [b, a, long]); };
    for (const a of ports) {
      const near3 = ports.filter((b) => b !== a).map((b) => [distance(a, b), b]).sort((x, y) => x[0] - y[0]).slice(0, 2);
      for (const [d, b] of near3) if (d < 2600) addPair(a, b);
    }
    // The long crossings: between good ports on the facing coasts of two continents.
    const contIdx = (id) => CONTINENTS.findIndex((c) => c.id === id);
    const facing = (ca, cb) => {
      let best = null;
      const A = ports.filter((c) => contOf[c.cell] === ca);
      const B = ports.filter((c) => contOf[c.cell] === cb);
      for (const a of A) for (const b of B) {
        const v = distance(a, b) - 150 * (score[a.cell] + score[b.cell]);
        if (!best || v < best[0]) best = [v, a, b];
      }
      if (best) addPair(best[1], best[2], true);
    };
    facing(contIdx('home'), contIdx('west'));
    facing(contIdx('home'), contIdx('south'));
    facing(contIdx('home'), contIdx('east'));
    facing(contIdx('east'), contIdx('south'));
    for (const [a, b, long] of pairs.values()) {
      const path = astar(a.cell, b.cell, isWater, seaCost, 900000);
      if (!path || path.length < 4) continue;
      const pts = seaLane(path);
      const nm = pathLength(pts);
      // A short hop that has to go right round a continent is not a route anyone would run.
      if (!long && nm > 1.8 * distance(a, b) + 150) continue;
      routes.push({ pts, from: a.id, to: b.id, nm: Math.round(nm / 10) * 10, gc: Math.round(distance(a, b)) });
    }
    // Cables join the capitals' ports in a tree, a little to one side of the steamer track.
    const capPorts = ports.filter((c) => c.kind === 'capital' || c.naval);
    const inTree = new Set([capPorts[0]?.id]);
    while (capPorts.length && inTree.size < capPorts.length) {
      let best = null;
      for (const a of capPorts) if (inTree.has(a.id)) for (const b of capPorts) if (!inTree.has(b.id)) {
        const d = distance(a, b);
        if (!best || d < best[0]) best = [d, a, b];
      }
      if (!best) break;
      inTree.add(best[2].id);
      const path = astar(best[1].cell, best[2].cell, isWater, (i, j) => 1 + (nb4(j).some(isLand) ? 0.6 : 0), 900000);
      if (path) cables.push({ pts: xyToPts(chaikin(densify(stringPull(toXY(path), isWater)), false, 2)), from: best[1].id, to: best[2].id });
    }
  }

  // Lighthouses at the busier ports.
  const routeEnds = new Set(routes.flatMap((r) => [r.from, r.to]));
  for (const c of cities) if (c.port && (routeEnds.has(c.id) || c.naval)) c.light = true;

  // ---------------------------------------------------------------- spot heights
  const peaks = [];
  {
    const cand = [];
    for (let i = 0; i < N; i++) if (isLand(i) && height[i] > 5500) cand.push(i);
    cand.sort((a, b) => height[b] - height[a]);
    for (const i of cand) {
      const p = pos(i);
      if (peaks.some((q) => distance(p, q) < 200)) continue;
      peaks.push({ lat: p.lat, lon: p.lon, ft: Math.round(height[i] / 10) * 10, region: region[i] });
      if (peaks.length >= 70) break;
    }
  }

  // ---------------------------------------------------------------- pirate havens (hidden until found)
  const havens = [];
  {
    const chainCoast = [];
    const farCoast = [];
    for (let i = 0; i < N; i++) {
      if (!coastal(i)) continue;
      const p = pos(i);
      if (region[i] !== 0) farCoast.push(i);
      else if (prov[i] >= 0 && provinces[prov[i]].nation < 0 && p.lat > 25 && p.lat < 40 && p.lon < -50 && p.lon > -130) chainCoast.push(i);
    }
    const pickFrom = (list, n) => {
      for (let t = 0; t < 400 && n > 0 && list.length; t++) {
        const i = list[Math.floor(rng() * list.length)];
        const p = pos(i);
        if (havens.some((h) => distance(h, p) < 500) || near(p, 120)) continue;
        havens.push({ lat: p.lat, lon: p.lon, region: region[i], name: namer.make(4, 'word') });
        n--;
      }
    };
    pickFrom(chainCoast, 3);
    pickFrom(farCoast, 3);
  }

  return { W, H, prov, provinces, nations, disputed, cities, railways, routes, cables, peaks, havens, nationOfCell, contOf };
}

/** A small binary min-heap of [key, value] pairs. */
export class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k; const v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  popPair() {
    const k = this.k; const v = this.v;
    const tk = k[0]; const tv = v[0];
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
    return [tk, tv];
  }
}
