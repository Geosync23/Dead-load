// Volumetric smoke. Same puffs as the cards (the simulation in smoke.js), drawn differently:
//   1. splat   every puff is added, slice by slice, into a small 3D grid (a 2D atlas of y-slices) on the GPU
//   2. light   each grid cell marches towards the sun once: self shadowing, and the cloud's shadow on the street
//   3. pack    density and light of slice y and y+1 side by side, so a trilinear lookup is a single fetch
//   4. march   short raymarch at reduced resolution inside the cloud's screen rectangle; the definition comes from
//              eroding the soft grid with a tiling billow texture (noise3.js)
//   5. merge   depth-aware upsampling over the scene, plus the cloud's shadow
// Nothing is created before the mode is first switched on, and nothing runs while there is no smoke.
import * as THREE from 'three';
import { bakeBillows } from './noise3.js';

const G = 64, NY = 32, TX = 8, TY = 4, K = 14;     // grid, atlas tiling, slices per puff
export const LEVELS = [{ div: 2, steps: 30 }, { div: 2.5, steps: 24 }, { div: 3.2, steps: 18 }];

const VS = 'varying vec2 vUv; uniform vec4 uRect; void main(){ vec2 q = mix(uRect.xy, uRect.zw, position.xy*.5+.5); vUv = q; gl_Position = vec4(q*2.-1., 0., 1.); }';
const COMMON = /* glsl */`
  #define TILE vec2(${TX}., ${TY}.)
  uniform vec3 uO, uS;                                   // grid corner and size, metres
  vec2 tile(vec2 u, float s){ s = clamp(s, 0., ${NY - 1}.); u = clamp(u, ${(.5 / G).toFixed(6)}, ${(1 - .5 / G).toFixed(6)}); return (vec2(mod(s, ${TX}.), floor(s / ${TX}. + .01)) + u) / TILE; }`;
const VOL = /* glsl */`uniform sampler2D tV; uniform highp sampler2D tD; uniform vec3 uCam, uX, uY, uZ; uniform vec2 uNF;
  vec2 V(vec3 u){ vec2 h = u.xz * ${G}. - .5, i = floor(h), w = h - i; u.xz = (i + mix(w, w * w * (3. - 2. * w), .7) + .5) / ${G}.; float s = u.y * ${NY}. - .5, f = clamp(floor(s), 0., ${NY - 1}.); vec4 v = texture2D(tV, tile(u.xz, f)); float y = clamp(s - f, 0., 1.); return mix(v.xz, v.yw, mix(y, y * y * (3. - 2. * y), .5)); }   // density, sun
  float Z(vec2 u){ float d = texture2D(tD, u).r; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
  vec3 dirAt(vec2 u){ vec2 n = u * 2. - 1.; return uZ + uX * n.x + uY * n.y; }`;

const SPLAT_VS = /* glsl */`attribute vec4 iPos, iA, iC; varying vec3 vL; varying vec4 vD; varying vec2 vU; varying float vE; uniform vec3 uO, uS;
  void main(){
    vec3 vox = uS / vec3(${G}., ${NY}., ${G}.); float r0 = iPos.w * .92, r = max(r0, max(vox.x, vox.y) * 1.1);
    float s = max(0., ceil((iPos.y - r - uO.y) / vox.y - .5)) + position.z, y = uO.y + (s + .5) * vox.y;
    gl_Position = vec4(3., 3., 3., 1.); vL = vec3(0.); vD = vec4(0.); vU = vec2(0.); vE = 0.;
    if (iA.y > 7.5 || iA.z < .004 || y > iPos.y + r || s > ${NY - 1}.5) return;          // 8+: spray and steam stay cards
    vec2 u = (iPos.xz + position.xy * r - uO.xz) / uS.xz; vU = u;
    gl_Position = vec4((vec2(mod(s, ${TX}.), floor(s / ${TX}. + .01)) + u) / vec2(${TX}., ${TY}.) * 2. - 1., 0., 1.);
    vL = vec3(position.x, (y - iPos.y) / r, position.y);
    float sig = -log(1. - min(.93, iA.z)) / (r0 * .95) * pow(r0 / r, 3.);                // as opaque through the middle as the card
    float dark = clamp(1. - dot(iC.rgb, vec3(.36, .4, .24)) / .60, 0., 1.);
    vD = vec4(sig, sig * iA.w, sig * dark, fract(iA.y) * 61.7 + floor(iA.y) * 13.1); vE = iC.w;
  }`;
const SPLAT_FS = /* glsl */`varying vec3 vL; varying vec4 vD; varying vec2 vU; varying float vE;
  void main(){
    if (vU.x < 0. || vU.y < 0. || vU.x > 1. || vU.y > 1.) discard;
    // no two puffs alike: each has its own orientation, proportions, lump size and lean, all from one random number
    vec4 h = fract(sin(vD.w * vec4(12.99, 78.23, 37.72, 53.11)) * vec4(43758.5, 22578.1, 19642.3, 31415.9)); float c1 = cos(h.x * 6.283), s1 = sin(h.x * 6.283), c2 = cos(h.y * 6.283), s2 = sin(h.y * 6.283);
    vec3 l = vec3(c1 * vL.x - s1 * vL.z, vL.y, s1 * vL.x + c1 * vL.z); l = vec3(l.x, c2 * l.y - s2 * l.z, s2 * l.y + c2 * l.z); vec3 e = l * mix(vec3(.88), vec3(1.28), h.zwx) + (h.wxy - .5) * .30 * dot(vL, vL);
    float r2 = max(dot(e, e), dot(vL, vL)); if (r2 >= 1.) discard; float f = 1. - r2; f *= f;
    vec3 q = l * mix(2.3, 5.6, h.w) + h.xyz * 40.; float n = sin(q.x + sin(q.y * 1.3)) * sin(q.y + sin(q.z * 1.2)) * sin(q.z + sin(q.x * 1.4));   // lumps that travel with the puff
    f *= max(0., 1. + n * 1.1 - vE * .55); gl_FragColor = vec4(vD.xyz * f * 1.9, 0.);
  }`;
const LIGHT_FS = /* glsl */`varying vec2 vUv; uniform sampler2D tA; uniform vec3 uSun;
  float D(vec3 u){ if (any(lessThan(u, vec3(0.))) || any(greaterThan(u, vec3(1.)))) return 0.; float s = u.y * ${NY}. - .5, f = floor(s); return mix(texture2D(tA, tile(u.xz, f)).r, texture2D(tA, tile(u.xz, f + 1.)).r, s - f); }
  void main(){
    vec2 t = vUv * TILE, c = floor(t); vec3 u = vec3(fract(t).x, (c.y * ${TX}. + c.x + .5) / ${NY}., fract(t).y); float tau = 0., at = .5, h = .9;
    for (int i = 0; i < 7; i++) { at += h * .5; tau += D(u + uSun * at / uS) * h; at += h * .5; h *= 1.45; }
    gl_FragColor = vec4(texture2D(tA, vUv).r, exp(-tau * .8), 0., 1.);
  }`;
const PACK_FS = /* glsl */`varying vec2 vUv; uniform sampler2D tA;
  void main(){ vec2 t = vUv * TILE, c = floor(t); vec4 a = texture2D(tA, vUv), b = texture2D(tA, tile(fract(t), c.y * ${TX}. + c.x + 1.)); gl_FragColor = vec4(a.r, b.r, a.g, b.g); }`;
const MARCH_FS = VOL + /* glsl */`varying vec2 vUv; uniform highp sampler3D tN; uniform sampler2D tS; uniform vec3 uSun, uSunCol, uSky; uniform float uTime, uDim, uHot, uPix; uniform vec4 uL[2];
  const mat3 R1 = mat3(.803, .362, -.473, -.497, .841, -.200, .325, .396, .859), R2 = mat3(.512, -.710, .483, .786, .614, .069, -.346, .344, .873);
  // smoothed lookup: plain trilinear filtering shows its cells close up
  vec3 N(vec3 q, float l){ if (l < .6) { vec3 h = q * 64. - .5, i = floor(h), w = h - i; q = (i + w * w * (3. - 2. * w) + .5) / 64.; } return textureLod(tN, q, l).rgb; }
  void main(){
    vec3 d = dirAt(vUv); float len = length(d), zMax = min(Z(vUv), uNF.y * .98); vec3 inv = 1. / d, a = (uO - uCam) * inv, b = (uO + uS - uCam) * inv, lo = min(a, b), hi = max(a, b);
    float z = max(max(lo.x, max(lo.y, lo.z)), .4), end = min(min(hi.x, min(hi.y, hi.z)), zMax); if (end <= z) discard;
    float vox = uS.x / ${G}., mean = (end - z) * len / float(STEPS), fine = max(vox * .55, mean * .34), coarse = max(vox * 1.5, mean * 1.15);
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); z += coarse * j / len;
    float phase = .55 * pow(max(dot(d / len, uSun), 0.), 5.); vec3 C = vec3(0.); float Tr = 1.; bool was = false;
    for (int i = 0; i < STEPS; i++) {
      if (z >= end || Tr < .025) break;
      vec3 p = uCam + d * z, u = (p - uO) / uS; vec2 v = V(u);
      if (v.x < .012) { z += coarse / len; was = false; continue; }
      if (!was) { was = true; if (i > 0) { // step back to the skin of the cloud, so neighbouring pixels agree on where it starts
        float s0 = z - coarse / len, s1 = z; for (int k = 0; k < 3; k++) { float sm = (s0 + s1) * .5; if (V((uCam + d * sm - uO) / uS).x < .012) s0 = sm; else s1 = sm; }
        z = s1 + fine * j * .4 / len; p = uCam + d * z; u = (p - uO) / uS; v = V(u); } }
      float shape = 1. - exp(-v.x * 2.6), lod = max(0., log2(z * uPix * 20.));
      // The billow texture tiles, the cloud must not: a slow warp bends space differently everywhere, every octave is turned to its own odd angle
      // (so their repeats never line up), and the same slow field makes some parts dense and cauliflowered, others thin and torn.
      vec3 w0 = textureLod(tN, p.zxy * vec3(.0113, .0171, .0127) + vec3(.13, .57 - uTime * .004, .31), 1.5).rgb, w = (w0 - .5) + .35 * sin(p.yzx * vec3(.173, .119, .141) + p.zxy * vec3(.067, .093, .057));
      vec3 q = R1 * p * (.061 + .010 * w0.g) + w * .55 - vec3(uTime * .010, uTime * .034, uTime * .006), n1 = N(q, max(0., lod - 1.6)), n2 = N(R2 * p * .193 + w * .9 + n1.r * .16 + vec3(.37, uTime * -.03, .11), lod), n = mix(n1, n2, .30 + .22 * w0.b);
      if (lod < .1) n += (N(R1 * p.zxy * .611 + w + n2.r * .2, 0.) - .5) * .22 * smoothstep(26., 10., z);     // one more octave right in front of the lens
      float e = shape * 1.30 - (1. - n.r) * mix(.95, 1.65, smoothstep(.30, .70, w0.r)), sig = v.x * smoothstep(.0, .10, e) * 5. * smoothstep(1., 9., z) + v.x * .05, ds = min(mix(coarse * .8, fine, min(1., shape * 2.2)), (end - z) * len + .02), al = 1. - exp(-sig * ds);
      if (al > .002) {
        float rel = clamp(.46 + (n.r - n.g) * 2.9, 0., 1.), up = clamp(.5 + (n.r - n.b) * 2.2, 0., 1.), sunT = v.y;
        vec3 alb = vec3(.755, .715, .655), c = uSunCol * sunT * (.10 + 2.3 * rel * rel + phase * (1. - shape * .6)) + uSky * (.34 + .66 * up) * (.25 + .75 * sunT) * mix(1., .72, smoothstep(-.02, .45, e));
        if (uHot > 0.) {
          vec3 s3 = texture2D(tS, tile(u.xz, floor(u.y * ${NY}.))).rgb / max(v.x, .02); alb = mix(alb, vec3(.12, .11, .105), clamp(s3.b, 0., 1.)); float h = clamp(s3.g, 0., 1.2) * (.45 + .9 * n.r);
          c = mix(c * alb, vec3(3.6, 1.25, .22) * smoothstep(.12, .7, h) + vec3(2.6, 2.3, 1.3) * smoothstep(.55, .95, h), smoothstep(.08, .45, h));
          for (int k = 0; k < 2; k++) { vec3 o = uL[k].xyz - p; c += alb * vec3(5.5, 2.5, .8) * uL[k].w / (1. + dot(o, o) * .10) * (.5 + .5 * n.r); }
        } else c *= alb;
        C += Tr * al * c; Tr *= 1. - al;
      }
      z += ds / len;
    }
    gl_FragColor = vec4(C * (.35 + .65 * uDim), 1. - Tr) * uDim;
  }`;
const MERGE_FS = VOL + /* glsl */`varying vec2 vUv; uniform sampler2D tA, tF; uniform vec2 uPx; uniform float uWater, uDim; uniform vec4 uBox;
  void main(){
    vec4 s = texture2D(tA, vUv), f = vec4(0.); float z = Z(vUv);
    if (vUv.x > uBox.x && vUv.y > uBox.y && vUv.x < uBox.z && vUv.y < uBox.w) {
      vec2 g = vUv / uPx - .5, b = floor(g), w = g - b, u0 = (b + .5) * uPx, u1 = u0 + uPx; vec4 d = vec4(Z(u0), Z(vec2(u1.x, u0.y)), Z(vec2(u0.x, u1.y)), Z(u1)), e = abs(d - z);
      if (max(max(e.x, e.y), max(e.z, e.w)) < z * .02 + .4) f = texture2D(tF, vUv);
      else { vec4 k = vec4((1. - w.x) * (1. - w.y), w.x * (1. - w.y), (1. - w.x) * w.y, w.x * w.y) / (.03 * z + e) + 1e-6; f = (texture2D(tF, u0) * k.x + texture2D(tF, vec2(u1.x, u0.y)) * k.y + texture2D(tF, vec2(u0.x, u1.y)) * k.z + texture2D(tF, u1) * k.w) / dot(k, vec4(1.)); }
    }
    vec3 u = (uCam + dirAt(vUv) * z - uO) / uS, m = smoothstep(vec3(0.), vec3(.08), u) * smoothstep(vec3(0.), vec3(.08), 1. - u); float k = m.x * m.z * step(-.05, u.y) * smoothstep(0., .05, 1. - u.y) * uDim;
    if (k > 0.) s.rgb *= mix(vec3(1.), mix(vec3(.50, .54, .62), vec3(1.), V(vec3(u.x, max(u.y, .02), u.z)).y), k);   // the cloud shades the street and the walls
    gl_FragColor = vec4(s.rgb * (1. - f.a) + f.rgb, mix(s.a * uWater, 1., f.a));                                    // alpha: where the composite must not add ambient occlusion
  }`;

export function createVolume(world, smoke, sun) {
  const renderer = world.three.renderer, gl = renderer.getContext(), T = v => ({ value: v ?? null }), O = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), v3 = new THREE.Vector3(), clearC = new THREE.Color();
  let ready = false, baking = false, splatRT, lightRT, packRT, lowRT = null, outRT = null, quad, qs, qc, mats, splatScene, splatMesh;
  let level = 0, base = 0, slow = 0, bench = false, any = false, hot = false, vox = 0, time = 0, lights = [], last = 0, cost = 0;

  const grid = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });

  function build(noise) {
    splatRT = grid(G * TX, G * TY); lightRT = grid(G * TX, G * TY); packRT = grid(G * TX, G * TY);
    const square = new THREE.BufferGeometry(); square.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); square.setIndex([0, 1, 2, 0, 2, 3]);
    qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(square, null); quad.frustumCulled = false; qs = new THREE.Scene(); qs.add(quad);
    const g = { uO: T(O), uS: T(S), uRect: T(new THREE.Vector4(0, 0, 1, 1)) }, cam = { uCam: T(new THREE.Vector3()), uX: T(new THREE.Vector3()), uY: T(new THREE.Vector3()), uZ: T(new THREE.Vector3()), uNF: T(new THREE.Vector2()), tD: T(), tV: T(packRT.texture) }, rect = T(new THREE.Vector4(0, 0, 1, 1)), dim = T(1);
    const pass = (fragmentShader, u, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: COMMON + fragmentShader, uniforms: { ...g, ...u }, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    mats = {
      light: pass(LIGHT_FS, { tA: T(splatRT.texture), uSun: T(sun.dir) }), pack: pass(PACK_FS, { tA: T(lightRT.texture) }),
      march: pass(MARCH_FS, { ...cam, uRect: rect, tS: T(splatRT.texture), tN: T(noise), uSun: T(sun.dir), uSunCol: T(sun.col), uSky: T(sun.sky), uTime: T(0), uDim: dim, uHot: T(0), uPix: T(.001), uL: T([new THREE.Vector4(), new THREE.Vector4()]) }, { STEPS: 30 }),
      merge: pass(MERGE_FS, { ...cam, uBox: rect, tA: T(), tF: T(), uPx: T(new THREE.Vector2()), uWater: T(0), uDim: dim }),
    };
    // the instances are the very buffer the cards are drawn from; each puff gets up to K slices
    const sg = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let k = 0; k < K; k++) { pos.push(-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k); idx.push(...[0, 1, 2, 0, 2, 3].map(i => i + k * 4)); }
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); sg.setIndex(idx); for (const n of ['iPos', 'iA', 'iC']) sg.setAttribute(n, smoke.geo.getAttribute(n)); sg.instanceCount = 0;
    splatMesh = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: { uO: g.uO, uS: g.uS }, vertexShader: SPLAT_VS, fragmentShader: SPLAT_FS, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    splatMesh.frustumCulled = false; splatScene = new THREE.Scene(); splatScene.add(splatMesh); ready = true;
  }

  function setLevel(l) { level = l; if (mats) { mats.march.defines.STEPS = LEVELS[l].steps; mats.march.needsUpdate = true; } if (lowRT) lowRT.dispose(); lowRT = null; }
  function targets(rt) {
    if (!outRT || outRT.width !== rt.width || outRT.height !== rt.height) { if (outRT) outRT.dispose(); if (lowRT) lowRT.dispose(); outRT = grid(rt.width, rt.height); lowRT = null; }
    if (!lowRT) { const d = LEVELS[level].div; lowRT = grid(Math.max(4, Math.round(rt.width / d)), Math.max(4, Math.round(rt.height / d))); }
  }

  /** the grid covers every puff; it moves and scales in steps so the smoke does not shimmer */
  function place() {
    const a = smoke.buf.array, n = smoke.n; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = 0; any = hot = false;
    for (let i = 0; i < n; i++) {
      const w = i * 12; if (a[w + 5] > 7.5 || a[w + 6] < .01) continue; any = true; const r = a[w + 3] * .92, x = a[w], z = a[w + 2];
      if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r; if (z - r < z0) z0 = z - r; if (z + r > z1) z1 = z + r; if (a[w + 1] + r > y1) y1 = a[w + 1] + r; if (a[w + 7] > .02 || a[w + 8] < .5) hot = true;
    }
    if (!any) { vox = 0; return; }
    const ex = Math.min(110, Math.max(x1 - x0, z1 - z0) + 1), ey = Math.min(46, y1 + 1), inside = x0 >= O.x && x1 <= O.x + S.x && z0 >= O.z && z1 <= O.z + S.z && ey <= S.y;
    if (vox && inside && S.x < ex * 1.9 + 6 && S.y < ey * 2.2 + 4) return;
    const step = v => Math.max(.3, Math.pow(1.22, Math.ceil(Math.log(v) / Math.log(1.22)))); vox = step(ex * 1.14 / G); S.set(vox * G, step(ey * 1.1 / NY) * NY, vox * G);
    const q = vox * 2; O.set(Math.round(((x0 + x1) / 2 - S.x / 2) / q) * q, -.4, Math.round(((z0 + z1) / 2 - S.z / 2) / q) * q);
  }
  /** the part of the screen the grid can cover */
  function screenRect(cam, out) {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let i = 0; i < 8; i++) {
      v3.set(O.x + (i & 1) * S.x, O.y + (i >> 1 & 1) * S.y, O.z + (i >> 2) * S.z).applyMatrix4(cam.matrixWorldInverse); if (v3.z > -cam.near * 2) return out.set(0, 0, 1, 1);
      v3.applyMatrix4(cam.projectionMatrix); const x = v3.x * .5 + .5, y = v3.y * .5 + .5; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return out.set(Math.max(0, x0), Math.max(0, y0), Math.max(0, Math.min(1, x1)), Math.max(0, Math.min(1, y1)));
  }
  const run = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); };

  function draw(rt, water, cam) {
    const u = mats.march.uniforms, e = cam.matrixWorld.elements, ty = 1 / cam.projectionMatrix.elements[5], tx = 1 / cam.projectionMatrix.elements[0];
    u.uCam.value.set(e[12], e[13], e[14]); u.uX.value.set(e[0] * tx, e[1] * tx, e[2] * tx); u.uY.value.set(e[4] * ty, e[5] * ty, e[6] * ty); u.uZ.value.set(-e[8], -e[9], -e[10]); u.uNF.value.set(cam.near, cam.far); u.tD.value = rt.depthTexture;
    u.uTime.value = time; u.uPix.value = 2 * ty / lowRT.height; u.uHot.value = hot || lights.length ? 1 : 0; for (let i = 0; i < 2; i++) { const l = lights[i], q = u.uL.value[i]; if (l) q.set(l.p[0], l.p[1], l.p[2], l.k); else q.w = 0; }
    screenRect(cam, u.uRect.value); splatMesh.geometry.instanceCount = smoke.n;
    renderer.setRenderTarget(splatRT); renderer.clear(true, false, false); renderer.render(splatScene, qc); run(mats.light, lightRT); run(mats.pack, packRT);
    renderer.setRenderTarget(lowRT); renderer.clear(true, false, false); run(mats.march, lowRT);
    const m = mats.merge.uniforms; m.tA.value = (water || rt).texture; m.tF.value = lowRT.texture; m.uPx.value.set(1 / lowRT.width, 1 / lowRT.height); m.uWater.value = water ? 1 : 0; run(mats.merge, outRT); return outRT;
  }

  /** time the real passes on this very GPU with a stand-in cloud, and start at a level it can afford */
  const px = new Uint16Array(4), sync = () => { renderer.setRenderTarget(outRT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.HALF_FLOAT, px); };
  function measure(rt, water, cam) {
    bench = false; const a = smoke.buf.array, C = 90, keep = a.slice(0, C * 12), n = smoke.n, upload = () => { smoke.buf.clearUpdateRanges(); smoke.buf.needsUpdate = true; vox = 0; place(); };
    for (let i = 0; i < C; i++) { const r = 5 + Math.random() * 17, q = Math.random() * 6.28; a.set([Math.cos(q) * r, 1 + Math.random() * 7, Math.sin(q) * r, 3 + Math.random() * 2, q, i % 4, .5, 0, .75, .7, .65, .2], i * 12); }
    smoke.n = C; upload(); let l = base;
    for (;; l++) { setLevel(l); targets(rt); draw(rt, water, cam); sync(); cost = 1e9; for (let i = 0; i < 2; i++) { const t = performance.now(); draw(rt, water, cam); sync(); cost = Math.min(cost, performance.now() - t); } if (cost <= 5.5 || l === LEVELS.length - 1) break; }
    a.set(keep); smoke.n = n; upload(); if (cost > 10 && !api.lock) giveUp();
  }
  function giveUp() { api.enable(false); if (api.onFail) api.onFail(); }

  const api = {
    active: false, lock: false, onFail: null,          // lock: ignore frame times (tests)
    get busy() { return api.active && ready && (bench || any); }, get cards() { return !api.active || !ready; }, get level() { return level; }, get cost() { return cost; }, get _mats() { return mats; }, get box() { return { O: O.toArray(), S: S.toArray(), any }; },
    enable(on, from = 0) {
      if (on === api.active && from === base) return; api.active = on; base = from; slow = 0; lights = [];
      if (!on) { if (outRT) outRT.dispose(); if (lowRT) lowRT.dispose(); outRT = lowRT = null; return; }
      bench = !api.lock; if (ready) return setLevel(from); if (baking) return; baking = true;
      const job = bakeBillows(sun.dir), go = () => { const t0 = performance.now(); while (performance.now() - t0 < 7) { const r = job.next(); if (r.done) { try { build(r.value); setLevel(base); } catch (e) { console.warn('volumetric smoke is off:', e); giveUp(); } return; } } setTimeout(go, 8); }; go();
    },
    setLevel, /** an explosion lights the cloud from inside for a moment */ flash(p, k) { if (api.active) { lights.unshift({ p: [p[0], p[1], p[2]], k }); lights.length = Math.min(2, lights.length); } },
    update(dt, dim) {
      if (!api.active || !ready) return; time += dt; place(); const u = mats.march.uniforms; u.uDim.value = Math.min(1, dim); for (const l of lights) l.k *= Math.exp(-dt * 7); while (lights.length && lights[lights.length - 1].k < .03) lights.pop();
      const now = performance.now(), ms = now - last, r = u.uRect.value; last = now;
      if (api.lock || !any || (r.z - r.x) * (r.w - r.y) < .08 || ms > 400 || document.hidden) { slow = Math.max(0, slow - .01); return; }
      slow = ms > 27 ? slow + ms / 1000 : Math.max(0, slow - ms / 500);
      if (level < LEVELS.length - 1) { if (slow > 1.1) { slow = 0; setLevel(level + 1); } } else if (slow > 2.6) { slow = 0; if (cost > 2.5) giveUp(); } // cheap here, so the time goes elsewhere: dropping the smoke would not help
    },
    /** rt: resolved scene with depth, water: the scene with its water or null; returns the target to go on with */
    render(rt, water, cam) {
      if (!rt.depthTexture) return water || rt; const al = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.getClearColor(clearC); renderer.setClearColor(0, 0); renderer.autoClear = false;
      if (bench) measure(rt, water, cam); let out = water || rt; if (any && api.active) { targets(rt); out = draw(rt, water, cam); }
      renderer.setClearColor(clearC, al); renderer.autoClear = ac; return out;
    },
  };
  return api;
}
