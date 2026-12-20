import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENES } from '../src/scenes.js';
import { heightField, sampleField } from '../src/terrain.js';

// The plane is pushed out to radiusAt(k)·scale + 5 world units; no part of a spire may reach past that,
// even on the smallest instance (otherwise the plane flies through a rock or a candy cane's hook).
for (const [id, { spire }] of Object.entries(SCENES)) {
  test(`${id}: the spire avoidance radius covers the whole spire`, () => {
    const slack = 5 / spire.minScale;
    for (const variant of [0, 1]) {
      const p = spire.build(variant === 0 ? 5 : 9, variant).attributes.position;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i));
        const limit = spire.radiusAt(p.getY(i)) + slack;
        assert.ok(r <= limit, `vertex at height ${p.getY(i).toFixed(3)} is ${r.toFixed(3)} out, limit ${limit.toFixed(3)}`);
      }
    }
  });
}

test('a thin upright disc between height-map samples still counts as land', () => {
  // A disc 0.02 thick standing on edge, its plane between two sample rows (cell size 3/64 ≈ 0.047).
  const disc = new THREE.CylinderGeometry(0.3, 0.3, 0.02, 12);
  disc.rotateX(Math.PI / 2);
  disc.translate(0.01, 0.5, 0.0234);
  const field = heightField(disc);
  assert.ok(sampleField(field, 0.01, 0.0234) > 0.7);
});
