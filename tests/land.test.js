import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES } from '../src/scenes.js';
import { rng, hash2 } from '../src/geometry.js';

const ground = SCENES.candy.ground;

// Water is below y = 0, so the map should read as one landmass with a few lakes, not ocean everywhere.
test('candy land is mostly land with a few lakes', () => {
  let below = 0;
  let total = 0;
  let highest = -Infinity;
  for (let x = -20000; x <= 20000; x += 250) {
    for (let z = -20000; z <= 20000; z += 250) {
      const h = ground.height(x, z);
      total++;
      if (h < 0) below++;
      if (h > highest) highest = h;
    }
  }
  const share = below / total;
  assert.ok(share > 0.05 && share < 0.25, `${(share * 100).toFixed(1)}% of samples are below the water level, expected 5–25%`);
  assert.ok(highest < 140, `highest sample is ${highest.toFixed(1)}, expected below 140`);
});

// Castles are big landmarks whose walls reach 18 units above position.y; a hill poking through would
// ruin them, and a dip under them would leave the walls floating. Radius 40 is the footprint edge.
test('candy castles stand on flat ground, so no hill pokes through them', () => {
  const { kinds } = ground.props();
  const castle = new Set(kinds.castle);
  let found = 0;
  for (let tx = -15; tx <= 15; tx++) {
    for (let tz = -15; tz <= 15; tz++) {
      const items = ground.place(rng(hash2(tx, tz, 1)), tx * 420, tz * 420, 420, ground.height);
      for (const item of items) {
        if (!castle.has(item.variant)) continue;
        found++;
        const { x, y, z } = item.position;
        const samples = [[x, z]];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          samples.push([x + Math.cos(a) * 40, z + Math.sin(a) * 40]);
        }
        for (const [sx, sz] of samples) {
          const h = ground.height(sx, sz);
          assert.ok(h <= y + 10, `hill at (${sx.toFixed(1)}, ${sz.toFixed(1)}) is ${h.toFixed(1)}, castle at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) allows ${y + 10}`);
          assert.ok(h >= y - 5, `gap at (${sx.toFixed(1)}, ${sz.toFixed(1)}) is ${h.toFixed(1)}, castle at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) needs ${y - 5}`);
        }
      }
    }
  }
  assert.ok(found > 0, `no castles found in ${31 * 31} tiles, the test would be vacuous`);
});

// Ring 1 is small props, ring 2 houses: they belong on dry land, never in a lake.
test('small props and houses never stand in a lake', () => {
  for (let tx = -15; tx <= 15; tx++) {
    for (let tz = -15; tz <= 15; tz++) {
      const items = ground.place(rng(hash2(tx, tz, 1)), tx * 420, tz * 420, 420, ground.height);
      for (const item of items) {
        if (item.ring > 2) continue;
        const { x, z } = item.position;
        const h = ground.height(x, z);
        assert.ok(h > 0, `item variant ${item.variant} (ring ${item.ring}) at (${x.toFixed(1)}, ${z.toFixed(1)}) is under water at height ${h.toFixed(1)}`);
      }
    }
  }
});

test('pinwheels stand by village houses and soft-serve peaks rise from dry hills', () => {
  const { kinds } = ground.props();
  let mills = 0, peaks = 0;
  for (let tx = -8; tx <= 8; tx++) {
    for (let tz = -8; tz <= 8; tz++) {
      const items = ground.place(rng(hash2(tx, tz, 1)), tx * 420, tz * 420, 420, ground.height);
      for (const { variant, position: { x, z } } of items) {
        if (kinds.mill.includes(variant)) {
          mills++;
          assert.ok(items.some(it => kinds.house.includes(it.variant) && Math.hypot(x - it.position.x, z - it.position.z) < 120));
        }
        if (kinds.peak.includes(variant)) {
          peaks++;
          assert.ok(ground.height(x, z) > 30);
          for (let i = 0; i < 16; i++) {
            const a = i * Math.PI / 8;
            assert.ok(ground.height(x + Math.cos(a) * 50, z + Math.sin(a) * 50) > 0);
          }
        }
      }
    }
  }
  assert.ok(mills > 0 && peaks > 0, 'expected both village windmills and soft-serve peaks');
});

// Gummy bears are hilltop landmarks: they must sit on high ground, well above the lakes.
test('gummy bears sit on high ground', () => {
  const { kinds } = ground.props();
  const bear = new Set(kinds.bear);
  let found = 0;
  for (let tx = -15; tx <= 15; tx++) {
    for (let tz = -15; tz <= 15; tz++) {
      for (const item of ground.place(rng(hash2(tx, tz, 1)), tx * 420, tz * 420, 420, ground.height)) {
        if (!bear.has(item.variant)) continue;
        found++;
        const h = ground.height(item.position.x, item.position.z);
        assert.ok(h >= 38, `bear at (${item.position.x.toFixed(1)}, ${item.position.z.toFixed(1)}) sits at height ${h.toFixed(1)}`);
      }
    }
  }
  assert.ok(found > 0, 'no gummy bears found, the test would be vacuous');
});