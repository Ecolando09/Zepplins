// The flight model (plan section 4): a map-scale airship. Ground velocity is air velocity plus
// wind; fuel burns roughly with the cube of airspeed, so Slow goes much farther than Full.
import { destination } from './geo.js';
import { SHIPS, TELEGRAPH_SHARE, HOTEL_LOAD, ACCEL_KN_PER_MIN } from './data/ships.js';

const D2R = Math.PI / 180;

/** A new ship of a class, full of fuel, at a position. */
export function createShip(cls, at) {
  const c = SHIPS[cls];
  return {
    cls, lat: at.lat, lon: at.lon, heading: 0, airspeed: 0, telegraph: 0, fuel: c.fuel,
    headingMode: 'follow', holdHeading: 0, gs: 0, track: 0,
  };
}

/** Airspeed (knots) for a telegraph setting. */
export function speedFor(cls, telegraph) {
  const c = SHIPS[cls];
  const share = TELEGRAPH_SHARE[telegraph];
  return share === null ? c.full : c.cruise * share;
}

/** Fuel burnt (tons an hour) at an airspeed. Set so the still-air range at Cruise is the class's range. */
export function burnRate(cls, airspeed) {
  const c = SHIPS[cls];
  const k = (c.fuel * c.cruise) / (c.range * (1 + HOTEL_LOAD));
  return k * (HOTEL_LOAD + (airspeed / c.cruise) ** 3);
}

/** Still-air range (nm) on the fuel aboard at a telegraph setting. */
export function stillAirRange(cls, fuel, telegraph) {
  const v = speedFor(cls, telegraph);
  return v ? (fuel / burnRate(cls, v)) * v : 0;
}

/** Ground speed and track (degrees true) for a heading and airspeed in a wind. */
export function groundVector(heading, airspeed, wind) {
  const e = airspeed * Math.sin(heading * D2R) + wind.u;
  const n = airspeed * Math.cos(heading * D2R) + wind.v;
  return { gs: Math.hypot(e, n), track: ((Math.atan2(e, n) / D2R) + 360) % 360 };
}

/**
 * Move the ship on by dt seconds: airspeed eases towards the telegraph's, the ship flies its
 * heading through the wind, and fuel burns. With no fuel the engines stop and it drifts.
 */
export function stepShip(ship, dt, wind) {
  const target = ship.fuel > 0 ? speedFor(ship.cls, ship.telegraph) : 0;
  const dv = (ACCEL_KN_PER_MIN * dt) / 60;
  ship.airspeed += Math.max(-dv, Math.min(dv, target - ship.airspeed));
  if (ship.fuel <= 0) ship.airspeed = Math.min(ship.airspeed, 0);
  const g = groundVector(ship.heading, ship.airspeed, wind);
  ship.gs = g.gs;
  ship.track = g.track;
  const nm = (g.gs * dt) / 3600;
  if (nm > 0) {
    const p = destination(ship, g.track, nm);
    ship.lat = p.lat;
    ship.lon = p.lon;
  }
  ship.fuel = Math.max(0, ship.fuel - (burnRate(ship.cls, ship.airspeed) * dt) / 3600);
  return nm;
}
