// Exposed reinforcement as real strands: 8-point position based dynamics on the main thread, drawn as instanced tubes.
//   live bar : both ends clamped (position AND direction) in their chunks, points 0 and 7 sit inside the concrete, 1 and 6 on its face
//   stub     : after a snap every bar becomes two of these, clamped at one end only
// Bending is elastic up to a yield angle; beyond it the rest shape follows, so steel stays kinked. Length yields the same way.
// Strands whose chunks stand still fall asleep and cost nothing; positions live in a float texture, only touched rows are uploaded.
import * as THREE from 'three';
import { makeSlotMaterial } from './materials/cityMaterial.js';
import { slotTransform } from './chunks.js';

const MAX = 1024, PTS = 8, PER_ROW = 64, ROWS = MAX / PER_ROW, SIDES = 6, RINGS = 12, EMBED = 0.10, BUDGET = 300, H = 1 / 60, G = 2.4 /* steel this short barely sags */;
const FREE = 0, LIVE = 1, STUB = 2;

export function createRebar(scene, chunks) {
  // ---- geometry: x = 0..1 along the strand, y = angle; the last ring closes the tip
  const g = new THREE.InstancedBufferGeometry(), v = [], ix = [];
  for (let i = 0; i <= RINGS; i++) for (let k = 0; k <= SIDES; k++) v.push(Math.min(1, i / (RINGS - 1)), k / SIDES * Math.PI * 2, i === RINGS ? 0 : 1);
  for (let i = 0; i < RINGS; i++) for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k, b = a + SIDES + 1; ix.push(a, a + 1, b + 1, a, b + 1, b); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v.length), 3)); g.setIndex(ix);
  const slotOf = new Float32Array(MAX), iS = new THREE.InstancedBufferAttribute(slotOf, 1); iS.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iS', iS); g.instanceCount = 0;

  const tex = new THREE.DataTexture(new Float32Array(PER_ROW * PTS * ROWS * 4), PER_ROW * PTS, ROWS, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const P = tex.image.data;                                           // xyz + per point extra: [0] radius, [1] length, [2] type, [3] seed
  const Q = new Float32Array(MAX * PTS * 3), R = new Float32Array(MAX * PTS * 3);   // previous positions, rest bend offsets in the anchor chunk's frame
  const type = new Uint8Array(MAX), awake = new Uint8Array(MAX), still = new Uint8Array(MAX), dirty = new Uint8Array(ROWS), len = new Float32Array(MAX), want = new Float32Array(MAX), ids = new Map(), bar = new Array(MAX);
  let head = 0, live = 0, frame = 0, acc = 0, nAwake = 0, stepMs = 0, probe = 0;

  const { mat } = makeSlotMaterial('rebar2', 'uniform highp sampler2D uStr; attribute float iS;\nvec4 sp(int s, int k){ return texelFetch(uStr, ivec2((s&63)*8+k, s>>6), 0); }', /* glsl */`
    int s = int(iS+0.5); vec4 p0 = sp(s,0), p1 = sp(s,1), p2 = sp(s,2), p3 = sp(s,3); float stub = p2.w > 1.5 ? 1.0 : 0.0;
    float x = 0.55 + position.x*(stub > 0.5 ? 6.45 : 5.9), k = min(floor(x), 6.0), f = x-k; int i = int(k);
    vec3 a = sp(s,max(i-1,0)).xyz, b = sp(s,i).xyz, c = sp(s,i+1).xyz, d = sp(s,min(i+2,7)).xyz; if(i == 6) d = c+(c-b);
    vec3 m0 = (c-a)*0.5, m1 = (d-b)*0.5; float sl = length(c-b); m0 *= min(1.0, sl*1.2/(length(m0)+1e-4)); m1 *= min(1.0, sl*1.2/(length(m1)+1e-4));
    float f2 = f*f, f3 = f2*f; vec3 C = (2.0*f3-3.0*f2+1.0)*b+(f3-2.0*f2+f)*m0+(-2.0*f3+3.0*f2)*c+(f3-f2)*m1, T = (6.0*f2-6.0*f)*(b-c)+(3.0*f2-4.0*f+1.0)*m0+(3.0*f2-2.0*f)*m1;
    T = normalize(T + vec3(1e-6,0.0,0.0)); float sd = p3.w; vec3 rf = normalize(vec3(fract(sd*7.31)-0.5, fract(sd*3.77)-0.5, fract(sd*17.9)-0.5)+vec3(0.01)); vec3 X = normalize(rf-T*dot(rf,T)+vec3(1e-5)), Y = cross(X,T);
    float an = position.y + position.x*sd*2.0, r = p0.w*1.15*position.z; dlN = X*cos(an)+Y*sin(an); if(position.z < 0.5) dlN = T; dlP = C+dlN*r*step(0.5,position.z);
    vRest = vec3(position.x*p1.w, position.y, sd); vCol = vec4(0.47,0.30,0.21,1.0); vMt = vec2(0.72, stub*smoothstep(0.972,0.99,position.x));`,
    /* glsl */`float fw = clamp(1.0-fwidth(vRest.x)*26.0,0.0,1.0), rb = abs(fract(vRest.x*30.0+vRest.y*0.32)-0.5)*2.0, rib = mix(0.86, mix(0.58,1.16,smoothstep(0.35,0.75,rb)), fw);
    float rust = smoothstep(0.30,0.72, texture2D(uNoise, vec2(vRest.x*0.9+vRest.z*3.1, vRest.y*0.12)).g); c = mix(vec3(0.20,0.17,0.15), vec3(0.42,0.165,0.065), 0.35+0.55*rust)*rib;
    c = mix(c, vec3(0.46,0.445,0.42), smoothstep(0.62,0.9,rb)*fw*0.22); float tip = vMt.y; c = mix(c, vec3(0.80,0.79,0.77), tip); dlRo = mix(0.62+0.2*rust, 0.28, tip); dlMe = mix(0.55-0.3*rust, 0.95, tip); dlAO = 0.85;`);
  const hook = mat.onBeforeCompile; mat.onBeforeCompile = s => { hook(s); s.uniforms.uStr = { value: tex }; };
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh);

  // ---- clamping -------------------------------------------------------------
  const t3 = [0, 0, 0], d3 = [0, 0, 0], q4 = [0, 0, 0, 1]; let moved = 0;
  /** write the two clamped points of one end; accumulates how far they moved */
  function clamp(s, c, p, d, i0, i1) {
    const C = chunks.chunks, o = c * 8, sl = C[o] | 0; slotTransform(chunks.bodies, sl, p[0] + C[o + 4], p[1] + C[o + 5], p[2] + C[o + 6], t3); slotTransform(chunks.bodies, sl, d[0], d[1], d[2], d3, 0, true);
    const a = (s * PTS + i0) * 4, b = (s * PTS + i1) * 4; moved = Math.max(moved, Math.abs(P[b] - t3[0]) + Math.abs(P[b + 1] - t3[1]) + Math.abs(P[b + 2] - t3[2]), Math.abs(P[a] + d3[0] * EMBED - t3[0]) + Math.abs(P[a + 1] + d3[1] * EMBED - t3[1]) + Math.abs(P[a + 2] + d3[2] * EMBED - t3[2]));
    for (let k = 0; k < 3; k++) { P[b + k] = t3[k]; P[a + k] = t3[k] - d3[k] * EMBED; }
    return C[o + 3] > 0.5;
  }
  const clampAll = s => { const e = bar[s]; moved = 0; if (type[s] === LIVE) { const a = clamp(s, e.ca, e.pa, e.da, 0, 1), b = clamp(s, e.cb, e.pb, e.db, 7, 6); return a && b; } return e.end ? clamp(s, e.cb, e.pb, e.db, 0, 1) : clamp(s, e.ca, e.pa, e.da, 0, 1); };
  const gap = s => { const a = (s * PTS + 1) * 4, b = (s * PTS + 6) * 4; return Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); };
  const meta = (s, r, l) => { const o = s * PTS * 4; P[o + 3] = r; P[o + 7] = l; P[o + 11] = type[s]; dirty[s >> 6] = 1; };
  const wake = s => { awake[s] = 1; still[s] = 0; };

  const kill = s => { if (type[s] === FREE) return; if (type[s] === LIVE && bar[s]) ids.delete(bar[s].id); type[s] = FREE; awake[s] = 0; bar[s] = null; live--; sync = true; };
  const alloc = () => { let s = head; for (let k = 0; k < 64 && type[s] !== FREE; k++) s = (s + 1) % MAX; kill(s); head = (s + 1) % MAX; live++; sync = true; return s; };
  let sync = false; const keep = new Float32Array(32);
  /** free points on a straight line between the clamped ones */
  function lay(s) { for (let i = 2; i <= 5; i++) { const f = (i - 1) / 5; for (let k = 0; k < 3; k++) { const a = P[(s * PTS + 1) * 4 + k], b = P[(s * PTS + 6) * 4 + k]; P[(s * PTS + i) * 4 + k] = a + (b - a) * f; } } copyPrev(s); }
  /** rebuild a stub with exact segment lengths, keeping its shape (used after a snap and whenever an end jumped) */
  function fit(s, seg) {
    const o = s * PTS * 4; let px = P[o + 4], py = P[o + 5], pz = P[o + 6];
    for (let i = 2; i < PTS; i++) { const p = o + i * 4, x = P[p], y = P[p + 1], z = P[p + 2]; let dx = x - px, dy = y - py, dz = z - pz, l = Math.hypot(dx, dy, dz); if (l < 1e-4) { dx = P[o + 4] - P[o]; dy = P[o + 5] - P[o + 1]; dz = P[o + 6] - P[o + 2]; l = Math.hypot(dx, dy, dz) || 1; } px = x; py = y; pz = z; for (let k = 0; k < 3; k++) P[p + k] = P[p - 4 + k] + (k === 0 ? dx : k === 1 ? dy : dz) / l * seg; }
    copyPrev(s);
  }
  const copyPrev = s => { for (let i = 0; i < PTS; i++) for (let k = 0; k < 3; k++) Q[(s * PTS + i) * 3 + k] = P[(s * PTS + i) * 4 + k]; };
  const seedRest = (s, amp) => { for (let i = 0; i < PTS * 3; i++) R[s * PTS * 3 + i] = i > 3 && i < 20 ? (Math.random() - 0.5) * amp : 0; P[(s * PTS + 3) * 4 + 3] = Math.random(); };

  let nth = 0;
  function add(e) {
    if (ids.has(e.id)) kill(ids.get(e.id));   // re-anchored after its chunk shattered: replace, never leave an orphan behind
    nth++; if (live > 420 && (live > 700 ? nth % 4 : nth % 2)) return;               // a rubble heap needs an impression of steel, not every bar
    const s = alloc(); type[s] = LIVE; bar[s] = { id: e.id, ca: e.ca, cb: e.cb, pa: e.pa, pb: e.pb, da: e.da, db: e.db, r: e.r || 0.02, l0: 0, age: 0 }; seedRest(s, 0.02);
    clampAll(s); lay(s); len[s] = want[s] = bar[s].l0 = Math.min(1.25, Math.max(0.10, gap(s) * 1.03)); meta(s, gap(s) > 1.3 ? 0 : bar[s].r, len[s]); ids.set(e.id, s); wake(s);
  }

  /** a live bar parts somewhere near its middle: both halves keep their bent shape, then whip */
  function snap(id) {
    const s = ids.get(id); if (s === undefined) return; const e = bar[s], L = Math.min(1.25, len[s]), src = P.slice(s * PTS * 4, (s + 1) * PTS * 4), at = 0.32 + Math.random() * 0.36; ids.delete(id); type[s] = STUB; bar[s] = null; type[s] = FREE; live--; awake[s] = 0;
    for (let end = 0; end < 2; end++) {
      const n = end ? alloc() : (live++, s), part = end ? 1 - at : at, l = Math.max(L * part, 0.05); type[n] = STUB; bar[n] = { ...e, end }; seedRest(n, 0.03);
      // resample the parent's polyline (points 1..6) from this end outwards
      const o = n * PTS * 4, px = i => (end ? 7 - i : i) * 4;
      for (let i = 0; i < PTS; i++) { let u = i < 2 ? i : 1 + (i - 1) / 6 * 5 * part; const a = Math.min(6, Math.floor(u)), f = u - a; for (let k = 0; k < 3; k++) P[o + i * 4 + k] = src[px(a) + k] * (1 - f) + src[px(a + 1) + k] * f; }
      fit(n, l / 6); len[n] = l; want[n] = Math.max(l, 0.20 + Math.random() * 0.42);            // the rest is dragged out of the concrete
      // recoil: the tip springs back towards its own chunk and sideways
      const D = end ? e.db : e.da; slotTransform(chunks.bodies, chunks.chunks[(end ? e.cb : e.ca) * 8] | 0, D[0], D[1], D[2], d3, 0, true); const w = (3.0 + Math.random() * 5.5) * H, a = Math.random() * 6.283, sx = Math.cos(a), sy = Math.sin(a) * 0.8 + 0.1, sz = Math.sin(a * 1.7 + 1), dt = sx * d3[0] + sy * d3[1] + sz * d3[2];
      for (let i = 2; i < PTS; i++) { const k = ((i - 1) / 6) ** 1.5 * w, j = (n * PTS + i) * 3; Q[j] -= (sx - d3[0] * dt - d3[0] * 0.35) * k; Q[j + 1] -= (sy - d3[1] * dt - d3[1] * 0.35) * k; Q[j + 2] -= (sz - d3[2] * dt - d3[2] * 0.35) * k; }
      meta(n, e.r, l); wake(n);
    }
    sync = true;
  }

  /** free points ride along with fast moving chunks (all but the last 3 cm per frame, which stays as inertia), so strands never smear out into long lines */
  function carry(s, isL, ax, ay, az, bx, by, bz) {
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz), ka = la > 0.03 ? 1 - 0.03 / la : 0, kb = lb > 0.03 ? 1 - 0.03 / lb : 0;
    for (let i = 2; i < (isL ? 6 : PTS); i++) { const f = isL ? (i - 1) / 5 : 0, dx = ax * ka * (1 - f) + bx * kb * f, dy = ay * ka * (1 - f) + by * kb * f, dz = az * ka * (1 - f) + bz * kb * f, p = (s * PTS + i) * 4, q = (s * PTS + i) * 3; P[p] += dx; P[p + 1] += dy; P[p + 2] += dz; Q[q] += dx; Q[q + 1] += dy; Q[q + 2] += dz; }
  }
  const w = new Float64Array(24), rw = new Float64Array(24);
  /** one solver step of one strand; returns largest free point motion */
  function solve(s, dt) {
    const o = s * PTS, isLive = type[s] === LIVE, i0 = 2, i1 = isLive ? 5 : 7, e = bar[s];
    if (isLive) { const gp = gap(s); if (gp > len[s]) len[s] = gp; }                              // steel yields and stays long: closing the gap again makes it buckle
    else if (len[s] < want[s]) len[s] = Math.min(want[s], len[s] + dt * 1.8);
    const seg = len[s] / (isLive ? 5 : 6), drag = 0.965, gy = -G * dt * dt, F = i0 * 3, E = i1 * 3 + 3;
    for (let i = 0, p = o * 4; i < 24; i += 3, p += 4) { w[i] = P[p]; w[i + 1] = P[p + 1]; w[i + 2] = P[p + 2]; }
    for (let i = F, q = o * 3 + F; i < E; i++, q++) { const x = w[i]; let d = (x - Q[q]) * drag; d = d > 0.35 ? 0.35 : d < -0.35 ? -0.35 : d; Q[q] = x; w[i] = x + d + (i % 3 === 1 ? gy : 0); }
    const b0 = (chunks.chunks[(e.end ? e.cb : e.ca) * 8] | 0) * 8, B = chunks.bodies, qx = B[b0], qy = B[b0 + 1], qz = B[b0 + 2], qw = B[b0 + 3], yieldB = 0.085 * seg + 0.0015;
    for (let i = 3, r = o * 3 + 3; i < 21; i += 3, r += 3) { const rx = R[r], ry = R[r + 1], rz = R[r + 2], ax = qy * rz - qz * ry + qw * rx, ay = qz * rx - qx * rz + qw * ry, az = qx * ry - qy * rx + qw * rz; rw[i] = rx + 2 * (qy * az - qz * ay); rw[i + 1] = ry + 2 * (qz * ax - qx * az); rw[i + 2] = rz + 2 * (qx * ay - qy * ax); }
    const LE = isLive ? 18 : 21;
    for (let it = 0; it < 3; it++) {
      // bending towards the (rotated) rest offsets
      for (let b = 3; b < 21; b += 3) {
        const a = b - 3, c = b + 3; let dx = w[b] - (w[a] + w[c]) * 0.5 - rw[b], dy = w[b + 1] - (w[a + 1] + w[c + 1]) * 0.5 - rw[b + 1], dz = w[b + 2] - (w[a + 2] + w[c + 2]) * 0.5 - rw[b + 2];
        if (it === 2) { const m2 = dx * dx + dy * dy + dz * dz; if (m2 > yieldB * yieldB) { // plastic flow: the rest shape creeps after the excess
          const f = (1 - yieldB / Math.sqrt(m2)) * 0.55, ex = dx * f, ey = dy * f, ez = dz * f, ux = -qx, uy = -qy, uz = -qz, bx = uy * ez - uz * ey + qw * ex, by = uz * ex - ux * ez + qw * ey, bz = ux * ey - uy * ex + qw * ez, lim = seg * 0.42, r = o * 3 + b;
          R[r] = Math.max(-lim, Math.min(lim, R[r] + ex + 2 * (uy * bz - uz * by))); R[r + 1] = Math.max(-lim, Math.min(lim, R[r + 1] + ey + 2 * (uz * bx - ux * bz))); R[r + 2] = Math.max(-lim, Math.min(lim, R[r + 2] + ez + 2 * (ux * by - uy * bx)));
        } }
        const wa = a >= F && a < E, wb = b >= F && b < E, wc = c >= F && c < E, W = (wa ? 0.25 : 0) + (wb ? 1 : 0) + (wc ? 0.25 : 0); if (W === 0) continue; const k = 0.75 / W; dx *= k; dy *= k; dz *= k;
        if (wb) { w[b] -= dx; w[b + 1] -= dy; w[b + 2] -= dz; } dx *= 0.5; dy *= 0.5; dz *= 0.5; if (wa) { w[a] += dx; w[a + 1] += dy; w[a + 2] += dz; } if (wc) { w[c] += dx; w[c + 1] += dy; w[c + 2] += dz; }
      }
      for (let a = 3; a < LE; a += 3) {
        const b = a + 3, wa = a >= F, wb = b < E, n = (wa ? 1 : 0) + (wb ? 1 : 0); if (n === 0) continue; const dx = w[b] - w[a], dy = w[b + 1] - w[a + 1], dz = w[b + 2] - w[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, k = (l - seg) / l / n;
        if (wa) { w[a] += dx * k; w[a + 1] += dy * k; w[a + 2] += dz * k; } if (wb) { w[b] -= dx * k; w[b + 1] -= dy * k; w[b + 2] -= dz * k; }
      }
    }
    let mv = 0; const fl = e.r + 0.01;
    for (let i = F, q = o * 3 + F, p = (o + i0) * 4; i < E; i += 3, q += 3, p += 4) {
      if (w[i + 1] < fl) { w[i + 1] = fl; Q[q] = w[i] - (w[i] - Q[q]) * 0.4; Q[q + 1] = fl; Q[q + 2] = w[i + 2] - (w[i + 2] - Q[q + 2]) * 0.4; }
      const m = Math.abs(w[i] - Q[q]) + Math.abs(w[i + 1] - Q[q + 1]) + Math.abs(w[i + 2] - Q[q + 2]); if (m > mv) mv = m; P[p] = w[i]; P[p + 1] = w[i + 1]; P[p + 2] = w[i + 2];
    }
    return mv;
  }

  return {
    mesh, get count() { return live; }, get awake() { return nAwake; }, get ms() { return stepMs; }, _P: P, _len: len, _type: type, _awake: awake, _still: still, _bar: bar,
    clear() { type.fill(0); awake.fill(0); bar.fill(null); ids.clear(); head = live = 0; g.instanceCount = 0; mesh.visible = false; sync = false; },
    add, snap,
    update(dt) {
      if (!live) { if (sync) { mesh.visible = false; g.instanceCount = 0; sync = false; } return; }
      const t0 = performance.now(); frame++; acc = Math.min(acc + dt, H * 2.01); const steps = Math.floor(acc / H + 1e-3); acc -= steps * H;
      // sleepers are checked round robin (everything within ~8 frames): cheap, and a bar whose chunk starts moving is woken unnoticed
      for (let k = 0; k < MAX / 8; k++) { probe = (probe + 1) % MAX; if (type[probe] !== FREE && !awake[probe]) { const o = probe * PTS * 4; for (let i = 0; i < 32; i++) keep[i] = P[o + i]; const ok = clampAll(probe), m = moved; for (let i = 0; i < 32; i++) P[o + i] = keep[i];   // look only: the regular path must see the whole jump
        if (!ok) kill(probe); else if (m > 0.0015) wake(probe); } }
      const stride = nAwake > BUDGET ? Math.ceil(nAwake / BUDGET) : 1; nAwake = 0;
      for (let s = 0; s < MAX; s++) {
        if (!awake[s] || type[s] === FREE) continue; nAwake++;
        const o1 = (s * PTS + 1) * 4, o6 = o1 + 20, isL = type[s] === LIVE, ax = P[o1], ay = P[o1 + 1], az = P[o1 + 2], bx = P[o6], by = P[o6 + 1], bz = P[o6 + 2];
        if (!clampAll(s)) { kill(s); continue; } const mvEnd = moved; dirty[s >> 6] = 1;
        if (mvEnd > 0.03) carry(s, isL, P[o1] - ax, P[o1 + 1] - ay, P[o1 + 2] - az, isL ? P[o6] - bx : 0, isL ? P[o6 + 1] - by : 0, isL ? P[o6 + 2] - bz : 0);
        if (type[s] === LIVE) { const b = bar[s]; if (b.age < 3) {   // the pose of a freshly assigned slot arrives after the event: settle the rest length once it is valid
          b.age++; lay(s); len[s] = want[s] = b.l0 = Math.min(1.25, Math.max(0.10, gap(s) * 1.03)); const far = gap(s) > 1.3; meta(s, far ? 0 : b.r, len[s]); if (far) { if (b.age >= 3) kill(s); else for (let i = 2; i <= 7; i++) for (let k = 0; k < 3; k++) P[(s * PTS + i) * 4 + k] = P[(s * PTS + 1) * 4 + k]; } continue; }
          if (gap(s) > 1.25) { if (ids.get(b.id) === s) snap(b.id); else kill(s); continue; } }
        const long = () => { let L = 0; for (let i = 1; i < (isL ? 6 : 7); i++) { const a = (s * PTS + i) * 4; L += Math.hypot(P[a] - P[a + 4], P[a + 1] - P[a + 5], P[a + 2] - P[a + 6]); } return !(L <= len[s] * 1.6 + 0.1); }, mend = () => { if (long()) isL ? lay(s) : fit(s, len[s] / 6); };
        mend();
        let mv = 0; const turn = (s + frame) % stride === 0; if (turn) for (let k = 0; k < steps; k++) mv = solve(s, H); if (turn) mend();
        P[(s * PTS + 1) * 4 + 3] = len[s]; P[s * PTS * 4 + 3] = bar[s].r * (type[s] === LIVE ? Math.max(0.78, Math.sqrt(bar[s].l0 / len[s])) : 0.92);
        if (!steps || !turn) continue; if (mv < 0.0018 && mvEnd < 0.0008) { if (++still[s] > 25) awake[s] = 0; } else if (still[s]) still[s]--;
      }
      if (sync) { let n = 0; for (let s = 0; s < MAX; s++) if (type[s] !== FREE) slotOf[n++] = s; iS.clearUpdateRanges(); iS.addUpdateRange(0, n); iS.needsUpdate = true; g.instanceCount = n; mesh.visible = n > 0; sync = false; }
      tex.clearUpdateRanges(); let any = false; for (let r = 0; r < ROWS; r++) if (dirty[r]) { tex.addUpdateRange(r * PER_ROW * PTS * 4, PER_ROW * PTS * 4); dirty[r] = 0; any = true; } if (any) tex.needsUpdate = true;
      stepMs += (performance.now() - t0 - stepMs) * 0.05;
    },
  };
}
