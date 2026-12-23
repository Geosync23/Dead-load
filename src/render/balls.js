// Cannonballs, wrecking ball, crawler crane with chain, C4 bricks with group colours and ghosts, column tips and glowing cut lines.
import * as THREE from 'three';
import { Builder, C } from './builder.js';
import { makeSlotMaterial, makeCityMaterial } from './materials/cityMaterial.js';
import { U, pick, SLOT } from './materials/glsl.js';
import { GROUP_COLORS } from '../ui/groups.js';
import { rotZ } from './architecture.js';

/** grow-once instanced attribute helper */
function inst(g, name, k, max) { const a = new THREE.InstancedBufferAttribute(new Float32Array(k * max), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }
const still = m => { m.frustumCulled = false; m.matrixAutoUpdate = false; return m; };

// ------------------------------------------------------------------ iron balls
export function createBalls(scene) {
  const MAX = 48, src = new THREE.IcosahedronGeometry(1, 5), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.position);
  const a = inst(g, 'iB', 4, MAX); g.instanceCount = 0;          // slot, radius, density 0..1, kind (1 = wrecking ball)
  const { mat, depth } = makeSlotMaterial('ball', 'attribute vec4 iB;', /* glsl */`
    int s = int(iB.x+0.5); vec4 q = dlB0(s); vec3 n = normalize(position); float r = iB.y;
    if(iB.w > 0.5) { float l = abs(n.y); r *= 1.0 + 0.012*smoothstep(0.045,0.03,l); r *= mix(1.0, 0.93, smoothstep(0.93,0.95,n.y)); }   // casting seam and shackle flat
    dlP = dlQ(q, n*r)+dlB1(s).xyz; dlN = dlQ(q, n); if(uScan > 900.0) {} vRest = n*r*3.0;
    vCol = vec4(mix(mix(vec3(0.50,0.44,0.38), vec3(0.23,0.235,0.25), smoothstep(0.0,0.45,iB.z)), vec3(0.36,0.31,0.40), smoothstep(0.55,1.0,iB.z)), 1.0);
    if(iB.w > 0.5) vCol.rgb = abs(n.y) < 0.13 ? vec3(0.86,0.36,0.12) : vec3(0.24,0.25,0.265);
    vMt = vec2(0.42, 0.72);`, `c = mix(c, vec3(0.20,0.085,0.040), smoothstep(0.50,0.78,n.b*0.6+n.r*0.5)*0.75); dlRo = 0.36+0.35*n.g; dlAO = 0.75+0.25*clamp(dlWN.y+0.6,0.0,1.0);`);
  const mesh = still(new THREE.Mesh(g, mat)); mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh);
  const list = [];
  const sync = () => { list.forEach((b, i) => a.array.set([b.slot, b.r, b.d, b.w], i * 4)); a.needsUpdate = true; g.instanceCount = list.length; mesh.visible = list.length > 0; };
  return { mesh, get count() { return list.length; }, clear() { list.length = 0; sync(); },
    add(e) { const i = list.findIndex(b => b.id === e.id); if (i >= 0) list.splice(i, 1); if (list.length >= MAX) list.shift(); list.push({ id: e.id, slot: e.slot, r: e.r, w: e.kind === 'wreck' ? 1 : 0, d: Math.min(1, Math.max(0, ((e.density || 7800) - 1000) / 18000)) }); sync(); },
    remove(id) { const i = list.findIndex(b => b.id === id); if (i >= 0) { list.splice(i, 1); sync(); } } };
}

// ------------------------------------------------------------------ crawler crane + chain
export function createCrane(scene) {
  const mat = makeCityMaterial(), root = new THREE.Group(); root.visible = false; scene.add(root);
  const mk = fn => { const b = new Builder(); fn(b); const m = new THREE.Mesh(b.geometry(), mat); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; root.add(m); return m; };
  const Y = 0xe0a52a, K = 0x24272a, L = 20;
  const boomPart = (b, len, w0, w1) => { // lattice, along +y
    b.col(Y, C.METAL); const n = Math.round(len / 1.6), at = t => w0 + (w1 - w0) * t;
    for (const s of [-1, 1]) for (const k of [-1, 1]) b.beam([s * w0, 0, k * w0], [s * w1, len, k * w1], 0.13);
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, a = at(t0), c = at(t1), y0 = t0 * len, y1 = t1 * len, f = i % 2 ? 1 : -1; for (const s of [-1, 1]) { b.beam([-a * f, y0, s * a], [c * f, y1, s * c], 0.065); b.beam([s * a, y0, a * f], [s * c, y1, -c * f], 0.065); b.box(0, y1, s * c, c * 2, 0.06, 0.06, 'xXzZYy'); b.box(s * c, y1, 0, 0.06, 0.06, c * 2, 'xXzZYy'); } } };
  const boom = mk(b => boomPart(b, L, 0.55, 0.36));
  const head = mk(b => { b.col(Y, C.METAL).box(0, -0.3, 0, 0.9, 0.7, 0.75, 'xXzZYy'); b.col(K, C.METAL); for (const x of [-0.18, 0.18]) { b.pushM(rotZ(Math.PI / 2, x + 0.05, -0.05, 0.35)); b.cyl(0, 0, 0, 0.42, 0.42, 0.1, 14, true, true); b.pop(); } b.col(0xf0431e, C.LAMP).box(0, 0.4, 0, 0.16, 0.16, 0.16); });
  const base = mk(b => { for (const s of [-1, 1]) { b.col(K, C.METAL).rbox(s * 1.9, 0, 0, 0.9, 1.15, 6.4, 0.35); b.col(0x4a4e50, C.METAL); for (let i = 0; i < 5; i++) { b.pushM(rotZ(-Math.PI / 2, s * 1.9 + 0.46 * s - (s > 0 ? 0 : -0.02), 0.5, -2.2 + i * 1.1)); b.cyl(0, s > 0 ? 0 : -0.04, 0, 0.36, 0.36, 0.05, 10, true, true); b.pop(); } } b.col(K, C.METAL).box(0, 0.5, 0, 3, 0.6, 2.4); b.cyl(0, 1.1, 0, 1.1, 1.1, 0.3, 16); });
  const house = mk(b => { b.col(Y, C.METAL).rbox(0, 1.4, -1.6, 3.0, 1.9, 4.2, 0.14); b.col(K, C.METAL).rbox(0, 1.3, -4.2, 3.3, 1.9, 1.3, 0.12); b.col(Y, C.METAL).rbox(1.15, 1.4, 1.3, 1.1, 0.5, 1.9, 0.05); b.col(0x2a3a40, C.METAL).rbox(1.15, 1.9, 1.3, 1.05, 1.35, 1.8, 0.12); b.col(Y, C.METAL).rbox(1.15, 3.25, 1.3, 1.15, 0.12, 1.95, 0.05); b.col(Y, C.METAL).beam([-0.6, 3.2, -2.2], [-0.3, 6.6, -2.6], 0.16); b.beam([0.6, 3.2, -2.2], [0.3, 6.6, -2.6], 0.16); b.box(0, 6.5, -2.6, 0.9, 0.2, 0.2, 'xXzZYy'); b.col(0xe9e2d2, C.MATTE).box(0, 2.2, -4.87, 2.2, 0.5, 0.03, 'z'); });
  // chain: alternating oval links; pendant cables share one stretched rod mesh
  const lg = new THREE.TorusGeometry(0.17, 0.052, 5, 10); lg.scale(0.72, 1.35, 1); const chainMat = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.45, metalness: 0.75, envMapIntensity: 1.3 });
  const chain = new THREE.InstancedMesh(lg, chainMat, 90); chain.frustumCulled = false; chain.castShadow = true; root.add(chain);
  const cableG = new THREE.CylinderGeometry(0.035, 0.035, 1, 5); cableG.translate(0, 0.5, 0); const cables = new THREE.InstancedMesh(cableG, new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6 }), 4); cables.frustumCulled = false; root.add(cables);
  const hook = mk(b => { b.col(Y, C.METAL).rbox(0, -0.1, 0, 0.5, 0.65, 0.34, 0.06, true); b.col(K, C.METAL).box(0, 0.05, 0, 0.52, 0.12, 0.36, 'xXzZ'); b.rod([0, -0.1, 0], [0, -0.35, 0], 0.08, 6); });
  const M = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const between = (P, Q, sc) => { d.subVectors(Q, P); const l = d.length(); q.setFromUnitVectors(up, d.divideScalar(l || 1)); return M.compose(P, q, s.set(1, sc ? l / sc : l, 1)); };
  // parking spots on the surrounding streets; the nearest free one that keeps the boom off the camera wins
  const SPOTS = [[-28, 8], [-28, -14], [-8, -28], [14, -28], [28, 6], [6, 28]]; let spot = null; const foot = new THREE.Vector3(), tip = new THREE.Vector3(), hk = new THREE.Vector3(), bl = new THREE.Vector3(), mast = new THREE.Vector3(), H = new THREE.Vector3();
  return {
    root,
    set(w) {
      if (!w) { root.visible = false; spot = null; return; }
      hk.fromArray(w.hook); bl.fromArray(w.ball);
      if (!spot) { const c = U.uCamDir.value; spot = SPOTS.map(e => [e, Math.hypot(e[0] - hk.x, e[1] - hk.z) + (e[0] * c.x + e[1] * c.y) * 0.7]).sort((x, y) => x[1] - y[1])[0][0]; }
      root.visible = true; tip.copy(hk); tip.y += 2.4;
      const yaw = Math.atan2(tip.x - spot[0], tip.z - spot[1]); base.position.set(spot[0], 0, spot[1]); base.rotation.y = Math.abs(spot[0]) > Math.abs(spot[1]) ? 0 : Math.PI / 2; house.position.set(spot[0], 0, spot[1]); house.rotation.y = yaw;
      foot.set(spot[0] + Math.sin(yaw) * 0.9, 1.9, spot[1] + Math.cos(yaw) * 0.9); boom.matrixAutoUpdate = false; boom.matrix.copy(between(foot, tip, L)); boom.matrixWorldNeedsUpdate = true; head.position.copy(tip); head.rotation.y = yaw; hook.position.copy(hk); hook.rotation.y = yaw;
      mast.set(spot[0] - Math.sin(yaw) * 2.6, 6.6, spot[1] - Math.cos(yaw) * 2.6); H.copy(tip); H.y += 0.3; cables.setMatrixAt(0, between(mast, H)); H.y -= 0.6; p.copy(hk); p.y += 0.4; cables.setMatrixAt(1, between(p, H)); a.set(spot[0] - Math.sin(yaw) * 4.2, 3.1, spot[1] - Math.cos(yaw) * 4.2); cables.setMatrixAt(2, between(a, mast)); cables.setMatrixAt(3, between(mast, tip)); cables.instanceMatrix.needsUpdate = true;
      p.copy(hk); p.y -= 0.35; d.subVectors(bl, p); const len = Math.max(0.2, d.length() - w.r * 0.95), n = Math.min(90, Math.max(2, Math.round(len / 0.36))); d.normalize(); q.setFromUnitVectors(up, d); const st = len / n;
      for (let i = 0; i < n; i++) { q2.setFromAxisAngle(up, i % 2 ? Math.PI / 2 : 0); a.copy(p).addScaledVector(d, (i + 0.5) * st); chain.setMatrixAt(i, M.compose(a, q2.premultiply(q), s.set(1, Math.max(1, st / 0.36), 1))); } chain.count = n; chain.instanceMatrix.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ C4
const RGB = GROUP_COLORS.map(h => { const c = new THREE.Color(h || '#f0431e'); return [c.r, c.g, c.b]; });   // linear
/** up to 400 charges in one instanced draw + one halo draw, tinted by blast group; ghosts share the brick outline */
export function createCharges(scene) {
  const MAX = 416, b = new Builder(); // authored flat: +y is the surface normal
  b.col(0xd8cda8, C.MATTE).rbox(0, 0, 0, 0.62, 0.17, 0.40, 0.03); b.rbox(0, 0.17, 0, 0.56, 0.07, 0.34, 0.03); b.col(0x2d3032, C.SHOP); for (const x of [-0.19, 0.19]) b.box(x, -0.01, 0, 0.11, 0.27, 0.42, 'xXzZY');
  b.col(0x1c1f21, C.METAL).rbox(0, 0.24, 0.02, 0.27, 0.075, 0.2, 0.015); b.col(0xc23a1c, C.MATTE).rod([-0.13, 0.27, -0.05], [-0.28, 0.2, -0.17], 0.013, 4); b.col(0xd19a3a, C.MATTE).rod([0.13, 0.27, -0.05], [0.27, 0.2, -0.15], 0.013, 4); b.col(0xff2a10, C.LAMP).cyl(0.07, 0.315, 0.03, 0.04, 0.03, 0.04, 8);
  const src = b.geometry(), g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'aN', 'aCol', 'normal']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); const P = inst(g, 'iP', 4, MAX), N = inst(g, 'iN', 4, MAX), K = inst(g, 'iC', 4, MAX); g.instanceCount = 0;
  const frame = /* glsl */`vec3 n = normalize(iN.xyz), t = abs(n.y)>0.9 ? vec3(1.0,0.0,0.0) : normalize(cross(vec3(0.0,1.0,0.0),n)), k = cross(t,n);`;
  const { mat, depth } = makeSlotMaterial('c4', 'attribute vec4 aN, aCol, iP, iN, iC; uniform float uCloseV;', /* glsl */`
    vec4 c0 = dlC0(int(iP.w+0.5)); vec3 u = dlC1(int(iP.w+0.5)).xyz; int s = int(c0.x+0.5); vec4 q = dlB0(s); ${frame}
    float code = floor(aN.w*127.0+0.5); float pop = clamp((uTime-iN.w)*7.0,0.0,1.0); pop = 1.0+0.35*sin(pop*3.14159)*(1.0-pop)-(1.0-pop); vec3 v = position*fract(iC.w)*4.0*mix(1.30,0.68,uCloseV)*pop; dlP = dlQ(q, iP.xyz+u+t*v.x+n*v.y+k*v.z)+dlB1(s).xyz; vec3 m = aN.xyz; dlN = dlQ(q, normalize(t*m.x+n*m.y+k*m.z)); if(c0.w < 0.5) dlP = vec3(0.0,-50.0,0.0);
    vRest = position*3.0; vCol = aCol; float bl = max(step(0.72, fract(uTime*1.6 + iP.x*0.31+iP.z*0.17)), step(0.5, floor(iC.w))); if(code == 3.0) vCol.rgb = sqrt(iC.rgb); else if(code == 16.0) vCol.rgb = iC.rgb; vMt = code == 16.0 ? vec2(0.4, 2.0+bl) : vec2(0.62, code == 5.0 ? 0.3 : 0.0);`,
    'if(vMt.y > 1.5){ vec3 g = vCol.rgb/max(max(vCol.r,vCol.g),vCol.b); dlEm = mix(g*0.18, g*7.0+0.8, vMt.y-2.0); dlMe = 0.0; }');
  const fix = m => { const f = m.onBeforeCompile; m.onBeforeCompile = s => { f(s); s.uniforms.uCloseV = U.uClose; s.uniforms.uLoad = { value: 0 };   /* group colours stay readable in the load view */ }; }; fix(mat); fix(depth);
  const mesh = still(new THREE.Mesh(g, mat)); mesh.customDepthMaterial = depth; mesh.castShadow = false; mesh.visible = false; scene.add(mesh);
  // halo so a charge can be found from any zoom level; shrinks as the count grows and when standing next to it
  const quadPos = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), hu = { value: 16 };
  const hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', quadPos); hg.setIndex([0, 1, 2, 0, 2, 3]); hg.setAttribute('iP', P); hg.setAttribute('iN', N); hg.setAttribute('iC', K); hg.instanceCount = 0;
  const halo = still(new THREE.Mesh(hg, new THREE.ShaderMaterial({ uniforms: { ...pick('uBodyTex', 'uChunkTex', 'uTime', 'uPxScale', 'uClose'), uPx: hu }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `${SLOT} attribute vec4 iP, iN, iC; uniform float uTime, uPxScale, uPx, uClose; varying vec2 vQ; varying float vB; varying vec3 vC; void main(){ vec4 c0 = dlC0(int(iP.w+0.5)); int s = int(c0.x+0.5); vec3 p = dlQ(dlB0(s), iP.xyz+dlC1(int(iP.w+0.5)).xyz+iN.xyz*mix(0.42,0.24,uClose))+dlB1(s).xyz; vQ = position.xy; vC = iC.rgb/max(max(iC.r,iC.g),iC.b); vB = max(step(0.72, fract(uTime*1.6 + iP.x*0.31+iP.z*0.17)), step(0.5,floor(iC.w))); vec4 m = viewMatrix*vec4(p,1.0); m.xy += position.xy*max(mix(0.40,0.12,uClose), uPx*uPxScale*-m.z); gl_Position = c0.w<0.5 ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*m; }`,
    fragmentShader: 'varying vec2 vQ; varying float vB; varying vec3 vC; void main(){ float r = length(vQ), a = pow(max(1.0-r,0.0),3.0); gl_FragColor = vec4((vC+0.06)*a*(0.30+1.5*vB),1.0); }' }))); halo.renderOrder = 9; halo.visible = false; scene.add(halo);
  // ghosts: glowing brick outlines, visible through walls, brighter where unobstructed
  const gg = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1); for (const k of ['position', 'uv', 'normal']) gg.setAttribute(k, box.attributes[k]); gg.setIndex(box.index); const GP = inst(gg, 'iP', 4, MAX), GN = inst(gg, 'iN', 4, MAX); gg.instanceCount = 0;
  const ghostMat = back => new THREE.ShaderMaterial({ uniforms: { ...pick('uTime', 'uPxScale', 'uClose'), uA: { value: back ? 0.42 : 1 } }, transparent: true, depthWrite: false, depthTest: !back, side: THREE.DoubleSide, polygonOffset: !back, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 iP, iN; uniform float uPxScale, uClose, uTime; varying vec2 vQ; varying vec3 vC; varying float vS; void main(){ ${frame} vQ = uv; float z = -(viewMatrix*vec4(iP.xyz,1.0)).z, sc = max(mix(1.35,0.72,uClose), 13.0*uPxScale*z/0.62); vec3 v = position*vec3(0.66,0.26,0.44)*sc; vec3 p = iP.xyz+t*v.x+n*(v.y+0.13*sc)+k*v.z; int gi = int(iN.w+0.5); vC = vec3(0.0); ${RGB.slice(1).map((c, i) => `if(gi==${i + 1}) vC = vec3(${c.map(x => x.toFixed(3))});`).join(' ')} vS = fract(iP.x*0.13+iP.y*0.21+iP.z*0.17); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
    fragmentShader: 'uniform float uTime, uA; varying vec2 vQ; varying vec3 vC; varying float vS; void main(){ vec2 e = min(vQ,1.0-vQ), w = fwidth(vQ)*1.6+0.03; float l = 1.0-smoothstep(0.6,1.0,min(e.x/w.x,e.y/w.y)); float p = 0.75+0.25*sin(uTime*5.0-vS*6.283); gl_FragColor = vec4(mix(vC*1.9, vC*2.6+0.35, l), (0.42+0.55*l)*p*uA); }' });
  const ghosts = [true, false].map((bk, i) => { const m = still(new THREE.Mesh(gg, ghostMat(bk))); m.renderOrder = 9 + i; m.visible = false; scene.add(m); return m; });
  const list = [], at = new Map(); let dirty = false;
  const write = i => { const e = list[i], c = RGB[e.g] || RGB[1]; P.array.set(e.p, i * 4); P.array[i * 4 + 3] = e.cid; N.array.set(e.n, i * 4); N.array[i * 4 + 3] = e.t; K.array.set(c, i * 4); K.array[i * 4 + 3] = (0.84 + 0.36 * e.size) / 4 + (e.hot ? 1 : 0); dirty = true; };
  const remove = id => { const i = at.get(id); if (i === undefined) return; at.delete(id); const last = list.pop(); if (i < list.length) { list[i] = last; at.set(last.id, i); write(i); } dirty = true; };
  return {
    mesh, get count() { return list.length; }, clear() { list.length = 0; at.clear(); dirty = true; this.ghost([]); },
    add(e) { if (at.has(e.id)) remove(e.id); if (list.length >= MAX) remove(list[0].id); at.set(e.id, list.length); list.push({ id: e.id, cid: e.cid, p: e.p, n: e.n, g: e.g || 1, size: e.size ?? 0.5, t: U.uTime.value }); write(list.length - 1); },
    remove, regroup(id, g) { const i = at.get(id); if (i !== undefined) { list[i].g = g; write(i); } }, arm(g) { list.forEach((e, i) => { if (e.g === g) { e.hot = true; write(i); } }); },
    ghost(l, g = 1) { const n = Math.min(MAX, l.length); for (let i = 0; i < n; i++) { GP.array.set(l[i].p, i * 4); GN.array.set(l[i].n, i * 4); GN.array[i * 4 + 3] = l[i].g || g; } GP.needsUpdate = GN.needsUpdate = true; gg.instanceCount = n; ghosts.forEach(m => { m.visible = n > 0; }); },
    update() { if (!dirty) return; dirty = false; P.needsUpdate = N.needsUpdate = K.needsUpdate = true; g.instanceCount = hg.instanceCount = list.length; mesh.visible = halo.visible = list.length > 0; hu.value = 16 - 9.5 * Math.min(1, list.length / 120); },
  };
}

// ------------------------------------------------------------------ tips: floor ring, column brackets, bobbing chevron (all SDF on quads)
export function createTips(scene) {
  const MAX = 16, g = new THREE.InstancedBufferGeometry(), v = [], ix = []; for (let part = 0; part < 3; part++) { const o = v.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(x, y, part); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); const A = inst(g, 'iP', 4, MAX), S = inst(g, 'iS', 2, MAX); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ uniforms: { ...pick('uTime', 'uPxScale'), uShow: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 iP; attribute vec2 iS; uniform float uTime, uPxScale, uShow; varying vec2 vQ; flat varying float vPart, vS; varying vec2 vDim;
      void main(){ vPart = position.z; vS = iS.x; vec3 p = iP.xyz; float h = iP.w; vec4 m; vec4 c = viewMatrix*vec4(p,1.0); float px = uPxScale*-c.z; float ap = 1.0-pow(1.0-uShow,3.0);
        if(vPart < 0.5){ float R = max(1.55, 26.0*px)*mix(1.6,1.0,ap); vQ = position.xy; vDim = vec2(px/R); m = viewMatrix*vec4(p+vec3(position.x*R,0.06,position.y*R),1.0); }
        else if(vPart < 1.5){ float w = max(0.75, 13.0*px), H = h*0.5; vec4 k = viewMatrix*vec4(p+vec3(0.0,H,0.0),1.0); vDim = vec2(w, H+0.12); vQ = position.xy*vDim; vec3 u = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz); m = k+vec4(u*vQ.y,0.0)+vec4(vQ.x,0.0,0.0,0.0); }
        else { float z = max(0.95, 17.0*px); vQ = position.xy*1.15; vec4 k = viewMatrix*vec4(p+vec3(0.0,h+0.15,0.0),1.0); k.xy += position.xy*z*1.15+vec2(0.0, z*(1.25+0.22*sin(uTime*3.6+iP.x))); vDim = vec2(px/z); m = k; }
        gl_Position = projectionMatrix*m; }`,
    fragmentShader: /* glsl */`uniform float uTime, uShow, uPxScale; varying vec2 vQ; flat varying float vPart, vS; varying vec2 vDim; const vec3 ACC = vec3(0.90,0.075,0.012), W = vec3(1.55,1.50,1.40);
      float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.0,1.0)); }
      void main(){ float a = 0.0; vec3 c = ACC*1.25;
        if(vPart < 0.5){ float r = length(vQ), e = vDim.x*1.3, t = atan(vQ.y,vQ.x), ring = 1.0-smoothstep(0.045,0.045+e,abs(r-0.62)); float dash = smoothstep(-0.05,0.05,abs(fract(t/6.2832*4.0+uTime*0.10)-0.5)-0.14); float pr = fract(uTime*0.55+vS); float pu = (1.0-smoothstep(0.02,0.03+e,abs(r-(0.55+0.42*pr))))*(1.0-pr); a = max(ring*dash, pu*0.8); a = max(a, 0.10*(1.0-smoothstep(0.56,0.58,r))); c = mix(c, W, ring*dash*0.0+pu*0.4); }
        else if(vPart < 1.5){ vec2 q = abs(vQ), d = vDim; float px = fwidth(vQ.x), th = max(0.055, px*1.3), L = min(d.x*0.62, d.y*0.4); vec2 k = d-q; float fr = step(min(k.x,k.y), th*1.6)*step(max(k.x,k.y), L)*step(0.0,min(k.x,k.y)); a = fr; c = mix(W, ACC*1.4, step(th, min(k.x,k.y))*0.0); }
        else { vec2 p = vQ; float w = 0.17, e = vDim.x*1.4; float d = min(seg(p,vec2(-0.52,0.34),vec2(0.0,-0.14)), seg(p,vec2(0.52,0.34),vec2(0.0,-0.14))); float d2 = min(seg(p,vec2(-0.52,0.80),vec2(0.0,0.32)), seg(p,vec2(0.52,0.80),vec2(0.0,0.32))); 
          float o = 1.0-smoothstep(w+0.09,w+0.09+e,min(d,d2)), i = 1.0-smoothstep(w,w+e,min(d,d2+0.03)); a = o*0.95; c = mix(W, mix(ACC*1.35, ACC*0.75, step(d2,d)*(0.5+0.5*sin(uTime*7.2))), i); }
        a *= smoothstep(0.0,0.6,uShow); if(a < 0.01) discard; gl_FragColor = vec4(c, a); }` });
  const mesh = still(new THREE.Mesh(g, mat)); mesh.renderOrder = 10; mesh.visible = false; scene.add(mesh); let want = false, n = 0;
  return { mesh, set(list) { n = Math.min(MAX, list.length); list.slice(0, MAX).forEach((t, i) => { A.array.set([...t.p, t.h || 3], i * 4); S.array.set([t.score ?? 1, 0], i * 2); }); A.needsUpdate = S.needsUpdate = true; g.instanceCount = n; }, show(b) { want = b; }, update(dt) { const u = mat.uniforms.uShow; u.value = Math.max(0, Math.min(1, u.value + (want ? dt : -dt) * 3.2)); mesh.visible = n > 0 && u.value > 0; } };
}

// ------------------------------------------------------------------ glowing cuts
export function createCuts(scene) {
  const MAX = 512, pos = new Float32Array(MAX * 12), oth = new Float32Array(MAX * 12), info = new Float32Array(MAX * 8), ix = new Uint32Array(MAX * 6); for (let i = 0; i < MAX; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
  const g = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(pos, 3), O = new THREE.BufferAttribute(oth, 3), I = new THREE.BufferAttribute(info, 2); g.setAttribute('position', P); g.setAttribute('aO', O); g.setAttribute('aI', I); g.setIndex(new THREE.BufferAttribute(ix, 1));
  const mesh = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: pick('uTime', 'uPxScale'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aO; attribute vec2 aI; uniform float uTime, uPxScale; varying float vS, vA; void main(){ vA = (uTime-aI.y)/1.7; vec4 a = viewMatrix*vec4(position,1.0), b = viewMatrix*vec4(aO,1.0); vec2 d = normalize((b.xy-a.xy)+1e-5), n = vec2(-d.y,d.x)*sign(aI.x)*(abs(aI.x)>1.5?-1.0:1.0); vS = sign(aI.x); float w = max(0.16, 5.0*uPxScale*-a.z); a.xy += n*w; a.z += 0.18; gl_Position = vA > 1.0 ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*a; }`,
    fragmentShader: `varying float vS, vA; void main(){ float k = 1.0-abs(vS), core = smoothstep(0.55,0.95,k), h = 1.0-vA; vec3 hot = mix(vec3(0.9,0.05,0.0), mix(vec3(2.6,0.75,0.12), vec3(5.0,4.2,3.4), smoothstep(0.65,0.98,h)), smoothstep(0.1,0.6,h)); gl_FragColor = vec4(hot*(core*1.4+k*k*0.45)*smoothstep(0.0,0.35,h),1.0); }` }))); mesh.renderOrder = 8; mesh.visible = false; scene.add(mesh);
  let head = 0, until = 0;
  return { clear() { until = 0; mesh.visible = false; info.fill(-1e3); I.needsUpdate = true; }, add(pts) { const t = U.uTime.value; for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1]; [[a, b, 1], [a, b, -1], [b, a, 2], [b, a, -2]].forEach(([p, o, s], j) => { pos.set(p, head * 12 + j * 3); oth.set(o, head * 12 + j * 3); info.set([s, t], head * 8 + j * 2); }); head = (head + 1) % MAX; } P.needsUpdate = O.needsUpdate = I.needsUpdate = true; until = t + 1.8; mesh.visible = true; }, update() { if (mesh.visible && U.uTime.value > until) mesh.visible = false; } };
}
