import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waterHeight } from '../src/water.js';

// The ocean deforms at grid vertices, not at every fragment. A wake must lie on the two
// planar triangles, even across the diagonal of a cell west of the origin.
test('foam follows the ocean triangles rather than an independent wave', () => {
  const step = 3600 / 64;
  for (const t of [0, 3]) {
    const wave = (x, z) => 1.2 * Math.sin(x * 0.045 + t * 1.1) + Math.cos(z * 0.037 + t * 0.8) + 0.45 * Math.sin((x + z) * 0.09 + t * 1.7);
    const diagonal = (wave(0, 0) + wave(-step, step)) / 2;
    for (const [u, expected] of [[0.25, (wave(-step, 0) + diagonal) / 2], [0.5, diagonal], [0.75, (wave(0, step) + diagonal) / 2]]) {
      assert.ok(Math.abs(waterHeight((u - 1) * step, u * step, t) - expected) < 1e-6);
    }
  }
});
