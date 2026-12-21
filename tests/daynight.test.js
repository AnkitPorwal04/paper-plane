import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sunDirection, settingPhase, createLook, sampleLook } from '../src/daynight.js';
import { SCENES } from '../src/scenes.js';
import { World } from '../src/world.js';
import { timeMode, nextTimeMode, launchClock, timeLabel, applyTimeMode } from '../src/clock.js';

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

// ---------------------------------------------------------------- the menu's Time button (src/clock.js)

const camera = new THREE.PerspectiveCamera();
const focus = new THREE.Vector3();
const step = (world, seconds) => { for (let t = 0; t < seconds; t += 1) world.update(1, camera, focus); };

test('time modes cycle in order, wrap, and an unknown stored id falls back to the first', () => {
  assert.equal(timeMode('junk').id, '10min');
  assert.equal(timeMode(null).id, '10min');
  assert.equal(nextTimeMode(null).id, '10min');
  let id = 'night';
  const seen = [];
  for (let i = 0; i < 6; i++) { id = nextTimeMode(id).id; seen.push(id); }
  assert.deepEqual(seen, ['10min', '30min', 'sunset', 'noon', 'night', '10min']);
});

test('launch: the stored mode is remembered, a day override replaces it for this launch, a phase sets the start', () => {
  assert.deepEqual(launchClock('noon', undefined, undefined), { modeId: 'noon', dayLength: Infinity, phase: 0.25 });
  assert.equal(launchClock('junk', undefined, undefined).modeId, '10min');
  const custom = launchClock('night', 45, 0.1);
  assert.equal(custom.modeId, null);
  assert.equal(custom.dayLength, 45);
  assert.equal(custom.phase, 0.1);
  assert.equal(timeLabel(custom.modeId, custom.dayLength), 'Time: 45s');
  assert.deepEqual(launchClock('night', undefined, 0.25), { modeId: '10min', dayLength: 600, phase: 0.25 });
  assert.equal(launchClock('10min', undefined, 0.9).phase, 0.9);
});

test('a running mode keeps the current phase and moves the clock at its day length', () => {
  const world = new World(new THREE.Scene(), SCENES.islands, { dayLength: 600, phase: 0.42 });
  applyTimeMode(world, timeMode('30min'));
  assert.equal(world.phase, 0.42);
  assert.equal(world.dayLength, 1800);
  step(world, 90);
  assert.ok(Math.abs(world.phase - 0.47) < 1e-9, `phase ${world.phase}`);
});

test('a fixed mode jumps to its hour, refreshes the sky at once, and never advances', () => {
  const world = new World(new THREE.Scene(), SCENES.islands, { dayLength: 600, phase: 0 });
  applyTimeMode(world, timeMode('night'));
  assert.equal(world.phase, 0.75);
  assert.equal(world.dayLength, Infinity);
  // The sky is already night before update() gets a chance to blend it.
  assert.equal(world.look.stars, 1);
  assert.ok(world.stars.visible);
  assert.equal(world.daylight, 0);
  const t = world.time.value;
  step(world, 600);
  assert.equal(world.phase, 0.75);
  assert.ok(world.time.value > t, 'the clock froze instead of just the day-night phase');
});

test('a scene switch carries the mode over: a fixed hour stays fixed in the new world', () => {
  let world = new World(new THREE.Scene(), SCENES.islands, { dayLength: 600, phase: 0.3 });
  applyTimeMode(world, timeMode('sunset'));
  step(world, 30);
  assert.equal(world.phase, 0.49);
  // What nextScene does: rebuild from the live world's dayLength and phase.
  const { dayLength, phase } = world;
  world.dispose();
  world = new World(new THREE.Scene(), SCENES.candy, { dayLength, phase });
  assert.equal(world.dayLength, Infinity);
  assert.equal(world.phase, 0.49);
  step(world, 120);
  assert.equal(world.phase, 0.49);
  assert.equal(world.rainbow.visible, false);
  applyTimeMode(world, timeMode('noon'));
  assert.ok(world.rainbow.visible && world.rainbow.material.opacity > 0);
  applyTimeMode(world, timeMode('night'));
  assert.equal(world.rainbow.visible, false);
  world.dispose();
});
