// The scenes you can fly in. Each one sets the sky through the day, the islands and their props, the rock pillars
// (spires), clouds, distant mountains and the rings; flying, birds, sound and the day-night clock are shared.
//
// scene: {
//   name, looks: compiled day-night keys (see daynight.js),
//   kit: island colours, hills and props (see landscape.js),
//   layout: { bigChance: share of tiles holding a big island, bigRadius: [min, max] world units },
//   spire: { build(seed, variant): unit-height geometry; radiusAt(k): its radius at height fraction k, in units of
//            the instance's x scale (the plane is pushed out of it); scale(rand): instance scale; minScale },
//   clouds: { colors, puffs: [min, max] }, mountains: { far: [top, bottom], near: [top, bottom] },
//   rings: { geometry(), target, next }: ring mesh and material settings for the ring to fly through and the ones after;
//   trail: 'contrails' or 'rainbow'; plane: { faces: [left wing, right wing, keel], emissive } (see plane.js);
//   creatures: 'birds' or 'butterflies' (see birds.js); sound: 'calm' or 'musicbox' (see audio.js).
// }
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compileKeys } from './daynight.js';
import { rng, hash2, pick, jitter, part } from './geometry.js';
import { BIG_R, BIG_H, SMALL_R } from './landscape.js';

const clamp01 = (k) => Math.max(0, Math.min(1, k));

// ---------------------------------------------------------------- islands: golden-hour sea with farms and pines

const ISLANDS = {
  sand: 0xead6a4,
  grass: 0x79b552,
  rock: 0x8d867c,
  trunk: 0x7a5236,
  leaves: 0x3f7f3a,
  leavesLight: 0x568f3e,
};

const islands = {
  name: 'Islands',
  looks: compileKeys([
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
  ]),
  kit: {
    shore: ISLANDS.sand,
    lowland: ISLANDS.grass,
    hillColor: () => ISLANDS.grass,
    hillJitter: 0.14,
    hills: { count: [3, 5], height: [14, 48] },
    walls: [0xfff3d6, 0xfffaf0, 0xffdcb4, 0xe8f1d8],
    roofs: [0xc4573a, 0xa8433a, 0x5d6572],
    barn: { wall: 0xa5483a, roof: 0x4e5662 },
    chimney: 0x9a6b57,
    dots: null,
    crops: [0xe2c85f, 0xb5cf62, 0xa9835a, 0x62a64a],
    smallTree(parts, x, y, z, rand) {
      const h = 0.22 + rand() * 0.16;
      const crown = new THREE.ConeGeometry(0.09 + rand() * 0.05, h, 6);
      crown.translate(x, y + 0.08 + h / 2, z);
      const trunk = new THREE.CylinderGeometry(0.018, 0.024, 0.1, 5);
      trunk.translate(x, y + 0.05, z);
      parts.push(part(crown, ISLANDS.leaves), part(trunk, ISLANDS.trunk));
    },
    // Open pine cones, 6 triangles each.
    bigTree(parts, x, y, z, rand) {
      const h = (9 + rand() * 8) / BIG_H;
      const cone = new THREE.ConeGeometry((3 + rand() * 2.5) / BIG_R, h, 6, 1, true);
      cone.translate(x, y + h / 2 - 0.006, z);
      parts.push(part(cone, rand() < 0.5 ? ISLANDS.leaves : ISLANDS.leavesLight));
    },
  },
  layout: { bigChance: 0.22, bigRadius: [150, 260] },
  spire: {
    // A jittered rock pillar tapering from radius 1 to 0.4, with a grassy cap.
    build(seed) {
      const rand = rng(seed);
      const body = new THREE.CylinderGeometry(0.4, 1, 1, 8, 4);
      body.translate(0, 0.5, 0);
      const cap = new THREE.ConeGeometry(0.5, 0.08, 8);
      cap.translate(0, 1.03, 0);
      return mergeGeometries([part(jitter(body, 0.16, rand), ISLANDS.rock), part(cap, ISLANDS.grass)]);
    },
    radiusAt: (k) => 1 - 0.6 * clamp01(k),
    scale(rand) {
      const r = 8 + rand() * 8;
      return new THREE.Vector3(r, 60 + rand() * 90, r);
    },
    minScale: 8,
  },
  clouds: { colors: [0xffffff], puffs: [5, 8] },
  mountains: { far: [0xc7b6c4, 0xe9c3a6], near: [0x8e9fbe, 0xd8b9a3] },
  rings: {
    geometry: () => new THREE.TorusGeometry(7, 0.75, 8, 28),
    target: { color: 0xffc83d, emissive: 0xff8a00, emissiveIntensity: 0.6 },
    next: { color: 0xfff0c0, emissive: 0xffcf73, emissiveIntensity: 0.3, transparent: true, opacity: 0.5 },
    confetti: false,
  },
  trail: 'contrails',
  plane: { faces: [0xfbf8f0, 0xf1ece0, 0xd9d2c2], emissive: 0x8f887a },
  creatures: 'birds',
  sound: 'calm',
};

// ---------------------------------------------------------------- candy kingdom

const CANDY = {
  cookie: 0xd9a05b,
  hills: [0xffa8cb, 0xd2b8f5, 0xffe9a3, 0xffc6a5, 0xa9ead0],
  bright: [0xff4f86, 0xff8a3d, 0xffcc33, 0x5fcf6f, 0x4fb8ff, 0xb57bff, 0xff6fd0],
  stick: 0xfff6ee,
  white: 0xfffaf6,
  canes: [[0xe8384f, 0xfffaf6], [0xff6fae, 0xfffaf6], [0x3fbf7f, 0xfffaf6]],
  dough: 0xd99a55,
  icing: 0xff8fbf,
};

// Props are modelled in world units and placed through `t`, which turns them, scales them into the island's
// unit space (kx horizontally, ky vertically) and moves them to (x, y, z). Sway distances scale with kx, and every
// part of one prop gets the same sway phase, so the prop leans as one piece.
const placer = (x, y, z, kx, ky, angle) => (g) => {
  g.rotateY(angle);
  g.scale(kx, ky, kx);
  g.translate(x, y, z);
  const sway = g.attributes.sway?.array;
  if (sway) {
    for (let i = 0; i < sway.length; i++) sway[i] *= kx;
    g.setAttribute('swayPhase', new THREE.BufferAttribute(new Float32Array(sway.length).fill((x * 37.1 + z * 53.7) % (Math.PI * 2)), 1));
  }
  return g;
};

// Lets a prop part sway in the wind: 0 at its base, `amount` world units at height `top` (local y) and above.
function swayable(g, top, amount) {
  const p = g.attributes.position;
  const w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) w[i] = amount * Math.max(0, Math.min(1, p.getY(i) / top)) ** 1.5;
  g.setAttribute('sway', new THREE.BufferAttribute(w, 1));
  return g;
}

// A candy cane standing on y = 0: striped shaft, a hook of `arcs` striped pieces, and a short stub hanging down.
// sway: world units its top moves in the wind (0 for the giant spire canes).
function candyCane(parts, t, { height, radius, hook, bands, sides, colors, arcs = 4, sway = 0 }) {
  const shaftTop = height - hook - radius;
  const band = shaftTop / bands;
  const add = (g, color) => parts.push(part(t(sway ? swayable(g, height, sway) : g), color));
  for (let i = 0; i < bands; i++) {
    const g = new THREE.CylinderGeometry(radius, radius, band, sides, 1, true);
    g.translate(0, band * (i + 0.5), 0);
    add(g, colors[i % 2]);
  }
  // Torus arcs start at angle 0 (the hook's free end, x = 2·hook) and the last one ends at π, on top of the shaft.
  for (let i = 0; i < arcs; i++) {
    const g = new THREE.TorusGeometry(hook, radius, sides, 2, Math.PI / arcs);
    g.rotateZ((Math.PI / arcs) * i);
    g.translate(hook, shaftTop, 0);
    add(g, colors[(bands + arcs - 1 - i) % 2]);
  }
  const stub = new THREE.CylinderGeometry(radius, radius, hook * 0.6, sides, 1, true);
  stub.translate(2 * hook, shaftTop - hook * 0.3, 0);
  add(stub, colors[(bands + arcs) % 2]);
}

function stick(parts, t, height, radius, top, sway) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 3, 1, true);
  g.translate(0, height / 2, 0);
  parts.push(part(t(swayable(g, top, sway)), CANDY.stick));
}

// A round lollipop: a faceted ball on a stick (26 triangles).
function ballLollipop(parts, t, rand, size = 1) {
  const h = (6 + rand() * 4) * size, r = (2.2 + rand() * 1.1) * size;
  const top = h + r * 1.8, sway = 0.55 * size;
  stick(parts, t, h + r * 0.5, 0.35 * size, top, sway);
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.translate(0, h + r * 0.8, 0);
  parts.push(part(t(swayable(g, top, sway)), pick(rand, CANDY.bright)));
}

// A flat swirl lollipop: a disc of concentric colour bands on both faces, a rim, on a stick (54 triangles as a tree).
function swirlLollipop(parts, t, rand, size = 1, segments = 6, bands = 2) {
  const h = (7 + rand() * 4) * size, r = (2.8 + rand() * 1.2) * size, th = 0.7 * size;
  const colors = [pick(rand, CANDY.bright), CANDY.white, pick(rand, CANDY.bright)];
  const cy = h + r * 0.85;
  const top = cy + r, sway = 0.55 * size;
  stick(parts, t, cy, 0.35 * size, top, sway);
  for (let i = 0; i < bands; i++) {
    const inner = (r * i) / bands, outer = (r * (i + 1)) / bands;
    for (const side of [1, -1]) {
      const g = i === 0 ? new THREE.CircleGeometry(outer, segments) : new THREE.RingGeometry(inner, outer, segments);
      if (side < 0) g.rotateY(Math.PI);
      g.translate(0, cy, (side * th) / 2);
      parts.push(part(t(swayable(g, top, sway)), colors[i % colors.length]));
    }
  }
  const rim = new THREE.CylinderGeometry(r, r, th, segments, 1, true);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, cy, 0);
  parts.push(part(t(swayable(rim, top, sway)), colors[(bands - 1) % colors.length]));
}

// A candy castle about 50 units across: pink curtain walls with icing trim and a chocolate door, four round
// corner towers and a taller keep, each under an ice-cream-coloured cone roof with a cherry. Sunk 6 units into the
// ground so it sits on uneven land.
function castle(parts, t, rand) {
  const WALL = 0xffb6d5, KEEP = 0xffe2ee, LAVENDER = 0xd9c2f5, ICING = 0xfffaf6, DOOR = 0x6b3a22, CHERRY = 0xe8384f;
  const ROOFS = [0xa9ead0, 0xff8fbf, 0xffe39a, 0xc8a8f0];
  const BASE = -6, S = 22;
  const box = (w, h, d, x, y, z, color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y + h / 2, z);
    parts.push(part(t(g), color));
  };
  const tower = (x, z, r, top, wall) => {
    const body = new THREE.CylinderGeometry(r, r * 1.05, top - BASE, 8);
    body.translate(x, (top + BASE) / 2, z);
    const band = new THREE.CylinderGeometry(r * 1.15, r * 1.15, 1.6, 8);
    band.translate(x, top - 0.8, z);
    const roof = new THREE.ConeGeometry(r * 1.25, r * 2.3, 8);
    roof.translate(x, top + r * 1.15, z);
    const cherry = new THREE.IcosahedronGeometry(r * 0.28, 0);
    cherry.translate(x, top + r * 2.45, z);
    parts.push(part(t(body), wall), part(t(band), ICING), part(t(roof), pick(rand, ROOFS)), part(t(cherry), CHERRY));
  };
  for (const s of [-1, 1]) {
    box(2 * S, 24, 3, 0, BASE, s * S, WALL);
    box(3, 24, 2 * S, s * S, BASE, 0, WALL);
    box(2 * S + 1, 1.4, 4, 0, 18, s * S, ICING);
    box(4, 1.4, 2 * S + 1, s * S, 18, 0, ICING);
  }
  box(8, 14, 3.6, 0, BASE, S, DOOR);
  box(18, 36, 18, 0, BASE, 0, KEEP);
  let i = 0;
  for (const x of [-S, S]) for (const z of [-S, S]) tower(x, z, 6, 30, i++ % 2 ? LAVENDER : WALL);
  tower(0, 0, 7, 50, WALL);
}

// A gumdrop: a squat frustum with a flat top (20 triangles).
function gumdrop(parts, t, rand, size = 1) {
  const r = (1.8 + rand() * 0.9) * size, h = (2.2 + rand() * 1.0) * size;
  const g = new THREE.CylinderGeometry(r * 0.55, r, h, 5);
  g.translate(0, h / 2, 0);
  parts.push(part(t(g), pick(rand, CANDY.bright)));
}

// One candy "tree": mostly round lollipops and gumdrops, some swirl lollipops, now and then a little candy cane.
function candyProp(parts, t, rand, canes) {
  const kind = rand();
  if (kind < 0.42) ballLollipop(parts, t, rand);
  else if (kind < 0.58) swirlLollipop(parts, t, rand);
  else if (kind < (canes ? 0.9 : 1)) gumdrop(parts, t, rand);
  else candyCane(parts, t, { height: 8 + rand() * 4, radius: 0.45, hook: 1.4, bands: 3, sides: 5, arcs: 3, colors: pick(rand, CANDY.canes), sway: 0.3 });
}

// A donut ring: golden dough, pink icing on both faces, sprinkles.
function donutGeometry() {
  const rand = rng(77);
  const R = 7, tube = 2.1, icingTube = 2.15, flat = 0.55, lift = 1.0;
  const parts = [part(new THREE.TorusGeometry(R, tube, 8, 20), CANDY.dough)];
  for (const side of [1, -1]) {
    const icing = new THREE.TorusGeometry(R, icingTube, 8, 20);
    icing.scale(1, 1, flat);
    icing.translate(0, 0, side * lift);
    parts.push(part(icing, CANDY.icing));
    for (let i = 0; i < 20; i++) {
      const a = rand() * Math.PI * 2, rho = (rand() * 2 - 1) * 1.3;
      const g = new THREE.BoxGeometry(0.9, 0.22, 0.22);
      g.rotateZ(rand() * Math.PI);
      const surface = lift + icingTube * flat * Math.sqrt(1 - (rho / icingTube) ** 2);
      g.translate(Math.cos(a) * (R + rho), Math.sin(a) * (R + rho), side * (surface + 0.04));
      parts.push(part(g, rand() < 0.2 ? CANDY.white : pick(rand, CANDY.bright)));
    }
  }
  return mergeGeometries(parts);
}

const candy = {
  name: 'Candy Kingdom',
  looks: compileKeys([
    {
      e: -0.3, zenith: 0x160f38, horizon: 0x3a2560, below: 0x1a1236, sun: 0x000000,
      light: 0xb9a8f0, lightI: 0.45, sky: 0x5a4a9a, ground: 0x24163a, hemiI: 0.6, water: 0x2a2a6a, waterGlow: 0x24185a,
      hazeFar: 0x3f2f66, hazeNear: 0x2e2452, cloud: 0x5a3f7a, cloudI: 0.55, stars: 1, moon: 1,
    },
    {
      e: -0.06, zenith: 0x3b2f7a, horizon: 0xff9fb8, below: 0x5a4a8a, sun: 0xff8fa8,
      light: 0xffa8c0, lightI: 0.75, sky: 0xb49ae0, ground: 0x3a3058, hemiI: 0.75, water: 0x4a6ab0, waterGlow: 0x6a4a90,
      hazeFar: 0xd8a0c8, hazeNear: 0x9a86c0, cloud: 0xd890b8, cloudI: 0.55, stars: 0.35, moon: 0.5,
    },
    {
      e: 0.2, zenith: 0x7aa6f0, horizon: 0xffc8dc, below: 0xd8c0e0, sun: 0xfff0d0,
      light: 0xffe6e0, lightI: 2.1, sky: 0xf0dcff, ground: 0x8a6a8a, hemiI: 1.15, water: 0x6fd8e8, waterGlow: 0x123e4a,
      hazeFar: 0xffffff, hazeNear: 0xffffff, cloud: 0xffc0dc, cloudI: 0.55, stars: 0, moon: 0,
    },
    {
      e: 0.75, zenith: 0x6fb0f5, horizon: 0xffe0ee, below: 0xe0d0ea, sun: 0xfff8ec,
      light: 0xfff4f4, lightI: 2.5, sky: 0xf4e8ff, ground: 0x9a7a9a, hemiI: 1.3, water: 0x66e0ee, waterGlow: 0x103a46,
      hazeFar: 0xf4dcf0, hazeNear: 0xead0f0, cloud: 0xffd0e4, cloudI: 0.5, stars: 0, moon: 0,
    },
  ]),
  kit: {
    shore: CANDY.cookie,
    lowland: 0xc8f8e2,
    hillColor: (i, seed) => CANDY.hills[hash2(seed, i, 7) % CANDY.hills.length],
    hillJitter: 0.07,
    hills: { count: [4, 6], height: [20, 62] },
    walls: [0xb8733f, 0xa9652f, 0xc4844f, 0x9e5b2c],
    roofs: [0xfffbf7, 0xffe2ee, 0xfffbf7],
    barn: { wall: 0x8f4f28, roof: 0xfffbf7 },
    chimney: 0xff8db5,
    dots: CANDY.bright,
    crops: [0xff9cc4, 0xfffaf5, 0xa9ead0, 0xffe39a],
    smallTree(parts, x, y, z, rand) {
      candyProp(parts, placer(x, y - 0.01, z, 1 / SMALL_R, 1 / SMALL_R, rand() * Math.PI * 2), rand, true);
    },
    // Candy props cost ~5x a pine cone, so big islands keep under half of the trees' spots.
    bigTree(parts, x, y, z, rand) {
      if (rand() > 0.45) return;
      candyProp(parts, placer(x, y - 0.004, z, 1 / BIG_R, 1 / BIG_H, rand() * Math.PI * 2), rand, false);
    },
    // The landmark island gets a castle (also far away); then two or three giant swirl lollipops, sometimes a giant cane.
    bigExtras(parts, spot, rand, { landmark, props }) {
      if (landmark) {
        const s = spot(0.2);
        if (s) castle(parts, placer(s.x, s.y, s.z, 1 / BIG_R, 1 / BIG_H, rand() * Math.PI * 2), rand);
      }
      if (!props) return;
      const n = 2 + Math.floor(rand() * 2);
      for (let i = 0; i < n; i++) {
        const s = spot(0.05);
        if (!s) continue;
        const t = placer(s.x, s.y - 0.004, s.z, 1 / BIG_R, 1 / BIG_H, rand() * Math.PI * 2);
        if (i === 0 && rand() < 0.5) {
          candyCane(parts, t, { height: 32 + rand() * 10, radius: 1.6, hook: 4.5, bands: 6, sides: 6, colors: pick(rand, CANDY.canes), sway: 0.8 });
        } else {
          swirlLollipop(parts, t, rand, 3 + rand() * 0.8, 12, 3);
        }
      }
    },
  },
  // More land than sea: twice the big islands of the Islands scene, a little larger.
  layout: { bigChance: 0.45, bigRadius: [170, 290] },
  spire: {
    // A giant candy cane, 1 unit tall: shaft radius 0.065 up to 0.765, hook reaching 0.405 out from the shaft.
    build(seed, variant) {
      const parts = [];
      candyCane(parts, (g) => g, { height: 1, radius: 0.065, hook: 0.17, bands: 8, sides: 8, colors: CANDY.canes[variant % 2] });
      return mergeGeometries(parts);
    },
    radiusAt: (k) => (k < 0.62 ? 0.07 : 0.42),
    scale(rand) {
      const s = 50 + rand() * 50;
      return new THREE.Vector3(s, s, s);
    },
    minScale: 50,
  },
  clouds: { colors: [0xffb8d9, 0xffd1e6, 0xfff0f6], puffs: [5, 8] },
  mountains: { far: [0xf0c0e0, 0xffd6e8], near: [0xc8a8e8, 0xf6c6de] },
  rings: {
    geometry: donutGeometry,
    target: { vertexColors: true, emissive: 0xff7fb0, emissiveIntensity: 0.25 },
    next: { vertexColors: true, emissive: 0xffd6e6, emissiveIntensity: 0.15, transparent: true, opacity: 0.55 },
    confetti: true,
  },
  trail: 'rainbow',
  plane: { faces: [0xffd2e6, 0xffc2dc, 0xf0a2c4], emissive: 0xa0667e },
  creatures: 'butterflies',
  sound: 'musicbox',
};

export const SCENES = { islands, candy };
export const SCENE_ORDER = ['islands', 'candy'];
