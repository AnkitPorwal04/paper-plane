// Height maps of instanced island geometry, for keeping the plane out of the hills.
// A field covers the unit-space square [-extent, extent]² in x/z with (n+1)² samples; each sample holds the highest
// triangle surface above it, or -Infinity where there is no land. Built once per geometry by rasterising its triangles.
export function heightField(geometry, extent = 1.5, n = 64) {
  const stride = n + 1;
  const data = new Float32Array(stride * stride).fill(-Infinity);
  const p = geometry.attributes.position.array;
  const index = geometry.index?.array;
  const tris = index ? index.length / 3 : p.length / 9;
  const toGrid = (v) => ((v + extent) / (2 * extent)) * n;
  const vertex = (t, k) => (index ? index[t * 3 + k] : t * 3 + k) * 3;
  for (let t = 0; t < tris; t++) {
    const a = vertex(t, 0), b = vertex(t, 1), c = vertex(t, 2);
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue; // vertical face: its edges are covered by neighbours
    const i0 = Math.max(0, Math.ceil(toGrid(Math.min(ax, bx, cx))));
    const i1 = Math.min(n, Math.floor(toGrid(Math.max(ax, bx, cx))));
    const j0 = Math.max(0, Math.ceil(toGrid(Math.min(az, bz, cz))));
    const j1 = Math.min(n, Math.floor(toGrid(Math.max(az, bz, cz))));
    for (let j = j0; j <= j1; j++) {
      const z = -extent + (2 * extent * j) / n;
      for (let i = i0; i <= i1; i++) {
        const x = -extent + (2 * extent * i) / n;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        const y = u * ay + v * by + w * cy;
        if (y > data[j * stride + i]) data[j * stride + i] = y;
      }
    }
  }
  // Thin props (lollipop discs, sticks) can fall between samples: also mark every vertex at its nearest sample.
  for (let v = 0; v < p.length; v += 3) {
    const i = Math.round(toGrid(p[v]));
    const j = Math.round(toGrid(p[v + 2]));
    if (i < 0 || j < 0 || i > n || j > n) continue;
    if (p[v + 1] > data[j * stride + i]) data[j * stride + i] = p[v + 1];
  }
  return { extent, n, data };
}

// Conservative height at unit-space (x, z): the highest of the four surrounding samples, so slopes never
// read lower than they are. -Infinity off the land.
export function sampleField(field, x, z) {
  const { extent, n, data } = field;
  const gx = ((x + extent) / (2 * extent)) * n;
  const gz = ((z + extent) / (2 * extent)) * n;
  if (gx < 0 || gz < 0 || gx > n || gz > n) return -Infinity;
  const i = Math.min(n - 1, Math.floor(gx));
  const j = Math.min(n - 1, Math.floor(gz));
  const s = n + 1;
  return Math.max(data[j * s + i], data[j * s + i + 1], data[(j + 1) * s + i], data[(j + 1) * s + i + 1]);
}
