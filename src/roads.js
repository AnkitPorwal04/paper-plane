// One winding licorice road per tile column. Absolute stripe positions keep roads
// fixed when the player crosses a tile boundary, including at negative coordinates.
import * as THREE from 'three';

const TILE = 420; // column width; roadX takes the west edge
const HALF_W = 7; // road half width
const STRIPE = 12; // red / nearly-black cross stripe length
const RISE = 1.1; // road top above the ground it follows
const MIN_Y = 4; // clamp over water, above the 2.65 wave peaks
const WALL_Y = -2; // bridge side walls drop to below the water line
const REACH = 1800; // coverage radius around the tile centre (focus is at most ~297 from it)
const MAX_ROWS = Math.ceil(2 * REACH / STRIPE) + 2;
const MAX_COLS = Math.ceil(2 * REACH / TILE) + 1;
const VERTS_PER_STRIPE = 12; // top quad 4, two wall quads 4 each
const RED = new THREE.Color(0xd21f2b);
const LICORICE = new THREE.Color(0x191013);
const WALL_SHADE = 0.55; // walls are the stripe colour, darkened

// Centre x of the road in the column whose west edge is x0, at world z.
export function roadX(x0, z) {
  return x0 + 210 + 65 * Math.sin(z * 0.006 + x0 * 0.012) + 22 * Math.sin(z * 0.013 + x0 * 0.005);
}

export class Roads {
  // height: (x, z) => ground height, the scene's ground function.
  constructor(parent, height) {
    this.height = height;
    const maxVerts = MAX_ROWS * MAX_COLS * VERTS_PER_STRIPE;
    this.pos = new Float32Array(maxVerts * 3);
    this.col = new Float32Array(maxVerts * 3);
    // Each stripe can have three quads. Pack only the visible ones; reuse the index buffer.
    const index = new Uint16Array(maxVerts / 4 * 6);
    for (let v = 0, n = 0; v < maxVerts; v += 4) {
      index[n++] = v; index[n++] = v + 2; index[n++] = v + 1;
      index[n++] = v; index[n++] = v + 3; index[n++] = v + 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
      vertexColors: true, flatShading: true, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.tx = NaN;
    this.tz = NaN;
  }

  // Rebuilds only when the focus moves to another tile; the coverage grid is world anchored, so between rebuilds
  // the roads stay exactly where they are.
  update(x, z) {
    const tx = (Math.floor(x / TILE) + 0.5) * TILE;
    const tz = (Math.floor(z / TILE) + 0.5) * TILE;
    if (tx === this.tx && tz === this.tz) return;
    this.tx = tx;
    this.tz = tz;
    this.rebuild(tx, tz);
  }

  // Count the bridge as ground for low flights, with room for the plane's wings.
  surfaceHeight(x, z, ground) {
    const centre = roadX(Math.floor(x / TILE) * TILE, z);
    return Math.abs(x - centre) <= HALF_W + 3 ? Math.max(ground + RISE, MIN_Y) : ground;
  }

  rebuild(tx, tz) {
    const { pos, col, height } = this;
    let v = 0;
    const colFrom = Math.floor((tx - REACH) / TILE);
    const colTo = Math.floor((tx + REACH) / TILE);
    for (let k = colFrom; k <= colTo; k++) {
      const x0 = k * TILE;
      // The centreline can bend 87 units towards the player. Bound the visible
      // run once per column, then reuse the preceding stripe's two edge samples.
      const dx = Math.max(0, Math.abs(x0 + TILE / 2 - tx) - 87 - HALF_W);
      const reachZ = Math.sqrt(REACH * REACH - dx * dx);
      const first = Math.floor((tz - reachZ) / STRIPE);
      const end = Math.ceil((tz + reachZ) / STRIPE);
      let z0 = first * STRIPE, cx0 = roadX(x0, z0);
      let yl0 = Math.max(height(cx0 - HALF_W, z0) + RISE, MIN_Y);
      let yr0 = Math.max(height(cx0 + HALF_W, z0) + RISE, MIN_Y);
      for (let i = first; i < end; i++) {
        const z1 = z0 + STRIPE, cx1 = roadX(x0, z1);
        const xl0 = cx0 - HALF_W, xl1 = cx1 - HALF_W, xr0 = cx0 + HALF_W, xr1 = cx1 + HALF_W;
        const yl1 = Math.max(height(xl1, z1) + RISE, MIN_Y);
        const yr1 = Math.max(height(xr1, z1) + RISE, MIN_Y);
        const { r, g, b } = i & 1 ? RED : LICORICE;
        put(pos, col, v++, xl0, yl0, z0, r, g, b);
        put(pos, col, v++, xr0, yr0, z0, r, g, b);
        put(pos, col, v++, xr1, yr1, z1, r, g, b);
        put(pos, col, v++, xl1, yl1, z1, r, g, b);
        const wr = r * WALL_SHADE, wg = g * WALL_SHADE, wb = b * WALL_SHADE;
        if (yl0 === MIN_Y || yl1 === MIN_Y) {
          put(pos, col, v++, xl0, yl0, z0, wr, wg, wb);
          put(pos, col, v++, xl1, yl1, z1, wr, wg, wb);
          put(pos, col, v++, xl1, WALL_Y, z1, wr, wg, wb);
          put(pos, col, v++, xl0, WALL_Y, z0, wr, wg, wb);
        }
        if (yr0 === MIN_Y || yr1 === MIN_Y) {
          put(pos, col, v++, xr1, yr1, z1, wr, wg, wb);
          put(pos, col, v++, xr0, yr0, z0, wr, wg, wb);
          put(pos, col, v++, xr0, WALL_Y, z0, wr, wg, wb);
          put(pos, col, v++, xr1, WALL_Y, z1, wr, wg, wb);
        }
        cx0 = cx1; z0 = z1; yl0 = yl1; yr0 = yr1;
      }
    }
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, v / 4 * 6);
    geo.boundingSphere = null;
    for (const attr of [geo.attributes.position, geo.attributes.color]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, v * 3);
      attr.needsUpdate = true;
    }
  }
}

function put(pos, col, v, x, y, z, r, g, b) {
  const j = v * 3;
  pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
  col[j] = r; col[j + 1] = g; col[j + 2] = b;
}