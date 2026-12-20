// A dozen small fishing boats chugging around the islands: a red, blue or green hull with a wooden deck, a white
// cabin, a mast and a small sail. They keep to the water and turn away from land ahead, bob and roll with the waves,
// and are moved to open water around the player, inside the haze, once they fall too far away. Three hull colours,
// one InstancedMesh each (~50 triangles a boat).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, solid } from './geometry.js';
import { waterHeight } from './water.js';

const PER_VARIANT = 4;
const HULLS = [0xc4473a, 0x3f6fb0, 0x3f8f5f];
const RECYCLE = 1400;
const SPAWN_MIN = 700;
const SPAWN_MAX = 1200;
const SCALE = 1.4;
const LOOK_AHEAD = 45;

// Wake trail: WAKE_SAMPLES points per boat at fixed WAKE_DT spacing, spanning WAKE_SPAN seconds.
// Two narrow strips per stern, one batched mesh for the whole flotilla.
const WAKE_SAMPLES = 16;
const WAKE_SPAN = 6;
const WAKE_DT = WAKE_SPAN / (WAKE_SAMPLES - 1);
const STERN = 3.5;
const WAKE_VERTS = WAKE_SAMPLES * 4;

// One triangle, both faces, as two parts.
function sail(a, b, c, color) {
  const make = (p, q, r) => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...p), new THREE.Vector3(...q), new THREE.Vector3(...r)]);
  return [part(make(a, b, c), color), part(make(a, c, b), color)];
}

// Bow towards -Z, about 7 long and 3.4 wide.
function boatGeometry(hull) {
  const id = new THREE.Matrix4();
  const sL = [-1.6, 1.2, 3], sR = [1.6, 1.2, 3], mL = [-1.7, 1.2, -1], mR = [1.7, 1.2, -1], bow = [0, 1.4, -4.2];
  const bsL = [-0.9, 0, 2.6], bsR = [0.9, 0, 2.6], bmL = [-0.9, 0, -1], bmR = [0.9, 0, -1], bBow = [0, 0.4, -3.6];
  const parts = [
    solid([
      [sL, mL, bmL, bsL], [mL, bow, bBow, bmL],
      [sR, mR, bmR, bsR], [mR, bow, bBow, bmR],
      [sL, sR, bsR, bsL],
      [bsL, bsR, bmR, bmL], [bmL, bmR, bBow],
    ], [0, 0.6, 0], id, hull),
    solid([[sL, sR, mR, mL], [mL, mR, bow]], [0, 0, 0], id, 0xb98a5a),
  ];
  const cabin = new THREE.BoxGeometry(1.8, 1.4, 1.8);
  cabin.translate(0, 1.9, 1.2);
  const roof = new THREE.BoxGeometry(2.1, 0.25, 2.1);
  roof.translate(0, 2.7, 1.2);
  const mast = new THREE.CylinderGeometry(0.08, 0.08, 4.5, 4, 1, true);
  mast.translate(0, 3.4, -1);
  parts.push(part(cabin, 0xf4efe6), part(roof, hull), part(mast, 0x7a5236));
  parts.push(...sail([0, 1.6, -1.15], [0, 5.4, -1.15], [0, 1.8, -3.3], 0xfaf6ec));
  return mergeGeometries(parts);
}

export class Boats {
  // isLand(x, z): true where there is land (boats stay off it).
  constructor(scene, isLand) {
    this.scene = scene;
    this.isLand = isLand;
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.meshes = HULLS.map((hull) => {
      const m = new THREE.InstancedMesh(boatGeometry(hull), this.material, PER_VARIANT);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    });
    this.items = [];
    for (const mesh of this.meshes) {
      for (let i = 0; i < PER_VARIANT; i++) {
        this.items.push({
          mesh, i, x: 0, z: 0, heading: 0, speed: 3 + Math.random() * 3,
          turnDir: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 10,
          trail: new Float64Array(WAKE_SAMPLES * 4), trailCount: 0,
        });
      }
    }
    const boatCount = this.items.length;
    const wakePositions = new Float32Array(boatCount * WAKE_VERTS * 3);
    const wakeColors = new Float32Array(boatCount * WAKE_VERTS * 4);
    const wakeIndices = new Uint16Array(boatCount * (WAKE_SAMPLES - 1) * 12);
    let n = 0;
    for (let b = 0; b < boatCount; b++) {
      for (let i = 0; i < WAKE_SAMPLES - 1; i++) {
        for (const side of [0, 2]) {
          const a = b * WAKE_VERTS + i * 4 + side;
          wakeIndices[n++] = a; wakeIndices[n++] = a + 1; wakeIndices[n++] = a + 4;
          wakeIndices[n++] = a + 4; wakeIndices[n++] = a + 1; wakeIndices[n++] = a + 5;
        }
      }
    }
    wakeColors.fill(1);
    this.wakeGeometry = new THREE.BufferGeometry();
    this.wakeGeometry.setAttribute('position', new THREE.BufferAttribute(wakePositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.wakeGeometry.setAttribute('color', new THREE.BufferAttribute(wakeColors, 4).setUsage(THREE.DynamicDrawUsage));
    this.wakeGeometry.setIndex(new THREE.BufferAttribute(wakeIndices, 1));
    this.wakeMaterial = new THREE.MeshBasicMaterial({
      color: 0xe7fbff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.wakeMesh = new THREE.Mesh(this.wakeGeometry, this.wakeMaterial);
    this.wakeMesh.frustumCulled = false;
    scene.add(this.wakeMesh);
    this.placed = false;
    this.time = 0;
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._scale = new THREE.Vector3(SCALE, SCALE, SCALE);
    this._matrix = new THREE.Matrix4();
  }

  // Moves a boat to open water at a random spot min..max away from the player (gives up after 20 tries).
  place(b, focus, min, max) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const d = min + Math.random() * (max - min);
      const x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d;
      if (this.isLand(x, z)) continue;
      b.x = x;
      b.z = z;
      b.heading = Math.random() * Math.PI * 2;
      // A fresh start: drop this boat's trail so recycling never draws a long line across the map.
      b.trailCount = 0;
      return;
    }
  }

  update(dt, focus) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const t = this.time;
    if (!this.placed) {
      for (const b of this.items) this.place(b, focus, 150, SPAWN_MAX);
      this.placed = true;
    }
    for (const b of this.items) {
      const dx = b.x - focus.x, dz = b.z - focus.z;
      if (dx * dx + dz * dz > RECYCLE * RECYCLE) this.place(b, focus, SPAWN_MIN, SPAWN_MAX);
      const ax = b.x - Math.sin(b.heading) * LOOK_AHEAD, az = b.z - Math.cos(b.heading) * LOOK_AHEAD;
      if (this.isLand(ax, az)) b.heading += b.turnDir * 0.6 * dt;
      else b.heading += Math.sin(t * 0.1 + b.phase) * 0.05 * dt;
      b.x -= Math.sin(b.heading) * b.speed * dt;
      b.z -= Math.cos(b.heading) * b.speed * dt;
      if (this.isLand(b.x, b.z)) this.place(b, focus, SPAWN_MIN, SPAWN_MAX);
      this._pos.set(b.x, waterHeight(b.x, b.z, t) + 0.18 * Math.sin(t * 1.3 + b.phase), b.z);
      this._euler.set(Math.sin(t * 0.9 + b.phase) * 0.04, b.heading, Math.sin(t * 1.1 + b.phase) * 0.06, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._matrix.compose(this._pos, this._quat, this._scale);
      b.mesh.setMatrixAt(b.i, this._matrix);
    }
    this.updateWakes(t);
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  updateWakes(t) {
    const { position, color } = this.wakeGeometry.attributes;
    let v = 0;
    for (const b of this.items) {
      // Slot zero follows the boat. Slot one is the latest frozen stern, so its
      // timestamp advances only when we sample, not on every animation frame.
      const h = b.trail;
      h[0] = b.x + Math.sin(b.heading) * STERN;
      h[1] = b.z + Math.cos(b.heading) * STERN;
      h[2] = b.heading;
      h[3] = t;
      if (!b.trailCount || t - h[7] >= WAKE_DT) {
        b.trailCount = Math.min(b.trailCount + 1, WAKE_SAMPLES - 1);
        h.copyWithin(4, 0, b.trailCount * 4);
      }
      for (let i = 0; i <= b.trailCount; i++) {
        const p = i * 4, age = t - h[p + 3];
        const dx = Math.cos(h[p + 2]), dz = -Math.sin(h[p + 2]);
        const width = 0.8 + age * 1.15;
        const alpha = 0.72 * Math.max(0, 1 - age / WAKE_SPAN) ** 1.5;
        for (let j = 0; j < 4; j++) {
          const offset = (j < 2 ? -width : width) + (j % 2 ? 0.8 : -0.8);
          const x = h[p] + dx * offset, z = h[p + 1] + dz * offset;
          position.setXYZ(v, x, waterHeight(x, z, t) + 0.22, z);
          color.setW(v++, alpha);
        }
      }
      // Collapse unused quads onto the last sample, never back towards the boat.
      for (let i = b.trailCount + 1; i < WAKE_SAMPLES; i++) {
        for (let j = 0; j < 4; j++) {
          position.copyAt(v, position, v - 4);
          color.setW(v++, 0);
        }
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.material.dispose();
    this.scene.remove(this.wakeMesh);
    this.wakeGeometry.dispose();
    this.wakeMaterial.dispose();
  }
}
