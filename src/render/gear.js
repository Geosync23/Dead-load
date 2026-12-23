// Heavier plant: the drop weight, the winch truck with its cable.
import * as THREE from 'three';
import { Builder, C } from './builder.js';
import { makeSlotMaterial, makeCityMaterial } from './materials/cityMaterial.js';
import { U } from './materials/glsl.js';
import { car, rotZ } from './architecture.js';

/** ballast block: unit half-size cube, chamfered, steel edge frame, hazard stripes, lifting eye */
export function weightGeometry() {
  const b = new Builder(); b.pushM(new THREE.Matrix4().makeTranslation(0, -1, 0)); b.col(0xe0a52a, C.METAL).rbox(0, 0, 0, 2, 2, 2, 0.09, true);
  b.col(0x2a2d30, C.PAVER); for (const y of [0.03, 1.79]) { b.box(0, y, 1.0, 1.84, 0.18, 0.035, 'xXzZYy'); b.box(0, y, -1.0, 1.84, 0.18, 0.035, 'xXzZYy'); b.box(1.0, y, 0, 0.035, 0.18, 1.84, 'xXzZYy'); b.box(-1.0, y, 0, 0.035, 0.18, 1.84, 'xXzZYy'); }
  b.col(0x55595b, C.METAL); b.cyl(0, 2, 0, 0.34, 0.30, 0.07, 12); b.box(-0.15, 2.05, 0, 0.09, 0.25, 0.11); b.box(0.15, 2.05, 0, 0.09, 0.25, 0.11); b.box(0, 2.25, 0, 0.39, 0.09, 0.11, 'xXzZYy');
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(x * 0.78, 2, z * 0.78, 0.07, 0.07, 0.05, 6);
  b.pop(); return b.geometry();
}
export function createWeights(scene) {
  const MAX = 16, src = weightGeometry(), g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'aN', 'aCol', 'normal']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iB', a); g.instanceCount = 0;
  const { mat, depth } = makeSlotMaterial('weight', 'attribute vec4 aN, aCol, iB;', /* glsl */`
    int s = int(iB.x+0.5); vec4 q = dlB0(s); float code = floor(aN.w*127.0+0.5); dlP = dlQ(q, position*iB.y)+dlB1(s).xyz; dlN = dlQ(q, normalize(aN.xyz));
    vRest = position*iB.y; vCol = aCol; vMt = vec2(0.55, code == 9.0 ? 0.31 : 0.3); `,
  /* glsl */`{ vec3 p = vRest; float side = step(abs(dot(vCol.rgb,vec3(1.0,-1.0,0.0))), 2.0); if(vMt.y > 0.305){ float w = p.x+p.z+p.y, f = fwidth(w)+1e-4; float st = smoothstep(-f,f, abs(fract(w/0.42)-0.5)*0.42-0.105); c = mix(vec3(0.018), vec3(0.72,0.36,0.03), st); }
      float wear = smoothstep(0.60,0.80, texture2D(uNoise, p.xy*0.7+p.z*0.53).r*0.6+n.b*0.4); c = mix(c, vec3(0.17,0.075,0.035), wear*0.85); dlRo = mix(0.48,0.85,wear); dlMe = 0.3*(1.0-wear); dlAO = 0.72+0.28*clamp(dlWN.y+0.8,0.0,1.0); }`);
  const mesh = new THREE.Mesh(g, mat); mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; scene.add(mesh);
  const list = [], sync = () => { list.forEach((b, i) => a.array.set([b.slot, b.r, b.density || 0, 0], i * 4)); a.needsUpdate = true; g.instanceCount = list.length; mesh.visible = list.length > 0; };
  const remove = id => { const i = list.findIndex(b => b.id === id); if (i >= 0) { list.splice(i, 1); sync(); } };
  return { mesh, add(e) { remove(e.id); if (list.length >= MAX) list.shift(); list.push(e); sync(); }, remove, clear() { list.length = 0; sync(); } };
}

/** steel cable a -> b with sag and vibration in the vertex shader, shackle at a, and at b a recovery truck (near the ground) or a pulley block */
export function createWinch(scene) {
  const mat = makeCityMaterial(), root = new THREE.Group(); root.visible = false; scene.add(root);
  const mk = fn => { const b = new Builder(); fn(b); const m = new THREE.Mesh(b.geometry(), mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; root.add(m); return m; };
  const truck = mk(b => { // rear (drum side) towards +z
    b.push(0, 0, -2.0, Math.PI, 1.18); car(b, 0xd8632a, 1); b.pop(); const K = 0x25282b, Y = 0xe0a52a;
    b.col(K, C.METAL).box(0, 0.75, 0.9, 1.9, 0.22, 3.0, 'xXzZYy'); b.col(Y, C.METAL); for (const s of [-1, 1]) { b.beam([s * 0.7, 0.95, 2.1], [s * 0.42, 2.15, 1.0], 0.14); b.beam([s * 0.7, 0.95, 0.0], [s * 0.42, 2.15, 1.0], 0.12); b.box(s * 0.75, 0, 2.55, 0.18, 1.0, 0.18); b.box(s * 0.75, 0, 2.55, 0.5, 0.08, 0.5); }
    b.pushM(rotZ(Math.PI / 2, 0.55, 1.25, 1.7)); b.col(0x5a5e60, C.METAL).cyl(0, 0, 0, 0.26, 0.26, 1.1, 14); b.col(Y, C.METAL).cyl(0, -0.02, 0, 0.42, 0.42, 0.06, 16, true, true); b.cyl(0, 1.06, 0, 0.42, 0.42, 0.06, 16, true, true); b.pop();
    b.col(K, C.METAL); for (const s of [-1, 1]) { b.pushM(rotZ(s * -Math.PI / 2, s * 0.72, 0.42, 1.35)); b.cyl(0, 0, 0, 0.42, 0.42, 0.26, 12); b.col(0xa9adab, C.METAL).cyl(0, 0.24, 0, 0.2, 0.2, 0.03, 8); b.col(K, C.METAL); b.pop(); } b.col(0xff8a20, C.LAMP).box(0, 2.18, 1.0, 0.7, 0.12, 0.16); });
  const block = mk(b => { b.col(0xe0a52a, C.METAL).rbox(0, -0.28, 0, 0.18, 0.56, 0.5, 0.05, true); b.pushM(rotZ(Math.PI / 2, 0.14, 0, 0)); b.col(0x2a2d30, C.METAL).cyl(0, 0, 0, 0.2, 0.2, 0.28, 14, true, true); b.pop(); });
  const shackle = mk(b => { b.col(0xe0a52a, C.METAL).cyl(0, -0.05, 0, 0.24, 0.20, 0.07, 10, true, true); b.col(0x4a4e50, C.METAL); b.box(-0.12, 0, 0, 0.06, 0.34, 0.1); b.box(0.12, 0, 0, 0.06, 0.34, 0.1); b.box(0, 0.3, 0, 0.30, 0.08, 0.12, 'xXzZYy'); });
  // cable: x = 0..1, y = angle
  const N = 40, S = 6, v = [], ix = []; for (let i = 0; i <= N; i++) for (let k = 0; k <= S; k++) v.push(i / N, k / S * Math.PI * 2, 0); for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) { const a = i * (S + 1) + k, b = a + S + 1; ix.push(a, a + 1, b + 1, a, b + 1, b); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); cg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v.length), 3)); cg.setIndex(ix);
  const A = { value: new THREE.Vector3() }, B = { value: new THREE.Vector3() }, T = { value: 0 };
  const { mat: cm } = makeSlotMaterial('cable', 'uniform vec3 uA, uB; uniform float uT, uPxScale;', /* glsl */`
    float t = position.x, L = distance(uA,uB), slack = (1.0-uT)*(1.0-uT); vec3 D = (uB-uA)/max(L,0.01); float bow = 4.0*t*(1.0-t);
    vec3 C = mix(uA,uB,t); float sag = min(L*0.16*slack, max(C.y-0.08,0.0)); C.y -= sag*bow; vec3 T_ = normalize(D-vec3(0.0, sag/max(L,0.01)*4.0*(1.0-2.0*t), 0.0));
    vec3 X = normalize(cross(T_, abs(T_.y)>0.95 ? vec3(1.0,0.0,0.0) : vec3(0.0,1.0,0.0))), Y = cross(X,T_); float hum = smoothstep(0.35,1.0,uT)*0.035; C += (X*sin(uTime*71.0)+Y*sin(uTime*83.0+1.0))*hum*sin(3.14159*t)*(0.6+0.4*sin(6.28318*t*2.0+uTime*9.0));
    float a = position.y, r = max(0.030, 0.9*uPxScale*distance(C,cameraPosition)); dlN = X*cos(a)+Y*sin(a); dlP = C+dlN*r; vRest = vec3(t*L, a, 0.0); vCol = vec4(0.52,0.53,0.54,1.0); vMt = vec2(0.42, 0.7);`,
    'float fw = clamp(1.0-fwidth(vRest.x)*9.0,0.0,1.0); c *= mix(0.85, 0.55+0.75*smoothstep(0.1,0.6,abs(fract(vRest.x*9.0+vRest.y*0.4775)-0.5)*2.0), fw);', { cut: false });
  const h = cm.onBeforeCompile; cm.onBeforeCompile = s => { h(s); Object.assign(s.uniforms, { uA: A, uB: B, uT: T, uPxScale: U.uPxScale }); };
  const cable = new THREE.Mesh(cg, cm); cable.frustumCulled = false; root.add(cable);
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), pos = new THREE.Vector3(); let yaw = 0, on = false, low = false;
  return {
    root, get active() { return on; },
    set(w) {
      if (!w || !w.a || !w.b) { on = false; root.visible = false; return; }
      A.value.fromArray(w.a); B.value.fromArray(w.b); T.value = Math.min(1, Math.max(0, w.t || 0)); d.subVectors(A.value, B.value); const flat = Math.hypot(d.x, d.z);
      low = w.b[1] < (low ? 3.4 : 2.6) && Math.hypot(w.b[0], w.b[2]) < 60; const want = flat > 0.3 ? Math.atan2(d.x, d.z) : yaw, k = on ? 0.18 : 1; let dy = want - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * k;
      pos.set(w.b[0], 0, w.b[2]); if (on && truck.visible) truck.position.lerp(pos, 0.35); else truck.position.copy(pos); truck.rotation.y = yaw; truck.visible = low; block.visible = !low;
      if (low) B.value.set(truck.position.x + Math.sin(yaw) * 1.7, 1.42, truck.position.z + Math.cos(yaw) * 1.7);          // cable leaves the top of the drum
      d.subVectors(B.value, A.value).normalize(); shackle.position.copy(A.value); shackle.quaternion.setFromUnitVectors(up, d); block.position.fromArray(w.b); block.rotation.y = yaw; on = root.visible = true;
    },
  };
}
