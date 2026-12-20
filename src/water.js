// The ocean moves in whole cells, so its vertex lattice stays fixed in world space.
export const OCEAN_SIZE = 3600;
export const OCEAN_CELLS = 64;
export const WATER_STEP = OCEAN_SIZE / OCEAN_CELLS;

export const waveShader = `
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  transformed.y += sin(wp.x * 0.045 + uTime * 1.1) * 1.2 + cos(wp.z * 0.037 + uTime * 0.8)
    + sin((wp.x + wp.z) * 0.09 + uTime * 1.7) * 0.45;`;

// Same displacement as the vertex shader above, evaluated only at grid corners.
function wave(x, z, t) {
  return Math.sin(x * 0.045 + t * 1.1) * 1.2 + Math.cos(z * 0.037 + t * 0.8)
    + Math.sin((x + z) * 0.09 + t * 1.7) * 0.45;
}

// Interpolate the actual PlaneGeometry triangle under the hull or foam. Sampling the
// smooth wave directly would put the foam several units above or below the surface.
export function waterHeight(x, z, t) {
  const x0 = Math.floor(x / WATER_STEP) * WATER_STEP;
  const z0 = Math.floor(z / WATER_STEP) * WATER_STEP;
  const x1 = x0 + WATER_STEP, z1 = z0 + WATER_STEP;
  const u = (x - x0) / WATER_STEP, v = (z - z0) / WATER_STEP;
  const a = wave(x1, z0, t), b = wave(x0, z1, t);
  return u + v <= 1
    ? (1 - u - v) * wave(x0, z0, t) + u * a + v * b
    : (u + v - 1) * wave(x1, z1, t) + (1 - v) * a + (1 - u) * b;
}
