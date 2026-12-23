// How deep under a slab is a point? One coarse occupancy grid per storey plus a distance transform, evaluated once per vertex.
// Works for any plan (towers with a gap, hollow gates, open decks) and never changes at run time, so breaking off cannot pop the shading.
const CELL = 0.8, N = 64, HALF = N * CELL / 2;                       // 51 x 51 m
export function createCover() {
  let floors = [0], grids = [];
  const storey = y => { let f = 0; while (f + 1 < floors.length && floors[f + 1] <= y + 0.12) f++; return f; };
  return {
    storey,
    /** boxes: [x0,y0,z0,x1,y1,z1] of flat pieces */
    build(fl, boxes) {
      floors = fl; grids = fl.map(() => null);
      for (const b of boxes) {
        let f = 0, best = 1e9; for (let i = 0; i < fl.length; i++) { const d = Math.abs(fl[i] - b[4]); if (d < best) { best = d; f = i; } } if (best > 0.7) continue;
        const g = grids[f] ??= new Float32Array(N * N), c = v => Math.min(N - 1, Math.max(0, Math.floor((v + HALF) / CELL)));
        for (let j = c(b[2] + 0.15); j <= c(b[5] - 0.15); j++) for (let i = c(b[0] + 0.15); i <= c(b[3] - 0.15); i++) g[j * N + i] = 99;
      }
      for (const g of grids) if (g) {                                // two-pass chamfer: metres to the nearest open cell
        const D = CELL * Math.SQRT2, at = (i, j) => i < 0 || j < 0 || i >= N || j >= N ? 0 : g[j * N + i];
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j * N + i] = Math.min(g[j * N + i], at(i - 1, j) + CELL, at(i, j - 1) + CELL, at(i - 1, j - 1) + D, at(i + 1, j - 1) + D);
        for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) g[j * N + i] = Math.min(g[j * N + i], at(i + 1, j) + CELL, at(i, j + 1) + CELL, at(i + 1, j + 1) + D, at(i - 1, j + 1) + D);
      }
    },
    /** 0 open air .. 1 deep inside */
    at(x, y, z) {
      const g = grids[storey(y) + 1]; if (!g) return 0;
      const u = (x + HALF) / CELL - 0.5, v = (z + HALF) / CELL - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
      const a = u - i, b = v - j, o = j * N + i, d = (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + N] * (1 - a) + g[o + N + 1] * a) * b;
      const t = Math.min(1, Math.max(0, (d - 0.5) / 5.0)); return t * t * (3 - 2 * t);
    },
  };
}
