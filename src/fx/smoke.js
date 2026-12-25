// Lit, depth-sorted billboard smoke. One draw call for dust, smoke and fire.
import * as THREE from 'three';
import { makePuffAtlas } from './atlas.js';

const ST = 22; // floats per particle
// 0-2 pos 3-5 vel 6 size 7 growth 8 rot 9 rotv 10 age 11 life 12 drag 13 buoyancy 14 alpha 15 heat 16-18 colour 19 cell 20 ground 21 fadeIn

export class Smoke {
  constructor(max, sun) {
    this.max = max; this.limit = max; this.n = 0; this.fill = 0; this.fillBudget = 5;
    this.p = new Float32Array(max * ST);
    this.dens = new Float32Array(64 * 64 * 8); this.hurry = 1; // opacity per 4 m cell of air, and how fast everything ages
    this.order = new Uint16Array(max); this.key = new Float32Array(max);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 12), 12);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    g.setAttribute('iC', new THREE.InterleavedBufferAttribute(this.buf, 4, 8));
    g.instanceCount = 0;
    this.uni = {
      map: { value: makePuffAtlas() }, sunDir: { value: sun.dir }, sunCol: { value: sun.col },
      skyCol: { value: sun.sky }, dim: { value: 1 }, uVol: { value: 0 }, uTone: { value: 1 },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`
        attribute vec4 iPos, iA, iC;           // pos+size | rot,cell,alpha,heat | rgb,erosion
        uniform vec3 sunDir; uniform float uVol;
        varying vec2 vUv, vRot; varying vec4 vA, vC; varying vec3 vSun; varying float vY;
        void main(){
          if (uVol > .5 && iA.y < 7.5) { gl_Position = vec4(3., 3., 3., 1.); return; }   // drawn by volume.js instead
          float c = cos(iA.x), s = sin(iA.x);
          vec2 q = vec2(c*position.x - s*position.y, s*position.x + c*position.y);
          vec4 mv = viewMatrix * vec4(iPos.xyz, 1.);
          mv.xy += q * iPos.w; mv.z += iPos.w * .35;
          gl_Position = projectionMatrix * mv;
          float id = floor(mod(iA.y, 8.)); vec2 cell = vec2(mod(id, 2.), floor(id * .5));
          vUv = (position.xy * .5 + .5 + cell) * .5;
          vRot = vec2(c, s); vA = iA; vC = iC;
          vSun = normalize((viewMatrix * vec4(sunDir, 0.)).xyz);
          // height above ground of this corner, measured in sprite radii: soft contact with the street
          vY = (iPos.y + (viewMatrix[1][0]*q.x + viewMatrix[1][1]*q.y) * iPos.w) / iPos.w;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 sunCol, skyCol; uniform float dim, uTone;
        varying vec2 vUv, vRot; varying vec4 vA, vC; varying vec3 vSun; varying float vY;
        void main(){
          vec4 t = texture2D(map, vUv);
          float dens = smoothstep(vC.w * .7, vC.w * .7 + .8, t.a);
          float a = dens * vA.z * dim * smoothstep(-.02, .42, vY);
          if (a < .004) discard;
          vec2 n2 = t.rg * 2. - 1.;
          n2 = vec2(vRot.x*n2.x - vRot.y*n2.y, vRot.y*n2.x + vRot.x*n2.y);
          vec3 n = vec3(n2, sqrt(max(0., 1. - dot(n2, n2))));
          float l = clamp(dot(n, vSun) * .62 + .38, 0., 1.);
          float thin = (1. - t.a) * max(-vSun.z, 0.);            // sun glowing through thin edges
          float up = clamp(n.y * .5 + .5, 0., 1.);
          vec3 col = vC.rgb * (sunCol * (l * l * 1.05 + thin * .7) + skyCol * (.42 + .58 * up)) * mix(.74, 1.06, t.b);
          float h = vA.w * (.45 + .75 * t.a * t.b);
          vec3 fire = vec3(3.6, 1.25, .22) * smoothstep(.12, .75, h) + vec3(2.6, 2.4, 1.5) * smoothstep(.62, 1.05, h);
          col = mix(col, fire, smoothstep(.08, .5, h));
          gl_FragColor = vec4(col * uTone, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    });
    m.forceSinglePass = true;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.name = 'fx-smoke';
    this.mesh.raycast = () => {};
  }

  /** o: {p,v,size,grow,life,alpha,col,drag,buoy,heat,ground,fade} */
  add(x, y, z, vx, vy, vz, size, grow, life, alpha, col, drag = 1.6, buoy = 0, heat = 0, ground = 0, fade = .12, card = 0) {
    let i;
    if (this.n < this.limit) i = this.n++;
    else { // full: replace the oldest-looking of a few random candidates
      let best = 0, bv = -1;
      for (let k = 0; k < 5; k++) { const j = (Math.random() * this.n) | 0, f = this.p[j * ST + 10] / this.p[j * ST + 11]; if (f > bv) { bv = f; best = j; } }
      if (bv < .35) return; i = best;
    }
    const p = this.p, o = i * ST;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz;
    p[o + 6] = size; p[o + 7] = grow; p[o + 8] = Math.random() * 6.283; p[o + 9] = (Math.random() - .5) * .5;
    p[o + 10] = 0; p[o + 11] = life; p[o + 12] = drag; p[o + 13] = buoy; p[o + 14] = alpha; p[o + 15] = heat;
    p[o + 16] = col[0]; p[o + 17] = col[1]; p[o + 18] = col[2]; p[o + 19] = ((Math.random() * 4) | 0) + (card ? 8 : 0) + Math.random() * .96; p[o + 20] = ground; p[o + 21] = fade; // cell 8+: always a card
  }

  /** how opaque the air already is around a point: about 1 when a new puff would hardly show */
  crowd(x, y, z) { return this.dens[this.slot(x, y, z)] / 1.5; }
  slot(x, y, z) { return ((Math.floor(x / 4) & 63) * 64 + (Math.floor(z / 4) & 63)) * 8 + Math.min(7, Math.max(0, Math.floor(y / 4))); }

  /** 1 = plenty of fill-rate left, falls to ~0.1 as puffs cover the screen many times over */
  room() { return Math.max(.05, Math.min(1, 1.5 - this.fill / this.fillBudget)); }

  update(dt, cam, time) {
    const p = this.p, e = cam.matrixWorldInverse.elements;
    const f = cam.projectionMatrix.elements[5], asp = cam.aspect || 1, over = 1 + Math.min(.7, Math.max(0, this.fill / this.fillBudget - 1) * .7);
    let fill = 0; this.dens.fill(0);
    for (let i = 0; i < this.n; i++) {
      let o = i * ST;
      p[o + 10] += dt * over * this.hurry * (p[o + 1] > 6 ? 1.6 : 1);
      while (p[o + 10] >= p[o + 11]) { // swap-remove the dead
        if (--this.n <= i) { o = -1; break; }
        p.copyWithin(o, this.n * ST, this.n * ST + ST); p[o + 10] += dt * over;
      }
      if (o < 0) break;
      const k = Math.exp(-p[o + 12] * dt), s = p[o + 6], ground = p[o + 20];
      p[o + 3] *= k; p[o + 5] *= k; p[o + 4] = p[o + 4] * k + p[o + 13] * dt;
      const ph = p[o + 19] * 1.7 + i, tw = .35 * dt; // slow turbulence and a breath of wind
      p[o] += p[o + 3] * dt + (Math.sin(time * .7 + ph + p[o + 2] * .3) + .7) * tw;
      p[o + 1] += p[o + 4] * dt;
      p[o + 2] += p[o + 5] * dt + (Math.cos(time * .6 + ph + p[o] * .3) + .3) * tw;
      p[o + 6] = s + p[o + 7] * dt; p[o + 7] *= Math.exp(-.9 * dt);
      p[o + 8] += p[o + 9] * dt;
      const floor = s * (ground ? .3 : .42); // rolls out along the street instead of sinking in
      if (p[o + 1] < floor) { p[o + 1] += (floor - p[o + 1]) * Math.min(1, dt * 6); if (p[o + 4] < 0) p[o + 4] = 0; }
      const z = -(e[2] * p[o] + e[6] * p[o + 1] + e[10] * p[o + 2] + e[14]);
      this.key[i] = z; const r = s * f / Math.max(z, 1); fill += r * r / asp;
      const life = p[o + 10] / p[o + 11]; this.dens[this.slot(p[o], p[o + 1], p[o + 2])] += p[o + 14] * Math.min(1, (1 - life) * 2.2) * Math.min(1.6, s * s * .16);
    }
    this.fill = fill * .5;
    const n = this.n, ord = this.order.subarray(0, n), key = this.key;
    for (let i = 0; i < n; i++) ord[i] = i;
    ord.sort((a, b) => key[b] - key[a]);
    const a = this.buf.array;
    for (let j = 0; j < n; j++) {
      const o = ord[j] * ST, w = j * 12, t = p[o + 10] / p[o + 11];
      a[w] = p[o]; a[w + 1] = p[o + 1]; a[w + 2] = p[o + 2]; a[w + 3] = p[o + 6];
      a[w + 4] = p[o + 8]; a[w + 5] = p[o + 19];
      const inn = Math.min(1, p[o + 10] / p[o + 21]), out = 1 - t;
      a[w + 6] = p[o + 14] * inn * Math.min(1, out * 2.2) * (1 - (p[o + 15] > 1.2 ? .15 : .6) * Math.max(0, Math.min(1, (p[o + 1] - 3) / 9))) * Math.max(0, Math.min(1, (key[ord[j]] - 1.2) / (3 + p[o + 6] * 1.6))); // clears around the lens, and thins out with height so the collapse stays visible
      { const H = p[o + 15]; a[w + 7] = Math.min(1.15, H) * Math.max(0, 1 - p[o + 10] * 2.1 / (H > 1.2 ? H * H * .85 : 1)); } // a flash is over in half a second; petrol (heat above 1.2) rolls and burns on
      a[w + 8] = p[o + 16]; a[w + 9] = p[o + 17]; a[w + 10] = p[o + 18]; a[w + 11] = t * t * .3 + t * .5;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * 12); this.buf.needsUpdate = true; }
  }
  clear() { this.n = 0; this.fill = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}
