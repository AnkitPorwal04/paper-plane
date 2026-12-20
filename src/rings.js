// Rings laid out ahead of the player: fly through the bright one; the dim ones show what comes next.
// The scene sets their look (golden rings, donuts...) through setStyle.
import * as THREE from 'three';

const RADIUS = 7;
const AHEAD = 3;
const CONFETTI = 70; // sprinkles per burst
const CONFETTI_LIFE = 1.4; // seconds
const SPRINKLES = [0xff4f86, 0xff8a3d, 0xffcc33, 0x5fcf6f, 0x4fb8ff, 0xb57bff, 0xfffaf6];

export class Rings {
  // groundHeight(x, z): world height of the land there (-Infinity over water), so rings never sit inside a hill.
  // style: { geometry(), target, next, confetti } from the scene (see scenes.js); the ring's radius is RADIUS.
  constructor(scene, style, groundHeight = () => -Infinity) {
    this.scene = scene;
    this.groundHeight = groundHeight;
    this.list = [];
    this.bursts = [];
    this.sprinkles = [];
    this.last = new THREE.Vector3();
    this.lastHeading = 0;
    this.setStyle(style);
  }

  // Swaps the ring look; call reset() afterwards to lay out new rings.
  setStyle({ geometry, target, next, confetti }) {
    this.geo?.dispose();
    this.target?.dispose();
    this.next?.dispose();
    this.confetti = confetti;
    this.geo = geometry();
    this.target = new THREE.MeshLambertMaterial({ flatShading: true, ...target });
    this.next = new THREE.MeshLambertMaterial({ flatShading: true, ...next });
  }

  reset(flight) {
    for (const r of this.list) this.scene.remove(r);
    for (const b of this.bursts) { this.scene.remove(b.mesh); b.mesh.material.dispose(); }
    for (const s of this.sprinkles) this.removeSprinkles(s);
    this.list = [];
    this.bursts = [];
    this.sprinkles = [];
    this.last.set(flight.x, flight.y, flight.z);
    this.lastHeading = flight.heading;
    for (let i = 0; i < AHEAD; i++) this.spawn(i === 0 ? 110 : null);
  }

  spawn(distance = null) {
    const heading = this.lastHeading + (distance ? 0 : (Math.random() - 0.5) * 1.6);
    const d = distance ?? 140 + Math.random() * 90;
    const x = this.last.x - Math.sin(heading) * d;
    const z = this.last.z - Math.cos(heading) * d;
    const y = Math.max(22, this.groundHeight(x, z) + 18, Math.min(190, this.last.y + (distance ? 0 : (Math.random() - 0.5) * 70)));
    const ring = new THREE.Mesh(this.geo, this.next);
    ring.position.set(x, y, z);
    ring.rotation.y = heading;
    this.scene.add(ring);
    this.list.push(ring);
    this.last.copy(ring.position);
    this.lastHeading = heading;
  }

  get current() { return this.list[0]; }

  // Returns how many rings the plane flew through this frame.
  update(planePosition, dt, t) {
    let collected = 0;
    const ring = this.current;
    if (ring && ring.position.distanceTo(planePosition) < RADIUS * 1.1) {
      this.list.shift();
      this.burst(ring);
      this.spawn();
      collected++;
    }
    this.list.forEach((r, i) => {
      r.material = i === 0 ? this.target : this.next;
      r.scale.setScalar(i === 0 ? 1 + 0.07 * Math.sin(t * 5) : 1);
    });
    this.bursts = this.bursts.filter((b) => {
      b.age += dt;
      const k = b.age / 0.5;
      b.mesh.scale.setScalar(1 + k * 1.6);
      b.mesh.material.opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.scene.remove(b.mesh);
      b.mesh.material.dispose();
      return false;
    });
    this.sprinkles = this.sprinkles.filter((s) => {
      s.age += dt;
      if (s.age >= CONFETTI_LIFE) { this.removeSprinkles(s); return false; }
      const p = s.points.geometry.attributes.position;
      for (let i = 0; i < CONFETTI; i++) {
        s.vel[i * 3 + 1] -= 9 * dt;
        p.array[i * 3] += s.vel[i * 3] * dt;
        p.array[i * 3 + 1] += s.vel[i * 3 + 1] * dt;
        p.array[i * 3 + 2] += s.vel[i * 3 + 2] * dt;
      }
      p.needsUpdate = true;
      s.points.material.opacity = 1 - (s.age / CONFETTI_LIFE) ** 2;
      return true;
    });
    return collected;
  }

  burst(ring) {
    const material = this.target.clone();
    material.transparent = true;
    ring.material = material;
    this.bursts.push({ mesh: ring, age: 0 });
    if (this.confetti) this.spawnSprinkles(ring.position);
  }

  // A puff of coloured sprinkles thrown out from the ring, falling and fading.
  spawnSprinkles(at) {
    const pos = new Float32Array(CONFETTI * 3);
    const col = new Float32Array(CONFETTI * 3);
    const vel = new Float32Array(CONFETTI * 3);
    const c = new THREE.Color();
    for (let i = 0; i < CONFETTI; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), speed = 8 + Math.random() * 12;
      vel[i * 3] = Math.sin(b) * Math.cos(a) * speed;
      vel[i * 3 + 1] = Math.cos(b) * speed + 4;
      vel[i * 3 + 2] = Math.sin(b) * Math.sin(a) * speed;
      pos[i * 3] = at.x; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z;
      c.set(SPRINKLES[i % SPRINKLES.length]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.7, vertexColors: true, transparent: true, depthWrite: false }));
    points.frustumCulled = false;
    this.scene.add(points);
    this.sprinkles.push({ points, vel, age: 0 });
  }

  removeSprinkles(s) {
    this.scene.remove(s.points);
    s.points.geometry.dispose();
    s.points.material.dispose();
  }
}
