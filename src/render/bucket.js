// The ridiculous bucket: riveted steel, painted, a wire handle with a wooden grip. Unit sized, posed by one matrix.
import * as THREE from 'three';
import { Builder, C } from './builder.js';
import { makeSlotMaterial } from './materials/cityMaterial.js';

const BASE = 0.80, WALL = 0.035;                       // base radius relative to the rim, wall thickness
export function createBucket(scene) {
  const b = new Builder(), S = 56, at = y => BASE + (1 - BASE) * y;                    // y 0..1 of the height; model height = 1.6 radii, scaled to the real one
  const H = 1.6, ring = (r0, y0, r1, y1, inside) => { const base = b.p.length / 3, dy = (y1 - y0) * H, dr = r1 - r0, l = Math.hypot(dy, dr) || 1; for (let k = 0; k <= S; k++) { const a = k / S * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), f = inside ? -1 : 1, nr = dy / l * f, ny = -dr / l * f; b.vert(s * r0, y0 * H, c * r0, s * nr, ny, c * nr, a, y0); b.vert(s * r1, y1 * H, c * r1, s * nr, ny, c * nr, a, y1); } for (let k = 0; k < S; k++) { const i = base + k * 2; inside ? b.i.push(i, i + 3, i + 2, i, i + 1, i + 3) : b.i.push(i, i + 2, i + 3, i, i + 3, i + 1); } };
  const ORANGE = 0xf0531e, CREAM = 0xf3ead6, ZINC = 0xb4bab8, DARK = 0x3a4042;
  // outside: zinc skirt, paint, cream band, paint; pressed ribs between
  const bands = [[0, 0.10, ZINC], [0.10, 0.46, ORANGE], [0.46, 0.66, CREAM], [0.66, 0.95, ORANGE]];
  for (const [y0, y1, c] of bands) { b.col(c, C.METAL); ring(at(y0), y0, at(y1), y1); }
  for (const y of [0.10, 0.46, 0.66]) { b.col(ZINC, C.METAL); ring(at(y) + 0.002, y - 0.012, at(y) + 0.022, y); ring(at(y) + 0.022, y, at(y) + 0.002, y + 0.012); }
  b.col(ZINC, C.METAL); ring(at(0) - 0.01, 0, at(0) + 0.018, 0.018); ring(at(0) + 0.018, 0.018, at(0.04), 0.04); b.pushM(new THREE.Matrix4()); b.cyl(0, 0, 0, BASE, BASE, 0.001, S, false, true); b.pop();
  // rolled rim
  const R = 0.035; for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + k / 8 * 2 * Math.PI, c = a + Math.PI / 4; ring(1 + 0.012 + Math.cos(a) * R, 0.965 + Math.sin(a) * R / H, 1 + 0.012 + Math.cos(c) * R, 0.965 + Math.sin(c) * R / H); }
  // inside
  b.col(ZINC, C.METAL); ring(at(0.03) - WALL, 0.03, 1 - WALL, 0.97, true); b.cyl(0, 0.03 * H, 0, at(0.03) - WALL, at(0.03) - WALL, 0.001, S, true);
  // side seam with rivets, ears, rivets under the rim
  b.col(ZINC, C.METAL); const place = (ang, y, out, fn) => { const t = Math.atan2(1 - BASE, H), m = new THREE.Matrix4().makeRotationY(ang).multiply(new THREE.Matrix4().makeTranslation(0, y * H, at(y) + out)).multiply(new THREE.Matrix4().makeRotationX(t)); b.pushM(m); fn(); b.pop(); };
  for (const q of [0.12, 0.30, 0.48, 0.66, 0.84]) place(Math.PI * 0.86, q + 0.055, 0.004, () => b.box(0, -0.15, 0, 0.11, 0.30, 0.02));
  const rivet = () => { b.pushM(new THREE.Matrix4().makeRotationX(Math.PI / 2)); b.cyl(0, 0, 0, 0.020, 0.012, 0.018, 8, true); b.pop(); };
  for (let i = 0; i < 12; i++) for (const dx of [-0.035, 0.035]) place(Math.PI * 0.86 + dx, 0.10 + i * 0.07, 0.014, rivet);
  for (let i = 0; i < 40; i++) place(i / 40 * Math.PI * 2, 0.905, 0.0, rivet);
  for (const s of [-1, 1]) place(s * Math.PI / 2, 0.86, 0.0, () => { b.col(DARK, C.METAL).rbox(0, -0.13, 0.02, 0.24, 0.26, 0.04, 0.02, true); b.pushM(new THREE.Matrix4().makeRotationX(Math.PI / 2)); b.cyl(0, 0.02, 0, 0.055, 0.055, 0.07, 12, true); b.pop(); b.col(ZINC, C.METAL); for (const x of [-0.08, 0.08]) for (const y of [-0.08, 0.08]) { b.pushM(new THREE.Matrix4().makeTranslation(x, y, 0.045)); rivet(); b.pop(); } });
  // handle: hangs back over the rim, away from the pour
  const hp = [], n = 26; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; hp.push([Math.cos(a) * 1.075, 0.86 * H + Math.sin(a) * 0.62, -Math.sin(a) * 0.88]); } b.col(DARK, C.METAL); for (let i = 0; i < n; i++) b.rod(hp[i], hp[i + 1], 0.024, 7); b.col(0xa9743f, C.WOOD); for (let i = 10; i < 16; i++) b.rod(hp[i], hp[i + 1], 0.056, 10, 0.056, i === 10 || i === 15);
  // big wave stencil on the cream band, facing the pour direction and the sides
  b.col(0x1f6f86, C.MATTE); for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) for (let i = 0; i < 24; i++) { const f = i / 24, g = (i + 1) / 24, p = (u, v) => { const a = ang + (u - 0.5) * 1.05, y = 0.56 + Math.sin(u * Math.PI * 6) * 0.028 + v, r = at(y) + 0.004; return [Math.sin(a) * r, y * H, Math.cos(a) * r]; }; for (const o of [-0.045, 0.02]) b.quad(p(f, o), p(g, o), p(g, o + 0.028), p(f, o + 0.028)); }
  const geo = b.geometry(), M = { value: new THREE.Matrix4() };
  const { mat, depth } = makeSlotMaterial('bucket', 'attribute vec4 aN, aCol; attribute vec2 aUV; uniform mat4 uM;', /* glsl */`
    float code = floor(aN.w*127.0+0.5); dlP = (uM*vec4(position,1.0)).xyz; dlN = normalize(transpose(inverse(mat3(uM)))*aN.xyz); vRest = position*4.0; vCol = aCol; vMt = vec2(code == 5.0 ? 0.40 : 0.75, code == 5.0 ? 0.35 : 0.0);`,
    /* glsl */`float zinc = 1.0-smoothstep(0.04,0.10,max(max(abs(vCol.r-vCol.g),abs(vCol.g-vCol.b)),abs(vCol.r-vCol.b)));
      vec4 sp = texture2D(uNoise, vec2(atan(vRest.x,vRest.z)*0.7, vRest.y*0.12)), s2 = texture2D(uNoise, vRest.xy*0.9+vRest.z*0.6);
      c = mix(c, c*(0.72+0.55*step(0.5,fract(s2.r*5.0+s2.g*3.0))), zinc*0.45); c *= 0.90+0.18*sp.r; float ch = smoothstep(0.70,0.78, s2.b*0.55+sp.g*0.45); c = mix(c, vec3(0.30,0.31,0.31), ch*(1.0-zinc)*0.8); c = mix(c, vec3(0.20,0.085,0.035), smoothstep(0.74,0.86,sp.b*0.6+s2.g*0.4)*0.6);
      dlRo = mix(0.36,0.42,zinc)+0.25*s2.g; dlMe = mix(0.05,0.65,zinc)*step(0.1,vMt.y); float rr = length(vRest.xz)*0.25, yy = vRest.y/6.4; bool ins = dot(dlWN,dlWN) > 0.0 && rr < 0.80+0.20*yy-0.02; dlAO = ins ? mix(0.22,0.95,smoothstep(0.0,1.0,yy)) : 1.0;`, { cut: false, mat: { side: THREE.DoubleSide } });
  for (const m of [mat, depth]) { const f = m.onBeforeCompile; m.onBeforeCompile = s => { f(s); s.uniforms.uM = M; }; } depth.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, mat); mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; scene.add(mesh);
  const T = new THREE.Matrix4(), Q = new THREE.Matrix4(), res = { inv: new THREE.Matrix4(), plane: new THREE.Vector4(), dims: new THREE.Vector3() }, p = new THREE.Vector3(), lip = new THREE.Vector3(); let key = '', changed = false;
  return {
    mesh, get visible() { return mesh.visible; }, tris: b.tris,
    /** pose; true when something moved since the last call (shadow needs a refresh) */
    set(w) {
      if (!w || !(w.k > 0.001)) { changed = mesh.visible; mesh.visible = false; key = ''; return changed; }
      const k = w.k, r = w.r, sx = Math.sin(w.yaw), sz = Math.cos(w.yaw), nk = [...w.p, w.yaw, w.tilt, k, r, w.h].map(q => q.toFixed(3)).join(); changed = nk !== key; key = nk; mesh.visible = true; if (!changed) return false;
      // T(front edge) * Ry(yaw) * Rx(tilt) * T(back to the centre) * scale
      M.value.makeTranslation(w.p[0] + sx * r, w.p[1], w.p[2] + sz * r).multiply(Q.makeRotationY(w.yaw)).multiply(Q.makeRotationX(w.tilt)).multiply(Q.makeTranslation(0, 0, -r)).multiply(Q.makeScale(r * k, w.h / H * k, r * k)); return true;
    },
    /** surface inside: a level plane through the fill height, never above the lowest point of the lip */
    water(w) {
      if (!w || !mesh.visible || w.fill < 0.015 || w.k < 0.5) return null; T.copy(M.value).invert(); // model space is the unit bucket: x,z radii, y 0..H
      const y = (0.03 + 0.90 * Math.min(1, w.fill)) * H; p.set(0, y, 0).applyMatrix4(M.value); lip.set(0, H * 0.985, 1 - WALL).applyMatrix4(M.value); const top = Math.min(p.y, lip.y - 0.05); res.inv.copy(T); res.plane.set(p.x, top, p.z, w.r * 2.6); res.dims.set(BASE - WALL, 1 - WALL, H); return res;
    },
  };
}
