// Building batch: one append-only geometry, two float data textures from the sim, one small static meta texture.
import * as THREE from 'three';
import { MAX_SLOTS, MAX_CHUNKS, MAX_VERTS } from '../sim/const.js';
import { U } from './materials/glsl.js';
import { makeChunkMaterial, makeChunkDepth } from './materials/chunkMaterial.js';
import { makeXray } from './materials/xrayMaterial.js';
import { createCover } from './cover.js';
import { HOOD } from '../shared/hood.js';

const MAX_IDX = MAX_VERTS * 2;
const BIG = new THREE.Sphere(new THREE.Vector3(), 1e5);

function floatTex(w, h) {
  const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
/** mark the first `texels` texels of a texture dirty, one range per row (three needs row-sized ranges) */
function touch(tex, texels) {
  const w = tex.image.width, rows = Math.ceil(texels / w);
  tex.clearUpdateRanges();
  if (rows < tex.image.height) for (let r = 0; r < rows; r++) tex.addUpdateRange(r * w * 4, w * 4);
  tex.needsUpdate = true;
}

export function createChunks(scene) {
  const bodyTex = floatTex(128, MAX_SLOTS / 64), chunkTex = floatTex(256, MAX_CHUNKS / 128), metaTex = floatTex(128, MAX_CHUNKS / 128);
  U.uBodyTex.value = bodyTex; U.uChunkTex.value = chunkTex; U.uMetaTex.value = metaTex;
  const bodies = bodyTex.image.data, chunks = chunkTex.image.data, meta = metaTex.image.data;

  const geo = new THREE.BufferGeometry();
  const attr = (A, n, norm) => { const a = new THREE.BufferAttribute(new A(MAX_VERTS * n), n, norm); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const pos = attr(Float32Array, 3, false), nrm = attr(Int8Array, 4, true), cid = attr(Uint16Array, 4, false);
  geo.setAttribute('position', pos); geo.setAttribute('aN', nrm); geo.setAttribute('normal', nrm); // alias (same buffer): stops three forcing flat shading
   geo.setAttribute('aC', cid);
  const index = new THREE.BufferAttribute(new Uint32Array(MAX_IDX), 1); index.setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(index); geo.setDrawRange(0, 0); geo.boundingSphere = BIG;

  const farMat = makeChunkMaterial(false), nearMat = makeChunkMaterial(true), cover = createCover();   // near: cutaway + 2 m detail
  const mesh = new THREE.Mesh(geo, farMat);
  mesh.customDepthMaterial = makeChunkDepth();
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = -2;   // draw before the city: it occludes most
  mesh.matrixAutoUpdate = false;
  const solid = new THREE.Mesh(geo, makeXray(false)), ghost = new THREE.Mesh(geo, makeXray(true));
  for (const m of [solid, ghost]) { m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; }
  ghost.renderOrder = 5;
  scene.add(mesh, solid, ghost);

  let nv = 0, ni = 0, nc = 0, floors = [0], cols = [], hood = null, bars = new Set() /* pieces drawn by steel.js as real profiles */; const asleep = new Uint8Array(HOOD.structures.length), hoodAlive = new Float32Array(MAX_CHUNKS);
  /** which neighbour a piece belongs to, -1 for the target */
  const nbOf = (x, y, z) => { if (!hood || (Math.abs(x) < 30 && Math.abs(z) < 30)) return -1; for (let k = 0; k < asleep.length; k++) { const b = HOOD.structures[k].box; if (x > b[0] && x < b[3] && z > b[2] && z < b[5] && y < b[4] + 0.6) return k; } return -1; };
  /** sleeping neighbours are hidden behind their facade: the simulation's alive flag waits until they wake */
  function hush() { if (hood) for (let k = 0; k < asleep.length; k++) if (asleep[k]) { const s = hood.structures[k]; for (let c = s.first; c <= s.last; c++) { hoodAlive[c] = chunks[c * 8 + 3]; chunks[c * 8 + 3] = 0; } } }
  const lo = new Float32Array(MAX_CHUNKS * 3), hi = new Float32Array(MAX_CHUNKS * 3), struct = new Uint8Array(MAX_CHUNKS);

  function resetBodies() {
    bodies.fill(0); for (let i = 0; i < MAX_SLOTS; i++) bodies[i * 8 + 3] = 1;
    bodyTex.clearUpdateRanges(); bodyTex.needsUpdate = true;
  }

  function append(g, first_, narrow) {
    const n = g.pos.length / 3, m = g.idx.length;
    if (!n || nv + n > MAX_VERTS || ni + m > MAX_IDX) { if (n) console.warn('chunk batch full'); return; }
    pos.array.set(g.pos, nv * 3);
    let first = MAX_CHUNKS, last = -1;
    for (let i = 0; i < n; i++) { const c = g.cid[i]; if (c < first) first = c; if (c > last) last = c; }
    for (let c = first; c <= last; c++) { lo.fill(1e9, c * 3, c * 3 + 3); hi.fill(-1e9, c * 3, c * 3 + 3); struct[c] = 0; }
    for (let i = 0; i < n; i++) {
      const v = nv + i, c = g.cid[i], mt = g.mat[i];
      nrm.array[v * 4] = g.nrm[i * 3]; nrm.array[v * 4 + 1] = g.nrm[i * 3 + 1]; nrm.array[v * 4 + 2] = g.nrm[i * 3 + 2]; nrm.array[v * 4 + 3] = mt;
      const st = mt < 7 || mt >= 11; if (st || !struct[c]) {
        if (st && !struct[c]) { struct[c] = 1; lo.fill(1e9, c * 3, c * 3 + 3); hi.fill(-1e9, c * 3, c * 3 + 3); }
        for (let k = 0; k < 3; k++) { const p = g.pos[i * 3 + k]; if (p < lo[c * 3 + k]) lo[c * 3 + k] = p; if (p > hi[c * 3 + k]) hi[c * 3 + k] = p; }
      }
    }
    // classify chunks (0 slab/beam, 1 column, 2 wall, 3 misc) and find their storey, for shading and the x-ray flow
    const kind = new Uint8Array(last + 1), nb = new Int8Array(last + 1).fill(-1), core = new Int32Array(last + 1);   // core: exposed-concrete vertices minus finished ones
    for (let i = 0; i < n; i++) { const m = g.mat[i]; if (m === 5 || m === 12) core[g.cid[i]]++; else if (m && (m < 7 || m === 11)) core[g.cid[i]]--; }
    for (let c = first; c <= last; c++) {
      if (lo[c * 3] > 1e8) continue;
      const w = hi[c * 3] - lo[c * 3], h = hi[c * 3 + 1] - lo[c * 3 + 1], d = hi[c * 3 + 2] - lo[c * 3 + 2];
      const x = (hi[c * 3] + lo[c * 3]) / 2, y = (hi[c * 3 + 1] + lo[c * 3 + 1]) / 2, z = (hi[c * 3 + 2] + lo[c * 3 + 2]) / 2;
      let k = 3;
      const nearCol = cols.some(q => Math.abs(q[0] - x) < 0.35 && Math.abs(q[1] - z) < 0.35);
      if (nearCol && Math.max(w, d) < 1.5 && h > 0.25) k = 1;
      else if (h < 0.75 && Math.max(w, d) > h * 1.3) k = 0;
      else if (Math.min(w, d) < 0.55) k = 2;
      if (k > 1 && core[c] > 0) k = 1;                       // shear cores and the chimney shell are primary structure: solid in the x-ray
      kind[c] = k;
      nb[c] = nbOf(x, y, z); if (nb[c] >= 0) { const b = HOOD.structures[nb[c]].box; kind[c] = k = h < 0.75 && Math.max(w, d) > h * 1.3 ? 0 : x - b[0] < 1 || b[3] - x < 1 || z - b[2] < 1 || b[5] - z < 1 ? 1 : 2; }   // houses carry their load in the outer walls
      const fl = nb[c] < 0 ? floors : HOOD.structures[nb[c]].floors;
      let f = 0; while (f + 1 < fl.length && fl[f + 1] <= y + 0.12) f++;
      const base = fl[f], hs = f + 1 < fl.length ? fl[f + 1] - base : (f ? base - fl[f - 1] : 3.2);
      meta[c * 4] = base; meta[c * 4 + 1] = hs; meta[c * 4 + 2] = nb[c] < 0 ? k : 100 + nb[c]; meta[c * 4 + 3] = y;
    }
    if (first_) {
      const flat = []; for (let c = first; c <= last; c++) if (kind[c] === 0 && nb[c] < 0 && lo[c * 3] < 1e8) flat.push([lo[c * 3], lo[c * 3 + 1], lo[c * 3 + 2], hi[c * 3], hi[c * 3 + 1], hi[c * 3 + 2]]);
      cover.build(floors, flat);
    }
    // spatial hash of axis aligned pieces, to find faces that touch another piece
    const hash = new Map(), key = (x, y, z) => (Math.floor(x / 2) + 64) * 65536 + (Math.floor(y / 2) + 16) * 256 + Math.floor(z / 2) + 64, askew = new Uint8Array(last + 1);
    for (let i = 0; i < n; i++) if (g.mat[i] && Math.max(Math.abs(g.nrm[i * 3]), Math.abs(g.nrm[i * 3 + 1]), Math.abs(g.nrm[i * 3 + 2])) < 125) askew[g.cid[i]] = 1;
    for (let c = first; c <= last; c++) { if (lo[c * 3] > 1e8 || askew[c] || !struct[c]) continue; const q = c * 3; for (let x = Math.floor(lo[q] / 2); x <= Math.floor(hi[q] / 2); x++) for (let y = Math.floor(lo[q + 1] / 2); y <= Math.floor(hi[q + 1] / 2); y++) for (let z = Math.floor(lo[q + 2] / 2); z <= Math.floor(hi[q + 2] / 2); z++) { const k = key(x * 2 + 1, y * 2 + 1, z * 2 + 1), a = hash.get(k); if (a) a.push(c); else hash.set(k, [c]); } }
    const touching = (c, x, y, z) => { const a = hash.get(key(x, y, z)); if (a) for (const d of a) { if (d === c) continue; const q = d * 3; if (x > lo[q] && x < hi[q] && y > lo[q + 1] && y < hi[q + 1] && z > lo[q + 2] && z < hi[q + 2]) return true; } return false; };
    // Finished faces grow 5 mm within their own plane and so overlap across the hairline joints, while faces INSIDE a joint (fractures, and the
    // concrete flanks of clad panels) shrink 4 mm and hide behind that overhang. Growing both would let lit slivers poke through the surface.
    const skin = new Float32Array((last + 1) * 3); for (let i = 0; i < n; i++) { const m = g.mat[i]; if (m === 1 || m === 6 || m === 11) for (let k = 0; k < 3; k++) skin[g.cid[i] * 3 + k] = g.nrm[i * 3 + k] / 127; }
    for (let i = 0; i < n; i++) {
      const c = g.cid[i] * 3, v = (nv + i) * 3, nx = g.nrm[i * 3] / 127, ny = g.nrm[i * 3 + 1] / 127, nz = g.nrm[i * 3 + 2] / 127; let x = g.pos[i * 3] - (lo[c] + hi[c]) / 2, y = g.pos[i * 3 + 1] - (lo[c + 1] + hi[c + 1]) / 2, z = g.pos[i * 3 + 2] - (lo[c + 2] + hi[c + 2]) / 2;
      const flank = g.mat[i] === 0 || (g.mat[i] === 5 && (skin[c] || skin[c + 1] || skin[c + 2]) && Math.abs(nx * skin[c] + ny * skin[c + 1] + nz * skin[c + 2]) < 0.5);
      const d = x * nx + y * ny + z * nz; x -= nx * d; y -= ny * d; z -= nz * d; const r = Math.hypot(x, y, z) || 1, m = (flank ? -0.004 : 0.005) / r, e = Math.min(0.06, r * 0.5) / r;
      cid.array[(nv + i) * 4 + 3] = flank || (!askew[g.cid[i]] && touching(g.cid[i], g.pos[i * 3] - x * e + nx * 0.02, g.pos[i * 3 + 1] - y * e + ny * 0.02, g.pos[i * 3 + 2] - z * e + nz * 0.02)) ? 1 : 0; pos.array[v] += x * m; pos.array[v + 1] += y * m; pos.array[v + 2] += z * m;
    }
    for (let i = 0; i < n; i++) {
      const v = nv + i, x = g.pos[i * 3], z = g.pos[i * 3 + 2]; let best = 1e4;
      for (const q of cols) { const dx = q[0] - x, dz = q[1] - z, d = dx * dx + dz * dz; if (d < best) best = d; }
      cid.array[v * 4] = g.cid[i]; const nk = nb[g.cid[i]]; let cv; if (nk < 0) cv = cover.at(x, g.pos[i * 3 + 1], z); else { const b = HOOD.structures[nk].box; cv = 0.85 * Math.min(1, Math.max(0, Math.min(x - b[0], b[3] - x, z - b[2], b[5] - z) / 2.2)) * (g.pos[i * 3 + 1] < b[4] - 0.05 ? 1 : 0); }
      cid.array[v * 4 + 2] = cv * 1000;
      cid.array[v * 4 + 1] = kind[g.cid[i]] * 16384 + Math.min(16383, Math.sqrt(best) * 100);
    }
    // cutaway width per piece: floors, roofs, balconies cut narrow, everything upright cuts wide (mirrored by hidden() in sim.js).
    // `built.narrow` wins if the sim ever sends it; otherwise the finishes tell: only those elements carry floor or roof material on top.
    const nar = new Uint8Array(last + 1);
    for (let i = 0; i < n; i++) { const c = g.cid[i], m = g.mat[i], ny = g.nrm[i * 3 + 1]; if (((m === 3 || m === 4) && ny > 120) || (m === 2 && ny < -120 && kind[c] === 0)) nar[c] = 1; }
    for (let c = first; c <= last; c++) if (hi[c * 3 + 1] - lo[c * 3 + 1] < 0.45 && Math.min(hi[c * 3] - lo[c * 3], hi[c * 3 + 2] - lo[c * 3 + 2]) > 0.45) nar[c] = 1;
    if (narrow) for (let c = first; c <= last && c < narrow.length; c++) nar[c] = narrow[c];
    for (let i = 0; i < n; i++) if (!nar[g.cid[i]]) cid.array[(nv + i) * 4 + 3] += 2;
    const ix = index.array; let mi = 0; for (let i = 0; i < m; i += 3) { const v = g.idx[i]; if ((g.mat[v] === 12 || g.mat[v] === 0) && bars.has(g.cid[v])) continue; ix[ni + mi++] = v + nv; ix[ni + mi++] = g.idx[i + 1] + nv; ix[ni + mi++] = g.idx[i + 2] + nv; }
    pos.addUpdateRange(nv * 3, n * 3); nrm.addUpdateRange(nv * 4, n * 4); cid.addUpdateRange(nv * 4, n * 4); index.addUpdateRange(ni, mi);
    pos.needsUpdate = nrm.needsUpdate = cid.needsUpdate = index.needsUpdate = true;
    metaTex.clearUpdateRanges(); metaTex.needsUpdate = true;
    nv += n; ni += mi; nc = Math.max(nc, last + 1);
    geo.setDrawRange(0, ni);
  }

  resetBodies();
  return {
    mesh, solid, ghost, bodies, chunks, meta,
    get verts() { return nv; }, get tris() { return ni / 3; }, get count() { return nc; },
    lo, hi,
    wakeHood(k) { if (!asleep[k]) return; asleep[k] = 0; const s = hood.structures[k]; for (let c = s.first; c <= s.last; c++) chunks[c * 8 + 3] = hoodAlive[c]; chunkTex.clearUpdateRanges(); chunkTex.needsUpdate = true; },
    load(built) {
      nv = ni = nc = 0; hood = built.hood?.structures?.length === asleep.length ? built.hood : null; asleep.fill(hood ? 1 : 0);
      bars = new Set((built.steel?.members || []).flatMap(q => q.kind === 'brace' || q.kind === 'plate' ? [] : q.cids));
      floors = built.floorsY?.length ? [...built.floorsY].sort((a, b) => a - b) : [0];
      const seen = new Set(); cols = [];
      for (const c of built.columns || []) { const k = c.p[0].toFixed(1) + ',' + c.p[2].toFixed(1); if (!seen.has(k)) { seen.add(k); cols.push([c.p[0], c.p[2]]); } }
      if (cols.length < 3) solid.material.uniforms.uWallSolid.value = ghost.material.uniforms.uWallSolid.value = 1;
      else solid.material.uniforms.uWallSolid.value = ghost.material.uniforms.uWallSolid.value = 0;
      resetBodies(); chunks.fill(0);
      for (let i = 0; i < built.chunkCount; i++) chunks[i * 8 + 3] = 1; hush();
      chunkTex.clearUpdateRanges(); chunkTex.needsUpdate = true;
      append(built.geo, true, built.narrow);
      if (!cols.length) for (let i = 0; i < nv; i++) cid.array[i * 4 + 1] = (cid.array[i * 4 + 1] & 0xC000) + 200;
    },
    append: g => append(g, false), cover, nearMat, farMat,
    /** nearest hit of a ray with the pieces' boxes (body space), metres or null. ~0.2 ms; only used to anchor zooming */
    raycast(o, d, min = 0.2) {
      let best = 1e9; const O = [0, 0, 0], D = [0, 0, 0]; let ls = -1;
      for (let c = 0; c < nc; c++) {
        const k = c * 8; if (chunks[k + 3] < 0.5 || hi[c * 3] < -1e8) continue; const s = chunks[k] | 0;
        if (s !== ls) { ls = s; const i = s * 8, qx = -bodies[i], qy = -bodies[i + 1], qz = -bodies[i + 2], qw = bodies[i + 3], rot = (x, y, z, r) => { const ax = qy * z - qz * y + qw * x, ay = qz * x - qx * z + qw * y, az = qx * y - qy * x + qw * z; r[0] = x + 2 * (qy * az - qz * ay); r[1] = y + 2 * (qz * ax - qx * az); r[2] = z + 2 * (qx * ay - qy * ax); }; rot(o[0] - bodies[i + 4], o[1] - bodies[i + 5], o[2] - bodies[i + 6], O); rot(d[0], d[1], d[2], D); }
        let t0 = min, t1 = best;
        for (let a = 0; a < 3; a++) { const p = O[a] - chunks[k + 4 + a], iv = 1 / (D[a] || 1e-9); let A = (lo[c * 3 + a] - p) * iv, B = (hi[c * 3 + a] - p) * iv; if (A > B) { const q = A; A = B; B = q; } if (A > t0) t0 = A; if (B < t1) t1 = B; if (t0 > t1) break; }
        if (t0 <= t1 && t0 > min) best = t0;
      }
      return best < 1e8 ? best : null;
    },
    setBodies(src, slots) { bodies.set(slots * 8 < src.length ? src.subarray(0, slots * 8) : src); touch(bodyTex, slots * 2); },
    setChunks(src) { chunks.set(src.length > chunks.length ? src.subarray(0, chunks.length) : src); hush(); touch(chunkTex, src.length / 4); },
    /** xray: 0 off, 1 on, between = scan sweep running */
    setPasses(x) { mesh.visible = x < 1; solid.visible = ghost.visible = x > 0; },
  };
}

// ---- CPU side transform helpers (used for picking anchors, shards, tips) ----
export function slotTransform(bodies, s, x, y, z, out, o = 0, rotateOnly = false) {
  const i = s * 8, qx = bodies[i], qy = bodies[i + 1], qz = bodies[i + 2], qw = bodies[i + 3];
  const ax = qy * z - qz * y + qw * x, ay = qz * x - qx * z + qw * y, az = qx * y - qy * x + qw * z;
  const k = rotateOnly ? 0 : 1;
  out[o] = x + 2 * (qy * az - qz * ay) + k * bodies[i + 4];
  out[o + 1] = y + 2 * (qz * ax - qx * az) + k * bodies[i + 5];
  out[o + 2] = z + 2 * (qx * ay - qy * ax) + k * bodies[i + 6];
  return out;
}
