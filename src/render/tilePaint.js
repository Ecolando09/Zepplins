// Painting one globe tile into a picture (an ImageBitmap), shared by the tile worker and the
// page's own fallback painter.
import { paintTile } from './painter.js';
import { tileProjection, TILE_PX } from './cube.js';

/**
 * Paint tile (face, level, tx, ty) at `scale` × TILE_PX pixels.
 * `world` from createWorldData, `terrain` from world.terrain(), `style` from STYLES.
 */
export async function paintTileBitmap({ world, terrain, style, explored, face, level, tx, ty, scale = 1 }) {
  const data = await world.tile(face, level, tx, ty);
  const size = Math.round(TILE_PX * scale);
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  paintTile(ctx, data, {
    proj: tileProjection(face, level, tx, ty), level, style, terrain, explored, tileOrigin: [tx * TILE_PX, ty * TILE_PX],
  });
  if (canvas.transferToImageBitmap) return canvas.transferToImageBitmap();
  return createImageBitmap(canvas);
}
