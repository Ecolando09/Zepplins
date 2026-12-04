// Seeded random numbers. Everything random in Zepplins (the world generator,
// the weather, other ships) comes from here, so the same seed gives the same result.

/** A 32-bit hash of any mix of numbers and strings. */
export function hash(...parts) {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** A random number generator: rng() gives 0 <= x < 1. Seed with numbers or strings. */
export function makeRng(...seed) {
  let a = hash(...seed);
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + (hi - lo) * rng();
  rng.int = (lo, hi) => lo + Math.floor((hi - lo + 1) * rng()); // lo..hi inclusive
  rng.pick = (list) => list[Math.floor(rng() * list.length)];
  rng.chance = (p) => rng() < p;
  /** Normal-ish (sum of three uniforms), mean 0, about unit spread. */
  rng.gauss = () => (rng() + rng() + rng() - 1.5) * 2;
  return rng;
}

/** A repeatable 0..1 value for a position or id, without carrying generator state. */
export function rand01(...parts) {
  return hash(...parts) / 4294967296;
}
