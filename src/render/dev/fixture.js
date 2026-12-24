// Renderer fixture without physics. URL params: b=building id, m=mode (rest|crumble|burst), t=collapse progress 0..1, load=1, tips=1,
// wreck=1, q=low|med|high, yaw,pitch,dist,ty,tx,tz camera override, static=1 (no loop; call window.shot(dt)).
import { createWorld } from '../world.js';
import { buildBuilding, BUILDINGS } from '../../sim/buildings.js';
const P = new URLSearchParams(location.search), num = (k, d) => P.has(k) ? +P.get(k) : d;
const canvas = document.getElementById('c'), hud = document.getElementById('h'); if (P.has('static')) hud.style.display = 'none';
const t0 = performance.now(), world = await createWorld(canvas, { quality: P.get('q') || 'high' }); window.world = world; const t1 = performance.now();
world.resize(innerWidth, innerHeight, devicePixelRatio); addEventListener('resize', () => world.resize(innerWidth, innerHeight, devicePixelRatio));
const built = buildBuilding(P.get('b') || 'court', 1, P.get('q') || 'high', true, P.get('mat') || 'default'); world.load(built); window.t = [t1 - t0, performance.now() - t1];
world.focus(built.info, P.has('static'));

// ---- fake simulation: chunk centres, pseudo utilisation, scripted topple ----
const n = built.info.chunks || built.chunkCount, nAll = built.chunkCount, slots = 1200, bodies = new Float32Array(slots * 8), ch = new Float32Array(nAll * 8), cen = new Float32Array(nAll * 4); for (let c = 0; c < nAll; c++) ch[c * 8 + 3] = 1;
for (let i = 0; i < built.geo.cid.length; i++) { const c = built.geo.cid[i]; for (let k = 0; k < 3; k++) cen[c * 4 + k] += built.geo.pos[i * 3 + k]; cen[c * 4 + 3]++; }
for (let c = 0; c < nAll; c++) for (let k = 0; k < 3; k++) cen[c * 4 + k] /= cen[c * 4 + 3] || 1;
const H = built.info.height, h = c => { const x = Math.sin(c * 127.1) * 43758.5; return x - Math.floor(x); };
const groups = new Map(); let next = 1, bars = 0;
function pose(t) {
  bodies.fill(0); for (let s = 0; s < slots; s++) bodies[s * 8 + 3] = 1;
  const cut = P.get('m') === 'burst' ? H * 0.35 : H * 0.12;
  for (let c = 0; c < n; c++) {
    const x = cen[c * 4], y = cen[c * 4 + 1], z = cen[c * 4 + 2], u = Math.min(1.2, Math.max(0.03, (1 - y / H) * (0.55 + 0.6 * h(c * 3 + 1)) * (x > 2 ? 1.35 : 0.8)));
    const near = Math.max(0, 1 - Math.hypot(x - built.info.footprint[0] * 0.3, (y - 3) * 0.7, z - built.info.footprint[1] / 2) / 7);
    let slot = 0; if (P.get('m') && P.get('m') !== 'rest' && y > cut && x > (P.get('m') === 'burst' ? -99 : 0) + (h(c) - 0.5) * 2.5 + Math.sin(y * 0.8) * 1.4) { const k = Math.floor(x / 2.2) + '|' + Math.floor(y / 3.1) + '|' + Math.floor(z / 2.6) + (h(c + 9) < 0.35 ? '#' + c : ''); if (!groups.has(k)) groups.set(k, next < slots - 1 ? next++ : next); slot = groups.get(k); }
    ch.set([slot, slot ? 0 : u * (1 + near * 0.6), Math.min(1, near * 1.1 + (slot ? 0.3 : 0)), 1, 0, slot ? 0 : -0.02 * near, 0, P.get('m') && P.get('m') !== 'rest' ? near * 0.9 : 0], c * 8);
  }
  for (const [k, s] of groups) { const [gx, gy, gz] = k.split('#')[0].split('|').map(Number), lone = k.includes('#'), r1 = h(s), r2 = h(s + 50), r3 = h(s + 99), x = (gx + 0.5) * 2.2, y = (gy + 0.5) * 3.1, z = (gz + 0.5) * 2.6;
    const fall = Math.min(1, t * 1.25), land = 0.6 + r1 * 1.6 + gy * 0.32 * (lone ? 0.3 : 1), ny = y + (land - y) * fall * fall, a = fall * (1.1 + r2 * 2.4), l = Math.hypot(r1 - 0.5, r2 - 0.5, r3 - 0.5) || 1, ax = [(r1 - 0.5) / l, (r2 - 0.5) / l, (r3 - 0.5) / l], q = [ax[0] * Math.sin(a / 2), ax[1] * Math.sin(a / 2), ax[2] * Math.sin(a / 2), Math.cos(a / 2)];
    const dx = x + fall * (3 + 7 * r3), dz = z * (1 + fall * 0.5) + (r2 - 0.5) * 6 * fall; bodies.set(q, s * 8); const o = [0, 0, 0], c = [x, y, z], cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], A = cr(q, c).map((v, i) => v + q[3] * c[i]), B = cr(q, A); for (let i = 0; i < 3; i++) o[i] = c[i] + 2 * B[i]; bodies.set([dx - o[0], ny - o[1], dz - o[2], 1], s * 8 + 4); }
  if (P.get('m') === 'ident') { bodies.fill(0); for (let s = 0; s < slots; s++) bodies[s * 8 + 3] = 1; for (let c = 0; c < n; c++) { const u = Math.min(1.2, Math.max(0.03, (1 - cen[c * 4 + 1] / H) * (0.55 + 0.6 * h(c * 3 + 1)))); ch.set([P.has('det') && cen[c * 4 + 1] > 1 ? 1 + c % (slots - 2) : 0, u, u * 0.5, 1, 0, -0.03, 0, 0], c * 8); } }   // detach-continuity check: ?m=ident vs ?m=ident&det must match pixel for pixel
  world.setChunks(ch); world.setBodies(bodies, slots);
}
pose(num('t', 0));
if (P.get('m') && P.get('m') !== 'rest' && P.get('m') !== 'ident') {
  const snaps = []; pose(num('t', 0)); const loose = ch.slice(); pose(0); ch.set(loose);
  for (let c = 0; c < n && bars < 260; c++) if (ch[c * 8]) for (let d = c + 1; d < Math.min(n, c + 14); d++) if (ch[d * 8] !== ch[c * 8] && Math.hypot(cen[c * 4] - cen[d * 4], cen[c * 4 + 1] - cen[d * 4 + 1], cen[c * 4 + 2] - cen[d * 4 + 2]) < 1.5) { const m = [0, 1, 2].map(k => (cen[c * 4 + k] + cen[d * 4 + k]) / 2), dir = [0, 1, 2].map(k => cen[d * 4 + k] - cen[c * 4 + k]), l = Math.hypot(...dir) || 1; for (const o of [-0.12, 0.12]) { world.event({ e: 'rebar', id: ++bars, ca: c, cb: d, pa: [m[0] + o, m[1], m[2] + o], pb: [m[0] + o, m[1], m[2] + o], da: dir.map(v => v / l), db: dir.map(v => -v / l), r: 0.018 }); if (h(bars) < 0.4) snaps.push(bars); } break; }
  const T = num('t', 0); for (let k = 0; k <= 40; k++) { pose(T * k / 40); world._debug.rebar.update(1 / 60); if (k === 25) for (const id of snaps) world.event({ e: 'rebarSnap', id }); }   // open the gaps progressively so the strands get a history
  for (const p of built.panes) if (ch[p.cid * 8] || h(p.id + 5) < 0.25) world.event({ e: 'glass', id: p.id });
}
if (P.has('load')) world.setLoadView(true);
if (P.has('tips')) { const L = built.columns.filter(c => c.p[1] < 1).slice(0, 3); world.event({ e: 'tips', list: L.map((c, i) => ({ id: i, p: c.p, h: c.h, why: '', score: 1 - i * 0.3 })) }); world.setTips(true); }
if (P.has('c4')) built.columns.filter(c => c.p[1] < 1).slice(-5).forEach((c, i) => { let best = 0, bd = 9e9; for (let k = 0; k < n; k++) { const d = Math.hypot(cen[k * 4] - c.p[0], cen[k * 4 + 1] - 1.6, cen[k * 4 + 2] - c.p[2]); if (d < bd) { bd = d; best = k; } } world.event({ e: 'c4', id: i, g: 1 + i % 8, size: 0.5, cid: best, p: [c.p[0], 1.6, c.p[2] + 0.2], n: [0, 0, 1] }); });
if (P.has('ghost')) world.event({ e: 'c4ghost', list: built.columns.filter(c => c.p[1] < 7).map((c, i) => ({ p: [c.p[0], c.p[1] + 1.4, c.p[2] + 0.2], n: [0, 0, 1], g: 1 + i % 8 })) });
if (P.has('winch')) world.setWinch({ a: [2, 6, built.info.footprint[1] / 2], b: P.get('winch').split(',').slice(0, 3).map(Number), t: +P.get('winch').split(',')[3] });
if (P.has('weight')) { bodies.set([0, 0.2, 0, 0.98, 2, 1.4, 15, 1], (slots - 2) * 8); world.setBodies(bodies, slots); world.event({ e: 'ball', id: 77, slot: slots - 2, r: 1.35, kind: 'weight', density: 7800 }); }
if (P.has('heat')) { for (let c = 0; c < n; c++) { const d = Math.hypot(cen[c * 4] - 2, cen[c * 4 + 1] - 4, cen[c * 4 + 2] - built.info.footprint[1] / 2); ch[c * 8 + 7] = Math.max(0, 2 - d * 0.45); } world.setChunks(ch); }
if (P.has('wreck')) { const r = 1.2, s = slots - 1; ch[0] = ch[0]; bodies.set([0, 0, 0, 1, 11, 9, 9, 1], s * 8); world.setBodies(bodies, slots); world.event({ e: 'ball', id: 1, slot: s, r, kind: 'wreck', density: 7800 }); world.setWreck({ hook: [9, 26, 8], ball: [11, 9, 9], r }); }
if (P.has('balls')) [1000, 3000, 7800, 12000, 19000].forEach((d, i) => { const s = slots - 3 - i; bodies.set([0, 0, 0, 1, -6 + i * 2.6, 0.7, 14, 1], s * 8); world.event({ e: 'ball', id: 10 + i, slot: s, r: 0.7, kind: 'cannon', density: d }); }); world.setBodies(bodies, slots);
if (P.has('cut')) world.event({ e: 'cut', pts: Array.from({ length: 14 }, (_, i) => [-6 + i * 0.5, 3 + Math.sin(i * 0.5) * 0.4, built.info.footprint[1] / 2 + 0.05]) });
if (P.has('wave') || P.has('flood')) { const { fakeWave } = await import('./wave.js'); const w = fakeWave(num('wave', 1), { flood: num('flood', 0), tilt: num('tilt', 0.95), fill: num('fill', 0.6), n: P.has('wave') ? num('n', 6000) : 0, foot: built.info.footprint, bucket: P.has('wave') || P.has('tilt') }); world.setWater(w, 1); window.wave = w; }
if (P.has('bend')) { // steel: bend=member,joint,degrees[,torn 0|1] ... several separated by ';' : everything of that member beyond the joint swings round it; brace=id,shorten|tear
  let s = 900; for (const e of P.get('bend').split(';')) { const [id, j, deg, torn] = e.split(',').map(Number), m = built.steel.members.find(q => q.id === id), c = m.cids, a = deg * Math.PI / 180, ax = Math.abs(m.b[1] - m.a[1]) > 1 ? [0, 0, 1] : [0, 1, 0]; let bo = null, qa = null, pr = [0, 0, 0, 1];
    for (let i = j + 1; i < c.length; i++) { const k = c[i], p = c[i - 1], J = [0, 1, 2].map(d => (cen[k * 4 + d] + cen[p * 4 + d]) / 2), an = a * (i - j), q = [...ax.map(v => v * Math.sin(an / 2)), Math.cos(an / 2)], rot = (q, v) => { const cr = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], A = cr(q, v).map((x, i) => x + q[3] * v[i]), B = cr(q, A); return v.map((x, i) => x + 2 * B[i]); }; const W = rot(pr, J).map((x, i) => x + (bo ? bo[i] : 0)), R = rot(q, J), t = W.map((x, i) => x - R[i]); if (torn) t[1] -= 0.45, t[0] += 0.35; ch[k * 8] = s; bodies.set([...q, ...t, 1], s++ * 8); bo = t; pr = q; }
    world.event({ e: torn ? 'steelTear' : 'steelBend', id, i: j }); if (torn) world.event({ e: 'steelBend', id, i: j }); void qa; } world.setChunks(ch); world.setBodies(bodies, slots); }
for (const id of (P.get('snap') || '').split(',').filter(Boolean)) world.event({ e: 'steelTear', id: +id, i: 0 });
if (P.has('heatm')) { for (const c of built.steel.members[num('heatm', 0)].cids) ch[c * 8 + 7] = 1.7; world.setChunks(ch); }
if (P.has('bare')) { world._debug.glass.mesh.material.visible = false; world._debug.props.mesh.material.visible = false; for (let c = 1; c < n; c++) if (!built.steel.members.some(m => m.cids.includes(c)) && cen[c * 4 + 1] < num('bare', 99)) ch[c * 8 + 3] = 0; world.setChunks(ch); }   // only the frame
if (P.has('hood')) { // hood=all|id,id : wake neighbours; bite=x,y,z,r knocks a hole around that point; stir=1 wakes the street things in place
  const L = P.get('hood') === 'all' ? built.hood.structures.map(q => q.id) : P.get('hood').split(',').filter(Boolean); const t = performance.now(); for (const id of L) world.event({ e: 'hood', id, on: true }); window.wakeMs = performance.now() - t;
  if (P.has('bite')) { const [bx, by, bz, R] = P.get('bite').split(',').map(Number); let s = 600; for (let c = n; c < nAll; c++) { const x = cen[c * 4], y = cen[c * 4 + 1], z = cen[c * 4 + 2], d = Math.hypot(x - bx, y - by, z - bz); if (d < R) { const u = h(c), a = 1.2 + u * 2, q = [Math.sin(a / 2) * 0.6, Math.sin(a / 2) * 0.2, Math.sin(a / 2) * 0.77, Math.cos(a / 2)], cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], A = cr(q, [x, y, z]).map((v, i) => v + q[3] * [x, y, z][i]), B = cr(q, A), o = [0, 1, 2].map(i => [x, y, z][i] + 2 * B[i]), T = [x + (0 - x) * 0.18 + u * 3, 0.8 + h(c + 7) * 2.4, z + (0 - z) * 0.18 + h(c + 3) * 3]; ch[c * 8] = s; bodies.set([...q, T[0] - o[0], T[1] - o[1], T[2] - o[2], 1], s++ * 8); } else ch[c * 8 + 2] = Math.max(0, 1 - (d - R) / 5); } world.setChunks(ch); }
  if (P.has('stir')) for (const q of built.hood.things || []) bodies.set([0, 0, 0, 1, 0, 0.005, 0, 1], q.slot * 8); world.setBodies(bodies, slots); }
const g = world.rig.goal; for (const [k, q] of [['yaw', 'yaw'], ['pitch', 'pitch'], ['dist', 'dist'], ['tx', 'x'], ['ty', 'y'], ['tz', 'z']]) if (P.has(k)) g[q] = +P.get(k) * (q === 'yaw' || q === 'pitch' ? Math.PI / 180 : 1); if (P.has('static')) Object.assign(world.rig.cur, g);
if (P.has('close')) { const q = P.get('close').split(',').map(Number); world.closeTo(q.slice(0, 3), [q[3] || 0, 0, q[4] || 0]); if (P.has('d')) g.dist = +P.get('d'); if (P.has('yaw')) g.yaw = +P.get('yaw') * Math.PI / 180; if (P.has('pitch')) g.pitch = +P.get('pitch') * Math.PI / 180; Object.assign(world.rig.cur, g); }
window.shot = (dt = 0.05, k = 14) => { for (let i = 0; i < k; i++) world.render(i === k - 1 ? dt : dt); return JSON.stringify({ ...world.stats, chunkTris: world._debug.chunks.tris, propTris: world._debug.props.tris, t: window.t }); };
if (!P.has('static')) { let last = performance.now(); canvas.onpointermove = e => { if (e.buttons === 1) world.orbit(e.movementX, e.movementY); if (e.buttons === 2) world.pan(e.movementX, e.movementY); }; canvas.oncontextmenu = e => e.preventDefault(); canvas.onwheel = e => world.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); onkeydown = e => { if (e.key === 'l') world.setLoadView(!world.loadView); if (e.key === 't') world.setTips(true); if (e.key === 'r') world.resetView(); };
  const loop = now => { world.render((now - last) / 1000); last = now; hud.textContent = `${world.stats.calls} calls ${(world.stats.tris / 1000) | 0}k tris ${world.stats.ms.toFixed(1)}ms x${world.stats.scale.toFixed(2)}  [l] load view  ${BUILDINGS.map(b => b.id).join(' ')}`; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
window.ready = true; if (built.steel) window.steelInfo = (() => { const t = performance.now(); world._debug.steel.load(built, world._debug.chunks); const s = world._debug.steel; return { ms: Math.round(performance.now() - t), tris: s.tris, verts: s.mesh.geometry.attributes.position.count }; })();
