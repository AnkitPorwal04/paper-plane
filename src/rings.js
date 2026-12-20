// Golden rings laid out ahead of the player: fly through the bright one; the dim ones show what comes next.
import * as THREE from 'three';

const RADIUS = 7;
const AHEAD = 3;

export class Rings {
  // groundHeight(x, z): world height of the land there (-Infinity over water), so rings never sit inside a hill.
  constructor(scene, groundHeight = () => -Infinity) {
    this.scene = scene;
    this.groundHeight = groundHeight;
    this.geo = new THREE.TorusGeometry(RADIUS, 0.75, 8, 28);
    this.target = new THREE.MeshLambertMaterial({ color: 0xffc83d, emissive: 0xff8a00, emissiveIntensity: 0.6, flatShading: true });
    this.next = new THREE.MeshLambertMaterial({
      color: 0xfff0c0, emissive: 0xffcf73, emissiveIntensity: 0.3, flatShading: true, transparent: true, opacity: 0.5,
    });
    this.list = [];
    this.bursts = [];
    this.last = new THREE.Vector3();
    this.lastHeading = 0;
  }

  reset(flight) {
    for (const r of this.list) this.scene.remove(r);
    for (const b of this.bursts) { this.scene.remove(b.mesh); b.mesh.material.dispose(); }
    this.list = [];
    this.bursts = [];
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
    return collected;
  }

  burst(ring) {
    const material = this.target.clone();
    material.transparent = true;
    ring.material = material;
    this.bursts.push({ mesh: ring, age: 0 });
  }
}
