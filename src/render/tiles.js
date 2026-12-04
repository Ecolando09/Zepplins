// The tile cache: asks workers to paint tiles, keeps the pictures as textures, and forgets
// the least recently used ones when it holds too many bytes (plan section 10, "Drawing the
// globe"). If workers cannot paint (an old browser without OffscreenCanvas), the page paints.
import * as THREE from 'three';
import { createWorldData } from './worldData.js';
import { paintTileBitmap } from './tilePaint.js';
import { loadFonts } from './fonts.js';
import { STYLES, DEFAULT_STYLE } from './style.js';
import { TILE_PX } from './cube.js';

/**
 * opts: { worldBase, styleKey, maxBytes, workers, anisotropy, onTile(key) }
 */
export function createTileSource(opts) {
  let maxBytes = opts.maxBytes ?? 200e6;
  const cache = new Map(); // key → { texture, bytes, used, level }
  const pending = new Map(); // key → { id, face, level, tx, ty, scale, priority, sent }
  const queue = []; // keys waiting for a painter
  let nextId = 1;
  const byId = new Map();
  let bytes = 0;
  let painted = 0;
  let failed = 0;
  let frame = 0;
  const paintMs = [];

  // ---------------------------------------------------------------- painters
  const workers = [];
  let fallback = null; // { paint(job) } on the page
  const canWork = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !opts.noWorkers;
  const count = Math.max(1, Math.min(opts.workers ?? 4, (navigator.hardwareConcurrency || 2) - 1));
  if (canWork) {
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL('./tileWorker.js', import.meta.url), { type: 'module' });
      const slot = { w, busy: 0, ready: false, broken: false };
      w.onmessage = (e) => onWorkerMessage(slot, e.data);
      w.onerror = (e) => {
        slot.broken = true;
        console.warn('tile worker failed; painting on the page instead', e.message);
        useFallback();
      };
      w.postMessage({ type: 'init', worldBase: opts.worldBase, style: opts.styleKey || DEFAULT_STYLE });
      workers.push(slot);
    }
  } else {
    useFallback();
  }

  function useFallback() {
    if (fallback) return;
    const world = createWorldData(opts.worldBase);
    const ready = Promise.all([world.terrain(), loadFonts(document.fonts, document.baseURI)]);
    fallback = { busy: 0, ready: false };
    ready.then(([terrain]) => {
      fallback.ctx = { world, terrain, style: STYLES[opts.styleKey] || STYLES[DEFAULT_STYLE], explored: new Set() };
      fallback.ready = true;
      pump();
    });
    // jobs a broken worker held go back in the queue
    for (const [key, job] of pending) if (job.sent && job.slot?.broken) { job.sent = false; queue.push(key); }
  }

  function onWorkerMessage(slot, m) {
    if (m.type === 'ready') { slot.ready = true; pump(); return; }
    if (m.id === -1) { slot.broken = true; console.warn('tile worker could not start:', m.error); useFallback(); return; }
    const key = byId.get(m.id);
    byId.delete(m.id);
    slot.busy--;
    const job = key && pending.get(key);
    if (m.type === 'done' && job && job.id === m.id) {
      job.ms = performance.now() - job.t0;
      store(key, job, m.bitmap);
    } else {
      m.bitmap?.close?.();
      if (m.type === 'failed') { failed++; console.warn('tile not painted', key, m.error); }
      if (job && job.id === m.id) pending.delete(key);
    }
    pump();
  }

  function store(key, job, bitmap) {
    pending.delete(key);
    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // ImageBitmaps are never flipped; the patches' texture coordinates expect that
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = opts.anisotropy ?? 1;
    texture.needsUpdate = true;
    const b = bitmap.width * bitmap.height * 4 * 1.34;
    cache.set(key, { texture, bitmap, bytes: b, used: frame, level: job.level });
    bytes += b;
    painted++;
    paintMs.push(job.ms);
    if (paintMs.length > 200) paintMs.shift();
    evict();
    opts.onTile?.(key);
  }

  function evict(keep) {
    if (bytes <= maxBytes) return;
    // oldest first; the whole-world tiles (level 1) are never dropped, they are the base
    const list = [...cache.entries()].filter(([k, e]) => e.level > 1 && e.used < frame && k !== keep).sort((a, b) => a[1].used - b[1].used);
    for (const [k, e] of list) {
      if (bytes <= maxBytes * 0.9) break;
      e.texture.dispose();
      e.bitmap.close?.();
      cache.delete(k);
      bytes -= e.bytes;
    }
  }

  function pump() {
    queue.sort((a, b) => (pending.get(a)?.priority ?? 1e9) - (pending.get(b)?.priority ?? 1e9));
    for (const slot of workers) {
      while (!slot.broken && slot.ready && slot.busy < 2 && queue.length) send(slot, queue.shift());
    }
    if (fallback?.ready) {
      while (fallback.busy < 1 && queue.length) {
        const key = queue.shift();
        const job = pending.get(key);
        if (!job) continue;
        job.sent = true;
        job.t0 = performance.now();
        fallback.busy++;
        const id = job.id;
        paintTileBitmap({ ...fallback.ctx, face: job.face, level: job.level, tx: job.tx, ty: job.ty, scale: job.scale })
          .then((bmp) => {
            fallback.busy--;
            const j = pending.get(key);
            if (j && j.id === id) { j.ms = performance.now() - j.t0; store(key, j, bmp); } else bmp.close?.();
            setTimeout(pump, 0); // let the page breathe between tiles
          })
          .catch((err) => { fallback.busy--; failed++; pending.delete(key); console.warn('tile not painted', key, err); pump(); });
      }
    }
  }

  function send(slot, key) {
    const job = pending.get(key);
    if (!job) return;
    job.sent = true;
    job.slot = slot;
    job.t0 = performance.now();
    slot.busy++;
    byId.set(job.id, key);
    slot.w.postMessage({ type: 'paint', id: job.id, face: job.face, level: job.level, tx: job.tx, ty: job.ty, scale: job.scale });
  }

  return {
    /** Change the memory limit (PSG1 mode lowers it); the oldest tiles go at the next check. */
    setMaxBytes(n) { maxBytes = n; },
    /** The texture of a tile if painted (and mark it used this frame), else null. */
    get(key) {
      const e = cache.get(key);
      if (!e) return null;
      e.used = frame;
      return e.texture;
    },
    has: (key) => cache.has(key),
    /** Ask for a tile to be painted; lower priority numbers go first. */
    request(face, level, tx, ty, priority, scale = 1) {
      const key = `${face}/${level}/${tx}/${ty}`;
      if (cache.has(key)) return;
      const job = pending.get(key);
      if (job) { job.priority = priority; return; }
      pending.set(key, { id: nextId++, face, level, tx, ty, scale, priority, sent: false });
      queue.push(key);
    },
    /** Forget queued requests that are no longer wanted (tiles already being painted finish). */
    keepOnly(wanted) {
      for (let i = queue.length - 1; i >= 0; i--) {
        if (!wanted.has(queue[i])) { pending.delete(queue[i]); queue.splice(i, 1); }
      }
    },
    /** Call once per frame after get() calls: sends work and drops old textures. */
    endFrame() {
      frame++;
      pump();
      evict();
    },
    stats() {
      const ms = [...paintMs].sort((a, b) => a - b);
      return {
        textures: cache.size, bytes: Math.round(bytes), pending: pending.size, queued: queue.length, painted, failed,
        workers: workers.filter((w) => w.ready && !w.broken).length, fallback: !!fallback,
        paintMsMedian: ms.length ? Math.round(ms[ms.length >> 1]) : 0, paintMsMax: ms.length ? Math.round(ms[ms.length - 1]) : 0,
      };
    },
    TILE_PX,
  };
}
