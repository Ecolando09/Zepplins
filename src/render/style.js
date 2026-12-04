// The look of the atlas: colours, fonts and sizes the painter uses (plan section 6).
// Shared by the world generator (to estimate label widths when placing them) and the
// game. Three variants for the owner to choose from in milestone 1; A is the default.

// Label classes. Point and river labels are sized in pixels (they stay the same size at
// every zoom); area labels (nations, seas, ranges, "Unexplored") are sized in nautical
// miles and grow as the globe is zoomed. `w` is the average letter width in ems, `track`
// the extra letter spacing in ems; together they estimate how long a label is.
export const LABEL = {
  capital: { px: 14.5, font: 'sc', w: 0.66, track: 0.06 },
  city: { px: 13.5, font: 'roman', w: 0.5, track: 0.01 },
  town: { px: 12, font: 'roman', w: 0.5, track: 0.01 },
  peak: { px: 10.5, font: 'italic', w: 0.5, track: 0 },
  river: { px: 12.5, font: 'italic', w: 0.46, track: 0.06 },
  route: { px: 10.5, font: 'italic', w: 0.5, track: 0.02 },
  nation: { font: 'caps', w: 0.68, track: 0.45 },
  ocean: { font: 'italic', w: 0.48, track: 0.45 },
  sea: { font: 'italic', w: 0.48, track: 0.3 },
  inland: { font: 'italic', w: 0.48, track: 0.2 },
  range: { font: 'italic', w: 0.48, track: 0.35 },
  unexplored: { font: 'italic', w: 0.48, track: 0.25 },
};

/** Estimated width of a label, in the same unit as `size` (pixels or nautical miles). */
export function labelWidth(text, cls, size = LABEL[cls].px) {
  const c = LABEL[cls];
  return text.length * size * (c.w + c.track);
}

// Smallest and largest letter heights (pixels) at which an area label is printed.
export const AREA_LABEL_PX = { min: 7, max: 64 };

const BASE = {
  name: 'A',
  title: 'Classic',
  fonts: {
    roman: "'Old Standard TT', Georgia, serif",
    italic: "'Old Standard TT', Georgia, serif", // drawn in italic
    sc: "'IM Fell English SC', 'Old Standard TT', Georgia, serif",
    caps: "'Playfair Display SC', 'Old Standard TT', Georgia, serif",
    script: "'Pinyon Script', 'IM Fell English', serif",
    flavour: "'IM Fell English', 'Old Standard TT', serif",
  },
  paper: '#efe4c8',
  paperDark: '#d9c59b', // foxing and the edge of the sheet
  grain: 0.07,
  foxing: 0.16,
  sea: '#cfe0d6',
  seaDeep: '#bcd3cb',
  lining: '#5f8a8f',
  land: '#f1e6c9',
  unexplored: '#f3ead2',
  ink: '#2a1f17', // dark sepia-black, never pure black
  coast: '#3a2a1e',
  nations: ['#e8bdb4', '#eedb9a', '#c5d8a8', '#e0c9a0', '#cdbedc', '#f0c79c'],
  nationAlpha: 0.75,
  band: 0.55, // strength of the darker band inside each border
  bandNm: 9, // its width at close zoom (nautical miles, clamped in pixels)
  border: '#5a3d36',
  hachure: '#7a5534',
  river: '#2f5d86',
  rail: '#2a1f17',
  route: '#3b5f7a',
  cable: '#7a4a5a',
  ice: '#e9f0ee',
  iceLine: '#7d9ea6',
  graticule: '#4f7184',
  graticuleLand: '#8a6a4a',
  red: '#a33224',
  lettering: { land: '#2a1f17', water: '#2f5470', nation: '#5a3b33', range: '#5b3d24' },
};

export const STYLES = {
  A: BASE,
  // Older, more yellowed paper, quieter colours, the rougher Fell types for lettering.
  B: {
    ...BASE,
    name: 'B',
    title: 'Antique',
    fonts: {
      ...BASE.fonts,
      roman: "'IM Fell English', 'Old Standard TT', Georgia, serif",
      italic: "'IM Fell English', 'Old Standard TT', Georgia, serif",
      caps: "'IM Fell English SC', 'Old Standard TT', Georgia, serif",
    },
    paper: '#e8d7ae',
    paperDark: '#c9ac76',
    grain: 0.1,
    foxing: 0.3,
    sea: '#d3dcc6',
    seaDeep: '#c3cfb6',
    lining: '#6f8a7c',
    land: '#ecdcb5',
    unexplored: '#efe1bd',
    nations: ['#dcb2a2', '#e3cf8e', '#bccb9a', '#d6bc90', '#c4b3c9', '#e6b98c'],
    nationAlpha: 0.6,
    band: 0.45,
    hachure: '#6d4a2c',
    river: '#3c5f78',
    lettering: { land: '#2e2117', water: '#3b5568', nation: '#553a2c', range: '#5a3d22' },
  },
  // A bright school atlas: stronger washes and bands, bluer sea.
  C: {
    ...BASE,
    name: 'C',
    title: 'School atlas',
    paper: '#f3ead3',
    paperDark: '#dccaa2',
    grain: 0.05,
    foxing: 0.08,
    sea: '#c4dde4',
    seaDeep: '#a9cad6',
    lining: '#4b7c95',
    land: '#f5ecd5',
    nations: ['#e6a99e', '#ecd47a', '#b2d394', '#dcbc8a', '#c2addd', '#f2b47f'],
    nationAlpha: 0.85,
    band: 0.7,
    border: '#4a2e2a',
    river: '#24598c',
    lettering: { land: '#241a13', water: '#24506f', nation: '#4b2d27', range: '#523620' },
  },
};

export const DEFAULT_STYLE = 'B'; // the owner chose B, Antique (2026-12-04)
