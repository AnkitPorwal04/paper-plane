// Occasional shooting stars at night: one at a time, every 15-40 s while the stars are out, mostly in
// front of the player. Each is a thin additive triangle, bright at the head and fading along the tail.
import * as THREE from 'three';

const DISTANCE = 1900;

export class ShootingStars {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    // Head corners white, tail black: with additive blending black adds nothing, so the tail fades out.
    geo.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0, 0, 0], 3));
    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.wait = 6 + Math.random() * 10;
    this.active = null;
    this.head = new THREE.Vector3();
    this.tail = new THREE.Vector3();
    this.side = new THREE.Vector3();
    this.view = new THREE.Vector3();
    this.forward = new THREE.Vector3();
  }

  spawn(camera) {
    // Start above the horizon, within ~50° of where the camera looks, and fall diagonally across the sky.
    camera.getWorldDirection(this.forward);
    const yaw = Math.atan2(this.forward.x, this.forward.z) + (Math.random() - 0.5) * 1.7;
    const elevation = 0.45 + Math.random() * 0.5;
    const start = new THREE.Vector3(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
    const sideways = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
    const velocity = sideways.multiplyScalar(0.9).add(new THREE.Vector3(0, -0.45, 0)).normalize();
    this.active = { start, velocity, age: 0, life: 0.8 + Math.random() * 0.6, sweep: 0.22 + Math.random() * 0.12 };
  }

  update(dt, camera, starsLevel) {
    if (!this.active) {
      if (starsLevel < 0.6) return;
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 15 + Math.random() * 25;
      this.spawn(camera);
    }
    const m = this.active;
    m.age += dt;
    const k = m.age / m.life;
    if (k >= 1) {
      this.active = null;
      this.mesh.visible = false;
      return;
    }
    // Head travels `sweep` radians of sky; the tail trails behind it and grows over the first third.
    const dir = this.head.copy(m.start).addScaledVector(m.velocity, m.sweep * k).normalize();
    const tailLength = m.sweep * 0.35 * Math.min(1, k * 3);
    this.tail.copy(m.start).addScaledVector(m.velocity, m.sweep * k - tailLength).normalize();
    const p = this.mesh.geometry.attributes.position;
    this.view.copy(dir);
    this.side.crossVectors(m.velocity, this.view).normalize().multiplyScalar(2.2);
    const c = camera.position;
    this.head.copy(dir).multiplyScalar(DISTANCE).add(c);
    this.tail.multiplyScalar(DISTANCE).add(c);
    p.setXYZ(0, this.head.x + this.side.x, this.head.y + this.side.y, this.head.z + this.side.z);
    p.setXYZ(1, this.head.x - this.side.x, this.head.y - this.side.y, this.head.z - this.side.z);
    p.setXYZ(2, this.tail.x, this.tail.y, this.tail.z);
    p.needsUpdate = true;
    // Fade in fast, out slowly, and with the stars at dawn.
    this.material.color.setScalar(Math.min(1, k * 6) * (1 - k * k) * starsLevel);
    this.mesh.visible = true;
  }
}
