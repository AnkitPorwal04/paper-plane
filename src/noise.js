// Deterministic 2D value noise and fractal sums, free of three.js so terrain heights can be unit-tested.
// Same input, same output on every device: the terrain mesh, the props and terrain avoidance all read it.

function hash(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295; // [0, 1]
}

const fade = (t) => t * t * (3 - 2 * t);

// Smooth value noise in [-1, 1].
export function noise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1;
}

// Fractal sum of `octaves` layers, each twice the frequency and half the amplitude; about [-1, 1].
export function fbm(x, z, octaves, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, z, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.03;
    z *= 2.03;
  }
  return sum / norm;
}

// Ridged fractal: sharp crests where the noise crosses zero, in [0, 1].
export function ridged(x, z, octaves, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0, weight = 1;
  for (let i = 0; i < octaves; i++) {
    const r = 1 - Math.abs(noise2(x, z, seed + i * 47));
    const v = r * r * weight;
    weight = Math.min(1, v * 2);
    sum += v * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.1;
    z *= 2.1;
  }
  return sum / norm;
}

export const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
