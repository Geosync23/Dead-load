// Tiling 3D billows for the volumetric smoke: inverted cellular noise in three octaves.
// r: value, g: value a little nearer the sun, b: value a little higher (so relief costs no extra lookups).
import * as THREE from 'three';

/** a generator, so the work can be spread over many frames; returns the texture */
export function* bakeBillows(L, N = 64) {
  const f = new Float32Array(N * N * N);
  for (const [C, amp] of [[5, .56], [10, .29], [21, .15]]) {
    const pt = new Float32Array(C * C * C * 3); for (let i = 0; i < pt.length; i++) pt[i] = .25 + Math.random() * .5;
    for (let z = 0; z < N; z++) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const px = x / N * C, py = y / N * C, pz = z / N * C, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz), sx = px - ix < .5 ? -1 : 0, sy = py - iy < .5 ? -1 : 0, sz = pz - iz < .5 ? -1 : 0; let best = 9;
        for (let c = 0; c < 2; c++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
          const cx = ix + sx + a, cy = iy + sy + b, cz = iz + sz + c, o = (((cz + C) % C * C + (cy + C) % C) * C + (cx + C) % C) * 3;
          const dx = cx + pt[o] - px, dy = cy + pt[o + 1] - py, dz = cz + pt[o + 2] - pz, d = dx * dx + dy * dy + dz * dz; if (d < best) best = d;
        }
        f[(z * N + y) * N + x] += amp * Math.max(0, 1 - best * 1.15);
      }
      if (z % 4 === 3) yield;
    }
  }
  let lo = 9, hi = 0; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const M = N - 1, mix = (a, b, t) => a + (b - a) * t, g = (a, b, c) => f[((c & M) * N + (b & M)) * N + (a & M)];
  const at = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = x - X, v = y - Y;
    const plane = z => mix(mix(g(X, Y, z), g(X + 1, Y, z), u), mix(g(X, Y + 1, z), g(X + 1, Y + 1, z), u), v); return mix(plane(Z), plane(Z + 1), z - Z);
  };
  const d = new Uint8Array(N * N * N * 4), k = 255 / (hi - lo), R = 3.2;
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = ((z * N + y) * N + x) * 4; d[o] = (f[o / 4] - lo) * k; d[o + 1] = (at(x + L.x * R, y + L.y * R, z + L.z * R) - lo) * k; d[o + 2] = (g(x, y + 3, z) - lo) * k; d[o + 3] = 255; }
    if (z % 4 === 3) yield;
  }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
