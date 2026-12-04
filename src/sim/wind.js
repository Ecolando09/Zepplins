// Prevailing winds (plan section 5): belts by latitude that shift with the season. Easterly trades
// either side of the equator (10 to 20 knots), a calm belt between them, westerlies in the middle
// latitudes (15 to 35), easterlies near the poles. A gentle, fixed variation with longitude keeps
// it from being the same all the way round. Moving weather arrives in milestone 6.
//
// A wind is { u, v } in knots: u towards the east, v towards the north (where it blows TO).
import { dayOfYear } from './clock.js';

const D2R = Math.PI / 180;
/** Wind gets stronger with height and turns a little to the right (plan section 5). */
export const LEVELS = [
  { name: 'Low', ft: 1000, factor: 1.0, veer: 0 },
  { name: 'Middle', ft: 3000, factor: 1.4, veer: 8 },
  { name: 'High', ft: 6000, factor: 1.8, veer: 16 },
];
/** Wind at the mooring mast is slowed by the ground. */
export const SURFACE_FACTOR = 0.6;

const bump = (a, from, to) => (a <= from || a >= to ? 0 : Math.sin((Math.PI * (a - from)) / (to - from)));

/** How far the belts have moved north (degrees) at time t: up to 5° in northern summer. */
export const beltShift = (t) => 5 * Math.sin((2 * Math.PI * (dayOfYear(t) - 80)) / 365.25);

/** The prevailing wind at a place and time, at a flight level (0 Low, 1 Middle, 2 High). */
export function prevailingWind(lat, lon, t, level = 0) {
  const phi = lat - beltShift(t);
  const a = Math.abs(phi);
  const hemi = phi >= 0 ? 1 : -1;
  let u = 0;
  let v = 0;
  const trades = 16 * bump(a, 3, 30);
  u -= trades * 0.9;
  v -= hemi * trades * 0.45; // towards the equator
  const west = 20 * bump(a, 33, 63);
  u += west;
  v += hemi * west * 0.15; // a little towards the pole
  const polar = 10 * bump(a, 64, 89);
  u -= polar;
  v -= hemi * polar * 0.3;
  // a fixed, gentle variation with longitude: stronger in some seas, turned a little in others
  const m = 1 + 0.22 * Math.sin((lon + 30) * D2R * 2 + lat * 0.05);
  const L = LEVELS[level] || LEVELS[0];
  const turn = (10 * Math.sin(lon * D2R * 3 + lat / 20) + L.veer) * D2R;
  const k = m * L.factor;
  // veer: turn clockwise seen from above (u east, v north)
  return { u: k * (u * Math.cos(turn) + v * Math.sin(turn)), v: k * (v * Math.cos(turn) - u * Math.sin(turn)) };
}

/** Speed (knots) and the direction the wind blows FROM (degrees true), as weathermen give it. */
export function windFrom({ u, v }) {
  const speed = Math.hypot(u, v);
  const from = ((Math.atan2(-u, -v) / D2R) + 360) % 360;
  return { speed, from };
}

/** The names of the 16 compass points, for "a fresh westerly". */
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassPoint = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** The words of the Beaufort scale, which sailors and airship men used. */
export function beaufort(kn) {
  const scale = [[1, 'Calm'], [4, 'Light air'], [7, 'Light breeze'], [11, 'Gentle breeze'], [17, 'Moderate breeze'], [22, 'Fresh breeze'], [28, 'Strong breeze'], [34, 'Near gale'], [41, 'Gale'], [48, 'Strong gale'], [56, 'Storm'], [64, 'Violent storm']];
  for (const [max, name] of scale) if (kn < max) return name;
  return 'Hurricane';
}

/** No wind at all: the "still air" of the navigator's sums. */
export const stillAir = () => ({ u: 0, v: 0 });
