// Oversized candy landmarks: a soft-serve mountain, the cookie windmill tower and its pinwheel rotor.
// Each function pushes flat-coloured parts (see geometry.js); placement, scaling and merging are the caller's job.
import * as THREE from 'three';
import { part } from './geometry.js';

const VANILLA = 0xfff3dc, STRAWBERRY = 0xff9cc4, CHERRY = 0xe8384f, STEM = 0x3fbf7f;

// A giant soft-serve mountain: one continuous fluted cone surface from y=-22 (buried, radius 51) to y=66,
// wrapped in alternating vanilla/strawberry helical ribbons, topped with a cherry and a curved stem.
export function softServe(parts) {
  const RINGS = 12, SEG = 12, Y0 = -22, Y1 = 66;
  const radius = (t) => 4 + 47 * Math.pow(1 - t, 1.15);

  // Twist the rings themselves so each ribbon has continuous edges between
  // levels. Sampling colour at face centres would produce a chequerboard.
  const grid = [];
  for (let j = 0; j < RINGS; j++) {
    const t = j / (RINGS - 1), y = Y0 + (Y1 - Y0) * t, r = radius(t);
    const ring = [];
    for (let i = 0; i <= SEG; i++) {
      const th = (2 * Math.PI * (i + j)) / SEG;
      const rr = i % 2 ? r : r * 0.84;
      ring.push([rr * Math.cos(th), y, rr * Math.sin(th)]);
    }
    grid.push(ring);
  }

  const vanilla = [], strawberry = [];
  const tri = (arr, a, b, c) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let j = 0; j < RINGS - 1; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1];
      const arr = i % 4 < 2 ? vanilla : strawberry;
      tri(arr, a, c, b);
      tri(arr, b, c, d);
    }
  }
  // Close the summit with a small fan (the base stays open, buried below ground).
  const top = grid[RINGS - 1];
  for (let i = 0; i < SEG; i++) tri(vanilla, [0, Y1, 0], top[i + 1], top[i]);

  const surface = (verts, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    parts.push(part(g, color));
  };
  surface(vanilla, VANILLA);
  surface(strawberry, STRAWBERRY);

  const cherry = new THREE.IcosahedronGeometry(8, 0);
  cherry.scale(1, 0.92, 1);
  cherry.translate(0, 71, 0);
  const stem = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 77.5, 0), new THREE.Vector3(1.5, 83, 1.5), new THREE.Vector3(5, 85, -1),
    ),
    4, 0.9, 5, false,
  );
  parts.push(part(cherry, CHERRY), part(stem, STEM));
}

// The windmill tower: a cookie drum (radius 8 at y=-4 tapering to 5 at y=24) with an icing roof,
// a door and window facing +Z, and an axle stub along Z at y=21 for the rotor.
export function millTower(parts) {
  const body = new THREE.CylinderGeometry(5, 8, 28, 8);
  body.translate(0, 10, 0);
  const roof = new THREE.ConeGeometry(7.6, 7, 8);
  roof.translate(0, 26.5, 0);
  const door = new THREE.BoxGeometry(2.4, 3.8, 0.7);
  door.translate(0, 0.9, 7.35);
  const win = new THREE.BoxGeometry(1.7, 1.7, 0.6);
  win.translate(-2.1, 8, 6.55);
  const axle = new THREE.CylinderGeometry(0.7, 0.7, 10, 6);
  axle.rotateX(Math.PI / 2);
  axle.translate(0, 21, 3); // spans z=-2 to z=8
  parts.push(part(body, 0xd9a05b), part(roof, 0xff8fbf), part(door, 0x6b3a22),
    part(win, 0x6b3a22), part(axle, 0x7a5236));
}

// The pinwheel rotor: four broad swept striped sails on white sticks around a red/white swirl hub.
// Centred on the origin facing +Z; spin it by rotating about Z in the XY plane. Closed volumes, so it
// reads from both sides.
export function millRotor(parts) {
  const SAILS = [0xff4f86, 0xff8a3d, 0xffcc33, 0x5fcf6f];
  const R0 = 6.5, SPAN = 10.5, TWIST = 1.15; // twist grows from the hub to the tip at radius 17

  const sweptBox = (x0, x1, w, thick) => {
    const g = new THREE.BoxGeometry(x1 - x0, w, thick);
    g.translate((x0 + x1) / 2, 0, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, (p.getX(i) - R0) / SPAN));
      const phi = TWIST * t, y = p.getY(i), z = p.getZ(i) + 1.6 * Math.sin(Math.PI * t);
      p.setY(i, y * Math.cos(phi) - z * Math.sin(phi));
      p.setZ(i, y * Math.sin(phi) + z * Math.cos(phi));
    }
    return g;
  };

  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const stick = new THREE.BoxGeometry(6, 1.1, 0.9);
    stick.translate(4.75, 0, 0);
    stick.rotateZ(a);
    const inner = sweptBox(7, 12.25, 4.6, 0.7);
    const outer = sweptBox(12, 17, 4.6, 0.7);
    inner.rotateZ(a);
    outer.rotateZ(a);
    parts.push(part(stick, 0xfff6ee), part(inner, SAILS[k % SAILS.length]), part(outer, 0xfffaf6));
  }

  // Hub: eight alternating red/white wedges, axis along Z, each a closed prism so both faces show.
  const r = 3.4, half = 0.8, red = [], white = [];
  const tri = (arr, a, b, c) => arr.push(...a, ...b, ...c);
  for (let i = 0; i < 8; i++) {
    const t0 = (i * 2 * Math.PI) / 8, t1 = t0 + (2 * Math.PI) / 8;
    const v0 = [r * Math.cos(t0), r * Math.sin(t0)], v1 = [r * Math.cos(t1), r * Math.sin(t1)];
    const arr = i % 2 ? white : red;
    tri(arr, [0, 0, half], [v0[0], v0[1], half], [v1[0], v1[1], half]); // front, +Z
    tri(arr, [0, 0, -half], [v1[0], v1[1], -half], [v0[0], v0[1], -half]); // back, -Z
    tri(arr, [v0[0], v0[1], half], [v1[0], v1[1], -half], [v1[0], v1[1], half]); // rim
    tri(arr, [v0[0], v0[1], half], [v0[0], v0[1], -half], [v1[0], v1[1], -half]);
  }
  const hub = (verts, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    parts.push(part(g, color));
  };
  hub(red, CHERRY);
  hub(white, 0xfffaf6);
}