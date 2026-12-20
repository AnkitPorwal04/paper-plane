import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sunDirection, settingPhase, createLook, sampleLook } from '../src/daynight.js';
import { SCENES } from '../src/scenes.js';

test('the sun rises in the east, peaks at noon, sets in the west and is down at midnight', () => {
  const v = new THREE.Vector3();
  assert.ok(sunDirection(0, v).x > 0.99 && Math.abs(v.y) < 1e-9);
  assert.ok(sunDirection(0.25, v).y > 0.8);
  assert.ok(sunDirection(0.5, v).x < -0.99 && Math.abs(v.y) < 1e-9);
  assert.ok(sunDirection(0.75, v).y < -0.8);
});

test('settingPhase puts the setting sun at the requested height', () => {
  const v = new THREE.Vector3();
  for (const e of [0.05, 0.2, 0.5]) {
    const phase = settingPhase(e);
    assert.ok(phase > 0.25 && phase < 0.5);
    assert.ok(Math.abs(sunDirection(phase, v).y - e) < 1e-9, `e=${e} got ${v.y}`);
  }
});

for (const [id, { looks }] of Object.entries(SCENES)) {
  test(`${id}: looks blend, stars only at night, full sun light at midday`, () => {
    const look = createLook();
    assert.equal(sampleLook(-0.9, look, looks).stars, 1);
    assert.equal(sampleLook(0.9, look, looks).stars, 0);
    assert.ok(sampleLook(0.9, look, looks).lightI > sampleLook(0.2, createLook(), looks).lightI);
    const mid = sampleLook(0.07, createLook(), looks);
    assert.ok(mid.stars > 0 && mid.stars < 0.35);
  });
}
