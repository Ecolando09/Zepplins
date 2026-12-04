// Loading the world's files from public/world/ (made by tools/worldgen/): the manifest, the
// tile packs (fetched once, when first needed) and the height grid. Works on the page and in
// a worker.

/** `base`: the address of the world folder, ending in a slash. */
export function createWorldData(base) {
  let manifestP = null;
  const packs = new Map();
  const manifest = () => (manifestP ??= fetch(new URL('manifest.json', base)).then((r) => {
    if (!r.ok) throw new Error(`world manifest: ${r.status}`);
    return r.json();
  }));
  const pack = async (file) => {
    if (!packs.has(file)) {
      const m = await manifest();
      packs.set(file, fetch(new URL(`${m.packs}/${file}`, base)).then((r) => (r.ok ? r.json() : {})).catch(() => {
        packs.delete(file); // try again next time
        return {};
      }));
    }
    return packs.get(file);
  };
  return {
    base,
    manifest,
    /** The vector data of one tile, or {} for a tile with nothing on it (open sea). */
    async tile(face, level, tx, ty) {
      const m = await manifest();
      const key = `${face}/${level}/${tx}/${ty}`;
      if (level <= 2) return (await pack(m.basePack))[key] || {};
      const s = 2 ** (level - 2);
      return (await pack(`${face}-${Math.floor(tx / s)}-${Math.floor(ty / s)}.json`))[key] || {};
    },
    /** Heights in feet, for the hachures: { height(lat, lon) }. */
    async terrain() {
      const m = await manifest();
      const blob = await (await fetch(new URL(m.heights.file, base))).blob();
      const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const { width: w, height: h } = m.heights;
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      bmp.close?.();
      const d = g.getImageData(0, 0, w, h).data;
      const ft = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) ft[i] = ((d[i * 4] << 8) | d[i * 4 + 1]) * m.heights.scaleFt;
      return {
        height(lat, lon) {
          const fx = ((lon + 180) / 360) * w - 0.5;
          const fy = Math.max(0, Math.min(h - 1.001, ((90 - lat) / 180) * h - 0.5));
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          const tx = fx - x0;
          const ty = fy - y0;
          const xa = ((x0 % w) + w) % w;
          const xb = (xa + 1) % w;
          const a = ft[y0 * w + xa] * (1 - tx) + ft[y0 * w + xb] * tx;
          const b = ft[(y0 + 1) * w + xa] * (1 - tx) + ft[(y0 + 1) * w + xb] * tx;
          return a * (1 - ty) + b * ty;
        },
      };
    },
  };
}
