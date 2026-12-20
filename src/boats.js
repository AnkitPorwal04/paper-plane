// A dozen small fishing boats chugging around the islands: a red, blue or green hull with a wooden deck, a white
// cabin, a mast and a small sail. They keep to the water and turn away from land ahead, bob and roll with the waves,
// and are moved to open water around the player, inside the haze, once they fall too far away. Three hull colours,
// one InstancedMesh each (~50 triangles a boat).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, solid } from './geometry.js';

const PER_VARIANT = 4;
const HULLS = [0xc4473a, 0x3f6fb0, 0x3f8f5f];
const RECYCLE = 1400;
const SPAWN_MIN = 700;
const SPAWN_MAX = 1200;
const SCALE = 1.4;
const LOOK_AHEAD = 45;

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
        this.items.push({ mesh, i, x: 0, z: 0, heading: 0, speed: 3 + Math.random() * 3, turnDir: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 10 });
      }
    }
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
      this._pos.set(b.x, 0.2 + Math.sin(t * 1.3 + b.phase) * 0.35, b.z);
      this._euler.set(Math.sin(t * 0.9 + b.phase) * 0.04, b.heading, Math.sin(t * 1.1 + b.phase) * 0.06, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._matrix.compose(this._pos, this._quat, this._scale);
      b.mesh.setMatrixAt(b.i, this._matrix);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.material.dispose();
  }
}
