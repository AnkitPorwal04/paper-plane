// Day-night cycle: the sun's path and a scene's looks (night, twilight, golden hour, midday) keyed by
// the sun's height, blended smoothly between them.
import * as THREE from 'three';

// Each key: e = height of the sun direction (sunDir.y) where the look applies, in ascending order;
// waterGlow = emissive on the ocean so it keeps the sky's tint after sunset instead of going black.
const COLOR_FIELDS = ['zenith', 'horizon', 'below', 'sun', 'light', 'sky', 'ground', 'water', 'waterGlow', 'hazeFar', 'hazeNear', 'cloud'];
const NUMBER_FIELDS = ['lightI', 'hemiI', 'cloudI', 'stars', 'moon'];
export function compileKeys(raw) {
  return raw.map((k) => {
    const out = { e: k.e };
    for (const f of COLOR_FIELDS) out[f] = new THREE.Color(k[f]);
    for (const f of NUMBER_FIELDS) out[f] = k[f];
    return out;
  });
}

export function createLook() {
  const look = {};
  for (const f of COLOR_FIELDS) look[f] = new THREE.Color();
  for (const f of NUMBER_FIELDS) look[f] = 0;
  return look;
}

// Fills `look` with the blend of compiled `keys` for sun height e (no allocations).
export function sampleLook(e, look, keys) {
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
