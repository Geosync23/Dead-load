// Persistent concrete crumbs: tiny instanced stones that tumble, bounce and then stay on the
// ground forever (ring buffer: the very oldest are recycled). Only the moving ones cost CPU.
import * as THREE from 'three';
import { rng } from './atlas.js';

function stone() { // jittered, flat-shaded octahedron: 8 triangles
  const r = rng(5), v = [[1, 0, 0], [-1, 0, 0], [0, .8, 0], [0, -.8, 0], [0, 0, 1], [0, 0, -1]]
    .map(a => a.map(c => c * (.8 + r() * .35) + (r() - .5) * .5));
  const F = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]], pos = [];
  for (const f of F) for (const i of f) pos.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
const ST = 13; // vel3 angAxis3 angSpeed angle scale3 rest life

export class Crumbs {
  constructor(max) {
    this.max = max; this.limit = max; this.head = 0; this.count = 0;
    this.mesh = new THREE.InstancedMesh(stone(), new THREE.MeshLambertMaterial({ color: 0xffffff }), max);
    const m = this.mesh; m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.name = 'fx-crumbs'; m.raycast = () => {};
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    this.s = new Float32Array(max * ST); this.on = new Uint8Array(max); this.act = [];
    this.lo = 1e9; this.hi = -1; this.cl = 1e9; this.ch = -1;
  }
  add(x, y, z, vx, vy, vz, size, r, g, b) {
    if (this.act.length > 1500) return;
    const i = this.head; this.head = (i + 1) % this.limit; this.count = Math.max(this.count, i + 1);
    const s = this.s, o = i * ST, a = Math.random() * 6.283, c = Math.random() * 2 - 1, q = Math.sqrt(1 - c * c);
    s[o] = vx; s[o + 1] = vy; s[o + 2] = vz; s[o + 3] = q * Math.cos(a); s[o + 4] = c; s[o + 5] = q * Math.sin(a);
    s[o + 6] = 4 + Math.random() * 14; s[o + 7] = a;
    s[o + 8] = size * (.7 + Math.random() * .7); s[o + 9] = size * (.45 + Math.random() * .5); s[o + 10] = size * (.7 + Math.random() * .6);
    s[o + 11] = 0; s[o + 12] = 9;
    const e = this.mesh.instanceMatrix.array, w = i * 16; e[w + 12] = x; e[w + 13] = Math.max(y, .02); e[w + 14] = z; e[w + 15] = 1;
    this.mesh.instanceColor.array.set([r, g, b], i * 3); this.cl = Math.min(this.cl, i); this.ch = Math.max(this.ch, i);
    if (!this.on[i]) { this.on[i] = 1; this.act.push(i); }
  }
  update(dt) {
    const s = this.s, e = this.mesh.instanceMatrix.array; let k = 0;
    for (let j = 0; j < this.act.length; j++) {
      const i = this.act[j], o = i * ST, w = i * 16;
      s[o + 1] -= 9.8 * dt; s[o + 12] -= dt;
      e[w + 12] += s[o] * dt; e[w + 13] += s[o + 1] * dt; e[w + 14] += s[o + 2] * dt;
      const rest = s[o + 9] * .55; let done = false;
      if (e[w + 13] < rest) {
        e[w + 13] = rest;
        const v = -s[o + 1]; s[o] *= .62; s[o + 2] *= .62; s[o + 6] *= .55;
        s[o] += (Math.random() - .5) * v * .25; s[o + 2] += (Math.random() - .5) * v * .25;
        if (v < .9) done = true; else s[o + 1] = v * (.22 + Math.random() * .18);
      }
      if (s[o + 12] < 0) { done = true; e[w + 13] = rest; }
      s[o + 7] += s[o + 6] * dt;
      const c = Math.cos(s[o + 7]), q = Math.sin(s[o + 7]), t = 1 - c, x = s[o + 3], y = s[o + 4], z = s[o + 5];
      const X = s[o + 8], Y = s[o + 9], Z = s[o + 10];
      e[w] = (t * x * x + c) * X; e[w + 1] = (t * x * y + q * z) * X; e[w + 2] = (t * x * z - q * y) * X;
      e[w + 4] = (t * x * y - q * z) * Y; e[w + 5] = (t * y * y + c) * Y; e[w + 6] = (t * y * z + q * x) * Y;
      e[w + 8] = (t * x * z + q * y) * Z; e[w + 9] = (t * y * z - q * x) * Z; e[w + 10] = (t * z * z + c) * Z;
      if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
      if (done) this.on[i] = 0; else this.act[k++] = i;
    }
    this.act.length = k; this.mesh.count = this.count; this.mesh.visible = this.count > 0;
    if (this.hi >= 0) this._up(this.mesh.instanceMatrix, this.lo, this.hi, 16);
    if (this.ch >= 0) this._up(this.mesh.instanceColor, this.cl, this.ch, 3);
    this.lo = this.cl = 1e9; this.hi = this.ch = -1;
  }
  _up(at, lo, hi, n) { at.clearUpdateRanges(); at.addUpdateRange(lo * n, (hi - lo + 1) * n); at.needsUpdate = true; }
  clear() { this.act.length = 0; this.on.fill(0); this.head = this.count = 0; this.mesh.count = 0; this.mesh.visible = false; }
}
