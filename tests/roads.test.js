import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Roads, roadX } from '../src/roads.js';
import { SCENES } from '../src/scenes.js';
import { World } from '../src/world.js';

test('terrain avoidance sees the bridge deck rather than the lake bed', () => {
  const world = new World(new THREE.Scene(), SCENES.candy);
  try {
    for (let z = -1500; z < 1500; z += 12) {
      const x = roadX(0, z);
      if (SCENES.candy.ground.height(x, z) >= -2) continue;
      assert.ok(world.groundHeight(x, z) >= 4, 'a low-flying plane could hit the bridge');
      return;
    }
    assert.fail('the sampled road never crossed a lake');
  } finally {
    world.dispose();
  }
});

test('even on a long lake, both ends of the bridge are drawn', () => {
  const parent = new THREE.Group();
  const roads = new Roads(parent, () => -10);
  roads.update(210, 210);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (const z of [-1100, 1520]) {
    ray.ray.origin.set(roadX(0, z), 100, z);
    assert.ok(ray.intersectObject(parent).length, `missing deck at z=${z}`);
  }
  const { geometry } = parent.children[0];
  assert.ok(geometry.drawRange.count <= geometry.index.count, 'bridge walls overflow the draw buffer');
});

test('a road stays above wave crests across a lake, including after crossing a tile boundary', () => {
  const parent = new THREE.Group();
  const roads = new Roads(parent, (_x, z) => Math.min(20, Math.abs(z) / 4 - 15));
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const sample = (z) => {
    ray.ray.origin.set(roadX(-420, z), 100, z);
    const [hit] = ray.intersectObject(parent);
    assert.ok(hit, `gap in the road at z=${z}`);
    return hit.point.y;
  };
  roads.update(-210, -1);
  const before = sample(-3);
  roads.update(-210, 1);
  assert.ok(Math.abs(sample(-3) - before) < 0.001, 'the bridge moved during streaming');
  for (let z = -60; z <= 60; z += 3) assert.ok(sample(z) > 2.65, `waves cover the bridge at z=${z}`);
  for (const z of [-180, 180]) assert.ok(Math.abs(sample(z) - 20) < 2, 'road must return to the banks');
});
