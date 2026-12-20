// Continuous terrain that follows the player: one indexed grid mesh, dense near the middle (~14 units between
// vertices) and stretching out to `reach` (~80 units between vertices at the edge, deep in the fog). Heights and
// colours come from the scene's ground functions. When the player has moved a step, the next grid is computed a
// few rows per frame into a second buffer and swapped in when complete, so the TV never stalls on a full rebuild.
import * as THREE from 'three';

const ROWS_PER_FRAME = 10;

export class Landmass {
  // ground: { height(x, z), color(h, slope, x, z, outColor) }.
  constructor(parent, ground, { reach = 1750, cells = 96, inner = 14, step = 56 } = {}) {
    this.ground = ground;
    this.step = step;
    this.n = cells + 1;
    const half = cells / 2;
    const a = (inner * half) / reach;
    // Grid offsets: linear near the centre, cubic towards the edge.
    this.offsets = Float32Array.from({ length: this.n }, (_, i) => {
      const u = (i - half) / half;
      return Math.sign(u) * reach * (a * Math.abs(u) + (1 - a) * Math.abs(u) ** 3);
    });
    const verts = this.n * this.n;
    this.buffers = [0, 1].map(() => ({ pos: new Float32Array(verts * 3), col: new Float32Array(verts * 3), h: new Float32Array(verts) }));
    const index = [];
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const v = j * this.n + i;
        index.push(v, v + this.n, v + 1, v + 1, v + this.n, v + this.n + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.buffers[0].pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.buffers[0].col, 3));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.front = 0;
    this.centre = null;
    this.job = null; // { cx, cz, row } while the next grid is being filled
    this.color = new THREE.Color();
  }

  height(x, z) { return this.ground.height(x, z); }

  update(x, z) {
    const cx = Math.round(x / this.step) * this.step;
    const cz = Math.round(z / this.step) * this.step;
    if (!this.centre) {
      // First grid: fill it all at once.
      this.job = { cx, cz, row: 0 };
      this.fill(this.n);
      return;
    }
    const target = this.job ?? this.centre;
    if (target.cx !== cx || target.cz !== cz) this.job = { cx, cz, row: 0 };
    if (this.job) this.fill(ROWS_PER_FRAME);
  }

  // Fills up to `rows` rows of the back buffer; swaps it in when the grid is complete.
  fill(rows) {
    const { cx, cz } = this.job;
    const buf = this.buffers[1 - this.front];
    const { n, offsets, ground, color } = this;
    const end = Math.min(n, this.job.row + rows);
    for (let j = this.job.row; j < end; j++) {
      const z = cz + offsets[j];
      for (let i = 0; i < n; i++) {
        const x = cx + offsets[i];
        const v = j * n + i;
        const h = ground.height(x, z);
        buf.h[v] = h;
        buf.pos[v * 3] = x;
        buf.pos[v * 3 + 1] = h;
        buf.pos[v * 3 + 2] = z;
      }
    }
    // Colours need the row above for the slope, so they lag one row behind the heights.
    for (let j = Math.max(1, this.job.row); j < end; j++) {
      for (let i = 1; i < n; i++) {
        const v = j * n + i;
        const dx = offsets[i] - offsets[i - 1], dz = offsets[j] - offsets[j - 1];
        const slope = Math.hypot((buf.h[v] - buf.h[v - 1]) / dx, (buf.h[v] - buf.h[v - n]) / dz);
        ground.color(buf.h[v], slope, buf.pos[v * 3], buf.pos[v * 3 + 2], color);
        buf.col[v * 3] = color.r; buf.col[v * 3 + 1] = color.g; buf.col[v * 3 + 2] = color.b;
        if (i === 1) { buf.col[v * 3 - 3] = color.r; buf.col[v * 3 - 2] = color.g; buf.col[v * 3 - 1] = color.b; }
        if (j === 1) { const u = (v - n) * 3; buf.col[u] = color.r; buf.col[u + 1] = color.g; buf.col[u + 2] = color.b; }
      }
    }
    this.job.row = end;
    if (end < n) return;
    const geo = this.mesh.geometry;
    geo.attributes.position.array = buf.pos;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.array = buf.col;
    geo.attributes.color.needsUpdate = true;
    this.front = 1 - this.front;
    this.centre = { cx, cz };
    this.job = null;
  }
}
