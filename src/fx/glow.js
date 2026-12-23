// Additive bits in one draw call: sparks (velocity-stretched), flashes, shock rings.
import * as THREE from 'three';
const ST = 14; // pos3 vel3 size type r g b age life grow
export const SPARK = 0, FLASH = 1, RING = 2, GROUND = 3, DROP = .25; // DROP: water, streaks like a spark but keeps its colour and dies on the ground

export class Glow {
  constructor(max) {
    this.max = max; this.limit = max; this.n = 0; this.p = new Float32Array(max * ST);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 12), 12); this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    ['iP', 'iV', 'iC'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */`
        attribute vec4 iP, iV, iC; varying vec2 vP; varying vec4 vC; varying float vT;
        void main(){
          vP = position.xy; vC = iC; vT = iV.w; vec4 mv;
          if (iV.w > 2.5) mv = viewMatrix * vec4(iP.xyz + vec3(position.x, 0., position.y) * iP.w, 1.);
          else {
            mv = viewMatrix * vec4(iP.xyz, 1.);
            if (iV.w < .5) {
              vec2 v = (viewMatrix * vec4(iV.xyz, 0.)).xy; float l = length(v);
              vec2 d = l > .01 ? v / l : vec2(0., 1.);
              // never thinner than ~1.3 px on a phone, whatever the zoom
              float w = max(iP.w, -mv.z * .0011 / projectionMatrix[1][1] * 2.);
              mv.xy += d * position.y * (w + l * .022) + vec2(-d.y, d.x) * position.x * w;
            } else { mv.xy += position.xy * iP.w; mv.z += min(iP.w, 4.); }
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vP; varying vec4 vC; varying float vT;
        void main(){
          float r = length(vP), a;
          if (vT < .5) a = (1. - vP.x*vP.x) * (1. - vP.y*vP.y);
          else if (vT < 1.5) { a = max(0., 1. - r); a = a*a*a*1.4 + smoothstep(.34, .0, r) * .8; }
          else { a = r < .92 ? pow(r / .92, vT > 2.5 ? 7. : 12.) : smoothstep(1., .92, r); a *= .55; }
          gl_FragColor = vec4(vC.rgb, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a * vC.a, 0.);
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 22; this.mesh.name = 'fx-glow';
    this.mesh.raycast = () => {};
  }
  add(type, x, y, z, vx, vy, vz, size, r, g, b, life, grow = 0) {
    if (this.n >= this.limit) { if (type < 1) return; this.n--; }
    this.p.set([x, y, z, vx, vy, vz, size, type, r, g, b, 0, life, grow], this.n++ * ST);
  }
  update(dt) {
    const p = this.p, a = this.buf.array;
    for (let i = 0; i < this.n; i++) {
      let o = i * ST; p[o + 11] += dt;
      while (p[o + 11] >= p[o + 12]) { if (--this.n <= i) { o = -1; break; } p.copyWithin(o, this.n * ST, this.n * ST + ST); p[o + 11] += dt; }
      if (o < 0) break;
      const ty = p[o + 7], t = p[o + 11] / p[o + 12];
      if (ty === DROP) { p[o + 4] -= 9.8 * dt; if (p[o + 1] < .05 && p[o + 4] < 0) p[o + 11] = p[o + 12]; }
      else if (ty === SPARK) {
        p[o + 4] -= 9.8 * dt; const k = Math.exp(-.7 * dt); p[o + 3] *= k; p[o + 5] *= k;
        if (p[o + 1] < .04 && p[o + 4] < 0) { p[o + 4] *= -.42; p[o + 3] *= .6; p[o + 5] *= .6; p[o + 1] = .04; }
      }
      p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt;
      p[o + 6] += p[o + 13] * dt; p[o + 13] *= Math.exp(-2.6 * dt);
      const w = i * 12;
      a[w] = p[o]; a[w + 1] = p[o + 1]; a[w + 2] = p[o + 2]; a[w + 3] = p[o + 6];
      a[w + 4] = p[o + 3]; a[w + 5] = p[o + 4]; a[w + 6] = p[o + 5]; a[w + 7] = ty;
      const c = ty === SPARK ? 1 - t * .8 : 1; // sparks cool from white-yellow to dull orange
      a[w + 8] = p[o + 8]; a[w + 9] = p[o + 9] * c; a[w + 10] = p[o + 10] * c * c; a[w + 11] = (1 - t) * (ty === FLASH ? 1 - t : 1);
    }
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * 12); this.buf.needsUpdate = true; }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}
