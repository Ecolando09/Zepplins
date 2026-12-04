// The design of the Zepplins world: where the continents, ranges, passes, the inland
// sea, the island chain and the unexplored regions go. The generator adds natural
// detail (noise) on top. Positions are [lat, lon] in degrees, sizes in degrees.
// (The plan suggested placing continents from random plates; a fixed layout is used
// instead so the plan's targets, such as the 4,000 nm ocean, always hold.)

export const SEED = 'zepplins-1908';
export const WORLD_VERSION = 1;

// Each continent is a union of overlapping discs [lat, lon, radius].
export const CONTINENTS = [
  { id: 'home', lang: 0, discs: [[46, -25, 12.5], [52, -12, 9.5], [40, -34, 8.5], [56, -30, 7.5], [38, -15, 7.5], [48, -5, 7], [33, -27, 4.5], [61, -18, 5.5], [47, 4, 4.5]] },
  { id: 'east', lang: 1, discs: [[45, 30, 11], [44, 17, 4.5], [50, 46, 13], [38, 60, 12], [28, 50, 11], [22, 70, 9.5], [52, 72, 11], [58, 58, 9], [36, 82, 9], [15, 61, 7.5], [47, 86, 8]] },
  { id: 'south', lang: 2, discs: [[-5, 15, 12.5], [-18, 22, 12.5], [-29, 28, 9.5], [-10, 1, 8.5], [-34, 18, 6.5], [3, 30, 7.5]] },
  { id: 'west', lang: 3, discs: [[45, -160, 11.5], [35, -153, 9.5], [55, -164, 8.5], [27, -147, 6.5], [50, -148, 7.5], [40, -172, 7]] },
  { id: 'fareast', lang: 4, discs: [[-25, 120, 11.5], [-32, 135, 9.5], [-18, 140, 7.5], [-37, 112, 6.5], [-14, 126, 6]] },
  { id: 'farnorth', lang: 4, discs: [[41, 125, 8.5], [48, 140, 7.5], [35, 141, 5.5], [54, 128, 5]] },
];

// Island chain across the wide ocean (stepping stones from the home continent to the west).
export const ISLANDS = [
  [31, -57, 1.6], [33, -64, 1.0], [30, -71, 1.4], [34, -79, 0.9], [32, -86, 1.7], [35, -93, 1.1],
  [31, -100, 1.3], [34, -107, 0.9], [36, -114, 1.5], [33, -121, 1.0], [30, -127, 0.8],
  // scattered isles elsewhere
  [-12, -30, 1.2], [-20, 75, 1.4], [10, 100, 1.2], [-45, -100, 1.0], [15, -170, 1.3], [-5, 170, 1.1],
];

// Mountain ranges: a path, the height of the highest peaks (ft) and the width (degrees).
export const RANGES = [
  { id: 'spine', name: 'spine', peak: 17000, width: 2.3, path: [[59, 63], [51, 66], [43, 63.5], [35, 67], [27, 70], [18, 68]] },
  { id: 'home-range', peak: 9500, width: 1.8, path: [[44, -30], [46, -22], [49, -16], [50, -10]] },
  { id: 'home-north', peak: 6500, width: 1.5, path: [[58, -33], [60, -24], [62, -18]] },
  { id: 'east-west', peak: 8000, width: 1.8, path: [[50, 28], [44, 34], [38, 40]] },
  { id: 'south-rim', peak: 9000, width: 2.0, path: [[-24, 33], [-30, 30], [-36, 22]] },
  { id: 'west-range', peak: 11000, width: 2.0, path: [[57, -158], [48, -152], [39, -150], [31, -147]] },
  { id: 'fareast-range', peak: 10000, width: 2.2, path: [[-20, 132], [-28, 128], [-36, 116]] },
  { id: 'farnorth-range', peak: 9000, width: 1.6, path: [[46, 126], [42, 132], [38, 140]] },
];

// Passes through the spine (it is higher than every ship's ceiling; these are not).
export const PASSES = [
  { at: [46.6, 64.6], height: 7500, name: 'north' },
  { at: [38.2, 65.1], height: 9500, name: 'middle' },
  { at: [30.4, 68.6], height: 8000, name: 'south' },
];

// The great inland sea (below sea level, enclosed by land).
export const INLAND_SEA = { at: [43, 47], radius: 5.2 };

// Regions. Region 0 is charted from the start; the rest are unexplored until flown.
export const REGIONS = [
  { id: 0, key: 'charted', known: true },
  { id: 1, key: 'desert', known: false, caps: [[37, 80, 9], [49, 84, 7], [28, 79, 6]] },
  { id: 2, key: 'jungle', known: false, caps: [[-8, 18, 8.5], [-16, 22, 6]] },
  { id: 3, key: 'far-south', known: false, caps: [[-26, 125, 19]] },
  { id: 4, key: 'far-north', known: false, caps: [[44, 133, 13]] },
  { id: 5, key: 'west-coast', known: false, caps: [[47, -172, 9], [38, -170, 6]] },
];

// Nations: capital position, continent, empire or not, colonies (positions), alliance (1, 2 or 0).
export const NATIONS = [
  { capital: [49, -19], continent: 'home', empire: true, alliance: 1, colonies: [[33, -79], [31, -100], [-11, -1], [-12, -30]] },
  { capital: [41, -33], continent: 'home', alliance: 1 },
  { capital: [56, -30], continent: 'home', empire: true, alliance: 2, colonies: [[36, -114], [32, -64], [-31, 18]] },
  { capital: [38, -15], continent: 'home', alliance: 0 },
  { capital: [48, -5], continent: 'home', alliance: 2 },
  { capital: [61, -17], continent: 'home', alliance: 0 },
  { capital: [46, 25], continent: 'east', empire: true, alliance: 2, colonies: [[-4, 30], [-20, 75], [15, -170]] },
  { capital: [53, 44], continent: 'east', alliance: 1 },
  { capital: [33, 47], continent: 'east', alliance: 0 },
  { capital: [24, 60], continent: 'east', alliance: 1 },
  { capital: [57, 58], continent: 'east', alliance: 2 },
  { capital: [-26, 27], continent: 'south', alliance: 0 },
  { capital: [-4, 5], continent: 'south', alliance: 1 },
  { capital: [44, -147], continent: 'west', empire: true, alliance: 1, colonies: [[30, -127], [10, 100]] },
  { capital: [34, -152], continent: 'west', alliance: 0 },
  { capital: [55, -158], continent: 'west', alliance: 2 },
];

// Named seas: [lat, lon] of the label, how far it spans (degrees of longitude), the kind.
export const SEAS = [
  { at: [38, -88], span: 44, kind: 'ocean', lang: 0 }, // the wide ocean, the big crossing
  { at: [-30, -40], span: 50, kind: 'ocean', lang: 2 },
  { at: [-5, 95], span: 40, kind: 'ocean', lang: 1 },
  { at: [5, -150], span: 40, kind: 'ocean', lang: 3 },
  { at: [-50, 170], span: 40, kind: 'ocean', lang: 4 },
  { at: [62, 0], span: 22, kind: 'sea', lang: 0 },
  { at: [22, 20], span: 20, kind: 'sea', lang: 1 },
  { at: [43, 47], span: 7, kind: 'inland', lang: 1 },
  { at: [30, 125], span: 14, kind: 'sea', lang: 4 },
];

// Furniture printed on empty ocean: the title cartouche and compass roses.
export const CARTOUCHE = { at: [6, -100], widthNm: 1500 };
export const ROSES = [{ at: [-22, -62], sizeNm: 500 }, { at: [8, 80], sizeNm: 420 }, { at: [20, -165], sizeNm: 420 }];

// Narrow straits cut through the land (worth fighting over in a war): a path and a half-width (degrees).
export const STRAITS = [
  { path: [[52, 9], [48.5, 11.5], [46, 10.5], [42, 13]], width: 0.4 },
];
