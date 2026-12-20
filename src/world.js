// Low-poly golden-hour world: gradient sky with a sun, wave-animated ocean, distant mountain bands,
// and endless islands, rock spires and clouds laid out on tiles that follow the player.
// Budget from the G3 probe: ~1,000 draw calls and ~80k triangles hold 60 fps; this stays well under.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
  cloud: 0xffffff,
};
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

function islandGeometry(seed) {
  const rand = rng(seed);
  const parts = [part(jitter(new THREE.CylinderGeometry(1.12, 1.3, 0.3, 11), 0.1, rand), PALETTE.sand)];
  const hillY = 0.35 + rand() * 0.35;
  const hill = new THREE.IcosahedronGeometry(1, 1);
  hill.scale(0.95, hillY, 0.95);
  parts.push(part(jitter(hill, 0.14, rand), PALETTE.grass));
  const trees = 4 + Math.floor(rand() * 6);
  for (let i = 0; i < trees; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.65;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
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
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, horizon, below, sunColor, sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = d.y > 0.0 ? mix(horizon, zenith, pow(d.y, 0.5)) : mix(horizon, below, pow(-d.y, 0.35));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.18);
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

function ocean(time) {
  const geo = new THREE.PlaneGeometry(3600, 3600, 90, 90);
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
  }

  update(x, z) {
    const cx = Math.floor(x / this.tileSize);
    const cz = Math.floor(z / this.tileSize);
    if (this.centre && this.centre[0] === cx && this.centre[1] === cz) return;
    this.centre = [cx, cz];
    for (const m of this.meshes) m.count = 0;
    const matrix = new THREE.Matrix4();
    for (let tz = cz - this.radius; tz <= cz + this.radius; tz++) {
      for (let tx = cx - this.radius; tx <= cx + this.radius; tx++) {
        const rand = rng(hash2(tx, tz, this.salt));
        for (const item of this.place(rand, tx * this.tileSize, tz * this.tileSize, this.tileSize)) {
          const m = this.meshes[item.variant];
          matrix.compose(item.position, item.rotation, item.scale);
          m.setMatrixAt(m.count++, matrix);
        }
      }
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
}

const yRotation = (rand) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);

export class World {
  constructor(scene) {
    this.time = { value: 0 };
    scene.background = new THREE.Color(PALETTE.horizon);
    scene.fog = new THREE.Fog(PALETTE.horizon, 350, 1500);

    scene.add(new THREE.HemisphereLight(0xc9dcff, 0x3d6b6a, 1.1));
    this.sun = new THREE.DirectionalLight(0xffe0b5, 2.2);
    scene.add(this.sun, this.sun.target);

    this.sky = skyDome();
    this.far = mountainBand(2000, 90, 300, 0xc7b6c4, 0xe9c3a6, 7);
    this.near = mountainBand(1700, 50, 190, 0x8e9fbe, 0xd8b9a3, 11);
    this.ocean = ocean(this.time);
    scene.add(this.sky, this.far, this.near, this.ocean);

    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.land = new TiledProps(scene, {
      tileSize: 420, radius: 3, salt: 1, material: solid,
      variants: [islandGeometry(11), islandGeometry(23), islandGeometry(37), spireGeometry(5), spireGeometry(9)],
      place(rand, x0, z0, size) {
        const items = [];
        const n = rand() < 0.4 ? 0 : rand() < 0.8 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const spire = rand() < 0.3;
          const r = spire ? 8 + rand() * 8 : 28 + rand() * 45;
          const h = spire ? 60 + rand() * 90 : r * (0.7 + rand() * 0.5);
          items.push({
            variant: spire ? 3 + Math.floor(rand() * 2) : Math.floor(rand() * 3),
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

  update(dt, camera, focus) {
    this.time.value += dt;
    const { x, z } = camera.position;
    this.sky.position.copy(camera.position);
    this.far.position.set(x, 0, z);
    this.near.position.set(x, 0, z);
    const cell = 3600 / 90;
    this.ocean.position.set(Math.round(x / cell) * cell, 0, Math.round(z / cell) * cell);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, 200);
    this.sun.target.position.copy(focus);
    this.land.update(focus.x, focus.z);
    this.clouds.update(focus.x, focus.z);
  }
}
