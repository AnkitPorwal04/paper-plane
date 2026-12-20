// Low-poly golden-hour world: gradient sky with a sun, wave-animated ocean, distant mountain bands,
// and endless islands, rock spires and clouds laid out on tiles that follow the player.
// Budget from the G3 probe: ~1,000 draw calls and ~80k triangles hold 60 fps; this stays well under.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLook, sampleLook, sunDirection, settingPhase } from './daynight.js';
import { ShootingStars } from './meteors.js';
import { heightField, sampleField } from './terrain.js';

export const PALETTE = {
  zenith: 0x3a6db5,
  horizon: 0xf7c89b,
  below: 0x9fb7c9,
  sun: 0xffe6b0,
  water: 0x2f8aa3,
  sand: 0xead6a4,
  grass: 0x79b552,
  rock: 0x8d867c,
  trunk: 0x7a5236,
  leaves: 0x3f7f3a,
  leavesLight: 0x568f3e,
  cloud: 0xffffff,
  wallCream: 0xfff3d6,
  wallWhite: 0xfffaf0,
  wallPeach: 0xffdcb4,
  wallSage: 0xe8f1d8,
  roofClay: 0xc4573a,
  roofRed: 0xa8433a,
  roofSlate: 0x5d6572,
  brick: 0x9a6b57,
  barnWall: 0xa5483a,
  barnRoof: 0x4e5662,
  fieldWheat: 0xe2c85f,
  fieldHay: 0xb5cf62,
  fieldPlough: 0xa9835a,
  fieldGreen: 0x62a64a,
};
// Live sun direction, moved by the day-night cycle in World.update.
export const SUN_DIR = new THREE.Vector3(-0.45, 0.2, -0.87).normalize();

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const hash2 = (x, z, salt) => (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;

// Moves every vertex by a random offset, the same one for vertices that share a position, so faces stay closed.
function jitter(geo, amount, rand) {
  const p = geo.attributes.position;
  const offsets = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) { o = [(rand() - 0.5) * amount, (rand() - 0.5) * amount, (rand() - 0.5) * amount]; offsets.set(key, o); }
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  return geo;
}

// Prepares a part for merging: non-indexed, one flat colour, only position/normal/color.
function part(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// Height of the (jittered) hill's top surface at (x, z), read from its own triangles; -Infinity off the hill.
function surfaceHeight(geo) {
  const p = geo.attributes.position.array;
  return (x, z) => {
    let best = -Infinity;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      best = Math.max(best, u * p[i + 1] + v * p[i + 4] + w * p[i + 7]);
    }
    return best;
  };
}

// A closed-ish flat-shaded solid from triangles/quads (arrays of [x, y, z]); every face is wound away from `centre`.
function solid(faces, centre, matrix, color) {
  const out = [];
  const push = (a, b, c) => {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const dx = (a[0] + b[0] + c[0]) / 3 - centre[0];
    const dy = (a[1] + b[1] + c[1]) / 3 - centre[1];
    const dz = (a[2] + b[2] + c[2]) / 3 - centre[2];
    if (nx * dx + ny * dy + nz * dz < 0) [b, c] = [c, b];
    out.push(...a, ...b, ...c);
  };
  for (const f of faces) {
    push(f[0], f[1], f[2]);
    if (f.length === 4) push(f[0], f[2], f[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
  g.applyMatrix4(matrix);
  return part(g, color);
}

// Box walls (8 triangles, open top and bottom) under a gabled roof with eaves (8), plus an optional chimney (10).
// The walls run from y0 (sunk into the hill) to y1; the ridge runs along local x.
// `unit` sizes the eaves and chimney: BUILDING_SCALE suits small islands; big islands pass a smaller one.
const BUILDING_SCALE = 1.7;
function house(parts, { x, z, angle, w, d, y0, y1, rh, wall, roof, chimney, unit = BUILDING_SCALE }) {
  const m = new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z);
  const hx = w / 2, hz = d / 2, ov = 0.008 * unit;
  const ex = hx + ov, ez = hz + ov, yr = y1 + rh;
  parts.push(solid([
    [[-hx, y0, -hz], [hx, y0, -hz], [hx, y1, -hz], [-hx, y1, -hz]],
    [[-hx, y0, hz], [hx, y0, hz], [hx, y1, hz], [-hx, y1, hz]],
    [[-hx, y0, -hz], [-hx, y0, hz], [-hx, y1, hz], [-hx, y1, -hz]],
    [[hx, y0, -hz], [hx, y0, hz], [hx, y1, hz], [hx, y1, -hz]],
  ], [0, (y0 + y1) / 2, 0], m, wall));
  parts.push(solid([
    [[-ex, y1, -ez], [ex, y1, -ez], [ex, yr, 0], [-ex, yr, 0]],
    [[-ex, y1, ez], [ex, y1, ez], [ex, yr, 0], [-ex, yr, 0]],
    [[-ex, y1, -ez], [-ex, y1, ez], [-ex, yr, 0]],
    [[ex, y1, -ez], [ex, y1, ez], [ex, yr, 0]],
    [[-ex, y1, -ez], [ex, y1, -ez], [ex, y1, ez], [-ex, y1, ez]],
  ], [0, y1 + rh / 3, 0], m, roof));
  if (chimney) {
    const cx = w * 0.25 * chimney, cz = d * 0.22, s = 0.0105 * unit, b = y1 + rh * 0.25, t = yr + 0.012 * unit;
    parts.push(solid([
      [[cx - s, b, cz - s], [cx + s, b, cz - s], [cx + s, t, cz - s], [cx - s, t, cz - s]],
      [[cx - s, b, cz + s], [cx + s, b, cz + s], [cx + s, t, cz + s], [cx - s, t, cz + s]],
      [[cx - s, b, cz - s], [cx - s, b, cz + s], [cx - s, t, cz + s], [cx - s, t, cz - s]],
      [[cx + s, b, cz - s], [cx + s, b, cz + s], [cx + s, t, cz + s], [cx + s, t, cz - s]],
      [[cx - s, t, cz - s], [cx + s, t, cz - s], [cx + s, t, cz + s], [cx - s, t, cz + s]],
    ], [cx, (b + t) / 2, cz], m, PALETTE.brick));
  }
}

// A rectangle of farmland draped over the hill: parallel strips of alternating crops, 12 triangles.
function field(parts, ground, { x, z, angle, a, b, colors }) {
  const strips = 3, rows = 2;
  const m = new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z);
  const at = (u, v) => new THREE.Vector3(-a + (2 * a * u) / strips, 0, -b + (2 * b * v) / rows).applyMatrix4(m);
  // Lift each corner to the highest ground nearby, so the flat quads stay above the faceted hill.
  const grid = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= strips; i++) {
      const p = at(i, j);
      let y = ground(p.x, p.z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) y = Math.max(y, ground(p.x + dx * 0.03, p.z + dz * 0.03));
      p.y = y + 0.012;
      grid.push(p);
    }
  }
  for (let i = 0; i < strips; i++) {
    const out = [];
    for (let j = 0; j < rows; j++) {
      const p00 = grid[j * (strips + 1) + i], p10 = grid[j * (strips + 1) + i + 1];
      const p01 = grid[(j + 1) * (strips + 1) + i], p11 = grid[(j + 1) * (strips + 1) + i + 1];
      out.push(p00, p01, p10, p10, p01, p11);
    }
    const g = new THREE.BufferGeometry().setFromPoints(out);
    parts.push(part(g, colors[i % colors.length]));
  }
}

// Lays out a farm or village on the hill with its own random stream (so the island itself is unchanged by it).
// Returns the occupied circles ({ x, z, r }) the trees must keep clear of.
function settle(parts, ground, seed, { houses, barn, fields }) {
  const rand = rng(seed + 1000);
  const taken = [];
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const WALLS = [PALETTE.wallCream, PALETTE.wallWhite, PALETTE.wallPeach, PALETTE.wallSage];
  const ROOFS = [PALETTE.roofClay, PALETTE.roofRed, PALETTE.roofSlate];
  const rotated = (x, z, angle, hx, hz) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [0, 0]].map(([lx, lz]) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [x + c * lx + s * lz, z - s * lx + c * lz];
  });
  // Finds a spot for a footprint of half-sizes (hx, hz): clear of earlier buildings, on the grass, not too steep.
  const spot = (hx, hz, maxSlope) => {
    const radius = Math.hypot(hx, hz) + 0.015;
    for (let attempt = 0; attempt < 80; attempt++) {
      const a = rand() * Math.PI * 2, rr = 0.06 + rand() * 0.42;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr, angle = rand() * Math.PI * 2;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + radius + 0.02)) continue;
      const ys = rotated(x, z, angle, hx, hz).map(([px, pz]) => (Math.hypot(px, pz) < 0.6 ? ground(px, pz) : -Infinity));
      if (ys.some((y) => !Number.isFinite(y)) || Math.max(...ys) - Math.min(...ys) > maxSlope) continue;
      taken.push({ x, z, r: radius });
      return { x, z, angle, y0: Math.min(...ys) - 0.015, top: Math.max(...ys) };
    }
    return null;
  };
  const build = (w, d, wh, rh, wall, roof, chimney) => {
    const k = BUILDING_SCALE;
    w *= k; d *= k; wh *= k; rh *= k;
    const s = spot(w / 2, d / 2, 0.09);
    if (s) house(parts, { x: s.x, z: s.z, angle: s.angle, w, d, y0: s.y0, y1: s.top + wh, rh, wall, roof, chimney });
  };
  if (barn) build(0.13, 0.08, 0.05, 0.045, PALETTE.barnWall, PALETTE.barnRoof, 0);
  const count = houses[0] + Math.floor(rand() * (houses[1] - houses[0] + 1));
  for (let i = 0; i < count; i++) {
    build(0.07 + rand() * 0.03, 0.05 + rand() * 0.02, 0.035 + rand() * 0.01, 0.03 + rand() * 0.01,
      pick(WALLS), pick(ROOFS), rand() < 0.65 ? (rand() < 0.5 ? 1 : -1) : 0);
  }
  const crops = [PALETTE.fieldWheat, PALETTE.fieldHay, PALETTE.fieldPlough, PALETTE.fieldGreen];
  for (let i = 0; i < fields; i++) {
    const a = 0.09 + rand() * 0.03, b = 0.07 + rand() * 0.03;
    const s = spot(a, b, 1);
    if (!s) continue;
    const k = Math.floor(rand() * 4);
    field(parts, ground, { x: s.x, z: s.z, angle: s.angle, a, b, colors: [crops[k], crops[(k + 1) % 4], crops[(k + 2) % 4]] });
  }
  return taken;
}

// `settlement` ({ houses: [min, max], barn, fields }) makes an inhabited island; omitted, a wild one with only trees.
function islandGeometry(seed, settlement = null) {
  const rand = rng(seed);
  const parts = [part(jitter(new THREE.CylinderGeometry(1.12, 1.3, 0.3, 11), 0.1, rand), PALETTE.sand)];
  const hillY = 0.35 + rand() * 0.35;
  const hill = new THREE.IcosahedronGeometry(1, 1);
  hill.scale(0.95, hillY, 0.95);
  const hillPart = part(jitter(hill, 0.14, rand), PALETTE.grass);
  parts.push(hillPart);
  const taken = settlement ? settle(parts, surfaceHeight(hillPart), seed, settlement) : [];
  const trees = 4 + Math.floor(rand() * 6);
  for (let i = 0; i < trees; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.65;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.1)) continue;
    const y = hillY * Math.sqrt(Math.max(0, 1 - (r / 0.95) ** 2)) - 0.04;
    const h = 0.22 + rand() * 0.16;
    const crown = new THREE.ConeGeometry(0.09 + rand() * 0.05, h, 6);
    crown.translate(x, y + 0.08 + h / 2, z);
    const trunk = new THREE.CylinderGeometry(0.018, 0.024, 0.1, 5);
    trunk.translate(x, y + 0.05, z);
    parts.push(part(crown, PALETTE.leaves), part(trunk, PALETTE.trunk));
  }
  return mergeGeometries(parts);
}

// Big islands are instanced at about BIG_R horizontally and BIG_H vertically (see `place`). Their trees and
// houses are sized in world units divided by those, so they match the ones on small islands.
const BIG_R = 200;
const BIG_H = 85;

// An irregular coastline: radius multiplier by angle.
function coastline(rand) {
  const p = [rand() * 6, rand() * 6, rand() * 6];
  return (a) => 1 + 0.16 * Math.sin(3 * a + p[0]) + 0.08 * Math.sin(5 * a + p[1]) + 0.05 * Math.sin(9 * a + p[2]);
}

function coastDisc(radius, shape, yBottom, yTop, rand) {
  const g = new THREE.CylinderGeometry(radius, radius * 1.06, yTop - yBottom, 28);
  g.translate(0, (yTop + yBottom) / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = shape(Math.atan2(p.getZ(i), p.getX(i)));
    p.setX(i, p.getX(i) * f);
    p.setZ(i, p.getZ(i) * f);
  }
  return jitter(g, 0.015, rand);
}

// A big island: sandy rim, green lowland, 3-5 rolling hills, pine forests in clusters, 1-2 villages and fields.
function largeIslandGeometry(seed) {
  const rand = rng(seed);
  const shape = coastline(rand);
  const LOWLAND = 0.085;
  const parts = [
    part(coastDisc(1, shape, -0.1, 0.05, rand), PALETTE.sand),
    part(coastDisc(0.88, shape, 0, LOWLAND, rand), PALETTE.grass),
  ];
  const hills = [];
  const hillCount = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < hillCount; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * 0.45 * shape(a);
    const r = 0.2 + rand() * 0.22;
    const top = (14 + rand() * 34) / BIG_H;
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, top / r, 1);
    g.translate(Math.cos(a) * d, LOWLAND * 0.5, Math.sin(a) * d);
    hills.push(part(jitter(g, 0.03, rand), PALETTE.grass));
  }
  const hillGeo = mergeGeometries(hills);
  parts.push(hillGeo);
  const onHill = surfaceHeight(hillGeo);
  const onLand = (x, z) => Math.hypot(x, z) < 0.84 * shape(Math.atan2(z, x));
  const ground = (x, z) => Math.max(onHill(x, z), onLand(x, z) ? LOWLAND : -Infinity);
  const taken = [];
  const free = (x, z, r) => !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r);

  // Villages on the flat lowland, each with fields around it.
  const WALLS = [PALETTE.wallCream, PALETTE.wallWhite, PALETTE.wallPeach, PALETTE.wallSage];
  const ROOFS = [PALETTE.roofClay, PALETTE.roofRed, PALETTE.roofSlate];
  const crops = [PALETTE.fieldWheat, PALETTE.fieldHay, PALETTE.fieldPlough, PALETTE.fieldGreen];
  const villages = 1 + Math.floor(rand() * 2);
  for (let v = 0; v < villages; v++) {
    let centre = null;
    for (let attempt = 0; attempt < 60 && !centre; attempt++) {
      const a = rand() * Math.PI * 2, d = rand() * 0.6;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (onLand(x, z) && onHill(x, z) < LOWLAND && free(x, z, 0.12)) centre = { x, z };
    }
    if (!centre) continue;
    const houses = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < houses; i++) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const a = rand() * Math.PI * 2, d = 0.015 + rand() * 0.06;
        const x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
        const w = (5 + rand() * 3) / BIG_R, dd = (4 + rand() * 2) / BIG_R, r = Math.hypot(w, dd) / 2;
        if (!onLand(x, z) || onHill(x, z) > LOWLAND || !free(x, z, r + 0.006)) continue;
        taken.push({ x, z, r });
        house(parts, {
          x, z, angle: rand() * Math.PI * 2, w, d: dd, y0: LOWLAND - 0.004, y1: LOWLAND + (3.5 + rand()) / BIG_H,
          rh: (3 + rand()) / BIG_H, wall: WALLS[Math.floor(rand() * 4)], roof: ROOFS[Math.floor(rand() * 3)],
          chimney: rand() < 0.6 ? 1 : 0, unit: 0.375,
        });
        break;
      }
    }
    const fields = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < fields; i++) {
      const a = rand() * Math.PI * 2, d = 0.1 + rand() * 0.06;
      const x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
      const fa = (8 + rand() * 6) / BIG_R, fb = (6 + rand() * 4) / BIG_R;
      if (!onLand(x, z) || onHill(x, z) > LOWLAND || !free(x, z, Math.hypot(fa, fb))) continue;
      taken.push({ x, z, r: Math.hypot(fa, fb) });
      const k = Math.floor(rand() * 4);
      field(parts, ground, { x, z, angle: rand() * Math.PI * 2, a: fa, b: fb, colors: [crops[k], crops[(k + 1) % 4], crops[(k + 2) % 4]] });
    }
  }

  // Pines: a few forest clusters plus scattered trees, open cones (6 triangles each).
  const tree = (x, z) => {
    const y = ground(x, z);
    if (!Number.isFinite(y) || !free(x, z, 0.012)) return;
    const h = (9 + rand() * 8) / BIG_H;
    const cone = new THREE.ConeGeometry((3 + rand() * 2.5) / BIG_R, h, 6, 1, true);
    cone.translate(x, y + h / 2 - 0.006, z);
    parts.push(part(cone, rand() < 0.5 ? PALETTE.leaves : PALETTE.leavesLight));
  };
  const forests = 2 + Math.floor(rand() * 3);
  for (let f = 0; f < forests; f++) {
    const a = rand() * Math.PI * 2, d = rand() * 0.6;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const n = 10 + Math.floor(rand() * 12);
    for (let i = 0; i < n; i++) {
      const ta = rand() * Math.PI * 2, td = Math.sqrt(rand()) * 0.13;
      tree(cx + Math.cos(ta) * td, cz + Math.sin(ta) * td);
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.8;
    tree(Math.cos(a) * d, Math.sin(a) * d);
  }
  return mergeGeometries(parts);
}

function spireGeometry(seed) {
  const rand = rng(seed);
  const body = new THREE.CylinderGeometry(0.4, 1, 1, 8, 4);
  body.translate(0, 0.5, 0);
  const cap = new THREE.ConeGeometry(0.5, 0.08, 8);
  cap.translate(0, 1.03, 0);
  return mergeGeometries([part(jitter(body, 0.16, rand), PALETTE.rock), part(cap, PALETTE.grass)]);
}

function cloudGeometry(seed) {
  const rand = rng(seed);
  const parts = [];
  const puffs = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < puffs; i++) {
    const r = 0.45 + rand() * 0.55;
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate((rand() - 0.5) * 3, (rand() - 0.3) * 0.5, (rand() - 0.5) * 1.6);
    parts.push(part(jitter(g, 0.08, rand), PALETTE.cloud));
  }
  return mergeGeometries(parts);
}

function skyDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(PALETTE.zenith) },
      horizon: { value: new THREE.Color(PALETTE.horizon) },
      below: { value: new THREE.Color(PALETTE.below) },
      sunColor: { value: new THREE.Color(PALETTE.sun) },
      sunDir: { value: SUN_DIR },
      moonDir: { value: new THREE.Vector3() },
      moonLevel: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, horizon, below, sunColor, sunDir, moonDir;
      uniform float moonLevel;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = d.y > 0.0 ? mix(horizon, zenith, pow(d.y, 0.5)) : mix(horizon, below, pow(-d.y, 0.35));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.18);
        // Uniform branch: the TV's GPU is fill-bound, so skip the moon on every pixel while it's down.
        if (moonLevel > 0.001) {
          float m = max(dot(d, moonDir), 0.0);
          col += vec3(0.85, 0.9, 1.0) * moonLevel * (smoothstep(0.9993, 0.9996, m) * 0.9 + pow(m, 60.0) * 0.12);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2300, 32, 16), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

// A band of jagged peaks around the horizon, lit like haze. Two bands give a little parallax.
function mountainBand(radius, minH, maxH, top, bottom, seed) {
  const rand = rng(seed);
  const segments = 140;
  const phases = [rand() * 6, rand() * 6, rand() * 6];
  const positions = [];
  const colors = [];
  const cTop = new THREE.Color(top);
  const cBottom = new THREE.Color(bottom);
  const height = (i) => {
    const a = (i / segments) * Math.PI * 2;
    const n = 0.5 + 0.25 * Math.sin(a * 3 + phases[0]) + 0.15 * Math.sin(a * 7 + phases[1]) + 0.1 * Math.sin(a * 17 + phases[2]);
    return minH + (maxH - minH) * Math.max(0, Math.min(1, n + (rand() - 0.5) * 0.25));
  };
  const hs = Array.from({ length: segments + 1 }, (_, i) => height(i % segments));
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const p = (a, y) => [Math.cos(a) * radius, y, Math.sin(a) * radius];
    const quad = [p(a0, -60), p(a1, -60), p(a1, hs[i + 1]), p(a0, -60), p(a1, hs[i + 1]), p(a0, hs[i])];
    for (const v of quad) {
      positions.push(...v);
      const c = cBottom.clone().lerp(cTop, Math.max(0, v[1]) / maxH);
      colors.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

// A dome of faint stars above the horizon; fades in at night.
function starField() {
  const rand = rng(99);
  const positions = [];
  while (positions.length < 700 * 3) {
    const v = new THREE.Vector3(rand() * 2 - 1, rand(), rand() * 2 - 1);
    if (v.lengthSq() > 1 || v.y < 0.06) continue;
    v.normalize().multiplyScalar(2100);
    positions.push(v.x, v.y, v.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
  }));
  points.frustumCulled = false;
  points.visible = false;
  return points;
}

function ocean(time) {
  const geo = new THREE.PlaneGeometry(3600, 3600, 64, 64);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({ color: PALETTE.water, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 wp = modelMatrix * vec4(transformed, 1.0);
      transformed.y += sin(wp.x * 0.045 + uTime * 1.1) * 1.2 + cos(wp.z * 0.037 + uTime * 0.8) * 1.0
        + sin((wp.x + wp.z) * 0.09 + uTime * 1.7) * 0.45;`,
    );
  };
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

// Instanced props on a tile grid around the player; tiles are seeded by coordinates, so the world is stable.
class TiledProps {
  constructor(scene, { tileSize, radius, salt, variants, material, place }) {
    Object.assign(this, { tileSize, radius, salt, place });
    const capacity = (radius * 2 + 1) ** 2 * 3;
    this.meshes = variants.map((geo) => {
      const m = new THREE.InstancedMesh(geo, material, capacity);
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    this.centre = null;
    this.items = []; // what is currently placed: { variant, position, angle, scale }, for ground queries
  }

  update(x, z) {
    const cx = Math.floor(x / this.tileSize);
    const cz = Math.floor(z / this.tileSize);
    if (this.centre && this.centre[0] === cx && this.centre[1] === cz) return;
    this.centre = [cx, cz];
    for (const m of this.meshes) m.count = 0;
    this.items = [];
    const matrix = new THREE.Matrix4();
    for (let tz = cz - this.radius; tz <= cz + this.radius; tz++) {
      for (let tx = cx - this.radius; tx <= cx + this.radius; tx++) {
        const rand = rng(hash2(tx, tz, this.salt));
        for (const item of this.place(rand, tx * this.tileSize, tz * this.tileSize, this.tileSize)) {
          const m = this.meshes[item.variant];
          matrix.compose(item.position, item.rotation, item.scale);
          m.setMatrixAt(m.count++, matrix);
          this.items.push({ variant: item.variant, position: item.position, scale: item.scale, angle: 2 * Math.atan2(item.rotation.y, item.rotation.w) });
        }
      }
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
}

const yRotation = (rand) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
const SPIRES = new Set([5, 6]); // land variants that are rock pillars, avoided sideways rather than climbed over

export class World {
  // dayLength: seconds for a full day; phase: time of day in [0, 1) (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight).
  constructor(scene, { dayLength = 600, phase = settingPhase(0.2) } = {}) {
    this.scene = scene;
    this.time = { value: 0 };
    this.dayLength = dayLength;
    this.phase = phase;
    this.look = createLook();
    this.moonDir = new THREE.Vector3();
    this.daylight = 1;
    scene.background = new THREE.Color(PALETTE.horizon);
    scene.fog = new THREE.Fog(PALETTE.horizon, 350, 1500);

    this.hemi = new THREE.HemisphereLight(0xc9dcff, 0x3d6b6a, 1.1);
    this.sun = new THREE.DirectionalLight(0xffe0b5, 2.2);
    scene.add(this.hemi, this.sun, this.sun.target);

    this.sky = skyDome();
    this.stars = starField();
    this.far = mountainBand(2000, 90, 300, 0xc7b6c4, 0xe9c3a6, 7);
    this.near = mountainBand(1700, 50, 190, 0x8e9fbe, 0xd8b9a3, 11);
    this.ocean = ocean(this.time);
    this.meteors = new ShootingStars(scene);
    scene.add(this.sky, this.stars, this.far, this.near, this.ocean);

    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const landVariants = [
      islandGeometry(11), islandGeometry(23), islandGeometry(37), // 0-2: wild, trees only
      islandGeometry(52, { houses: [1, 2], barn: true, fields: 2 }), // 3: farm
      islandGeometry(67, { houses: [3, 4], barn: false, fields: 1 }), // 4: village
      spireGeometry(5), spireGeometry(9), // 5-6
      largeIslandGeometry(101), largeIslandGeometry(202), largeIslandGeometry(303), // 7-9: big islands
    ];
    this.fields = landVariants.map((geo, i) => (SPIRES.has(i) ? null : heightField(geo)));
    this.land = new TiledProps(scene, {
      tileSize: 420, radius: 3, salt: 1, material: solid,
      variants: landVariants,
      place(rand, x0, z0, size) {
        const items = [];
        // About one tile in five holds a big island (300-520 units across) and nothing else.
        if (rand() < 0.22) {
          const r = 150 + rand() * 110;
          items.push({
            variant: 7 + Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + size * (0.3 + rand() * 0.4), -1, z0 + size * (0.3 + rand() * 0.4)),
            rotation: yRotation(rand),
            scale: new THREE.Vector3(r, r * (0.36 + rand() * 0.14), r * (0.85 + rand() * 0.15)),
          });
          return items;
        }
        const n = rand() < 0.25 ? 0 : rand() < 0.7 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const spire = rand() < 0.3;
          const r = spire ? 8 + rand() * 8 : 28 + rand() * 45;
          const h = spire ? 60 + rand() * 90 : r * (0.7 + rand() * 0.5);
          items.push({
            variant: spire ? 5 + Math.floor(rand() * 2) : rand() < 0.5 ? 3 + Math.floor(rand() * 2) : Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + rand() * size, spire ? -2 : -1, z0 + rand() * size),
            rotation: yRotation(rand),
            scale: new THREE.Vector3(r, h, r),
          });
        }
        return items;
      },
    });
    const cloudMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true, flatShading: true, emissive: 0xc4cde0, emissiveIntensity: 0.6,
    });
    this.cloudMaterial = cloudMaterial;
    this.clouds = new TiledProps(scene, {
      tileSize: 380, radius: 3, salt: 2, material: cloudMaterial,
      variants: [cloudGeometry(3), cloudGeometry(17), cloudGeometry(29)],
      place(rand, x0, z0, size) {
        const items = [];
        const n = 1 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const s = 10 + rand() * 18;
          items.push({
            variant: Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + rand() * size, 90 + rand() * 140, z0 + rand() * size),
            rotation: yRotation(rand),
            scale: new THREE.Vector3(s, s * (0.55 + rand() * 0.3), s),
          });
        }
        return items;
      },
    });
  }

  // Height of the land (world y) at (x, z) from the islands placed around the player; -Infinity over open water.
  groundHeight(x, z) {
    let best = -Infinity;
    for (const it of this.land.items) {
      const field = this.fields[it.variant];
      if (!field) continue;
      const dx = x - it.position.x;
      const dz = z - it.position.z;
      const reach = Math.max(it.scale.x, it.scale.z) * field.extent;
      if (dx * dx + dz * dz > reach * reach) continue;
      // Undo the instance's Y rotation and scale to get unit-space coordinates.
      const c = Math.cos(it.angle);
      const s = Math.sin(it.angle);
      const h = sampleField(field, (c * dx - s * dz) / it.scale.x, (s * dx + c * dz) / it.scale.z);
      if (h > -Infinity) best = Math.max(best, h * it.scale.y + it.position.y);
    }
    return best;
  }

  // Moves point p ({ x, y, z }) sideways out of any rock spire it is inside of; spires taper from radius 1 to 0.4.
  pushOutOfSpires(p, margin = 5) {
    for (const it of this.land.items) {
      if (!SPIRES.has(it.variant)) continue;
      const k = (p.y - it.position.y) / it.scale.y;
      if (k > 1.1) continue;
      const radius = it.scale.x * (1 - 0.6 * Math.max(0, Math.min(1, k))) + margin;
      const dx = p.x - it.position.x;
      const dz = p.z - it.position.z;
      const d = Math.hypot(dx, dz);
      if (d >= radius || d < 1e-6) continue;
      p.x = it.position.x + (dx / d) * radius;
      p.z = it.position.z + (dz / d) * radius;
    }
  }

  // Moves the sun and blends sky, fog, lights, water, haze, clouds, moon and stars for the time of day.
  applyTimeOfDay() {
    sunDirection(this.phase, SUN_DIR);
    this.moonDir.copy(SUN_DIR).negate();
    const look = sampleLook(SUN_DIR.y, this.look);
    const u = this.sky.material.uniforms;
    u.zenith.value.copy(look.zenith);
    u.horizon.value.copy(look.horizon);
    u.below.value.copy(look.below);
    u.sunColor.value.copy(look.sun);
    u.moonDir.value.copy(this.moonDir);
    u.moonLevel.value = look.moon;
    this.scene.fog.color.copy(look.horizon);
    this.scene.background.copy(look.horizon);
    this.hemi.color.copy(look.sky);
    this.hemi.groundColor.copy(look.ground);
    this.hemi.intensity = look.hemiI;
    this.sun.color.copy(look.light);
    // The light swaps from sun to moon at e = -0.03; fade it through zero there so shading doesn't jump.
    this.sun.intensity = look.lightI * Math.min(1, Math.abs(SUN_DIR.y + 0.03) / 0.06);
    this.ocean.material.color.copy(look.water);
    this.ocean.material.emissive.copy(look.waterGlow);
    this.far.material.color.copy(look.hazeFar);
    this.near.material.color.copy(look.hazeNear);
    this.cloudMaterial.emissive.copy(look.cloud);
    this.cloudMaterial.emissiveIntensity = look.cloudI;
    this.stars.material.opacity = look.stars;
    this.stars.visible = look.stars > 0.01;
    this.daylight = Math.max(0, Math.min(1, (SUN_DIR.y + 0.1) / 0.35));
  }

  update(dt, camera, focus) {
    this.time.value += dt;
    this.phase = (this.phase + dt / this.dayLength) % 1;
    // The look changes slowly; ten updates a second are enough.
    this.lookAge = (this.lookAge ?? Infinity) + dt;
    if (this.lookAge >= 0.1) {
      this.lookAge = 0;
      this.applyTimeOfDay();
    }
    this.meteors.update(dt, camera, this.look.stars);
    const { x, z } = camera.position;
    this.sky.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.far.position.set(x, 0, z);
    this.near.position.set(x, 0, z);
    const cell = 3600 / 64;
    this.ocean.position.set(Math.round(x / cell) * cell, 0, Math.round(z / cell) * cell);
    // Moonlight takes over once the sun is below the horizon.
    this.sun.position.copy(focus).addScaledVector(SUN_DIR.y > -0.03 ? SUN_DIR : this.moonDir, 200);
    this.sun.target.position.copy(focus);
    this.land.update(focus.x, focus.z);
    this.clouds.update(focus.x, focus.z);
  }
}
