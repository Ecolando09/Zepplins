// Milestone 0 placeholder: a blank atlas globe (paper, sea tint, graticule, the
// tropics and polar circles, gore seams). Painted once into an equirectangular
// canvas. Replaced in milestones 1 and 2 by the tiled painter.
import { NM_PER_DEGREE } from '../sim/geo.js';

const INK = '#3a2b1e';
const SEA = '#d6e3d6';
const AXIAL_TILT = 23.44;

export function paintPlaceholder(width = 4096) {
  const height = width / 2;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  const x = (lon) => ((lon + 180) / 360) * width;
  const y = (lat) => ((90 - lat) / 180) * height;
  const s = width / 4096; // scale for line widths and lettering

  // Paper, then the pale sea wash over it, then grain.
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, width, height);
  g.fillStyle = SEA;
  g.globalAlpha = 0.85;
  g.fillRect(0, 0, width, height);
  g.globalAlpha = 1;
  grain(g, width, height);

  // Polar caps: paper white with a dotted drift-ice limit.
  for (const sign of [1, -1]) {
    g.fillStyle = '#f3eee0';
    g.fillRect(0, sign > 0 ? 0 : y(-80), width, y(80));
    g.setLineDash([2 * s, 6 * s]);
    g.strokeStyle = INK;
    g.lineWidth = 1.5 * s;
    line(g, 0, y(sign * 80), width, y(sign * 80));
    g.setLineDash([]);
  }

  // Graticule every 10°.
  g.strokeStyle = INK;
  g.globalAlpha = 0.45;
  g.lineWidth = 1.1 * s;
  for (let lon = -180; lon < 180; lon += 10) line(g, x(lon), 0, x(lon), height);
  for (let lat = -80; lat <= 80; lat += 10) line(g, 0, y(lat), width, y(lat));
  g.globalAlpha = 1;

  // Gore seams every 30° (the paper strips a globe is made of).
  g.strokeStyle = 'rgba(90, 70, 40, 0.18)';
  g.lineWidth = 4 * s;
  for (let lon = -180; lon < 180; lon += 30) line(g, x(lon), y(80), x(lon), y(-80));

  // Equator and prime meridian, firmer.
  g.strokeStyle = INK;
  g.lineWidth = 2.2 * s;
  line(g, 0, y(0), width, y(0));
  line(g, x(0), y(80), x(0), y(-80));

  // Tropics and polar circles, dashed and named.
  const named = [
    [AXIAL_TILT, 'Northern Tropic'],
    [-AXIAL_TILT, 'Southern Tropic'],
    [90 - AXIAL_TILT, 'Arctic Circle'],
    [-(90 - AXIAL_TILT), 'Antarctic Circle'],
  ];
  g.setLineDash([14 * s, 8 * s]);
  g.lineWidth = 1.6 * s;
  for (const [lat] of named) line(g, 0, y(lat), width, y(lat));
  g.setLineDash([]);
  g.fillStyle = INK;
  g.font = `italic ${22 * s}px 'Old Standard TT', Georgia, serif`;
  g.textBaseline = 'bottom';
  for (const [lat, name] of named) {
    for (let lon = -150; lon < 180; lon += 120) g.fillText(name, x(lon) + 6 * s, y(lat) - 4 * s);
  }

  // Degree numbers along the equator and the prime meridian.
  g.font = `${18 * s}px 'Old Standard TT', Georgia, serif`;
  g.textBaseline = 'top';
  for (let lon = -170; lon <= 180; lon += 10) {
    const label = lon === 0 ? '0°' : `${Math.abs(lon)}°${lon > 0 ? 'E' : 'W'}`;
    g.fillText(label, x(lon) + 4 * s, y(0) + 4 * s);
  }
  for (let lat = -70; lat <= 70; lat += 10) {
    if (lat === 0) continue;
    g.fillText(`${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`, x(0) + 4 * s, y(lat) + 3 * s);
  }

  // The world is not engraved yet: one great "Unexplored" across each hemisphere.
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(43, 33, 24, 0.55)';
  g.font = `italic ${64 * s}px 'Old Standard TT', Georgia, serif`;
  spaced(g, 'Unexplored', x(-20), y(28), 22 * s);
  spaced(g, 'Unexplored', x(150), y(-30), 22 * s);
  g.font = `italic ${34 * s}px 'Old Standard TT', Georgia, serif`;
  spaced(g, `1° of latitude = ${NM_PER_DEGREE} nautical miles`, x(-20), y(-8), 6 * s);

  return c;
}

function line(g, x1, y1, x2, y2) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

function spaced(g, text, cx, cy, gap) {
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  let px = cx - total / 2;
  g.textAlign = 'left';
  [...text].forEach((ch, i) => {
    g.fillText(ch, px, cy);
    px += widths[i] + gap;
  });
  g.textAlign = 'center';
}

/** Faint paper grain and a little foxing; deterministic so screenshots repeat. */
function grain(g, w, h) {
  let seed = 1908;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const n = Math.round((w * h) / 900);
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v}, ${v}, ${v}, ${0.025 + rnd() * 0.03})`;
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
  for (let i = 0; i < 40; i++) {
    const r = (6 + rnd() * 30) * (w / 4096);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grad.addColorStop(0, 'rgba(150, 110, 60, 0.10)');
    grad.addColorStop(1, 'rgba(150, 110, 60, 0)');
    g.save();
    g.translate(rnd() * w, rnd() * h);
    g.fillStyle = grad;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  }
}
