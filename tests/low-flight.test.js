import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFlightState, stepFlight } from '../src/flight.js';
import { SCENES } from '../src/scenes.js';
import { World } from '../src/world.js';

// Approach real ridges at full throttle. With level input only the terrain lookahead
// can make the plane pitch up before it reaches the slope.
test('low flight climbs over Candy Kingdom hills without hitting the ground', () => {
  const world = new World(new THREE.Scene(), SCENES.candy);
  const input = { bank: 0, pitch: 0, throttle: 1 };
  const terrain = {};
  const height = SCENES.candy.ground.height;
  let crossings = 0;
  try {
    for (const x of [-900, -450, 0, 450, 900]) {
      for (let z = 1600; z >= -1600; z -= 400) {
        const h = height(x, z);
        if (h < 4 || height(x, z - 220) < h + 30) continue;
        world.land.update(x, z);
        const s = Object.assign(createFlightState(), { x, z, y: world.groundHeight(x, z) + 10, speed: 70 });
        const startY = s.y;
        let earlyClimb = false;
        for (let frame = 0; frame < 180 && s.z > z - 225; frame++) {
          world.land.update(s.x, s.z);
          stepFlight(s, input, 1 / 30, world.terrainAhead(s, terrain));
          world.pushOutOfSpires(s);
          const ground = height(s.x, s.z);
          if (s.pitch > 0 && ground < startY - 5) earlyClimb = true;
          assert.ok(s.y > ground, `hit the hill at (${s.x}, ${s.z}): plane=${s.y}, ground=${ground}`);
        }
        assert.ok(s.z <= z - 225, 'did not clear the ridge');
        assert.ok(earlyClimb, `no advance climb from (${x}, ${z})`);
        crossings++;
      }
    }
    assert.ok(crossings > 0, 'route missed every hill');
  } finally {
    world.dispose();
  }
});
