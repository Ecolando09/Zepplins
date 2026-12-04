// The atlas's fonts (all open licence, from @fontsource, served with the game). Loaded into
// whichever font set paints tiles: the page's (document.fonts) or a worker's (self.fonts),
// because a worker cannot see the page's fonts (plan section 10, "Known traps").
import oldStd from '@fontsource/old-standard-tt/files/old-standard-tt-latin-400-normal.woff2?url';
import oldStdItalic from '@fontsource/old-standard-tt/files/old-standard-tt-latin-400-italic.woff2?url';
import fell from '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2?url';
import fellItalic from '@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff2?url';
import fellSC from '@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2?url';
import playfairSC from '@fontsource/playfair-display-sc/files/playfair-display-sc-latin-400-normal.woff2?url';
import pinyon from '@fontsource/pinyon-script/files/pinyon-script-latin-400-normal.woff2?url';

export const FONT_FILES = [
  { family: 'Old Standard TT', url: oldStd, style: 'normal' },
  { family: 'Old Standard TT', url: oldStdItalic, style: 'italic' },
  { family: 'IM Fell English', url: fell, style: 'normal' },
  { family: 'IM Fell English', url: fellItalic, style: 'italic' },
  { family: 'IM Fell English SC', url: fellSC, style: 'normal' },
  { family: 'Playfair Display SC', url: playfairSC, style: 'normal' },
  { family: 'Pinyon Script', url: pinyon, style: 'normal' },
];

/** Add the atlas fonts to a font set and wait until they are ready. `base` resolves the files' addresses. */
export async function loadFonts(fontSet, base) {
  await Promise.all(FONT_FILES.map(async (f) => {
    try {
      const face = new FontFace(f.family, `url(${new URL(f.url, base).href})`, { style: f.style });
      fontSet.add(face);
      await face.load();
    } catch {
      /* a missing font falls back to Georgia; the map still draws */
    }
  }));
}
