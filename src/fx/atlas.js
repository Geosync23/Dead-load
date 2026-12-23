// Procedural puff atlas for dust / smoke: 2x2 cells of cauliflower-like billows.
// RG = view-space normal of the billow surface, B = cavity shading, A = density.
import * as THREE from 'three';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function makePuffAtlas(cell = 192) {
  const N = cell * 2, data = new Uint8Array(N * N * 4), rand = rng(77);
  const LAT = 64, lat = new Float32Array(LAT * LAT).map(() => rand());
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (i, j) => lat[(j & 63) * LAT + (i & 63)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const H = new Float32Array(cell * cell);
  for (let q = 0; q < 4; q++) {
    // a cluster of overlapping spheres gives the billow its lobes
    const S = [[0, 0, .5]];
    for (let i = 0; i < 17; i++) {
      const a = rand() * 6.283, r = .16 + rand() * .42, s = .34 - r * .28 + rand() * .1;
      S.push([Math.cos(a) * r, Math.sin(a) * r, s]);
    }
    const off = q * 17.3;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      let u = (x + .5) / cell * 2 - 1, v = (y + .5) / cell * 2 - 1;
      const wu = (noise(u * 5 + off, v * 5) - .5) * .17 + (noise(u * 12 + off, v * 12 + 9) - .5) * .08;
      const wv = (noise(u * 5 + 31, v * 5 + off) - .5) * .17 + (noise(u * 12 + 5, v * 12 + off) - .5) * .08;
      u += wu; v += wv;
      let h = 0;
      for (const [sx, sy, sr] of S) {
        const d2 = (u - sx) * (u - sx) + (v - sy) * (v - sy), k = sr * sr - d2;
        if (k > 0) { const z = Math.sqrt(k) + (.5 - Math.hypot(sx, sy)) * .25; if (z > h) h = z; }
      }
      h += (noise(u * 7 + off, v * 7) - .5) * .05;
      H[y * cell + x] = Math.max(0, h);
    }
    for (let pass = 0; pass < 2; pass++) for (const st of [1, cell]) { // two box blurs: vapour, not rock
      const T = H.slice(); for (let i = 5 * st; i < H.length - 5 * st; i++) { let a = 0; for (let k = -4; k <= 4; k++) a += T[i + k * st]; H[i] = a / 9; }
    }
    const ox = (q & 1) * cell, oy = (q >> 1) * cell;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const g = (i, j) => H[Math.min(cell - 1, Math.max(0, j)) * cell + Math.min(cell - 1, Math.max(0, i))];
      const h = g(x, y), e = 2, sc = cell / (2 * e * 2) * .9;
      let nx = -(g(x + e, y) - g(x - e, y)) * sc, ny = -(g(x, y + e) - g(x, y - e)) * sc;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= l; ny *= l;
      const blur = (g(x + 9, y) + g(x - 9, y) + g(x, y + 9) + g(x, y - 9)) / 4;
      const u = (x + .5) / cell * 2 - 1, v = (y + .5) / cell * 2 - 1, rad = Math.sqrt(u * u + v * v);
      let a = Math.min(1, h * 1.9); a *= a * (3 - 2 * a);
      a *= Math.min(1, Math.max(0, (1 - rad) / .45));      // guaranteed clear at the cell edge
      const o = ((oy + y) * N + ox + x) * 4;
      data[o] = 127.5 + nx * 127; data[o + 1] = 127.5 + ny * 127;
      data[o + 2] = 255 * Math.min(1, Math.max(0, .72 + (h - blur) * 5));
      data[o + 3] = 255 * a;
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
