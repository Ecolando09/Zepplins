// A worker that paints globe tiles, so spinning the globe never waits for painting.
// Messages in:  { type: 'init', worldBase, style, explored }   then
//               { type: 'paint', id, face, level, tx, ty, scale }
// Messages out: { type: 'ready' } | { type: 'done', id, bitmap } | { type: 'failed', id, error }
import { createWorldData } from './worldData.js';
import { paintTileBitmap } from './tilePaint.js';
import { loadFonts } from './fonts.js';
import { STYLES, DEFAULT_STYLE } from './style.js';

let ready = null;
let ctx = null;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    const world = createWorldData(m.worldBase);
    ready = (async () => {
      const [terrain] = await Promise.all([world.terrain(), loadFonts(self.fonts, self.location.href)]);
      ctx = { world, terrain, style: STYLES[m.style] || STYLES[DEFAULT_STYLE], explored: new Set(m.explored || []) };
      self.postMessage({ type: 'ready' });
    })().catch((err) => self.postMessage({ type: 'failed', id: -1, error: String(err) }));
    return;
  }
  if (m.type === 'paint') {
    try {
      await ready;
      const bitmap = await paintTileBitmap({ ...ctx, face: m.face, level: m.level, tx: m.tx, ty: m.ty, scale: m.scale });
      self.postMessage({ type: 'done', id: m.id, bitmap }, [bitmap]);
    } catch (err) {
      self.postMessage({ type: 'failed', id: m.id, error: String(err) });
    }
  }
};
