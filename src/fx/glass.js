// Glass: every shattered pane is cut into irregular shards (radial fracture around the impact
// point: rays through the four corners plus random ones, crossed by jittered rings, so the
// pieces tile the pane exactly). Shards fall, break once more on the ground, and persist.
import * as THREE from 'three';
const ST = 14; // vel3 ang3 state broke life floorSkew size pad

export class Glass {
  constructor(max, sun) {
    this.max = max; this.limit = max; this.head = 0; this.count = 0; this.queue = [];
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));   // corner index lives in 'k'
    g.setAttribute('k', new THREE.BufferAttribute(new Float32Array([0, 1, 2, 3]), 1));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.dyn = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8); this.dyn.setUsage(THREE.DynamicDrawUsage); // pos,seed | quat
    this.shp = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8); this.shp.setUsage(THREE.DynamicDrawUsage); // 4 corners
    g.setAttribute('iP', new THREE.InterleavedBufferAttribute(this.dyn, 4, 0)); g.setAttribute('iQ', new THREE.InterleavedBufferAttribute(this.dyn, 4, 4));
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.shp, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.shp, 4, 4));
    g.instanceCount = 0;
    this.uni = { sunDir: { value: sun.dir }, sunCol: { value: sun.col }, skyCol: { value: sun.sky }, dim: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`
        attribute float k; attribute vec4 iP, iQ, iA, iB;
        varying vec3 vN, vV; varying float vS, vE;
        vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        void main(){
          vec2 c = k < .5 ? iA.xy : k < 1.5 ? iA.zw : k < 2.5 ? iB.xy : iB.zw;
          vec3 w = iP.xyz + rot(iQ, vec3(c, 0.));
          vN = rot(iQ, vec3(0., 0., 1.)); vV = cameraPosition - w; vS = iP.w; vE = k < .5 || k > 2.5 ? 1. : 0.;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 sunDir, sunCol, skyCol; uniform float dim; varying vec3 vN, vV; varying float vS, vE;
        void main(){
          vec3 v = normalize(vV), n = normalize(vN); if (dot(n, v) < 0.) n = -n;
          // each shard is very slightly bowed so that a whole street of them never glints at once
          n = normalize(n + .16 * vec3(sin(vS*91.), sin(vS*57.), cos(vS*73.)));
          float f = pow(1. - max(dot(n, v), 0.), 3.);
          vec3 r = reflect(-v, n); float g = max(dot(r, sunDir), 0.);
          float glint = pow(g, 90.) * 9. + pow(g, 14.) * .8;
          vec3 body = vec3(.30, .52, .52) * (skyCol * .8 + sunCol * .35);
          vec3 refl = mix(vec3(.62, .60, .55), skyCol * 1.5, clamp(r.y * .5 + .5, 0., 1.));
          vec3 col = mix(body, refl, .18 + .7 * f) + sunCol * glint;
          col += vec3(.35, .55, .5) * smoothstep(.93, 1., vE) * .6;                       // bright green-ish cut edge
          float a = clamp(.34 + .5 * f + glint * .4, 0., .95) * dim;
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.name = 'fx-glass'; this.mesh.raycast = () => {};
    this.s = new Float32Array(max * ST); this.on = new Uint8Array(max); this.act = [];
    this.lo = this.sl = 1e9; this.hi = this.sh = -1; this.perFrame = 24;
    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._n = new THREE.Vector3();
  }

  /** queue a pane: c = 12 floats (corner loop, world), p = impact, v = pane velocity */
  shatter(c, p, v, imp) { if (this.queue.length < 400) this.queue.push([Array.from(c), p, v || [0, 0, 0], imp ?? .5]); }

  _pane([c, p, v, imp], rich) {
    const A = this._a.set(c[3] - c[0], c[4] - c[1], c[5] - c[2]), B = this._b.set(c[9] - c[0], c[10] - c[1], c[11] - c[2]);
    const W = A.length(), H = B.length(); if (W < .05 || H < .05) return;
    A.divideScalar(W); B.addScaledVector(A, -B.dot(A)).normalize(); const N = this._n.crossVectors(A, B);
    this._m.makeBasis(A, B, N); const Q = this._q.setFromRotationMatrix(this._m);
    const rel = p ? [p[0] - c[0], p[1] - c[1], p[2] - c[2]] : [0, 0, 0];
    let ix = rel[0] * A.x + rel[1] * A.y + rel[2] * A.z, iy = rel[0] * B.x + rel[1] * B.y + rel[2] * B.z;
    if (!p || !(ix > 0 && ix < W)) ix = W * (.25 + Math.random() * .5); if (!p || !(iy > 0 && iy < H)) iy = H * (.25 + Math.random() * .5);
    ix = Math.min(W * .92, Math.max(W * .08, ix)); iy = Math.min(H * .92, Math.max(H * .08, iy));
    const ang = [[0, 0], [W, 0], [W, H], [0, H]].map(q => Math.atan2(q[1] - iy, q[0] - ix));
    const extra = rich ? 3 + (Math.random() * 2 | 0) : 1; for (let i = 0; i < extra; i++) ang.push(Math.random() * 6.283 - 3.1416);
    ang.sort((a, b) => a - b);
    const edge = a => { const x = Math.cos(a), y = Math.sin(a); return Math.min(x > 1e-6 ? (W - ix) / x : x < -1e-6 ? -ix / x : 1e9, y > 1e-6 ? (H - iy) / y : y < -1e-6 ? -iy / y : 1e9); };
    const rings = rich ? [0, .3, .64, 1] : [0, .5, 1], n = ang.length;
    const R = ang.map(a => rings.map((f, i) => edge(a) * (i && f < 1 ? f + (Math.random() - .5) * .2 : f)));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a0 = ang[i], a1 = ang[j]; if (Math.abs(a1 - a0) < .04) continue;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      for (let r = 0; r + 1 < rings.length; r++) {
        const P = [R[i][r] * c0, R[i][r] * s0, R[i][r + 1] * c0, R[i][r + 1] * s0, R[j][r + 1] * c1, R[j][r + 1] * s1, R[j][r] * c1, R[j][r] * s1];
        const mx = (P[0] + P[2] + P[4] + P[6]) / 4, my = (P[1] + P[3] + P[5] + P[7]) / 4;
        for (let k = 0; k < 8; k += 2) { P[k] -= mx; P[k + 1] -= my; }
        const lx = ix + mx, ly = iy + my, near = Math.exp(-Math.hypot(mx, my) * 1.1), k = (.6 + imp * 4.5) * (.35 + near), sd = Math.random() < .72 ? 1 : -1;
        const out = 1.2 * k * sd * Math.random(), hd = Math.hypot(mx, my) + .01;
        this._add(c[0] + A.x * lx + B.x * ly, c[1] + A.y * lx + B.y * ly, c[2] + A.z * lx + B.z * ly, Q,
          v[0] + N.x * out + (A.x * mx + B.x * my) / hd * k * .7 + (Math.random() - .5) * .7,
          v[1] + N.y * out + (A.y * mx + B.y * my) / hd * k * .6 + Math.random() * .5 - .2,
          v[2] + N.z * out + (A.z * mx + B.z * my) / hd * k * .7 + (Math.random() - .5) * .7, P, 1 + k * 1.6, 0);
      }
    }
  }
  _add(x, y, z, q, vx, vy, vz, P, spin, broke) {
    const i = this.head; this.head = (i + 1) % this.limit; this.count = Math.max(this.count, i + 1);
    this.dyn.array.set([x, y, z, Math.random(), q.x, q.y, q.z, q.w], i * 8); this.shp.array.set(P, i * 8);
    const s = this.s, o = i * ST;
    s[o] = vx; s[o + 1] = vy; s[o + 2] = vz;
    s[o + 3] = (Math.random() - .5) * spin * 2.4; s[o + 4] = (Math.random() - .5) * spin * 2.4; s[o + 5] = (Math.random() - .5) * spin * 2.4;
    s[o + 6] = broke; s[o + 7] = 12;
    this.sl = Math.min(this.sl, i); this.sh = Math.max(this.sh, i); if (!this.on[i]) { this.on[i] = 1; this.act.push(i); }
  }
  update(dt) {
    let budget = this.perFrame;
    while (this.queue.length && budget > 0) { this._pane(this.queue.shift(), this.queue.length < 40 && this.limit > 1500); budget--; }
    const s = this.s, d = this.dyn.array, sh = this.shp.array, q = this._q; let k = 0, splits = 60;
    const L = this.act.length;
    for (let j = 0; j < L; j++) {
      const i = this.act[j], o = i * ST, w = i * 8;
      s[o + 1] -= 9.4 * dt; s[o + 7] -= dt; const dr = Math.exp(-.35 * dt); s[o] *= dr; s[o + 2] *= dr;
      d[w] += s[o] * dt; d[w + 1] += s[o + 1] * dt; d[w + 2] += s[o + 2] * dt;
      // integrate the tumble
      const ax = s[o + 3] * dt * .5, ay = s[o + 4] * dt * .5, az = s[o + 5] * dt * .5, x = d[w + 4], y = d[w + 5], z = d[w + 6], u = d[w + 7];
      q.set(x + ax * u + ay * z - az * y, y + ay * u + az * x - ax * z, z + az * u + ax * y - ay * x, u - ax * x - ay * y - az * z).normalize();
      let done = false;
      if (d[w + 1] < .03) {
        d[w + 1] = .03;
        if (s[o + 6] < 1 && s[o + 1] < -2 && splits > 0) { // second break: this shard halves, plus one or two splinters
          splits--; s[o + 6] = 1; const sp = -s[o + 1];
          const P = Array.from(sh.subarray(w, w + 8)), a = .35 + Math.random() * .3;
          for (let e = 0; e < 2; e++) {
            const m = P.map((v, n) => v * (e ? .34 : .5) * (n % 3 ? 1.1 : .8));
            this._add(d[w] + (Math.random() - .5) * .2, .05, d[w + 2] + (Math.random() - .5) * .2, q, s[o] * .6 + (Math.random() - .5) * sp * .3, sp * (.12 + Math.random() * .16), s[o + 2] * .6 + (Math.random() - .5) * sp * .3, m, 5, 1);
          }
          for (let e = 0; e < 8; e++) sh[w + e] *= a + .2; this.sl = Math.min(this.sl, i); this.sh = Math.max(this.sh, i);
          s[o + 1] = sp * .14; s[o] *= .5; s[o + 2] *= .5;
        } else if (Math.abs(s[o + 1]) > 1.6) { s[o + 1] *= -.18; s[o] *= .5; s[o + 2] *= .5; }
        else done = true;
      }
      if (s[o + 7] < 0) { done = true; d[w + 1] = .03; }
      if (done) { // lie flat with a slight random tilt: glitter
        const t = Math.random() * 6.283, k2 = Math.SQRT1_2; q.set(-k2 + (Math.random() - .5) * .16, (Math.random() - .5) * .16, 0, k2).normalize();
        const cy = Math.cos(t / 2), sy = Math.sin(t / 2), X = q.x, Y = q.y, Z = q.z, Wq = q.w;
        q.set(cy * X + sy * Z, cy * Y + sy * Wq, cy * Z - sy * X, cy * Wq - sy * Y); d[w + 1] = .02 + Math.random() * .03;
      }
      d[w + 4] = q.x; d[w + 5] = q.y; d[w + 6] = q.z; d[w + 7] = q.w;
      if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
      if (done) this.on[i] = 0; else this.act[k++] = i;
    }
    for (let j = L; j < this.act.length; j++) this.act[k++] = this.act[j]; // splinters born during this pass
    this.act.length = k;
    this.geo.instanceCount = this.count; this.mesh.visible = this.count > 0;
    this.lo = Math.min(this.lo, this.sl); this.hi = Math.max(this.hi, this.sh);
    if (this.hi >= 0) up(this.dyn, this.lo, this.hi); if (this.sh >= 0) up(this.shp, this.sl, this.sh);
    this.lo = this.sl = 1e9; this.hi = this.sh = -1;
  }
  clear() { this.queue.length = 0; this.act.length = 0; this.on.fill(0); this.head = this.count = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}
function up(b, lo, hi) { b.clearUpdateRanges(); b.addUpdateRange(lo * 8, (hi - lo + 1) * 8); b.needsUpdate = true; }
