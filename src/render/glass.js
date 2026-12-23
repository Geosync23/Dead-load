// Window panes: one batched mesh bound to chunk ids. Reflection is evaluated analytically from the sky function,
// so every pane gets crisp clouds, the sun glint and its own tiny tilt, which is what makes a facade feel alive.
import * as THREE from 'three';
import { pick, SLOT, SKY, FOG_PARS, CUT } from './materials/glsl.js';
import { slotTransform } from './chunks.js';

export function createGlass(scene, chunks) {
  const mat = new THREE.ShaderMaterial({
    uniforms: pick('uBodyTex', 'uChunkTex', 'uNoise', 'uSunDir', 'uFogCol', 'uFogSun', 'uFog', 'uLoad', 'uScan', 'uTime', 'uSunCol', 'uClose', 'uPivot'),
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`${SLOT} attribute vec3 aNrm; attribute vec4 aG; uniform float uScan; varying vec3 vP, vN; varying vec2 vQ; flat varying vec3 vH; varying float vLoose;
      void main(){ vec4 c0 = dlC0(int(aG.x+0.5)), c1 = dlC1(int(aG.x+0.5)); int s = int(c0.x+0.5); vec4 q = dlB0(s); vP = dlQ(q, position+c1.xyz)+dlB1(s).xyz; vN = dlQ(q, aNrm); vQ = aG.zw;
        float h = fract(sin(aG.y*12.9898)*43758.5453); vH = vec3(h, fract(h*57.31), fract(h*913.7)); vLoose = smoothstep(0.3, 2.5, distance(vP, position+c1.xyz));
        gl_Position = (aG.y < 0.0 || c0.w < 0.5 || position.y < uScan) ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: /* glsl */`${SKY} ${FOG_PARS} ${CUT} varying vec3 vP, vN; varying vec2 vQ; flat varying vec3 vH; varying float vLoose; uniform vec3 uSunCol;
      void main(){ vec3 V = normalize(cameraPosition-vP), N = normalize(vN); if(dot(N,V)<0.0) N = -N;
        vec2 w = texture2D(uNoise, vQ*0.11+vH.xy).rg-0.5; vec3 n = normalize(N + (vH-0.5)*vec3(0.075,0.05,0.075) + vec3(w.x,w.y*0.6,w.x)*0.045);
        vec3 R = reflect(-V, n); float sky = smoothstep(-0.02,0.20, R.y + (texture2D(uNoise, vec2(atan(R.x,R.z)*0.8,0.31)).g-0.5)*0.24);
        vec3 refl = mix(vec3(0.17,0.145,0.125)+vec3(0.10,0.07,0.04)*vH.y, dlSky(normalize(vec3(R.x,abs(R.y)+0.01,R.z)),1.0), sky);
        float F = 0.085 + 0.9*pow(1.0-max(dot(n,V),0.0), 4.5);
        // things behind the glass: blinds, curtains, the odd lamp left on
        float drop = vH.y > 0.60 ? (0.22+0.65*vH.z) : 0.0, y = vQ.y; float bl = step(1.0-y, drop); float slat = 0.80+0.20*sin(vQ.y*95.0)*(1.0-smoothstep(0.15,0.6,fwidth(vQ.y*15.0)));
        vec3 bc = mix(vec3(0.58,0.53,0.45), vec3(0.50,0.34,0.24), step(0.82,vH.x))*slat; float sunIn = max(dot(N, uSunDir),0.0); bc *= 0.22+0.55*sunIn;
        float lit = step(0.86, vH.x)*(1.0-vLoose); vec3 warm = vec3(1.0,0.56,0.22)*(0.40+0.6*y);
        vec3 tint = vec3(0.012,0.042,0.045);
        vec3 col = tint; float a = 0.34; col = mix(col, bc, bl*0.92); a = mix(a, 0.93, bl); col += warm*lit*0.55*(1.0-bl*0.4); 
        col = col*(1.0-F) + refl*F*1.15; a = mix(a, 1.0, clamp(F*1.5,0.0,1.0));
        vec2 e = min(vQ, 1.0-vQ); a *= mix(1.0, 0.10, uLoad); col = dlFog(col, vP, uSunDir); col = mix(col, vec3(0.05,0.13,0.18), uLoad);
        if(uClose > 0.1) a *= 1.0-dlCutK(vP, 1.0); gl_FragColor = vec4(col, a); }` });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 6; mesh.visible = false; scene.add(mesh);
  let aG = null, panes = new Map();
  return {
    mesh, get count() { return panes.size; },
    load(list) {
      panes = new Map(); mesh.geometry.dispose(); mesh.visible = !!list.length; const n = list.length, pos = new Float32Array(n * 12), nr = new Float32Array(n * 12), g = new Float32Array(n * 16), ix = new Uint32Array(n * 6);
      list.forEach((p, i) => { pos.set(p.c, i * 12); panes.set(p.id, { cid: p.cid, c: p.c, n: p.n, i });
        const ys = [p.c[1], p.c[4], p.c[7], p.c[10]], lo = Math.min(...ys), hi = Math.max(...ys) || 1, hx = Math.abs(p.n[0]) > 0.5 ? 2 : 0, xs = [0, 1, 2, 3].map(k => p.c[k * 3 + hx]), l2 = Math.min(...xs), h2 = Math.max(...xs);
        for (let k = 0; k < 4; k++) { nr.set(p.n, i * 12 + k * 3); g.set([p.cid, i + 1, (xs[k] - l2) / (h2 - l2 || 1), (ys[k] - lo) / (hi - lo || 1)], i * 16 + k * 4); }
        ix.set([0, 1, 2, 0, 2, 3].map(q => q + i * 4), i * 6); });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aNrm', new THREE.BufferAttribute(nr, 3)); aG = new THREE.BufferAttribute(g, 4); aG.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aG', aG); geo.setIndex(new THREE.BufferAttribute(ix, 1)); mesh.geometry = geo;
    },
    hide(id) { const p = panes.get(id); if (!p || p.gone) return; p.gone = true; for (let k = 0; k < 4; k++) aG.array[p.i * 16 + k * 4 + 1] = -1; aG.addUpdateRange(p.i * 16, 16); aG.needsUpdate = true; },
    /** current world corners; stays valid after the pane was hidden so FX can spawn shards from it */
    info(id) {
      const p = panes.get(id); if (!p) return null; const s = chunks.chunks[p.cid * 8] | 0, o = p.cid * 8, u = chunks.chunks, c = new Array(12), n = [0, 0, 0];
      for (let k = 0; k < 4; k++) slotTransform(chunks.bodies, s, p.c[k * 3] + u[o + 4], p.c[k * 3 + 1] + u[o + 5], p.c[k * 3 + 2] + u[o + 6], c, k * 3);
      slotTransform(chunks.bodies, s, p.n[0], p.n[1], p.n[2], n, 0, true); return { c, n };
    },
  };
}
