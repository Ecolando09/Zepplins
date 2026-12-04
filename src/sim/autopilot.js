// Following the pencilled course (plan section 3, heading dial): the ship steers for the next
// waypoint and crabs into the wind to stay on its line. "Hold heading" steers one compass heading
// and lets the wind push the ship off.
import { distance, initialHeading, crossTrack } from './geo.js';

const D2R = Math.PI / 180;

/** The heading that makes good `course` over the ground at `airspeed` in `wind` (the wind triangle). */
export function crabHeading(course, airspeed, wind) {
  if (airspeed <= 0) return course;
  const c = course * D2R;
  const cross = wind.u * Math.cos(c) - wind.v * Math.sin(c); // wind towards the right of the course
  const s = Math.max(-1, Math.min(1, -cross / airspeed));
  return ((course + Math.asin(s) / D2R) + 360) % 360;
}

/**
 * Steer the ship (sets ship.heading) along `route` from index `next`. Returns the new `next`:
 * a waypoint is passed when the ship is within `arriveNm` of it or has gone beyond its leg.
 * The last waypoint is never passed: the ship keeps returning to it (and circles there).
 */
export function steer(ship, route, next, wind, arriveNm) {
  if (ship.headingMode === 'hold' || !route.length) {
    ship.heading = ship.holdHeading;
    return next;
  }
  let i = Math.min(next, route.length - 1);
  while (i < route.length - 1) {
    const wp = route[i];
    const close = distance(ship, wp) < arriveNm;
    let beyond = false;
    if (!close && i > 0) {
      const from = route[i - 1];
      beyond = crossTrack(ship, from, wp).along > distance(from, wp);
    }
    if (close || beyond) i++;
    else break;
  }
  ship.heading = crabHeading(initialHeading(ship, route[i]), ship.airspeed || 1, wind);
  return i;
}

/** Index of the waypoint a ship on a changed course should make for: the end of the leg it is nearest. */
export function rejoin(ship, route) {
  if (route.length < 2) return 0;
  let best = 0;
  let bestOff = distance(ship, route[0]);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const len = distance(a, b);
    const { cross, along } = crossTrack(ship, a, b);
    const off = along < 0 ? distance(ship, a) : along > len ? distance(ship, b) : Math.abs(cross);
    if (off < bestOff - 1e-9) { bestOff = off; best = along > len ? i + 1 : i; }
  }
  return Math.min(best, route.length - 1);
}
