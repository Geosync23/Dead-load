// Steel frame: H, box and angle profiles for built.steel.members in ONE static mesh per building (1 draw + 1 shadow draw).
// All motion happens in materials/steelMaterial.js from the chunk poses; the only CPU work after loading is one texel per bend or tear event.
import * as THREE from 'three';
import { U } from './materials/glsl.js';
import { makeSteelMaterial, STEEL_TEX } from './materials/steelMaterial.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const PAINTS = { oxide: 0x7f3a2a, grey: 0x6f7b80 };

/** closed outlines, counter clockwise in (across, up); an optional third value shades the edge starting there */
function outline(type, w, h) {
  const x = w / 2, y = h / 2;
  if (type === 'box') return [[-x, -y], [x, -y], [x, y], [-x, y]];
  if (type === 'angle') { const t = Math.max(0.022, w * 0.15); return [[-x, -y], [x, -y], [x, -y + t, 0.7], [-x + t, -y + t, 0.7], [-x + t, y], [-x, y]]; }
  const f = Math.max(0.028, h * 0.075), t = Math.max(0.022, w * 0.065) / 2;                      // H: flanges at +-up, web between
  return [[-x, -y], [x, -y], [x, -y + f, 0.72], [t, -y + f, 0.62], [t, y - f, 0.72], [x, y - f], [x, y], [-x, y], [-x, y - f, 0.72], [-t, y - f, 0.62], [-t, -y + f, 0.72], [-x, -y + f]];
}

export function createSteel(scene) {
  const { mat, depth, own } = makeSteelMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.name = 'steel'; mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = -1; scene.add(mesh);
  const state = new THREE.DataTexture(new Uint8Array(STEEL_TEX * 64 * 4), STEEL_TEX, 64, THREE.RGBAFormat); state.minFilter = state.magFilter = THREE.NearestFilter; state.needsUpdate = true; own.uJoint.value = state;
  let joints = new Map(), tris = 0;

  function load(built, chunks) {
    mesh.geometry.dispose(); mesh.geometry = new THREE.BufferGeometry(); mesh.visible = false; joints = new Map(); tris = 0; state.image.data.fill(0); state.needsUpdate = true;
    const M = built.steel?.members?.filter(m => m.kind !== 'plate');     // one paint per building: palette.steel if given, grey for bare shells and in front of reddish facades, otherwise red oxide (never mistaken for concrete)
    const e = built.info.palette?.ext ?? 0xcccccc; own.uPaint.value = U.uSteel.value; U.uSteel.value.set(built.info.palette?.steel ?? (M?.length && (e >> 16) - (e & 255) < 70 ? PAINTS.oxide : PAINTS.grey)); if (!M?.length) return;
    const P = [], O = [], N = [], D = [], I = [], T = [], ix = [], { lo, hi, cover } = chunks; let nj = 1;   // joint 0: always intact
    const q8 = v => Math.round(v * 127), q16 = v => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    const vert = (ax, off, lat, n, code, d, ao, id, t) => { P.push(...ax); O.push(q16(off[0] / 2), q16(off[1] / 2), q16(off[2] / 2), q16(lat / 2)); N.push(q8(n[0]), q8(n[1]), q8(n[2]), code); D.push(q16(d[0]), q16(d[1]), q16(d[2]), q16(ao)); I.push(...id); T.push(...t); return P.length / 3 - 1; };
    const K = 2 / 32767, at = (i, k) => P[i * 3 + k] + O[i * 4 + k] * K;
    const quad = (a, b, c, d, n) => { let ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2), vx = at(d, 0) - at(a, 0), vy = at(d, 1) - at(a, 1), vz = at(d, 2) - at(a, 2); (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] > 0 ? ix.push(a, b, c, a, c, d) : ix.push(a, c, b, a, d, c); };
    const shade = p => 1 - 0.42 * Math.min(1, cover.at(p[0], p[1], p[2]));
    /** solid plate rigidly on one chunk, centre p, half sizes along three axes */
    const plate = (p, X, Y, Z, x, y, z, cid) => { const ao = shade(p); for (const [u, a, v, b, w, c] of [[X, x, Y, y, Z, z], [Y, y, Z, z, X, x], [Z, z, X, x, Y, y]]) for (const s of [-1, 1]) { const n = w.map(k => k * s), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => vert(p, add(add(w.map(k => k * c * s), u, a * i), v, b * j), i * a, n, 2, w, ao, [cid, cid, 0, 0], [0, 0, j * b])); quad(...q, n); } };
    let big = 0; for (const m of M) if (m.kind === 'col') big = Math.max(big, m.w);
    for (const m of M) {
      const d = unit(add(m.b, m.a, -1)), L = Math.hypot(...add(m.b, m.a, -1)), up0 = m.up || [0, 1, 0]; let up = add(up0, d, -dot(up0, d)); up = Math.hypot(...up) < 0.05 ? (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]) : unit(up); up = unit(add(up, d, -dot(up, d))); const lat = unit(cross(up, d));
      const brace = m.kind === 'brace', type = m.profile || (brace ? (m.w <= 0.22 ? 'angle' : 'box') : m.kind === 'col' && big > 0.64 ? 'box' : 'H'), truss = type === 'truss', prof = truss ? [] : outline(type, m.w, m.h), rings = [], webs = [];
      if (brace) {
        const [p, q] = m.cids, j = nj++; joints.set(m.id, [j]); for (const f of [0, 0.17, 0.34, 0.5]) rings.push({ s: f * L, id: [p, q, j, 1], t: [f, L, 0], d }); rings.push(null); for (const f of [0.5, 0.66, 0.83, 1]) rings.push({ s: f * L, id: [p, q, j, 1], t: [f, L, 1], d });
        for (const [s, c] of [[0, p], [L, q]]) { const e = add(m.a, d, s), k = s ? -1 : 1; plate(add(add(e, d, 0.17 * k), lat, m.w * 0.5 + 0.012), d, unit(cross(lat, d)), lat, 0.24, 0.17, 0.011, c); }   // gussets lie against the bar, in its plane
      } else {
        const c = m.cids, ext = i => { const a = c[i] * 3; let l = 0, h = 0; for (let k = 0; k < 3; k++) { const A = (lo[a + k] - m.a[k]) * d[k], B = (hi[a + k] - m.a[k]) * d[k]; l += Math.min(A, B); h += Math.max(A, B); } return [l, h]; };
        const E = c.map((_, i) => ext(i)), J = []; for (let i = 0; i + 1 < c.length; i++) J.push(Math.min(L, Math.max(0, (E[i][1] + E[i + 1][0]) / 2))); const js = J.map(() => nj++); joints.set(m.id, js); const neg = d.map(v => -v);
        for (let i = 0; i < c.length; i++) {
          const s0 = i ? J[i - 1] : 0, s1 = i < J.length ? J[i] : L, half = n => Math.min(0.48, 0.46 * Math.min(s1 - s0, n)), h0 = i ? half((i > 1 ? s0 - J[i - 2] : s0)) : 0, h1 = i < J.length ? half((i + 1 < J.length ? J[i + 1] : L) - s1) : 0; if (i) rings.push(null);
          const end = s => Math.min(s, L - s);
          if (h0) for (const f of [0, 0.5, 1]) rings.push({ s: s0 + h0 * f, id: [c[i], c[i - 1], js[i - 1], 0], t: [h0 * f, h0, end(s0 + h0 * f)], d }); else rings.push({ s: s0, id: [c[i], c[i], 0, 0], t: [0, 0, 0], d });
          if (h1) for (const f of [1, 0.5, 0]) rings.push({ s: s1 - h1 * f, id: [c[i], c[i + 1], js[i], 0], t: [h1 * f, h1, end(s1 - h1 * f)], d: neg }); else rings.push({ s: s1, id: [c[i], c[i], 0, 0], t: [0, 0, 0], d });
          if (truss) { // open web: bars go up and down inside each piece, never across a joint
            const bind = s => h0 && s < s0 + h0 ? { s, id: [c[i], c[i - 1], js[i - 1], 0], t: [s - s0, h0, end(s)], d } : h1 && s > s1 - h1 ? { s, id: [c[i], c[i + 1], js[i], 0], t: [s1 - s, h1, end(s)], d: neg } : { s, id: [c[i], c[i], 0, 0], t: [0, 0, end(s)], d };
            const n = Math.max(2, 2 * Math.round((s1 - s0) / 0.8)); for (let q = 0; q < n; q++) webs.push([bind(s0 + (s1 - s0) * q / n), bind(s0 + (s1 - s0) * (q + 1) / n), q % 2 ? 1 : -1]);
          }
          if (!h0 && !h1) { /* single piece: the shader only needs the distance to the end along the bar */ const a = rings.pop(), b = rings.pop(), mid = { ...a, s: L / 2, t: [0, 0, L / 2] }; rings.push(b, mid, a); }
        }
        const x = m.w / 2 + (type === 'H' && m.kind === 'beam' ? 0.02 : 0.05), y = m.h / 2 + (m.kind === 'beam' ? -0.03 : 0.05); plate(add(m.a, d, 0.012), lat, up, d, x, y, 0.012, c[0]); plate(add(m.b, d, -0.012), lat, up, d, x, y, 0.012, c[c.length - 1]);
      }
      // skin the outline over the rings; a null separates the two sides of a joint
      const cA = rings.map(r => r && shade(add(m.a, d, Math.min(L - 0.05, Math.max(0.05, r.s)))));
      if (truss) { // two chords and the zigzag between them, all as slim box bars
        const cy = m.h / 2 - 0.03, sweep = (list, oy, x, y) => { const o = [[-x, oy - y], [x, oy - y], [x, oy + y], [-x, oy + y]]; for (let e = 0; e < 4; e++) { const a = o[e], b = o[(e + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey), n = add(lat.map(v => v * ey / el), up, -ex / el); let prev = null; list.forEach((r, k) => { if (!r) { prev = null; return; } const v = [a, b].map((p, i) => vert(add(m.a, d, r.s), add(lat.map(v => v * p[0]), up, p[1]), (i - 0.5) * el, n, 0, r.d, cA[k], r.id, r.t)); if (prev) quad(prev[0], prev[1], v[1], v[0], n); prev = v; }); } };
        sweep(rings, cy, m.w * 0.42, 0.028); sweep(rings, -cy, m.w * 0.34, 0.024);
        for (const [a, b, s] of webs) { const tx = 0.016, ao = shade(add(m.a, d, (a.s + b.s) / 2)); for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = ex ? lat.map(v => v * ex) : unit(add(up.map(v => v * ey), d, -ey * s * 0.8)), v = [a, b].map((r, i) => { const y = (i ? -s : s) * -cy * -1; return [-1, 1].map(k => vert(add(m.a, d, r.s), add(lat.map(v => v * (ex ? ex * tx : k * tx)), up, y + (ex ? k * tx : ey * tx)), 0, n, 0, r.d, ao, r.id, r.t)); }); quad(v[0][0], v[0][1], v[1][1], v[1][0], n); } }
      }
      for (let e = 0; e < prof.length; e++) {
        const a = prof[e], b = prof[(e + 1) % prof.length], ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey), n = add(lat.map(v => v * ey / el), up, -ex / el), code = el > 0.08 ? 1 : 0; let prev = null;
        rings.forEach((r, k) => { if (!r) { prev = null; return; } const ax = add(m.a, d, r.s), v = [a, b].map((p, i) => vert(ax, add(lat.map(v => v * p[0]), up, p[1]), (i - 0.5) * el, n, code, r.d, cA[k] * (a[2] || 1), r.id, r.t)); if (prev) quad(prev[0], prev[1], v[1], v[0], n); prev = v; });
      }
    }
    if (nj > STEEL_TEX * 64) console.warn('steel joint table full');
    const g = mesh.geometry, set = (n, A, w, norm) => g.setAttribute(n, new THREE.BufferAttribute(A, w, norm)); set('position', new Float32Array(P), 3); set('aO', new Int16Array(O), 4, true); set('aN', new Int8Array(N), 4, true); set('aD', new Int16Array(D), 4, true); set('aI', new Uint16Array(I), 4); set('aT', new Float32Array(T), 3);
    g.setAttribute('normal', g.attributes.aN); g.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); tris = ix.length / 3; mesh.visible = true;
own.uRow.value = Math.max(0.045, (M[0].w || 0.3) * 0.2);
  }
  return {
    mesh, load, get tris() { return tris; }, get joints() { return joints; },
    /** steelBend / steelTear {id, i} */
    event(ev) { const j = joints.get(ev.id)?.[ev.i || 0]; if (!j) return; state.image.data[j * 4 + (ev.e === 'steelTear' ? 0 : 1)] = 255; state.needsUpdate = true; },
  };
}
