import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GamepadInput } from '../src/gamepad.js';

const button = (value = 0) => ({ value, pressed: value >= 0.5 });
const pad = (axes = [0, 0], overrides = {}, extra = {}) => ({
  connected: true, mapping: 'standard', index: 0, id: 'test',
  axes, buttons: Array.from({ length: 17 }, (_, i) => button(overrides[i] ?? 0)),
  ...extra,
});

test('stick ignores drift, maps right/up positively and saturates', () => {
  const input = new GamepadInput();
  assert.deepEqual(input.update([pad([0.08, -0.08])], 0),
    { bank: 0, pitch: 0, throttleDelta: 0, ok: false, start: false, active: false, navigate: null });
  const steering = input.update([null, pad([1.1, -1])], 16);
  assert.equal(steering.bank, 1);
  assert.equal(steering.pitch, 1);
  assert.equal(steering.active, true);
  const level = input.update([pad()], 32);
  assert.equal(level.bank, 0);
  assert.equal(level.pitch, 0);
  assert.equal(level.active, true);
  input.release();
  assert.equal(input.update([pad()], 48).active, false);
});

test('triggers adjust speed gradually and long frame gaps are capped', () => {
  const input = new GamepadInput();
  input.update([pad()], 0);
  assert.ok(Math.abs(input.update([pad([], { 7: 1 })], 20).throttleDelta - 0.012) < 1e-9);
  assert.ok(Math.abs(input.update([pad([], { 6: 0.5 })], 1020).throttleDelta + 0.015) < 1e-9);
  assert.equal(input.update([pad([], { 6: 1, 7: 1 })], 1040).throttleDelta, 0);
});

test('A and Start fire once per press, then fire again after release', () => {
  const input = new GamepadInput();
  const hold = pad([], { 0: 1, 9: 1 });
  const first = input.update([hold], 0);
  assert.equal(first.ok, true);
  assert.equal(first.start, true);
  const held = input.update([hold], 16);
  assert.equal(held.ok, false);
  assert.equal(held.start, false);
  input.update([pad()], 32);
  const next = input.update([hold], 48);
  assert.equal(next.ok, true);
  assert.equal(next.start, true);
});

test('missing or disconnected controllers reset state and unknown mappings are ignored', () => {
  const input = new GamepadInput();
  input.update([pad([1, 0], { 0: 1 })], 0);
  assert.equal(input.update([null, pad([], {}, { connected: false })], 16), null);
  assert.equal(input.update([pad([], {}, { mapping: '' })], 32), null);
  const next = input.update([pad([], { 0: 1 }, { index: 1 })], 1000);
  assert.equal(next.ok, true);
  assert.equal(next.throttleDelta, 0);
});

test('D-pad moves one step per press and rearms after release', () => {
  const input = new GamepadInput();
  input.update([pad()], 0);
  assert.equal(input.update([pad([], { 13: 1 })], 16).navigate, 'down');
  assert.equal(input.update([pad([], { 13: 1 })], 32).navigate, null);
  assert.equal(input.update([pad()], 48).navigate, null);
  assert.equal(input.update([pad([], { 12: 1 })], 64).navigate, 'up');
  input.update([pad()], 80);
  assert.equal(input.update([pad([], { 14: 1 })], 96).navigate, 'left');
  input.update([pad()], 112);
  assert.equal(input.update([pad([], { 15: 1 })], 128).navigate, 'right');
});

test('menu stick uses a threshold, one dominant axis and a lower rearm threshold', () => {
  const input = new GamepadInput();
  assert.equal(input.update([pad([0.4, 0])], 0).navigate, null);
  assert.equal(input.update([pad([0.6, 0.2])], 16).navigate, 'right');
  assert.equal(input.update([pad([0.5, 0])], 32).navigate, null);
  assert.equal(input.update([pad([0.65, 0])], 48).navigate, null);
  assert.equal(input.update([pad([0.1, 0])], 64).navigate, null);
  assert.equal(input.update([pad([0.6, -0.8])], 80).navigate, 'up');
  input.update([pad()], 96);
  assert.equal(input.update([pad([-0.8, 0.1])], 112).navigate, 'left');
});

test('D-pad wins over stick and disconnect clears navigation hold', () => {
  const input = new GamepadInput();
  assert.equal(input.update([pad([0.9, 0], { 12: 1 })], 0).navigate, 'up');
  assert.equal(input.update([pad([0.9, 0])], 16).navigate, null);
  assert.equal(input.update([], 32), null);
  assert.equal(input.update([pad([0.9, 0])], 48).navigate, 'right');
});

test('connected pads reuse a result object and accept array-like GamepadList', () => {
  const input = new GamepadInput();
  const first = input.update({ 0: null, 1: pad(), length: 2 }, 0);
  const second = input.update([pad([1, 0])], 16);
  assert.equal(first, second);
  assert.equal(second.bank, 1);
});
