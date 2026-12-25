// The destructible neighbourhood. One geometry source (Builder tagged with owners by city.js), two meshes:
//   asleep : the houses and street things as part of the scenery, same material and cost as the rest of the city
//   awake  : whatever has been hit. Facades are cut along the simulation's panels, every part hangs on its chunk (or thing slot) and moves in the
//            vertex shader; it casts dynamic shadows and leaves the baked city shadow.
// Waking = degenerate the owner's triangles in the asleep index, append its prepared parts to the awake batch. No per-frame work besides that.
import * as THREE from 'three';
import { Builder, C } from './builder.js';
import { HOOD } from '../shared/hood.js';
import { OWN_THING } from './city.js';
import { U } from './materials/glsl.js';
import { MODELS } from './props.js';
import { rng } from './materials/textures.js';
import { makeCityMaterial, makeHoodDepth } from './materials/cityMaterial.js';

const NS = HOOD.structures.length, KERB = 0.13, SKIN = 0.32;                    // SKIN: masonry thickness given to a facade where it tears
const ATTR = [['position', Float32Array, 3, false], ['aN', Int8Array, 4, true], ['aCol', Uint8Array, 4, true], ['aUV', Float32Array, 2, false], ['aB', Int16Array, 4, false], ['aH', Uint16Array, 4, false]];

/** split a polygon of [x,y,z,u,v,ao] vertices by the plane axis a = c */
function split(poly, a, c) {
  const L = [], R = [];
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], d = p[a] - c, e = q[a] - c;
    if (d <= 1e-5) L.push(p); if (d >= -1e-5) R.push(p);
    if ((d > 1e-5 && e < -1e-5) || (d < -1e-5 && e > 1e-5)) { const t = d / (d - e), m = p.map((v, k) => v + (q[k] - v) * t); m[a] = c; L.push(m); R.push(m); } }
  return [L, R];
}
class Out {
  constructor() { this.a = ATTR.map(() => []); this.i = []; }
  get n() { return this.a[0].length / 3; }
  vert(x, y, z, n, col, ao, u, v, b, h) { const a = this.a, i = a[0].length / 3; a[0].push(x, y, z); a[1].push(...n); a[2].push(col[0], col[1], col[2], ao); a[3].push(u, v); a[4].push(...b); a[5].push(...h); return i; }
  done() { return { n: this.n, a: ATTR.map(([, T], k) => new T(this.a[k])), i: new Uint32Array(this.i) }; }
}

export function createHood(scene, city, chunks, rebake) {
  const src = city.hood, asleep = city.group.getObjectByName('hood'), index = asleep.geometry.index, pristine = index.array.slice(); index.setUsage(THREE.DynamicDrawUsage);
  // triangles per owner
  const tri = new Map(); for (let t = 0; t < src.i.length; t += 3) { const o = src.o[src.i[t]]; if (!o) continue; let l = tri.get(o); if (!l) tri.set(o, l = []); l.push(t); }
  const mat = makeCityMaterial({ hood: true }), awake = new THREE.Mesh(new THREE.BufferGeometry(), mat); awake.name = 'awake'; awake.customDepthMaterial = makeHoodDepth();
  awake.castShadow = awake.receiveShadow = true; awake.frustumCulled = false; awake.matrixAutoUpdate = false; awake.visible = false; city.group.add(awake);
  let built = null, on = new Uint8Array(NS), things = [], ranges = new Map(), nv = 0, ni = 0, capV = 0, capI = 0, jobs = [], bakeAt = 0, dirty = false, clock = 0, moved = false; const cache = new Map(), extent = [];

  // ------------------------------------------------------------------ facades -> parts
  function prepare(k) {
    const s = built.structures[k], cuts = built.cuts[k], key = k + ':' + (s.last - s.first) + ':' + cuts.x.map(v => v.toFixed(2)) + cuts.z.map(v => v.toFixed(2)); if (cache.get(k)?.key === key) return cache.get(k).part;
    const H = HOOD.structures[k], F = H.floors, roof = F[F.length - 1], P = src.p, out = new Out(), list = tri.get(1 + k) || [], nC = s.last - s.first + 1, lo = chunks.lo, hi = chunks.hi;
    const planes = [cuts.x.slice(1, -1), F.slice(1, -1), cuts.z.slice(1, -1)];
    const slab = Uint8Array.from({ length: nC }, (_, i) => { const c = (s.first + i) * 3; return hi[c + 1] - lo[c + 1] < 0.8 ? 1 : 0; });
    const nearest = (x, y, z) => { let best = 0, bd = 1e9; const top = y > roof - 0.1;
      for (let i = 0; i < nC; i++) { const c = (s.first + i) * 3, dx = Math.max(lo[c] - x, x - hi[c], 0), dy = Math.max(lo[c + 1] - y, y - hi[c + 1], 0), dz = Math.max(lo[c + 2] - z, z - hi[c + 2], 0), mx = (lo[c] + hi[c]) / 2 - x, my = (lo[c + 1] + hi[c + 1]) / 2 - y, mz = (lo[c + 2] + hi[c + 2]) / 2 - z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.04 * Math.sqrt(mx * mx + my * my + mz * mz) + (!!slab[i] === top ? 0 : 0.7); if (d < bd) { bd = d; best = i; } } return best; };
    // gather objects: a primitive or an explicit group
    const groups = new Map(); for (const t of list) { const g = src.g[src.i[t]]; let l = groups.get(g); if (!l) groups.set(g, l = []); l.push(t); }
    const vtx = v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2], src.uv[v * 2], src.uv[v * 2 + 1], src.c[v * 4 + 3]];
    for (const [g, ts] of groups) {
      const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const t of ts) for (let q = 0; q < 3; q++) { const v = src.i[t + q] * 3; for (let d = 0; d < 3; d++) { a[d] = Math.min(a[d], P[v + d]); b[d] = Math.max(b[d], P[v + d]); } }
      if (src.whole.has(g) || (b[0] - a[0] < 1.7 && b[2] - a[2] < 1.7 && b[1] - a[1] < 2.7)) {                   // stays in one piece
        const id = nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), map = new Map();
        for (const t of ts) for (let q = 0; q < 3; q++) { const v = src.i[t + q]; let i = map.get(v); if (i === undefined) { i = out.vert(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], src.n.slice(v * 4, v * 4 + 4), src.c.slice(v * 4, v * 4 + 3), src.c[v * 4 + 3], src.uv[v * 2], src.uv[v * 2 + 1], src.b.slice(v * 4, v * 4 + 4), [id, 0, k, 0]); map.set(v, i); } out.i.push(i); }
        if (ts.length === 2) { const c0 = src.n[src.i[ts[0]] * 4 + 3]; if (c0 === C.WINDOW || c0 === C.SHOP) for (const t of ts) inside([0, 1, 2].map(q => vtx(src.i[t + q])), src.i[t], id); }
        continue;
      }
      for (const t of ts) {
        const v0 = src.i[t], code = src.n[v0 * 4 + 3], flat = [1, 2].every(q => [0, 1, 2].every(d => src.n[src.i[t + q] * 4 + d] === src.n[v0 * 4 + d])), ny = Math.abs(src.n[v0 * 4 + 1]); let polys = [[0, 1, 2].map(q => vtx(src.i[t + q]))]; const cut = [];
        for (let ax = 0; ax < 3; ax++) for (const c of planes[ax]) { const next = []; let hit = false; for (const p of polys) { let l = 1e9, h = -1e9; for (const q of p) { l = Math.min(l, q[ax]); h = Math.max(h, q[ax]); } if (l < c - 0.02 && h > c + 0.02) { hit = true; const [A, B] = split(p, ax, c); if (A.length > 2) next.push(A); if (B.length > 2) next.push(B); } else next.push(p); } polys = next; if (hit) cut.push([ax, c]); }
        for (const p of polys) {
          const m = [0, 1, 2].map(d => p.reduce((q, w) => q + w[d], 0) / p.length), id = nearest(...m), n = src.n.slice(v0 * 4, v0 * 4 + 4), col = src.c.slice(v0 * 4, v0 * 4 + 3), bb = src.b.slice(v0 * 4, v0 * 4 + 4), h = [id, 0, k, 0];
          const nn = flat ? null : p.map(w => { let bd = 1e9, bv = v0; for (let q = 0; q < 3; q++) { const v = src.i[t + q], d = Math.hypot(P[v * 3] - w[0], P[v * 3 + 1] - w[1], P[v * 3 + 2] - w[2]); if (d < bd) { bd = d; bv = v; } } return src.n.slice(bv * 4, bv * 4 + 4); });
          const base = out.n; p.forEach((w, q) => out.vert(w[0], w[1], w[2], nn ? nn[q] : n, col, w[5], w[3], w[4], bb, h)); for (let q = 1; q + 1 < p.length; q++) out.i.push(base, base + q, base + q + 1);
          if (code === C.WINDOW || code === C.SHOP) { if (ny < 40) inside(p, v0, id); }
          else if (cut.length && ny < 40 && code !== C.CLOTH) flaps(p, n, col, bb, h, m, cut, code);
        }
      }
    }
    /** a few pieces of furniture per storey, rigidly on their floor plate: only ever seen once a house is open */
    function furnish() {
      if (H.kind === 'canopy') return; const r = rng(977 + k * 31), b = new Builder(), at = []; const X = cuts.x, Z = cuts.z, SZ = { bed: [1.6, 0.6, 2.05], sofa: [2.0, 0.8, 0.9], table: [1.3, 0.75, 0.85], shelf: [1.1, 2.0, 0.35], cabinet: [1.4, 0.9, 0.5], fridge: [0.7, 1.8, 0.7], plant: [0.6, 1.2, 0.6], tv: [1.5, 1.1, 0.4], chair: [0.55, 0.95, 0.55] };
      for (let f = 0; f + 1 < F.length; f++) for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) {
        const edge = i === 0 ? 0 : i + 2 === X.length ? 1 : j === 0 ? 2 : j + 2 === Z.length ? 3 : -1; if (edge < 0 || r() < 0.22) continue; const list = f || H.kind !== 'house' ? ['bed', 'sofa', 'cabinet', 'shelf', 'tv', 'table', 'fridge', 'plant'] : ['shelf', 'shelf', 'table', 'cabinet', 'plant'], type = list[Math.floor(r() * list.length)], off = 0.42 + SZ[type][2] / 2 + (type === 'table' ? 0.8 : 0);
        const x = edge === 0 ? X[0] + off : edge === 1 ? X[X.length - 1] - off : (X[i] + X[i + 1]) / 2 + (r() - 0.5) * 0.8, z = edge === 2 ? Z[0] + off : edge === 3 ? Z[Z.length - 1] - off : (Z[j] + Z[j + 1]) / 2 + (r() - 0.5) * 0.8, ry = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][edge], v0 = b.p.length / 3;
        // the floor under storey f is the top of plate f-1; on the ground floor it is the lowest wall that carries it
        let id = 0, bd = 1e9; for (let c = 0; c < nC; c++) { const q = (s.first + c) * 3, d = Math.abs((lo[q] + hi[q]) / 2 - x) + Math.abs((lo[q + 2] + hi[q + 2]) / 2 - z) + Math.abs(f ? hi[q + 1] - F[f] : lo[q + 1] - F[0]) * 6 + (f && !slab[c] ? 50 : 0); if (d < bd) { bd = d; id = c; } }
        const put = (t, dx, dz, a) => { const g = SZ[t], cx = Math.cos(ry), sx = Math.sin(ry); b.push(x + dx * cx + dz * sx, F[f] + 0.005, z - dx * sx + dz * cx, ry + a); MODELS[t](b, g, r(), r); b.pop(); }; put(type, 0, 0, 0); if (type === 'table') { put('chair', -0.3, 0.75, Math.PI); put('chair', 0.3, -0.75, 0); }
        at.push([v0, b.p.length / 3, id]); }
      const base = out.n; for (const [v0, v1, id] of at) for (let v = v0; v < v1; v++) { const n = b.n.slice(v * 4, v * 4 + 4); if (n[3] === C.WINDOW || n[3] === C.LAMP) n[3] = C.MATTE; out.vert(b.p[v * 3], b.p[v * 3 + 1], b.p[v * 3 + 2], n, b.c.slice(v * 4, v * 4 + 3), b.c[v * 4 + 3] * 0.62, b.uv[v * 2], b.uv[v * 2 + 1], [src.b[src.i[list[0]] * 4], src.b[src.i[list[0]] * 4 + 1], src.b[src.i[list[0]] * 4 + 2], 7], [id, 0, k, 0]); } for (const q of b.i) out.i.push(q + base);
    }
    /** torn edges: masonry as deep as the wall, brick showing behind render */
    function flaps(p, n, col, bb, h, m, cut, code) {
      const c = code === C.BRICK ? col.map(v => v * 0.86) : code === C.METAL || code === C.WOOD ? col.map(v => v * 0.7) : H.kind === 'house' ? [158, 96, 70] : [150, 146, 138], cc = code === C.METAL || code === C.WOOD ? code : H.kind === 'house' ? C.BRICK : C.STONE, d = n.map(v => v / 127 * -SKIN);
      for (let q = 0; q < p.length; q++) { const A = p[q], B = p[(q + 1) % p.length]; const hit = cut.find(([ax, v]) => Math.abs(A[ax] - v) < 1e-4 && Math.abs(B[ax] - v) < 1e-4); if (!hit) continue; const [ax, v] = hit, sg = m[ax] < v ? 1 : -1, N = [0, 0, 0, cc]; N[ax] = 127 * sg;
        const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); if (len < 0.01) continue; const up = ax !== 1, u = up ? [0, A[1], 0, B[1], SKIN, B[1], SKIN, A[1]] : [0, 0, len, 0, len, SKIN, 0, SKIN];
        const Q = [A, B, [B[0] + d[0], B[1] + d[1], B[2] + d[2]], [A[0] + d[0], A[1] + d[1], A[2] + d[2]]], i = out.n; Q.forEach((w, j) => out.vert(w[0], w[1], w[2], N, c, 235, u[j * 2], u[j * 2 + 1], bb, h));
        // winding so that the face looks along N
        const e = [0, 1, 2].map(j => Q[1][j] - Q[0][j]), f = [0, 1, 2].map(j => Q[3][j] - Q[0][j]), cr = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; cr[ax] * sg > 0 ? out.i.push(i, i + 1, i + 2, i, i + 2, i + 3) : out.i.push(i, i + 2, i + 1, i, i + 3, i + 2); }
    }
    /** the same window seen from the room: daylight on the inner face of the wall panel */
    function inside(p, v0, id) {
      const c = (s.first + id) * 3, nx = src.n[v0 * 4], nz = src.n[v0 * 4 + 2]; if (slab[id] || Math.abs(src.n[v0 * 4 + 1]) > 40) return; const ax = Math.abs(nx) > Math.abs(nz) ? 0 : 2, sg = (ax ? nz : nx) > 0 ? 1 : -1; if (hi[c + ax] - lo[c + ax] > 0.6) return;
      const at = sg > 0 ? lo[c + ax] - 0.012 : hi[c + ax] + 0.012, N = [0, 0, 0, src.n[v0 * 4 + 3]]; N[ax] = -127 * sg; const base = out.n;
      for (const w of p) { const q = w.slice(0, 3); q[ax] = at; for (let d = 0; d < 3; d++) if (d !== ax) q[d] = Math.min(hi[c + d] - 0.03, Math.max(lo[c + d] + 0.03, q[d])); out.vert(q[0], q[1], q[2], N, src.c.slice(v0 * 4, v0 * 4 + 3), 255, w[3], w[4], src.b.slice(v0 * 4, v0 * 4 + 4), [id, 0, k, 1]); }
      for (let q = 1; q + 1 < p.length; q++) out.i.push(base, base + q + 1, base + q);
    }
    furnish(); const part = out.done(); cache.set(k, { key, part }); return part;
  }
  function thingPart(i) { const out = new Out(), map = new Map(); for (const t of tri.get(OWN_THING + i) || []) for (let q = 0; q < 3; q++) { const v = src.i[t + q]; let j = map.get(v); if (j === undefined) { const b = src.b.slice(v * 4, v * 4 + 4); b[2] = 0; j = out.vert(src.p[v * 3], src.p[v * 3 + 1], src.p[v * 3 + 2], src.n.slice(v * 4, v * 4 + 4), src.c.slice(v * 4, v * 4 + 3), src.c[v * 4 + 3], src.uv[v * 2], src.uv[v * 2 + 1], b, [things[i].slot, 1, 0, 0]); map.set(v, j); } out.i.push(j); } return out.done(); }

  // ------------------------------------------------------------------ awake batch
  function append(part, first) {
    const g = awake.geometry;
    if (nv + part.n > capV || ni + part.i.length > capI) { // grow: copy into bigger buffers
      const old = g, ng = new THREE.BufferGeometry(); capV = Math.max(24000, Math.ceil((nv + part.n) * 1.6)); capI = Math.max(48000, Math.ceil((ni + part.i.length) * 1.6));
      for (const [name, T, w, norm] of ATTR) { const a = new THREE.BufferAttribute(new T(capV * w), w, norm); a.setUsage(THREE.DynamicDrawUsage); if (nv) a.array.set(old.attributes[name].array.subarray(0, nv * w)); ng.setAttribute(name, a); }
      ng.setAttribute('normal', ng.attributes.aN); const ix = new THREE.BufferAttribute(new Uint32Array(capI), 1); ix.setUsage(THREE.DynamicDrawUsage); if (ni) ix.array.set(old.index.array.subarray(0, ni)); ng.setIndex(ix); awake.geometry = ng; old.dispose();
    }
    const G = awake.geometry, v0 = nv; ATTR.forEach(([name, , w], k) => { const a = G.attributes[name]; a.array.set(part.a[k], nv * w); if (name === 'aH' && first) for (let i = 0; i < part.n; i++) a.array[(nv + i) * 4] += first; a.addUpdateRange(nv * w, part.n * w); a.needsUpdate = true; });
    const ix = G.index; for (let i = 0; i < part.i.length; i++) ix.array[ni + i] = part.i[i] + nv; ix.addUpdateRange(ni, part.i.length); ix.needsUpdate = true;
    nv += part.n; ni += part.i.length; G.setDrawRange(0, ni); awake.visible = true; return [v0, nv];
  }
  function sleepOff(owner) { for (const t of tri.get(owner) || []) index.array[t] = index.array[t + 1] = index.array[t + 2] = 0; index.needsUpdate = true; dirty = true; moved = true; }
  function wake(k) { if (!built || k < 0 || on[k]) return; on[k] = 1; append(prepare(k), built.structures[k].first); sleepOff(1 + k); chunks.wakeHood(k); const b = HOOD.structures[k].box; extent.push([b[0] - 3, b[2] - 3, b[3] + 3, b[5] + 3, b[4] + 3]); }
  function stir(i) { const t = things[i]; if (t.on) return; t.on = true; ranges.set(i, append(thingPart(i), 0)); sleepOff(OWN_THING + i); const h = HOOD.things[i]; extent.push([h.p[0] - 4, h.p[2] - 4, h.p[0] + 4, h.p[2] + 4, h.p[1] + h.s[1]]); }
  /** a wrecked thing stays as a crushed heap where it was hit, no longer tied to a body */
  function crush(id, p) {
    const i = things.findIndex(q => q.id === id); if (i < 0) return; stir(i); const t = things[i], [a, b] = ranges.get(i), G = awake.geometry, pos = G.attributes.position, H = G.attributes.aH, N = G.attributes.aN, o = t.slot * 8, B = t.pose, W = new THREE.Vector3(), Q = new THREE.Quaternion(B[0], B[1], B[2], B[3]), type = HOOD.things[i].type; void o;
    let y0 = 1e9, y1 = -1e9; for (let v = a; v < b; v++) { W.fromArray(pos.array, v * 3).applyQuaternion(Q); pos.array[v * 3] = W.x + B[4]; pos.array[v * 3 + 1] = W.y + B[5]; pos.array[v * 3 + 2] = W.z + B[6]; y0 = Math.min(y0, pos.array[v * 3 + 1]); y1 = Math.max(y1, pos.array[v * 3 + 1]); W.set(N.array[v * 4], N.array[v * 4 + 1], N.array[v * 4 + 2]).applyQuaternion(Q); N.array[v * 4] = W.x; N.array[v * 4 + 1] = W.y; N.array[v * 4 + 2] = W.z; }
    const flat = type === 'tree' ? 0.5 : type === 'car' || type === 'van' ? 0.62 : type === 'digger' ? 1.1 : 0.34, s = Math.min(1, flat / Math.max(0.2, y1 - y0)), ground = Math.max(Math.abs(p?.[0] ?? 0), Math.abs(p?.[2] ?? 0)) < 33 ? 0.01 : KERB + 0.01, cx = p?.[0] ?? 0, cz = p?.[2] ?? 0, spread = type === 'tree' ? 1.25 : 1.06;
    for (let v = a; v < b; v++) { const x = pos.array[v * 3], z = pos.array[v * 3 + 2], j = Math.sin(x * 7.3 + z * 3.1) * Math.sin(z * 5.7 - x * 2.3), y = (pos.array[v * 3 + 1] - y0) * s; pos.array[v * 3] = cx + (x - cx) * spread + j * 0.10; pos.array[v * 3 + 1] = ground + y * (1 + 0.45 * j); pos.array[v * 3 + 2] = cz + (z - cz) * spread + Math.cos(x * 6.1 - z * 4.3) * 0.08; H.array[v * 4] = 0; H.array[v * 4 + 1] = 2; H.array[v * 4 + 3] = 2; }
    pos.addUpdateRange(a * 3, (b - a) * 3); H.addUpdateRange(a * 4, (b - a) * 4); N.addUpdateRange(a * 4, (b - a) * 4); pos.needsUpdate = H.needsUpdate = N.needsUpdate = true; t.dead = true; moved = true;
  }

  /** cars and the digger: crushed too, but they keep their body and go on tumbling */
  function dent(id) {
    const i = things.findIndex(q => q.id === id); if (i < 0 || things[i].dent) return; stir(i); things[i].dent = true; const [a, b] = ranges.get(i), G = awake.geometry, pos = G.attributes.position, H = G.attributes.aH; let y0 = 1e9, y1 = -1e9;
    for (let v = a; v < b; v++) { y0 = Math.min(y0, pos.array[v * 3 + 1]); y1 = Math.max(y1, pos.array[v * 3 + 1]); } const h = y1 - y0;
    for (let v = a; v < b; v++) { const x = pos.array[v * 3], y = (pos.array[v * 3 + 1] - y0) / h, z = pos.array[v * 3 + 2], j = Math.sin(x * 5.3 + z * 3.7), k = Math.sin(z * 4.9 - x * 6.1 + y * 5); pos.array[v * 3] = x + j * .07; pos.array[v * 3 + 1] = y0 + h * Math.max(0, (y < .5 ? y * .86 : .43 + (y - .5) * .36) + j * k * .045); pos.array[v * 3 + 2] = z + k * .07; H.array[v * 4 + 3] = 2; }
    pos.addUpdateRange(a * 3, (b - a) * 3); H.addUpdateRange(a * 4, (b - a) * 4); pos.needsUpdate = H.needsUpdate = true; moved = true;
  }

  return {
    asleep, awake, on, extent, get tris() { return ni / 3; }, get pending() { return jobs.length; }, prepare: k => prepare(k),
    /** a new level: everything stands again */
    load(h) {
      if (nv || dirty) { index.array.set(pristine); index.clearUpdateRanges(); index.needsUpdate = true; dirty = true; bakeAt = 0; }
      nv = ni = 0; awake.visible = false; awake.geometry.setDrawRange(0, 0); on.fill(0); ranges.clear(); extent.length = 0; built = h && h.structures?.length === NS ? h : null;
      if (built) built.cuts.forEach((c, k) => U.uCell.value[k].set(c.x[0], c.x[1] - c.x[0], c.z[0], c.z[1] - c.z[0]));
      things = (built?.things || []).map(t => ({ ...t, on: false, dead: false, pose: [0, 0, 0, 1, 0, 0, 0] })); jobs = built ? HOOD.structures.map((_, k) => k) : []; clock = 0;
    },
    event(ev) { if (!built) return; if (ev.e === 'hood' && ev.on !== false) wake(typeof ev.id === 'number' ? ev.id : HOOD.structures.findIndex(q => q.id === ev.id)); else if (ev.e === 'thingBreak') ev.live ? dent(ev.id) : crush(ev.id, ev.p); },
    /** things have no wake-up event: the first real movement of their slot swaps them over */
    bodies(b) { for (let i = 0; i < things.length; i++) { const t = things[i]; if (t.dead) continue; const o = t.slot * 8; if (b[o + 7] < 0.5) continue; if (!t.on && Math.abs(b[o + 4]) + Math.abs(b[o + 5]) + Math.abs(b[o + 6]) < 0.004 && Math.abs(b[o]) + Math.abs(b[o + 1]) + Math.abs(b[o + 2]) < 0.0015) continue; if (!t.on) stir(i); for (let k = 0; k < 7; k++) t.pose[k] = b[o + k]; } },
    /** sink of the houses between camera and plot, same formula as the city shader, for their chunks */
    update(dt) {
      clock += dt; if (jobs.length && clock > 0.4) { clock = 0.25; prepare(jobs.shift()); }                                // spread the cutting over the first seconds
      const d = U.uCamDir.value; for (let k = 0; k < NS; k++) { const v = tri.get(1 + k)?.[0]; if (v === undefined) continue; const i = src.i[v] * 4, cx = src.b[i] / 8, cz = src.b[i + 1] / 8, H = src.b[i + 2] / 8, s = cx * d.x + cz * d.y, lat = Math.hypot(cx - d.x * s, cz - d.y * s), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        const lim = 3.2 + Math.max(s - 25, 0) * d.z * 0.72 + sm(26, 52, lat) * 90 + (1 - sm(4, 20, s)) * 120; U.uSink.value[k] = Math.max(H - lim, 0) * d.w; }
      if (dirty && (bakeAt -= dt) <= 0) { dirty = false; bakeAt = 0.5; rebake(); }
      const m = moved; moved = false; return m;
    },
  };
}
