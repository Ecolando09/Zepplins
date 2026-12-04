// The pencil layer (plan section 10, "Things that change are never baked into tiles"): a flat
// canvas over the globe where the course, the tools' marks and their numbers are drawn each
// frame, projected through the globe's camera, so pencil stays sharp at any zoom. It also keeps
// what it drew in screen space, so the tools can tell what is under the pointer.
import { greatCirclePoints, rhumbPoints, circlePoints, intermediate, distance, initialHeading, finalHeading, rhumbHeading, rhumbDistance, angleAt, destination } from '../sim/geo.js';
import { formatNm, formatHeading, formatDuration } from '../sim/plot.js';

const PENCIL = 'rgba(52, 48, 44, 0.92)';
const PENCIL_SOFT = 'rgba(52, 48, 44, 0.55)';
const HILITE = 'rgba(176, 58, 36, 0.95)'; // what the rubber or a delete would take
const HALO = 'rgba(255, 246, 214, 0.85)'; // paper showing round the lettering
const FONT = 'IM Fell English';

export function createOverlay(canvas, globe) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let dpr = 1;
  let hits = []; // what was drawn, for hit tests: { kind, index?, id?, pts: [[x, y], …] | point: [x, y] }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  /** Screen polylines for a list of positions, split where the line goes out of sight. */
  function screenLines(pts) {
    const out = [];
    let cur = null;
    for (const p of pts) {
      const s = globe.project(p);
      if (!s.front) { cur = null; continue; }
      if (!cur) { cur = []; out.push(cur); }
      cur.push([s.x, s.y]);
    }
    return out.filter((l) => l.length > 1);
  }

  const step = () => Math.max(1.5, globe.nmAcross() / 80); // nm between points of a drawn curve

  function stroke(lines, { colour = PENCIL, width = 1.6, dash = null } = {}) {
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);
    for (const l of lines) {
      ctx.beginPath();
      ctx.moveTo(l[0][0], l[0][1]);
      for (let i = 1; i < l.length; i++) ctx.lineTo(l[i][0], l[i][1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Lettering in pencil with a little paper round it; `angle` in radians, kept upright. */
  function letter(text, x, y, { angle = 0, size = 15, colour = PENCIL, italic = true, align = 'center', base = 'middle', offset = 0, face = FONT } = {}) {
    if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(0, offset);
    ctx.font = `${italic ? 'italic ' : ''}${size}px "${face}", Georgia, serif`;
    ctx.textAlign = align;
    ctx.textBaseline = base;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = HALO;
    ctx.lineWidth = 3.5;
    const lines = String(text).split('\n');
    lines.forEach((t, i) => {
      const dy = (i - (lines.length - 1) / 2) * size * 1.3;
      ctx.strokeText(t, 0, dy);
      ctx.fillStyle = colour;
      ctx.fillText(t, 0, dy);
    });
    ctx.restore();
  }

  const textWidth = (text, size = 15) => {
    ctx.font = `italic ${size}px "${FONT}", Georgia, serif`;
    return Math.max(...String(text).split('\n').map((t) => ctx.measureText(t).width));
  };

  /** A label at a point along a line, following the line's direction on screen. */
  function labelAlong(text, a, b, { side = -1, size = 15, colour = PENCIL, minPx = 0 } = {}) {
    const m = intermediate(a, b, 0.5);
    const sm = globe.project(m);
    if (!sm.front) return;
    const s1 = globe.project(intermediate(a, b, 0.45));
    const s2 = globe.project(intermediate(a, b, 0.55));
    const sa = globe.project(a);
    const sb = globe.project(b);
    const len = Math.hypot(sb.x - sa.x, sb.y - sa.y);
    if (minPx && len < Math.max(minPx, textWidth(text, size) + 24)) return;
    let ang = Math.atan2(s2.y - s1.y, s2.x - s1.x);
    const flip = ang > Math.PI / 2 || ang < -Math.PI / 2;
    letter(text, sm.x, sm.y, { angle: ang, size, colour, offset: (flip ? -side : side) * (size * 0.95) });
  }

  // ---------------------------------------------------------------- pieces
  function drawWaypoint(p, i, { hot, first }) {
    const s = globe.project(p);
    if (!s.front) return;
    hits.push({ kind: 'waypoint', index: i, point: [s.x, s.y] });
    ctx.save();
    ctx.strokeStyle = hot ? HILITE : PENCIL;
    ctx.fillStyle = 'rgba(255, 248, 228, 0.75)';
    ctx.lineWidth = hot ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (first) { ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath();
    ctx.arc(s.x, s.y, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = hot ? HILITE : PENCIL;
    ctx.fill();
    ctx.restore();
    letter(String(i + 1), s.x + 11, s.y - 12, { size: 14, italic: false, face: 'Old Standard TT', colour: hot ? HILITE : PENCIL });
  }

  function drawCourse(plot, state) {
    const c = plot.course;
    const legs = plot.legs();
    for (const l of legs) {
      const hot = state.hot?.kind === 'leg' && state.hot.index === l.index;
      const lines = screenLines(greatCirclePoints(l.from, l.to, step()));
      stroke(lines, { colour: hot ? HILITE : PENCIL, width: hot ? 2.4 : 1.7 });
      for (const pts of lines) hits.push({ kind: 'leg', index: l.index, pts });
      labelAlong(`${formatNm(l.nm)}  ${formatHeading(l.heading)}`, l.from, l.to, { minPx: 60, colour: hot ? HILITE : PENCIL });
    }
    // the next leg, following the pointer while the pencil is out
    if (state.ghost && c.length) {
      const a = c[c.length - 1];
      stroke(screenLines(greatCirclePoints(a, state.ghost, step())), { colour: PENCIL_SOFT, width: 1.4, dash: [6, 5] });
      labelAlong(`${formatNm(distance(a, state.ghost))}  ${formatHeading(initialHeading(a, state.ghost))}`, a, state.ghost, { colour: PENCIL_SOFT, minPx: 40 });
    }
    c.forEach((p, i) => drawWaypoint(p, i, { hot: state.hot?.kind === 'waypoint' && state.hot.index === i, first: i === 0 }));
  }

  function endTick(p, colour) {
    const s = globe.project(p);
    if (!s.front) return;
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(s.x - 5, s.y - 5); ctx.lineTo(s.x + 5, s.y + 5);
    ctx.moveTo(s.x + 5, s.y - 5); ctx.lineTo(s.x - 5, s.y + 5);
    ctx.stroke();
    ctx.restore();
  }

  function drawMark(m, state, draft = false) {
    const hot = !draft && state.hot?.kind === 'mark' && state.hot.id === m.id;
    const colour = hot ? HILITE : draft ? PENCIL_SOFT : PENCIL;
    const reg = (pts) => { if (!draft) hits.push({ kind: 'mark', id: m.id, pts }); };
    const regPt = (p) => { const s = globe.project(p); if (!draft && s.front) hits.push({ kind: 'mark', id: m.id, point: [s.x, s.y] }); };
    if (m.kind === 'ruler') {
      if (!m.b) { endTick(m.a, colour); return; }
      const gc = screenLines(greatCirclePoints(m.a, m.b, step()));
      if (m.rhumb) {
        const rl = screenLines(rhumbPoints(m.a, m.b, step()));
        stroke(gc, { colour: PENCIL_SOFT, width: 1, dash: [2, 4] });
        stroke(rl, { colour, width: 1.6, dash: [10, 4] });
        rl.forEach(reg);
      } else {
        stroke(gc, { colour, width: 1.6, dash: [10, 4] });
        gc.forEach(reg);
      }
      endTick(m.a, colour);
      endTick(m.b, colour);
      const speed = state.speed;
      const gcNm = distance(m.a, m.b);
      const text = m.rhumb
        ? `rhumb ${formatNm(rhumbDistance(m.a, m.b))} on ${formatHeading(rhumbHeading(m.a, m.b))}\n(great circle ${formatNm(gcNm)})`
        : `${formatNm(gcNm)}  ${formatHeading(initialHeading(m.a, m.b))} → ${formatHeading(finalHeading(m.a, m.b))}\n${formatDuration((m.rhumb ? rhumbDistance(m.a, m.b) : gcNm) / speed.kn)} at ${speed.kn} kn`;
      labelAlong(text, m.a, m.b, { side: 1.4, colour });
    } else if (m.kind === 'compass') {
      const ring = screenLines(circlePoints(m.centre, Math.max(0.1, m.radius), 128));
      stroke(ring, { colour, width: 1.5 });
      ring.forEach(reg);
      const edge = destination(m.centre, m.brg ?? 90, m.radius);
      stroke(screenLines(greatCirclePoints(m.centre, edge, step())), { colour: hot ? HILITE : PENCIL_SOFT, width: 1, dash: [3, 4] });
      endTick(m.centre, colour);
      regPt(m.centre);
      labelAlong(m.range ? `${m.range}, ${formatNm(m.radius)}` : formatNm(m.radius), m.centre, edge, { colour });
    } else if (m.kind === 'bearing') {
      const l = screenLines(greatCirclePoints(m.from, m.to, step()));
      stroke(l, { colour, width: 1.5, dash: [1, 0] });
      l.forEach(reg);
      endTick(m.from, colour);
      labelAlong(`bearing ${formatHeading(initialHeading(m.from, m.to))}  ${formatNm(distance(m.from, m.to))}`, m.from, m.to, { colour });
    } else if (m.kind === 'protractor') {
      const arms = [m.a, m.b].filter(Boolean);
      for (const p of arms) {
        const l = screenLines(greatCirclePoints(m.vertex, p, step()));
        stroke(l, { colour, width: 1.5 });
        l.forEach(reg);
      }
      regPt(m.vertex);
      const v = globe.project(m.vertex);
      if (!v.front) return;
      endTick(m.vertex, colour);
      if (m.a && m.b) {
        // the arc between the two arms, drawn on screen
        const sa = globe.project(intermediate(m.vertex, m.a, Math.min(0.5, 30 / Math.max(1, distance(m.vertex, m.a)) * globe.nmAcross() / 400)));
        const sb = globe.project(intermediate(m.vertex, m.b, Math.min(0.5, 30 / Math.max(1, distance(m.vertex, m.b)) * globe.nmAcross() / 400)));
        let a1 = Math.atan2(sa.y - v.y, sa.x - v.x);
        let a2 = Math.atan2(sb.y - v.y, sb.x - v.x);
        let d = a2 - a1;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        ctx.save();
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(v.x, v.y, 26, a1, a1 + d, d < 0);
        ctx.stroke();
        ctx.restore();
        const mid = a1 + d / 2;
        letter(`${Math.round(angleAt(m.vertex, m.a, m.b))}°`, v.x + Math.cos(mid) * 44, v.y + Math.sin(mid) * 44, { colour, size: 14 });
      }
    } else if (m.kind === 'pin') {
      const s = globe.project(m.at);
      if (!s.front) return;
      regPt(m.at);
      ctx.save();
      ctx.strokeStyle = colour;
      ctx.fillStyle = hot ? 'rgba(176, 58, 36, 0.5)' : 'rgba(120, 60, 40, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, s.y - 22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 22); ctx.lineTo(s.x + 12, s.y - 18); ctx.lineTo(s.x, s.y - 14); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.fill();
      ctx.restore();
      if (m.note) letter(m.note, s.x + 16, s.y - 18, { align: 'left', colour });
      hits.push({ kind: 'mark', id: m.id, point: [s.x + 4, s.y - 16] });
    }
  }

  function drawCrosshair(state) {
    const x = w / 2;
    const y = h / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(x + dx * 6, y + dy * 6);
      ctx.lineTo(x + dx * 18, y + dy * 18);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40, 30, 20, 0.9)';
    ctx.fill();
    ctx.restore();
  }

  function drawSnap(state) {
    if (!state.snap) return;
    const s = globe.project(state.snap);
    if (!s.front) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(176, 58, 36, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (state.snapName) letter(state.snapName, s.x, s.y + 24, { size: 14, colour: 'rgba(120, 40, 24, 0.95)' });
  }

  // ---------------------------------------------------------------- the voyage
  const RED_INK = 'rgba(166, 32, 22, 0.92)';
  const ENGRAVED = 'rgba(64, 42, 26, 0.85)';
  const WIND_INK = 'rgba(38, 66, 92, 0.72)';

  /** The flown track in red ink, up to the ship. */
  function drawTrack(track, ship) {
    const pts = track.map(([lat, lon]) => ({ lat, lon }));
    if (ship) pts.push({ lat: ship.lat, lon: ship.lon });
    // long jumps (after a turn) are drawn along the great circle
    const dense = [];
    for (let i = 0; i < pts.length; i++) {
      if (i && distance(pts[i - 1], pts[i]) > step() * 2) dense.push(...greatCirclePoints(pts[i - 1], pts[i], step()).slice(1));
      else dense.push(pts[i]);
    }
    stroke(screenLines(dense), { colour: RED_INK, width: 2.2 });
  }

  /** A route already flown, engraved as a dotted airship line with its distance. */
  function drawEngraved(e) {
    const pts = e.pts.map(([lat, lon]) => ({ lat, lon }));
    const dense = [];
    for (let i = 0; i < pts.length; i++) {
      if (i) dense.push(...greatCirclePoints(pts[i - 1], pts[i], step()).slice(1));
      else dense.push(pts[i]);
    }
    stroke(screenLines(dense), { colour: ENGRAVED, width: 1.7, dash: [0.5, 5] });
    const mid = pts[Math.floor(pts.length / 2)];
    const nxt = pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 1)];
    if (mid && nxt && distance(mid, nxt) > 0.1) labelAlong(`${e.nm.toLocaleString('en-GB')} nm`, mid, nxt, { colour: ENGRAVED, size: 13, minPx: 50 });
  }

  /** A ring at the mast the ship is coming in to: inside it, with the engines at Slow, it can moor. */
  function drawMooringRing(m) {
    const ring = screenLines(circlePoints(m, m.radius, 64));
    stroke(ring, { colour: 'rgba(166, 32, 22, 0.55)', width: 1.2, dash: [4, 4] });
  }

  /** Prevailing winds, engraved as small arrows on the seas (plan section 5). */
  function drawWindArrows(world) {
    const nm = globe.nmAcross();
    const want = nm / 60 / 9; // about nine arrows across the screen
    const stepDeg = [20, 15, 10, 5, 2.5, 1, 0.5].find((d) => d <= want * 1.4) || 0.5;
    const span = Math.min(90, (nm / 60) * 1.1);
    const c = globe.view;
    const lat0 = Math.max(-80, Math.floor((c.lat - span) / stepDeg) * stepDeg);
    const lat1 = Math.min(80, c.lat + span);
    ctx.save();
    ctx.strokeStyle = WIND_INK;
    ctx.fillStyle = WIND_INK;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (let lat = lat0; lat <= lat1; lat += stepDeg) {
      const cl = Math.cos((lat * Math.PI) / 180);
      const lonStep = stepDeg * Math.max(1, Math.round(1 / Math.max(0.15, cl)));
      const lonSpan = Math.min(180, span / Math.max(0.15, cl));
      const lonA = Math.floor((c.lon - lonSpan) / lonStep) * lonStep;
      for (let lon = lonA; lon <= c.lon + lonSpan; lon += lonStep) {
        const p = { lat, lon: ((lon + 540) % 360) - 180 };
        const sp = globe.project(p);
        if (!sp.front || sp.x < -20 || sp.y < -20 || sp.x > w + 20 || sp.y > h + 20) continue;
        if (world.isSea && !world.isSea(p.lat, p.lon)) continue;
        const wv = world.windAt(p.lat, p.lon);
        const kn = Math.hypot(wv.u, wv.v);
        if (kn < 3) { ctx.beginPath(); ctx.arc(sp.x, sp.y, 1.6, 0, Math.PI * 2); ctx.stroke(); continue; } // calm: a small ring
        const to = (Math.atan2(wv.u, wv.v) * 180) / Math.PI;
        const q = globe.project(destination(p, to, nm / 200));
        const ang = Math.atan2(q.y - sp.y, q.x - sp.x);
        const len = 9 + Math.min(22, kn * 0.6);
        const x0 = sp.x - (Math.cos(ang) * len) / 2;
        const y0 = sp.y - (Math.sin(ang) * len) / 2;
        const x1 = sp.x + (Math.cos(ang) * len) / 2;
        const y1 = sp.y + (Math.sin(ang) * len) / 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - Math.cos(ang - 0.4) * 5, y1 - Math.sin(ang - 0.4) * 5);
        ctx.lineTo(x1 - Math.cos(ang + 0.4) * 5, y1 - Math.sin(ang + 0.4) * 5);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** The airship: a small silver model with fins and a gondola, with a soft shadow on the map. */
  function drawShip(ship) {
    const s = globe.project(ship);
    if (!s.front) return;
    const q = globe.project(destination(ship, ship.heading, globe.nmAcross() / 100));
    const ang = Math.atan2(q.y - s.y, q.x - s.x);
    const L = globe.nmAcross() > 4000 ? 22 : 34; // length on screen
    const R = L * 0.16;
    hits.push({ kind: 'ship', point: [s.x, s.y], at: { lat: ship.lat, lon: ship.lon } });
    ctx.save();
    // shadow, as if the lamp were up and to the left
    ctx.translate(s.x + L * 0.22, s.y + L * 0.3);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(30, 20, 10, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 0, L / 2, R * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(ang);
    // fins at the tail
    ctx.fillStyle = '#8d8a80';
    ctx.strokeStyle = 'rgba(40, 34, 28, 0.9)';
    ctx.lineWidth = 0.8;
    for (const sgn of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(-L * 0.32, sgn * R * 0.5);
      ctx.lineTo(-L * 0.5, sgn * R * 1.9);
      ctx.lineTo(-L * 0.52, sgn * R * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // the envelope: silver, lit from above left
    const g = ctx.createLinearGradient(0, -R, 0, R);
    g.addColorStop(0, '#f4f2ea');
    g.addColorStop(0.45, '#c9c6bb');
    g.addColorStop(1, '#7d7a70');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(L / 2, 0);
    ctx.bezierCurveTo(L * 0.45, -R * 1.15, -L * 0.3, -R * 1.1, -L / 2, -R * 0.15);
    ctx.lineTo(-L / 2, R * 0.15);
    ctx.bezierCurveTo(-L * 0.3, R * 1.1, L * 0.45, R * 1.15, L / 2, 0);
    ctx.fill();
    ctx.stroke();
    // panel seams
    ctx.strokeStyle = 'rgba(60, 54, 46, 0.35)';
    for (const x of [-0.2, 0, 0.2]) { ctx.beginPath(); ctx.moveTo(L * x, -R * 0.95); ctx.lineTo(L * x, R * 0.95); ctx.stroke(); }
    // the gondola (seen from above, a dark slip under the middle)
    ctx.fillStyle = 'rgba(70, 44, 26, 0.9)';
    ctx.fillRect(-L * 0.06, -R * 0.28, L * 0.18, R * 0.56);
    ctx.restore();
  }

  return {
    resize,
    /** Draw everything. state: { hot, ghost, draft, crosshair, snap, snapName, speed: { kn } } */
    /**
     * Draw everything. world (optional): { ship, track, engraved, windAt(lat, lon), isSea(lat, lon),
     * showWind, mast } from the game: the airship, its red track, engraved airship lines and wind arrows.
     */
    draw(plot, state, world = null) {
      if (canvas.width !== Math.round(canvas.clientWidth * dpr) || !w) resize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      hits = [];
      if (world?.showWind && world.windAt) drawWindArrows(world);
      if (world?.engraved) for (const e of world.engraved) drawEngraved(e);
      if (world?.mast) drawMooringRing(world.mast);
      for (const m of plot.marks) drawMark(m, state);
      drawCourse(plot, state);
      if (state.draft) drawMark(state.draft, state, true);
      if (world?.track?.length) drawTrack(world.track, world.ship); // red ink over the pencil
      if (world?.ship) drawShip(world.ship);
      drawSnap(state);
      if (state.crosshair) drawCrosshair(state);
    },
    /** What was drawn nearest to the screen point (x, y), within `tol` pixels: waypoints first. */
    hitTest(x, y, tol = 10) {
      let best = null;
      const consider = (hit, d, rank) => { if (d <= tol && (!best || rank < best.rank || (rank === best.rank && d < best.d))) best = { ...hit, d, rank }; };
      for (const hit of hits) {
        if (hit.point) consider(hit, Math.hypot(hit.point[0] - x, hit.point[1] - y), hit.kind === 'waypoint' ? 0 : 1);
        else {
          let d = Infinity;
          for (let i = 1; i < hit.pts.length; i++) d = Math.min(d, segDist(x, y, hit.pts[i - 1], hit.pts[i]));
          consider(hit, d, hit.kind === 'leg' ? 2 : 1);
        }
      }
      if (!best) return null;
      const { pts, point, rank, ...rest } = best;
      return rest;
    },
  };
}

function segDist(x, y, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
