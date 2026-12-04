// Every tunable number for the airships (plan section 4). Speeds in knots, range in nautical
// miles at Cruise in still air, heights in feet, payload in tons. Tune by play-testing.
export const SHIPS = {
  packet: { name: 'Packet', cruise: 38, full: 45, range: 900, ceiling: 4000, payload: 1 },
  clipper: { name: 'Clipper', cruise: 50, full: 58, range: 2400, ceiling: 6000, payload: 4 },
  liner: { name: 'Liner', cruise: 62, full: 70, range: 5500, ceiling: 8000, payload: 12 },
  expedition: { name: 'Expedition', cruise: 55, full: 62, range: 7500, ceiling: 10000, payload: 6 },
  scout: { name: 'Scout cruiser', cruise: 58, full: 68, range: 4000, ceiling: 13000, payload: 3, armed: true },
};

/** The ship a new career starts with. */
export const START_SHIP = 'packet';
