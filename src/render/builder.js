// Tiny mesh builder: accumulates flat-coloured, material-coded geometry into one big batch.
import * as THREE from 'three';

const tmpC = new THREE.Color();
/** material codes understood by materials/cityMaterial.js */
export const C = { MATTE: 0, BRICK: 1, WINDOW: 2, SHOP: 3, LEAF: 4, METAL: 5, STONE: 6, FACADE: 7, ASPHALT: 8, PAVER: 9, GRASS: 10, ROOF: 11,
  CLOTH: 12, WATER: 13, DIRT: 14, PAINT: 15, LAMP: 16, WOOD: 17, CORR: 18, TILE: 19, COURT: 20 };

export class Builder {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.uv = []; this.b = []; this.i = []; this.o = []; this.own = 0; this.g = []; this.gid = 0; this.gd = 0; this.whole = new Set();
    this.code = 0; this.rgb = [255, 255, 255]; this.ao = 1; this.bld = [0, 0, 0, 0];
    this.m = new THREE.Matrix4(); this.stack = []; this.ident = true;
  }
  /** everything drawn inside fn is one object: it is never cut apart when a house breaks (hood.js) */
  group(fn) { if (this.gd++ === 0) this.whole.add(++this.gid); fn(); this.gd--; return this; }
  /** set colour (sRGB hex) and material code; `v` scales brightness */
  col(hex, code = 0, v = 1) {
    tmpC.setHex(hex, THREE.LinearSRGBColorSpace);           // keep raw sRGB numbers, the shader linearises
    this.rgb = [tmpC.r, tmpC.g, tmpC.b].map(x => Math.max(0, Math.min(255, Math.round(x * 255 * v)))); this.code = code; return this;
  }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z)); this.ident = false; return this;
  }
  pushM(mat) { this.stack.push(this.m.clone()); this.m.multiply(mat); this.ident = false; return this; }
  pop() { this.m = this.stack.pop(); this.ident = this.stack.length === 0; return this; }
  vert(x, y, z, nx, ny, nz, u, v, ao = this.ao) {
    const e = this.m.elements;
    if (!this.ident) {
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, c = e[2] * nx + e[6] * ny + e[10] * nz, l = Math.hypot(a, b, c) || 1;
      x = X; y = Y; z = Z; nx = a / l; ny = b / l; nz = c / l;
    }
    this.p.push(x, y, z); this.n.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), this.code);
    this.c.push(this.rgb[0], this.rgb[1], this.rgb[2], Math.round(ao * 255)); this.uv.push(u, v); this.b.push(...this.bld); this.o.push(this.own); this.g.push(this.gid);
    return this.p.length / 3 - 1;
  }
  /** quad a,b,c,d counter clockwise seen from outside; uv optional [u0,v0,u1,v1]; aos optional per corner */
  quad(a, b, c, d, uv, aos) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const [u0, v0, u1, v1] = uv || [0, 0, Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)], A = aos || [];
    const i = this.vert(...a, nx, ny, nz, u0, v0, A[0]); this.vert(...b, nx, ny, nz, u1, v0, A[1]); this.vert(...c, nx, ny, nz, u1, v1, A[2]); this.vert(...d, nx, ny, nz, u0, v1, A[3]);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  tri(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.vert(...a, nx, ny, nz, 0, 0); this.vert(...b, nx, ny, nz, 1, 0); this.vert(...c, nx, ny, nz, 0.5, 1); this.i.push(i, i + 1, i + 2); return this;
  }
  /** horizontal ground rectangle with world-space uv */
  ground(x0, z0, x1, z1, y, aos) { return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, z1, x1, z0], aos); }
  /** box centred in x/z standing on y0. faces: string subset of "xXzZyY" (lower = negative side), default all but bottom */
  box(x, y0, z, w, h, d, faces = 'xXzZY', aoB) {
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, y1 = y0 + h, k = aoB === undefined ? undefined : [aoB, aoB, this.ao, this.ao];
    const has = f => faces.includes(f);
    if (has('Z')) this.quad([X0, y0, Z1], [X1, y0, Z1], [X1, y1, Z1], [X0, y1, Z1], [X0, y0, X1, y1], k);
    if (has('z')) this.quad([X1, y0, Z0], [X0, y0, Z0], [X0, y1, Z0], [X1, y1, Z0], [-X1, y0, -X0, y1], k);
    if (has('X')) this.quad([X1, y0, Z1], [X1, y0, Z0], [X1, y1, Z0], [X1, y1, Z1], [-Z1, y0, -Z0, y1], k);
    if (has('x')) this.quad([X0, y0, Z0], [X0, y0, Z1], [X0, y1, Z1], [X0, y1, Z0], [Z0, y0, Z1, y1], k);
    if (has('Y')) this.quad([X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0], [X0, Z1, X1, Z0]);
    if (has('y')) this.quad([X0, y0, Z0], [X1, y0, Z0], [X1, y0, Z1], [X0, y0, Z1], [X0, Z0, X1, Z1]);
    return this;
  }
  /** box with chamfered top + vertical edges: catches light far better than a raw box */
  rbox(x, y0, z, w, h, d, r = 0.05, bottom = false) {
    r = Math.min(r, w * 0.45, d * 0.45, h * 0.45);
    const X = w / 2, Z = d / 2, y1 = y0 + h, yc = y1 - r, yb = bottom ? y0 + r : y0;
    const ring = (y, q) => [[x + X - q, z + Z], [x + X, z + Z - q], [x + X, z - Z + q], [x + X - q, z - Z], [x - X + q, z - Z], [x - X, z - Z + q], [x - X, z + Z - q], [x - X + q, z + Z]].map(p => [p[0], y, p[1]]);
    const A = ring(yb, r), B = ring(yc, r), inner = (y) => [[X - r, Z - r], [X - r, Z - r], [X - r, -Z + r], [X - r, -Z + r], [-X + r, -Z + r], [-X + r, -Z + r], [-X + r, Z - r], [-X + r, Z - r]].map(p => [x + p[0], y, z + p[1]]);
    const T = inner(y1);
    for (let k = 0; k < 8; k++) {
      const j = (k + 1) % 8;
      this.quad(A[k], A[j], B[j], B[k]);
      if (k % 2) this.quad(B[k], B[j], T[j], T[k]); else this.tri(B[k], B[j], T[k]);
    }
    this.quad(T[6], T[0], T[2], T[4]);
    if (bottom) { const L = inner(y0); for (let k = 0; k < 8; k++) { const j = (k + 1) % 8; if (k % 2) this.quad(A[j], A[k], L[k], L[j]); else this.tri(A[j], A[k], L[k]); } this.quad(L[0], L[6], L[4], L[2]); }
    return this;
  }
  /** vertical (or matrix-transformed) cylinder / cone with smooth sides */
  cyl(x, y0, z, r0, r1, h, seg = 10, top = true, bottom = false) {
    const base = this.p.length / 3, sl = (r0 - r1) / h, l = Math.hypot(1, sl);
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), u = k / seg * Math.PI * 2 * Math.max(r0, r1);
      this.vert(x + s * r0, y0, z + c * r0, s / l, sl / l, c / l, u, 0); this.vert(x + s * r1, y0 + h, z + c * r1, s / l, sl / l, c / l, u, h);
    }
    for (let k = 0; k < seg; k++) { const i = base + k * 2; this.i.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    const cap = (y, r, ny) => { const o = this.vert(x, y, z, 0, ny, 0, 0, 0); for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; this.vert(x + Math.sin(a) * r, y, z + Math.cos(a) * r, 0, ny, 0, Math.sin(a) * r, Math.cos(a) * r); }
      for (let k = 0; k < seg; k++) ny > 0 ? this.i.push(o, o + 1 + k, o + 2 + k) : this.i.push(o, o + 2 + k, o + 1 + k); };
    if (top && r1 > 0.001) cap(y0 + h, r1, 1); if (bottom) cap(y0, r0, -1);
    return this;
  }
  /** cylinder between two points */
  rod(a, b, r, seg = 6, r2 = r, caps = false) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), h = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(h || 1));
    this.pushM(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))); this.cyl(0, 0, 0, r, r2, h, seg, caps, caps); return this.pop();
  }
  /** square beam between two points */
  beam(a, b, w, d = w) {
    const A = new THREE.Vector3(...a), v = new THREE.Vector3(...b).sub(A), h = v.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.divideScalar(h || 1));
    this.pushM(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))); this.box(0, 0, 0, w, h, d, 'xXzZ'); return this.pop();
  }
  /** noisy blob for foliage / bushes / rocks. shade: light top, dark underside through ao */
  blob(x, y, z, rx, ry, rz, r, rough = 0.18, detail = 1, soft = null) {
    const g = ico(detail), base = this.p.length / 3, jit = g.v.map(() => 1 + (r() - 0.5) * 2 * rough);
    g.v.forEach((v, k) => {
      const j = jit[k], px = x + v[0] * rx * j, py = y + v[1] * ry * j, pz = z + v[2] * rz * j;
      let nx = v[0] / rx, ny = v[1] / ry, nz = v[2] / rz, l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      if (soft) { let sx = px - soft[0], sy = py - soft[1], sz = pz - soft[2]; l = Math.hypot(sx, sy, sz) || 1; nx = nx * 0.45 + sx / l * 0.55; ny = ny * 0.45 + sy / l * 0.55; nz = nz * 0.45 + sz / l * 0.55; l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
      this.vert(px, py, pz, nx, ny, nz, px + pz * 0.6, py + pz * 0.3, this.ao * (0.62 + 0.38 * Math.min(1, Math.max(0, v[1] * 0.7 + 0.6))));
    });
    for (const f of g.f) this.i.push(base + f[0], base + f[1], base + f[2]);
    return this;
  }
  get tris() { return this.i.length / 3; }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('aN', new THREE.BufferAttribute(new Int8Array(this.n), 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aB', new THREE.BufferAttribute(new Int16Array(this.b), 4));
    g.setAttribute('normal', g.attributes.aN);   // same buffer: stops three from forcing flat shading
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    return g;
  }
}

// each top-level primitive gets its own id, so a box is recognised as one object later on
for (const k of ['quad', 'tri', 'box', 'rbox', 'cyl', 'rod', 'beam', 'blob']) { const f = Builder.prototype[k]; Builder.prototype[k] = function (...a) { if (this.gd++ === 0) this.gid++; f.apply(this, a); this.gd--; return this; }; }

const icoCache = [];
function ico(detail) {
  if (icoCache[detail]) return icoCache[detail];
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(nrm3);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const m = new Map(), nf = [];
    const mid = (a, b) => { const k = a < b ? a * 4096 + b : b * 4096 + a; if (!m.has(k)) { m.set(k, v.length); v.push(nrm3([v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]])); } return m.get(k); };
    for (const [a, b, c] of f) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); nf.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
    f = nf;
  }
  return (icoCache[detail] = { v, f });
}
function nrm3(a) { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }
