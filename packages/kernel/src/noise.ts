/**
 * Integer noise. The world is generated from a seed, a tile coordinate and a
 * kind, so two runs draw the same field and a tile does not depend on its
 * neighbours (the Prestes `spotRandom` idea, made per tile).
 */

/** A 32-bit integer hash of two integers and a seed. */
export function mix2(x: number, y: number, seed: number): number {
  let h = (seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

/** The seed of one tile's stream: stable for a tile, different from its neighbours'. */
export function tileSeed(seed: number, tx: number, ty: number, salt = 0): number {
  return mix2(tx, ty, (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Value noise in 0..1 on a unit lattice. */
export function valueNoise(x: number, y: number, seed = 1): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const a = (mix2(x0, y0, seed) >>> 8) / 0x01000000;
  const b = (mix2(x0 + 1, y0, seed) >>> 8) / 0x01000000;
  const c = (mix2(x0, y0 + 1, seed) >>> 8) / 0x01000000;
  const d = (mix2(x0 + 1, y0 + 1, seed) >>> 8) / 0x01000000;
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

/** Fractal value noise in -1..1. */
export function fbm(x: number, y: number, seed = 1, octaves = 4): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += (valueNoise(x * frequency, y * frequency, seed + octave * 1013) * 2 - 1) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / Math.max(norm, 1e-6);
}
