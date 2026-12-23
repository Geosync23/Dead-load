// Procedural tiling textures. Generated once at start-up with typed arrays (no canvas, no network).
import * as THREE from 'three';

/** small deterministic PRNG (mulberry32) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

function makeTex(data, n, aniso) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** tiling fbm value-noise field in 0..1 (normalised to its own min/max) */
function fbm(n, seed, freq, oct, gain = 0.5) {
  const out = new Float32Array(n * n), r = rng(seed);
  let amp = 1;
  for (let o = 0; o < oct; o++) {
    const f = freq << o, g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const ix = new Int32Array(n), fx = new Float32Array(n);
    for (let x = 0; x < n; x++) { const u = x * f / n; ix[x] = Math.floor(u); const w = u - ix[x]; fx[x] = w * w * (3 - 2 * w); }
    for (let y = 0; y < n; y++) {
      const y0 = ix[y] * f, y1 = ((ix[y] + 1) % f) * f, wy = fx[y];
      for (let x = 0; x < n; x++) {
        const x0 = ix[x], x1 = (x0 + 1) % f, wx = fx[x];
        const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * wx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * wx;
        out[y * n + x] += (a + (b - a) * wy) * amp;
      }
    }
    amp *= gain;
  }
  let lo = 1e9, hi = -1e9;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

/** tiling voronoi: calls cb(index, f1, f2, id, edgeDistance), distances in cell units */
function voronoi(n, cells, seed, jitter, warp, cb) {
  const r = rng(seed), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = 0.5 + (r() - 0.5) * jitter; py[i] = 0.5 + (r() - 0.5) * jitter; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x;
    let u = x * cells / n, v = y * cells / n;
    if (warp) { u += (warp[k] - 0.5) * warp.amt; v += (warp[(k * 1 + n * (n >> 1) + (n >> 2)) % (n * n)] - 0.5) * warp.amt; }
    const cx = Math.floor(u), cy = Math.floor(v);
    let d1 = 9, d2 = 9, id = 0, ax = 0, ay = 0, bx = 0, by = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j, q = ((gy % cells + cells) % cells) * cells + ((gx % cells + cells) % cells);
      const dx = gx + px[q] - u, dy = gy + py[q] - v, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; bx = ax; by = ay; d1 = d; id = q; ax = dx; ay = dy; } else if (d < d2) { d2 = d; bx = dx; by = dy; }
    }
    // distance to the bisector between nearest and second nearest = crack-line distance
    const ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1;
    const edge = Math.abs(((ax + bx) * ex + (ay + by) * ey) * 0.5 / l);
    cb(k, Math.sqrt(d1), Math.sqrt(d2), id, edge);
  }
}

let cache = null;
/**
 * noise : R,G,B = three independent fbm fields of rising base frequency, A = streaky/grain
 * agg   : RG = tangent normal of pebbles, B = stone mask, A = per stone tint
 * crack : R = distance to coarse crack network, G = distance to fine network, B = coarse cell id, A = spread noise
 */
export function getTextures() {
  if (cache) return cache;
  const u8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));

  let n = 256;
  const a = fbm(n, 11, 4, 5, 0.55), b = fbm(n, 23, 8, 4, 0.6), c = fbm(n, 37, 16, 4, 0.7), d = fbm(n, 51, 64, 2, 0.8);
  let data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { data[i * 4] = u8(a[i]); data[i * 4 + 1] = u8(b[i]); data[i * 4 + 2] = u8(c[i]); data[i * 4 + 3] = u8(d[i]); }
  const noise = makeTex(data, n, 4);

  n = 512;
  const h = new Float32Array(n * n), mask = new Float32Array(n * n), tint = new Float32Array(n * n);
  const warp = fbm(n, 5, 16, 3); warp.amt = 1.1;
  const r = rng(77), rad = [], ti = [];
  for (let i = 0; i < 24 * 24; i++) { rad.push(r() < 0.22 ? 0 : 0.2 + r() * 0.24); ti.push(r()); }
  voronoi(n, 24, 7, 0.75, warp, (k, f1, f2, id, e) => {
    const R = rad[id], q = R ? Math.max(0, 1 - f1 / R) : 0, m = Math.min(sstep(0, 0.22, q), sstep(0.0, 0.06, e));
    h[k] = m * Math.sqrt(Math.min(1, q * 1.6)); mask[k] = m; tint[k] = ti[id];
  });
  const fine = fbm(n, 91, 64, 3, 0.7), broad = fbm(n, 92, 6, 4, 0.6);
  for (let i = 0; i < n * n; i++) h[i] = h[i] * 0.9 + fine[i] * 0.55 + broad[i] * 1.6;
  data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, X = (x + 1) % n, Y = ((y + 1) % n) * n, X0 = (x + n - 1) % n, Y0 = ((y + n - 1) % n) * n;
    let nx = -(h[y * n + X] - h[y * n + X0]) * 2.6, ny = -(h[Y + x] - h[Y0 + x]) * 2.6;
    const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l;
    data[i * 4] = u8(nx * 0.5 + 0.5); data[i * 4 + 1] = u8(ny * 0.5 + 0.5); data[i * 4 + 2] = u8(mask[i]); data[i * 4 + 3] = u8(tint[i]);
  }
  const agg = makeTex(data, n, 4);

  data = new Uint8Array(n * n * 4);
  const w2 = fbm(n, 15, 12, 4, 0.6); w2.amt = 0.9;
  const w3 = fbm(n, 16, 24, 3, 0.6); w3.amt = 0.8;
  voronoi(n, 7, 3, 0.95, w2, (k, f1, f2, id, e) => { data[k * 4] = u8(Math.min(1, e * 2.4)); data[k * 4 + 2] = (id * 97) & 255; });
  voronoi(n, 20, 4, 0.95, w3, (k, f1, f2, id, e) => { data[k * 4 + 1] = u8(Math.min(1, e * 2.4)); });
  const sp = fbm(n, 19, 5, 4, 0.55);
  for (let i = 0; i < n * n; i++) data[i * 4 + 3] = u8(sp[i]);
  const crack = makeTex(data, n, 4);

  return (cache = { noise, agg, crack });
}
