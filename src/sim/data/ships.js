// Every tunable number for the airships (plan section 4). Speeds in knots, range in nautical
// miles at Cruise in still air, heights in feet, payload and fuel in tons. Tune by play-testing.
export const SHIPS = {
  packet: { name: 'Packet', cruise: 38, full: 45, range: 900, ceiling: 4000, payload: 1, fuel: 2 },
  clipper: { name: 'Clipper', cruise: 50, full: 58, range: 2400, ceiling: 6000, payload: 4, fuel: 8 },
  liner: { name: 'Liner', cruise: 62, full: 70, range: 5500, ceiling: 8000, payload: 12, fuel: 24 },
  expedition: { name: 'Expedition', cruise: 55, full: 62, range: 7500, ceiling: 10000, payload: 6, fuel: 20 },
  scout: { name: 'Scout cruiser', cruise: 58, full: 68, range: 4000, ceiling: 13000, payload: 3, fuel: 9, armed: true },
};

/** The ship a new career starts with, and where. */
export const START_SHIP = 'packet';
export const START_PORT = 'Skaldby';

/** The engine telegraph: names, and airspeed as a share of Cruise (Full uses the ship's own figure). */
export const TELEGRAPH = ['Stop', 'Slow', 'Half', 'Cruise', 'Full'];
export const TELEGRAPH_SHARE = [0, 0.5, 0.75, 1, null];
export const CRUISE = 3;
export const SLOW = 1;

/** Fuel the engines burn with nothing turning (generators, galley): a share of the Cruise burn. */
export const HOTEL_LOAD = 0.03;

/** Mooring (plan section 2): within this many miles of a mast, at Slow or Stop, in a surface wind below the limit. */
export const MOOR_NM = 5;
export const MOOR_WIND_KN = 25;

/** Airspeed changes this many knots a minute when the telegraph is moved. */
export const ACCEL_KN_PER_MIN = 4;
