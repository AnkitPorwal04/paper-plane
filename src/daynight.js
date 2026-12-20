// Day-night cycle: the sun's path and four looks (night, twilight, golden hour, midday) keyed by
// the sun's height, blended smoothly between them.
import * as THREE from 'three';

// e = height of the sun direction (sunDir.y). The golden-hour key is the original look of the game.
const KEYS = [
  {
    e: -0.3, zenith: 0x0a1230, horizon: 0x1b2747, below: 0x0b1626, sun: 0x000000,
    light: 0x8ea8e0, lightI: 0.45, sky: 0x3b4d80, ground: 0x0e1c26, hemiI: 0.55, water: 0x10304a, waterGlow: 0x0f2244,
    hazeFar: 0x2a3352, hazeNear: 0x1c2642, cloud: 0x2b3656, cloudI: 0.5, stars: 1, moon: 1,
  },
  {
    e: -0.06, zenith: 0x24366b, horizon: 0xd8948a, below: 0x3c4a6a, sun: 0xff8a5c,
    light: 0xff9f7a, lightI: 0.7, sky: 0x8a8cc0, ground: 0x283846, hemiI: 0.7, water: 0x214e66, waterGlow: 0x4a3c66,
    hazeFar: 0x9a86a6, hazeNear: 0x5e6690, cloud: 0x8a7fa0, cloudI: 0.5, stars: 0.35, moon: 0.5,
  },
  {
    e: 0.2, zenith: 0x3a6db5, horizon: 0xf7c89b, below: 0x9fb7c9, sun: 0xffe6b0,
    light: 0xffe0b5, lightI: 2.2, sky: 0xc9dcff, ground: 0x3d6b6a, hemiI: 1.1, water: 0x2f8aa3, waterGlow: 0x000000,
    hazeFar: 0xffffff, hazeNear: 0xffffff, cloud: 0xc4cde0, cloudI: 0.6, stars: 0, moon: 0,
  },
  {
    e: 0.75, zenith: 0x2a74d0, horizon: 0xbfe1f6, below: 0xa8c7da, sun: 0xfff4dc,
    light: 0xfff4e6, lightI: 2.6, sky: 0xdcecff, ground: 0x4c7d5c, hemiI: 1.25, water: 0x2e94b8, waterGlow: 0x000000,
    hazeFar: 0xd0e4f6, hazeNear: 0xc0d6ee, cloud: 0xdfe8f4, cloudI: 0.55, stars: 0, moon: 0,
  },
];
// waterGlow: emissive on the ocean so it keeps the sky's tint after sunset instead of going black.
const COLOR_FIELDS = ['zenith', 'horizon', 'below', 'sun', 'light', 'sky', 'ground', 'water', 'waterGlow', 'hazeFar', 'hazeNear', 'cloud'];
const NUMBER_FIELDS = ['lightI', 'hemiI', 'cloudI', 'stars', 'moon'];
const keys = KEYS.map((k) => {
  const out = { e: k.e };
  for (const f of COLOR_FIELDS) out[f] = new THREE.Color(k[f]);
  for (const f of NUMBER_FIELDS) out[f] = k[f];
  return out;
});

export function createLook() {
  const look = {};
  for (const f of COLOR_FIELDS) look[f] = new THREE.Color();
  for (const f of NUMBER_FIELDS) look[f] = 0;
  return look;
}

// Fills `look` with the blend for sun height e (no allocations).
export function sampleLook(e, look) {
  let i = 0;
  while (i < keys.length - 2 && e > keys[i + 1].e) i++;
  const a = keys[i];
  const b = keys[i + 1];
  let k = Math.max(0, Math.min(1, (e - a.e) / (b.e - a.e)));
  k = k * k * (3 - 2 * k);
  for (const f of COLOR_FIELDS) look[f].lerpColors(a[f], b[f], k);
  for (const f of NUMBER_FIELDS) look[f] = a[f] + (b[f] - a[f]) * k;
  return look;
}

// Sun direction for a phase in [0, 1): rises in the east (+X) at 0, highest (towards -Z) at 0.25,
// sets in the west (-X) at 0.5, lowest at 0.75.
export function sunDirection(phase, out) {
  const t = phase * Math.PI * 2;
  return out.set(Math.cos(t), Math.sin(t) * 0.85, -Math.sin(t) * 0.5).normalize();
}

// Phase in (0.25, 0.5) where the setting sun is at height e. From e = 0.85·s / sqrt(1 − 0.0275·s²), s = sin(2π·phase).
export function settingPhase(e) {
  const s = Math.sqrt((e * e) / (0.7225 + 0.0275 * e * e));
  return 0.5 - Math.asin(s) / (Math.PI * 2);
}
