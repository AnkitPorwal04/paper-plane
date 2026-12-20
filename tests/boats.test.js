import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Boats } from '../src/boats.js';
import { waterHeight } from '../src/water.js';

for (const fps of [30, 60]) {
  test(`fishing wakes follow the stern, fade on the waves and restart on recycling at ${fps} fps`, () => {
    const scene = new THREE.Scene();
    const boats = new Boats(scene, () => false);
    const focus = { x: 0, z: 0 };
    boats.placed = true;
    // Aim all the boats north so the extent checks are independent of their random spawns.
    for (const b of boats.items) Object.assign(b, { speed: 5, heading: 0, phase: 0 });
    for (let i = 0; i < fps * 5; i++) boats.update(1 / fps, focus);
    const { position, color } = boats.wakeMesh.geometry.attributes;
    const boat = boats.items[0];
    let near = 0, far = 0;
    for (let i = 0; i < position.count; i++) {
      const alpha = color.getW(i);
      if (!alpha) continue;
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      assert.ok(y > waterHeight(x, z, boats.time) && y < waterHeight(x, z, boats.time) + 0.5);
      assert.ok(z > boat.z, 'foam appears ahead of the bow');
      if (z - boat.z < 6) near = Math.max(near, alpha);
      if (z - boat.z > 18) far = Math.max(far, alpha);
    }
    assert.ok(near > far && far > 0, `expected a visible fading trail, got ${near} and ${far}`);
    boats.update(1 / fps, { x: 5000, z: 0 });
    for (let i = 0; i < position.count; i++) assert.ok(position.getX(i) > 3700, 'old wake stretches back across the map');
    boats.dispose();
    assert.equal(scene.children.length, 0, 'wake left behind on scene change');
  });
}
