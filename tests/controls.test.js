import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tiltFromGravity, axis } from '../src/tilt.js';
import { createFlightState, stepFlight, FLIGHT } from '../src/flight.js';

const G = 9.81;
const deg = (r) => (r * 180) / Math.PI;
const gravityAt = ({ pitchUp = 0, rollRight = 0 }) => {
  const p = (pitchUp * Math.PI) / 180;
  const r = (rollRight * Math.PI) / 180;
  return { x: -G * Math.cos(p) * Math.sin(r), y: G * Math.sin(p), z: G * Math.cos(p) * Math.cos(r) };
};

test('remote held level reads zero tilt', () => {
  const t = tiltFromGravity({ x: 0, y: 0, z: G });
  assert.ok(Math.abs(t.pitchUp) < 1e-9 && Math.abs(t.rollRight) < 1e-9);
});

test('tip up and roll right come out positive, in the signs confirmed on the TV', () => {
  const t = tiltFromGravity(gravityAt({ pitchUp: 30, rollRight: 20 }));
  assert.ok(Math.abs(deg(t.pitchUp) - 30) < 0.01);
  assert.ok(Math.abs(deg(t.rollRight) - 20) < 0.01);
});

test('placeholder all-zero gravity gives no reading', () => {
  assert.equal(tiltFromGravity({ x: 0, y: 0, z: 0 }), null);
});

test('axis has a dead zone and saturates', () => {
  assert.equal(axis(0.02, 0.05, 0.7), 0);
  assert.equal(axis(-2, 0.05, 0.7), -1);
  assert.ok(Math.abs(axis(0.375, 0.05, 0.7) - 0.5) < 1e-9);
});

const fly = (input, seconds) => {
  const s = createFlightState();
  for (let i = 0; i < seconds * 60; i++) stepFlight(s, input, 1 / 60);
  return s;
};

test('banking right turns the plane right (towards +X when starting along -Z)', () => {
  const s = fly({ bank: 1, pitch: 0, throttle: 0.5 }, 2);
  assert.ok(s.x > 5, `x=${s.x}`);
  const left = fly({ bank: -1, pitch: 0, throttle: 0.5 }, 2);
  assert.ok(left.x < -5, `x=${left.x}`);
});

test('nose up climbs, nose down dives and gains speed', () => {
  const start = createFlightState();
  const up = fly({ bank: 0, pitch: 1, throttle: 0.5 }, 2);
  const down = fly({ bank: 0, pitch: -1, throttle: 0.5 }, 2);
  assert.ok(up.y > start.y + 10);
  assert.ok(down.y < start.y - 10);
  assert.ok(down.speed > up.speed);
});

test('land ahead makes the plane climb even with level input', () => {
  const s = createFlightState();
  const startY = s.y;
  for (let i = 0; i < 120; i++) stepFlight(s, { bank: 0, pitch: 0, throttle: 0.5 }, 1 / 60, { floor: 0, clear: startY + 40 });
  assert.ok(s.y > startY + 15, `y=${s.y}`);
});

test('the plane is lifted out of terrain it ends up below, and kept on top of it', () => {
  const s = createFlightState();
  for (let i = 0; i < 60; i++) stepFlight(s, { bank: 0, pitch: -1, throttle: 0.5 }, 1 / 60, { floor: 80, clear: 80 });
  assert.ok(s.y > 78, `y=${s.y}`);
});

test('without terrain the input pitch is respected (no climb is forced)', () => {
  const s = fly({ bank: 0, pitch: -0.5, throttle: 0.5 }, 1);
  assert.ok(s.y < createFlightState().y);
});

test('a long dive skims the water instead of going under', () => {
  const s = fly({ bank: 0, pitch: -1, throttle: 1 }, 20);
  assert.ok(s.y >= FLIGHT.floor);
});
