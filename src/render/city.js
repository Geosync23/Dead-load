// The diorama: plot, streets, neighbours, park, skyline. Merged into a handful of draw calls and never touched again.
import * as THREE from 'three';
import { Builder, C } from './builder.js';
import { rng } from './materials/textures.js';
import { makeCityMaterial } from './materials/cityMaterial.js';
import { HOOD } from '../shared/hood.js';
import { building, decoTower, diner, gasStation, bandstand, tree, cypress, lamp as lampPost, car, CAR_COLORS, awning, rotZ } from './architecture.js';

// grid: plot block is +-23, roads are 10 m wide centred on +-28, +-90, +-152
const ROADS = [-152, -90, -28, 28, 90, 152], RW = 5, SW = 2.8, KERB = 0.13;
const PI = Math.PI;

/** sidewalk ring + inner fill for one block */
function blockGround(b, x0, z0, x1, z1, inner, code) {
  const s = SW, k = KERB;
  b.col(0xbdb5a6, C.PAVER);
  b.ground(x0, z1 - s, x1, z1, k); b.ground(x0, z0, x1, z0 + s, k); b.ground(x0, z0 + s, x0 + s, z1 - s, k); b.ground(x1 - s, z0 + s, x1, z1 - s, k);
  b.col(0xd2cbbb, C.STONE); // kerb stones: a thin bright lip that catches the sun
  const e = 0.22; for (const [a, c, d, f] of [[x0 - e, z1, x1 + e, z1 + e], [x0 - e, z0 - e, x1 + e, z0]]) b.box((a + d) / 2, 0, (c + f) / 2, d - a, k + 0.015, f - c);
  for (const [a, c, d, f] of [[x0 - e, z0, x0, z1], [x1, z0, x1 + e, z1]]) b.box((a + d) / 2, 0, (c + f) / 2, d - a, k + 0.015, f - c);
  b.col(inner, code); b.ground(x0 + s, z0 + s, x1 - s, z1 - s, k);
}
/** soft contact shade on the ground around a footprint (local frame of the current push) */
function skirt(b, x0, x1, z0, z1, y, m = 1.5, colr = 0xbdb5a6, code = C.PAVER, k = 0.42) {
  b.col(colr, code); const O = [[x0 - m, z1 + m], [x1 + m, z1 + m], [x1 + m, z0 - m], [x0 - m, z0 - m]], I = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.quad([O[i][0], y, O[i][1]], [O[j][0], y, O[j][1]], [I[j][0], y, I[j][1]], [I[i][0], y, I[i][1]], undefined, [1, 1, k, k]); }
}

/** ids stored per vertex: 0 static, 1 + index for structures, 65 + index for street things */
export const OWN_THING = 65;

export function buildCity(scene, record = null) {
  const r = rng(20240), city = new THREE.Group(), ground = new Builder(), near = new Builder(), far = new Builder(), green = new Builder(), hood = new Builder();
  // everything destructible (CONTRACT5) goes into `hood`, tagged with its owner; the lists run in the same order as src/shared/hood.js
  let nThing = 0; const inHood = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 50;
  const T = (type, mass, yaw, fn) => { const v0 = hood.p.length / 3; hood.own = OWN_THING + nThing++; fn(hood); hood.own = 0; record?.(type, mass, yaw, hood, v0); };
  let seed = 1;
  /** place something as one sinkable building */
  const place = (b, x, z, ry, H, fn) => {
    b.bld = [Math.round(x * 8), Math.round(z * 8), 0, (seed = (seed * 7 + 3) % 97)]; const vi = b.b.length;
    b.push(x, KERB, z, ry); const h = fn() || H; b.pop();
    for (let i = vi; i < b.b.length; i += 4) b.b[i + 2] = Math.round(h * 8); b.bld = [0, 0, 0, 0];
  };

  // ------------------------------------------------ streets
  const E = 340;
  ground.col(0x5a5754, C.ASPHALT);
  { // asphalt strips without overlap: x-roads full length, z-roads between them
    for (const z of ROADS) ground.ground(-E, z - RW, E, z + RW, 0);
    const zs = [-E, ...ROADS.flatMap(z => [z - RW, z + RW]), E];
    for (const x of ROADS) for (let i = 0; i < zs.length; i += 2) ground.ground(x - RW, zs[i], x + RW, zs[i + 1], 0);
  }
  const mark = (x0, z0, x1, z1) => ground.ground(x0, z0, x1, z1, 0.018);
  for (const c of ROADS) {
    const nearRoad = Math.abs(c) < 100; ground.col(0xe2b04a, C.PAINT);
    for (let t = -170; t < 170; t += 4.6) { // centre dashes, skipping junctions
      if (ROADS.some(q => Math.abs(t + 1.2 - q) < RW + 3.6)) continue; mark(c - 0.08, t, c + 0.08, t + 2.5); mark(t, c - 0.08, t + 2.5, c + 0.08);
    }
    if (!nearRoad) continue; ground.col(0xe9e4d8, C.PAINT);
    for (const q of ROADS) { if (Math.abs(q) > 100) continue; for (const s of [-1, 1]) {
      const at = q + s * (RW + 1.9); for (let k = -4; k < 4; k++) { mark(c + k * 1.2 + 0.28, at - 1.3, c + k * 1.2 + 0.92, at + 1.3); mark(at - 1.3, c + k * 1.2 + 0.28, at + 1.3, c + k * 1.2 + 0.92); }
      const st = q + s * (RW + 3.7); if (s > 0) { mark(c + 0.3, st - 0.18, c + 4.6, st + 0.18); mark(st - 0.18, c - 4.6, st + 0.18, c - 0.3); } else { mark(c - 4.6, st - 0.18, c - 0.3, st + 0.18); mark(st - 0.18, c + 0.3, st + 0.18, c + 4.6); }
    } }
  }
  ground.col(0x3b3a39, C.METAL); for (const [x, z] of [[-26.6, 9], [-29.5, -14], [26.4, -8], [30, 15], [7, 26.5], [-12, 29.6], [12, -26.4], [-6, -29.8]]) ground.cyl(x, 0.004, z, 0.42, 0.42, 0.014, 12);
  // far carpet beyond the street grid
  ground.col(0x9a917f, C.MATTE); for (const [a, c, d, f] of [[-900, E, 900, 900], [-900, -900, 900, -E], [-900, -E, -E, E], [E, -E, 900, E]]) ground.ground(a, c, d, f, -0.02);

  // ------------------------------------------------ blocks
  const span = i => i === 0 ? [-23, 23] : i > 0 ? [28 + 62 * (i - 1) + RW, 28 + 62 * i - RW] : [-28 - 62 * -i + RW, -28 - 62 * (-i - 1) - RW];
  const isPark = (i, j) => (i === 1 && j === 1) || (i === -2 && j === 1);
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    if (i === 0 && j === 0) continue;
    const X = i < -3 || i > 3 || j < -3 || j > 3; if (X) continue;
    const [x0, x1] = span(i), [z0, z1] = span(j), park = isPark(i, j);
    blockGround(ground, x0, z0, x1, z1, park ? 0x7f9148 : (i === 1 && j === 0) ? 0x6c6863 : 0xa79e8e, park ? C.GRASS : (i === 1 && j === 0) ? C.ASPHALT : C.PAVER);
  }

  // ------------------------------------------------ the plot (y=0 exactly)
  {
    const g = ground; g.col(0xffffff, C.DIRT); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.ground(-20.2 + i * 10.1, -20.2 + j * 10.1, -10.1 + i * 10.1, -10.1 + j * 10.1, 0);
    g.col(0xb3aa9b, C.PAVER); g.ground(-23, 20.2, 23, 23, 0.0); g.ground(-23, -23, 23, -20.2, 0.0); g.ground(-23, -20.2, -20.2, 20.2, 0.0); g.ground(20.2, -20.2, 23, 20.2, 0.0);
    g.col(0xd2cbbb, C.STONE); g.box(0, 0, 23.1, 46.4, 0.1, 0.2); g.box(0, 0, -23.1, 46.4, 0.1, 0.2); g.box(23.1, 0, 0, 0.2, 0.1, 46); g.box(-23.1, 0, 0, 0.2, 0.1, 46);
    plot(hood, T, r);
  }

  // ------------------------------------------------ first ring, back-left row (faces +x towards the plot)
  const house = id => { const k = HOOD.structures.findIndex(q => q.id === id), { x, z, ry, o } = HOOD.structures[k].spec; hood.own = 1 + k; place(hood, x, z, ry, 0, () => building(hood, r, o)); hood.own = 0; return HOOD.structures[k].spec; };
  for (const id of ['w1', 'w2', 'w3', 'n1', 'n2', 'n3']) { const { x, z, ry, o } = house(id); ground.push(x, 0, z, ry); skirt(ground, -o.w / 2, o.w / 2, -o.d, 0, KERB + 0.012, 1.3); ground.pop(); }
  // second row, taller, seen over the roofs
  place(near, -66, 8, PI / 2, 0, () => building(near, r, { w: 20, d: 14, floors: 9, style: 'modern', wall: 0xcbbfa8, tank: false }));
  place(near, -67, -14, PI / 2, 0, () => building(near, r, { w: 14, d: 13, floors: 7, style: 'brick', wall: 0xb36a48, tank: true, sides: 'flr' }));
  place(near, 8, -66, 0, 0, () => building(near, r, { w: 22, d: 14, floors: 8, style: 'loft', wall: 0x8c5443, tank: true }));
  place(near, -14, -66, 0, 0, () => building(near, r, { w: 14, d: 13, floors: 10, style: 'modern', wall: 0xd8d0be }));
  // corner landmark block (-1,-1)
  place(near, -62, -62, 0, 0, () => decoTower(near, r, 19, 15));
  house('nw');
  place(near, -35.9, -58, PI / 2, 0, () => building(near, r, { w: 16, d: 12, floors: 5, style: 'brick', shop: true, wall: 0x7d463a, sides: 'fblr' }));
  // side corners (1,-1) screen right and (-1,1) screen left
  house('ne1');
  house('ne2');
  place(near, 35.9, -60, -PI / 2, 0, () => building(near, r, { w: 18, d: 12, floors: 6, style: 'modern', wall: 0xc6bca8, sides: 'fblr' }));
  place(near, 66, -64, 0, 0, () => building(near, r, { w: 20, d: 15, floors: 8, style: 'loft', wall: 0x9c5f46, tank: true }));
  house('sw1');
  house('sw2');
  place(near, -62, 40, 0, 0, () => church(near, r));

  // ------------------------------------------------ foreground, low: diner + filling station (1,0), court + market (0,1), park (1,1)
  { const k = HOOD.structures.findIndex(q => q.id === 'diner'), { x, z, ry } = HOOD.structures[k].spec; hood.own = 1 + k; place(hood, x, z, ry, 5, () => diner(hood, r)); hood.own = 0; } ground.push(37.6, 0, 11, -PI / 2); skirt(ground, -7.5, 7.5, -7.5, 0, KERB + 0.012, 1.4, 0x6c6863, C.ASPHALT, 0.5); ground.pop();
  { const k = n => 1 + HOOD.structures.findIndex(q => q.id === n), { x, z, ry } = HOOD.structures[k('gasshop') - 1].spec;
    place(hood, x, z, ry, 6, () => gasStation(hood, n => { hood.own = k(n); }, (type, mass, fn) => { const own = hood.own; T(type, mass, ry, fn); hood.own = own; })); hood.own = 0; }
  ground.col(0xe9e4d8, C.PAINT); for (let i = 0; i < 9; i++) ground.ground(56, -17 + i * 3.0, 61, -16.88 + i * 3.0, KERB + 0.02);
  for (let i = 0; i < 8; i++) if (r() < 0.75) { near.push(58.4, KERB, -15.5 + i * 3.0, PI / 2 * (r() < 0.5 ? 1 : -1)); car(near, CAR_COLORS[Math.floor(r() * 10)], r() < 0.2 ? 1 : 0); near.pop(); }
  place(near, 70, 0, -PI / 2, 0, () => building(near, r, { w: 30, d: 11, floors: 3, style: 'brick', shop: true, wall: 0xa4553d }));
  courtAndMarket(ground, near, green, r, place, hood, T);
  park(ground, near, green, r);

  // ------------------------------------------------ outer city: procedural facades, fading into the haze
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const ring = Math.max(Math.abs(i), Math.abs(j)); if (ring < 2 || isPark(i, j)) continue;
    const [x0, x1] = span(i), [z0, z1] = span(j), front = i + j > 1;
    const n = ring === 2 ? 3 : 2, step = (x1 - x0 - 2 * SW) / n, stz = (z1 - z0 - 2 * SW) / 2;
    for (let a = 0; a < n; a++) for (let c = 0; c < 2; c++) {
      if (r() < 0.10) continue; const w = step - 0.4 - r() * 2, d = stz - 1.5 - r() * 6, x = x0 + SW + step * (a + 0.5), z = z0 + SW + stz * (c + 0.5) + (c ? 1 : -1) * (stz - d) / 2;
      const H = (front ? 9 + r() * 9 : 12 + r() * 20) + (r() < 0.18 && !front ? 18 + r() * 16 : 0);
      place(far, x, z, 0, 0, () => slabBlock(far, r, w, d, H));
    }
  }
  // skyline silhouettes in the haze
  for (let k = 0; k < 90; k++) { const a = r() * PI * 2, R = 250 + r() * 110, H = 18 + Math.pow(r(), 2.4) * 85; far.push(Math.cos(a) * R, 0, Math.sin(a) * R, a); far.bld = [0, 0, 0, k % 97]; far.col([0xb9a98f, 0x9c8f82, 0xc7b79c, 0x8e8b88][k % 4], C.FACADE); const w = 14 + r() * 16; far.box(0, 0, 0, w, H, 14 + r() * 12); if (r() < 0.4) far.box(0, H, 0, w * 0.55, H * 0.25, 8); far.pop(); }
  far.bld = [0, 0, 0, 0];

  // ------------------------------------------------ street life
  const trees = [];
  for (let t = -19; t <= 19; t += 7.6) { trees.push([-34.3, t], [t, -34.3]); }
  for (let t = 38; t < 84; t += 8.4) trees.push([-34.3, t], [-34.3, -t], [t, -34.3], [-t, -34.3], [34.3, -t], [-t, 34.3], [-21.7 - 12.6, t + 3]);
  for (const [x, z] of trees) { ground.col(0x4a3c30, C.MATTE); ground.ground(x - 0.7, z - 0.7, x + 0.7, z + 0.7, KERB + 0.02); const s = 0.72 + r() * 0.25; inHood(x, z) ? T('tree', 900, 0, b => tree(b, r, x, z, s, -1, KERB)) : tree(green, r, x, z, s, -1, KERB); }
  const lamp = (_, x, z, a) => inHood(x, z) ? T('lamp', 180, a, b => lampPost(b, x, z, a)) : lampPost(near, x, z, a);
  for (let t = -17; t <= 17; t += 11.3) { lamp(near, -33.5, t + 2, PI / 2); lamp(near, t + 2, -33.5, 0); }
  for (const t of [40, 54, 68]) { lamp(near, 33.5, t, -PI / 2); lamp(near, t, 33.5, PI); lamp(near, -33.5, t, PI / 2); lamp(near, t, -33.5, 0); lamp(near, -t, -33.5, 0); }
  for (const t of [-14, 2, 18]) { lamp(near, 33.5, t, -PI / 2); lamp(near, t, 33.5, PI); }
  // parked cars along the kerbs, leaving gaps
  const park1 = (x, z, a) => { if (r() < 0.27) return; const px = x + (r() - 0.5) * 0.2, yaw = a + (r() - 0.5) * 0.04, col = CAR_COLORS[Math.floor(r() * 10)], van = r() < 0.22 ? 1 : 0;
    const put = b => { b.push(px, 0, z, yaw); car(b, col, van); b.pop(); }; inHood(x, z) ? T(van ? 'van' : 'car', van ? 2100 : 1350, yaw, put) : put(near); };
  for (let t = -18; t <= 19; t += 5.7) { park1(-31.8, t, 0); park1(t, -31.8, PI / 2); }
  for (let t = 39; t < 82; t += 5.8) { park1(-31.8, t, 0); park1(-31.8, -t, 0); park1(t, -31.8, PI / 2); park1(-t, -31.8, -PI / 2); park1(31.8, -t, PI); park1(-t, 31.8, PI / 2); park1(31.8, t, PI); park1(t, 31.8, -PI / 2); }
  furniture(hood, T);

  const mat = makeCityMaterial(), mk = (b, name) => { const m = new THREE.Mesh(b.geometry(), mat); m.name = name; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; city.add(m); return m; };
  const meshes = [mk(hood, 'hood'), mk(near, 'near'), mk(green, 'green'), mk(far, 'far'), mk(ground, 'ground')];
  // traffic + birds: positions evaluated in the vertex shader
  const mv = new Builder(); let k = 0;
  for (const c of [-152, -90, 90, 152]) for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const alongX = i % 2; mv.bld = [Math.round((c + s * 2.4) * 10), alongX ? (s > 0 ? 0 : 1) : (s > 0 ? 3 : 2), Math.round(((i / 9 + r() * 0.07) % 1) * 1000), 75 + (Math.abs(c) > 100 ? 15 : 0) + (s > 0 ? 6 : 0)]; car(mv, CAR_COLORS[k++ % 10], r() < 0.25 ? 1 : 0);
  }
  for (let i = 0; i < 11; i++) { mv.bld = [Math.round((r() - 0.5) * 60), 4, Math.round(i * 9 + r() * 30), 0]; mv.col(0x3a3a40, C.MATTE); mv.tri([0, 0, 0.5], [0.95, 0, -0.1], [0, 0, -0.35]); mv.tri([0, 0, 0.5], [0, 0, -0.35], [-0.95, 0, -0.1]); mv.tri([0, 0.02, 0.6], [0.1, 0, -0.6], [-0.1, 0, -0.6]); }
  const mm = new THREE.Mesh(mv.geometry(), makeCityMaterial({ move: true })); mm.frustumCulled = false; mm.matrixAutoUpdate = false; mm.receiveShadow = false; mm.name = 'traffic'; mm.material.side = THREE.DoubleSide; city.add(mm);
  scene.add(city);
  return { group: city, hood, meshes, casters: [near, green, far], tris: hood.tris + near.tris + far.tris + ground.tris + green.tris + mv.tris, detail: { hood: hood.tris, near: near.tris, far: far.tris, ground: ground.tris, green: green.tris, traffic: mv.tris } };
}

/** outer ring building: massing with setbacks and a little roof gear, windows come from the shader */
function slabBlock(b, r, w, d, H) {
  const c = [0xd9c8a8, 0xb7785a, 0xcfc4b2, 0x9d6a52, 0xc9b598, 0xa9a69c, 0xe0cda6][Math.floor(r() * 7)], two = H > 24 && r() < 0.6, h1 = two ? H * 0.62 : H;
  b.col(c, C.FACADE).box(0, 0, 0, w, h1, d, 'xXzZ'); b.col(0x8c867c, C.ROOF).ground(-w / 2, -d / 2, w / 2, d / 2, h1);
  b.col(0xd8ccb4, C.STONE); b.box(0, h1 - 0.3, 0, w + 0.5, 0.8, 0.0, 'Z'); for (const [x, z, ww, dd] of [[0, d / 2, w + 0.5, 0.35], [0, -d / 2, w + 0.5, 0.35], [w / 2, 0, 0.35, d], [-w / 2, 0, 0.35, d]]) b.box(x, h1 - 0.4, z, ww, 1.0, dd);
  if (two) { b.col(c, C.FACADE).box(0, h1, 0, w * 0.62, H - h1, d * 0.62, 'xXzZ'); b.col(0x8c867c, C.ROOF).ground(-w * 0.31, -d * 0.31, w * 0.31, d * 0.31, H); }
  const top = H; b.col(0xb0a89a, C.STONE).box(w * 0.1, top, 0, 2.8, 2.2, 3); for (let i = 0; i < 3; i++) b.col(0xc3c6c2, C.METAL).box((r() - 0.5) * w * 0.5, top, (r() - 0.5) * d * 0.5, 1.6, 1.1, 1.4);
  if (!two && r() < 0.35) { b.push(-w * 0.25, top, d * 0.15); b.col(0x3a3532, C.METAL).box(0, 0, 0, 1.6, 2.2, 1.6, 'xXzZ'); b.col(0x8a5f3f, C.WOOD).cyl(0, 2.2, 0, 1.3, 1.25, 2.4, 9, false); b.col(0x5c5148, C.TILE).cyl(0, 4.6, 0, 1.45, 0.05, 1, 9, false); b.pop(); }
  return H + 3;
}

function church(b, r) {
  const w = 12, d = 22, h = 8.5, st = 0xd9cbb0; b.col(st, C.STONE); b.box(0, 0, -d / 2, w, h, d, 'xXzZ', 0.7);
  b.quad([w / 2 + 0.5, h - 0.4, 0.4], [w / 2 + 0.5, h - 0.4, -d - 0.4], [0, h + 6.4, -d - 0.4], [0, h + 6.4, 0.4]); b.col(0x6b5a52, C.TILE);
  b.quad([w / 2 + 0.5, h - 0.38, 0.4], [w / 2 + 0.5, h - 0.38, -d - 0.4], [0, h + 6.45, -d - 0.4], [0, h + 6.45, 0.4]); b.quad([-w / 2 - 0.5, h - 0.38, -d - 0.4], [-w / 2 - 0.5, h - 0.38, 0.4], [0, h + 6.45, 0.4], [0, h + 6.45, -d - 0.4]);
  b.col(st, C.STONE); b.tri([-w / 2, h, 0], [w / 2, h, 0], [0, h + 6.2, 0]); b.tri([w / 2, h, -d], [-w / 2, h, -d], [0, h + 6.2, -d]);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const z = -3 - i * 4; b.col(st, C.STONE).box(s * (w / 2 + 0.4), 0, z + 2, 0.8, h - 1.5, 0.8); b.col(0x4a5f63, C.WINDOW); const x = s * (w / 2 + 0.03); s > 0 ? b.quad([x, 2.2, z + 0.7], [x, 2.2, z - 0.7], [x, 6.6, z - 0.7], [x, 6.6, z + 0.7], [i + .01, .01, i + .99, .99]) : b.quad([x, 2.2, z - 0.7], [x, 2.2, z + 0.7], [x, 6.6, z + 0.7], [x, 6.6, z - 0.7], [i + .01, .01, i + .99, .99]); }
  const tx = 0, tz = 2.2; b.col(st, C.STONE).box(tx, 0, tz, 5, 17, 5, 'xXzZ', 0.7); b.col(0xeadfc6, C.STONE); for (const y of [6, 11.5, 16.6]) b.box(tx, y, tz, 5.4, 0.4, 5.4, 'xXzZYy');
  b.col(0x2d2a28, C.MATTE); for (const [x, z, f] of [[0, 2.53, 'Z'], [2.53, 0, 'X'], [-2.53, 0, 'x'], [0, -2.53, 'z']]) b.box(tx + x, 12.6, tz + z, f.toLowerCase() === 'z' ? 1.5 : 0.04, 3.2, f.toLowerCase() === 'z' ? 0.04 : 1.5, f);
  b.col(0x4d8076, C.TILE).cyl(tx, 17, tz, 3.55, 0.05, 10, 4, false); b.rod([tx, 27, tz], [tx, 29.2, tz], 0.07, 5); b.box(tx, 28.2, tz, 0.9, 0.12, 0.12, 'xXzZYy'); b.col(0x5a3a28, C.WOOD).box(tx, 0, tz + 2.52, 1.8, 3.2, 0.1); return 29;
}

/** construction site dressing in the 16.5..21 m ring around the building */
function plot(b, T, r) {
  // hoarding on the two far sides, printed panels with a stripe; low barriers with mesh towards the camera
  for (const [a, off] of [[0, 0], [PI / 2, 0]]) { b.push(0, 0, 0, a); for (let g = 0; g < 17; g += 2) T('fence', 160, a, () => { for (let i = g; i < Math.min(17, g + 2); i++) { const x = -20.4 + (i + 0.5) * 2.4; const alt = i % 4;
    b.col(alt === 1 ? 0xd2542c : 0xe9e2d2, C.CORR).box(x, 0.12, -21.2, 2.34, 2.25, 0.07); b.col(0x2e3a3e, C.MATTE).box(x, 0.12, -21.155, 2.34, 0.42, 0.03, 'ZY'); b.col(0x6d5a45, C.WOOD).box(x - 1.2, 0, -21.3, 0.1, 2.5, 0.12);
    if (alt === 3) { b.col(0x2f6b62, C.MATTE).box(x, 0.95, -21.15, 1.5, 0.95, 0.03, 'ZxXY'); b.col(0xf3ecd9, C.MATTE).box(x, 1.5, -21.13, 1.1, 0.14, 0.02, 'Z'); b.box(x - 0.2, 1.25, -21.13, 0.7, 0.1, 0.02, 'Z'); } }
      b.col(0xffd79a, C.LAMP); for (let i = 0; i < 6; i++) { const lx = -19 + i * 7.6, k = Math.min(8, Math.floor((lx + 20.4) / 4.8)); if (k * 2 === g) b.box(lx, 2.45, -21.15, 0.16, 0.2, 0.16); } }); b.pop(); }
  for (const [a, groups] of [[0, [[0, 1], [2, 3], [4], [7, 8], [9, 10], [11, 12], [13]]], [-PI / 2, [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]]]]) { b.push(0, 0, 0, a + PI); for (const L of groups) T('fence', 1400 * L.length, a + PI, () => { for (const i of L) { const x = -19.6 + (i + 0.5) * 2.8; b.col(i % 2 ? 0xd2542c : 0xe9e2d2, C.MATTE); b.pushM(rotZ(0, x, 0, -21.4)); jersey(b, 2.6); b.pop(); } }); b.pop(); }
  // gate on the +z side
  b.col(0x2e3a3e, C.METAL); for (const x of [2.8, -2.8]) T('lamp', 120, 0, () => b.box(x, 0, 21.4, 0.22, 3.2, 0.22));
  // stacked site cabins with a stair, back-left corner
  b.push(-18.5, 0, 9.5, PI / 2); const cab = (y, c) => { b.col(c, C.CORR).box(0, y, 0, 6.1, 2.55, 2.4, 'xXzZYy'); b.col(0x3a4347, C.METAL); for (const x of [-3.02, 3.02]) for (const z of [-1.18, 1.18]) b.box(x, y, z, 0.12, 2.6, 0.12); b.box(0, y + 2.5, 0, 6.2, 0.1, 2.5); b.col(0xe9e2d2, C.WINDOW).quad([-2.4, y + 1.0, 1.22], [-0.8, y + 1.0, 1.22], [-0.8, y + 2.0, 1.22], [-2.4, y + 2.0, 1.22], [y * 2 + .01, .01, y * 2 + .99, .99]); b.quad([0.2, y + 1.0, 1.22], [1.4, y + 1.0, 1.22], [1.4, y + 2.0, 1.22], [0.2, y + 2.0, 1.22], [y * 2 + 5.01, .01, y * 2 + 5.99, .99]); b.col(0x2e3a3e, C.MATTE).box(2.3, y + 0.05, 1.22, 0.85, 2.05, 0.05, 'ZxXY'); };
  T('hut', 2200, PI / 2, () => cab(0.12, 0x2f6b62)); T('hut', 2200, PI / 2, () => cab(2.75, 0xd8d0be)); T('box', 260, PI / 2, () => { b.col(0x8d9494, C.METAL); for (let i = 0; i < 9; i++) b.box(-0.9 + i * 0.33, 0.25 + i * 0.29, 1.75, 0.34, 0.05, 0.8, 'xXzZYy'); b.box(2.5, 2.72, 1.75, 1.6, 0.07, 0.9, 'xXzZYy'); for (let i = 0; i < 4; i++) b.box(1.8 + i * 0.5, 2.78, 2.15, 0.05, 1, 0.05); b.box(2.5, 3.75, 2.15, 1.6, 0.05, 0.05); b.beam([-1, 1.1, 2.15], [1.7, 3.7, 2.15], 0.05); }); b.pop();
  // skip, portable toilet, sand heap, pallets, pipes
  T('box', 3500, 0.08, () => { b.push(-18.6, 0, -2, 0.08); b.col(0xd9a531, C.METAL); const S = [[-2, 1.35], [-1.5, 0.1], [1.5, 0.1], [2, 1.35]]; for (let i = 0; i < 3; i++) { const p = S[i], q = S[i + 1]; b.quad([-0.95, p[1], p[0]], [0.95, p[1], p[0]], [0.95, q[1], q[0]], [-0.95, q[1], q[0]]); b.quad([0.95, p[1], p[0]], [-0.95, p[1], p[0]], [-0.95, q[1], q[0]], [0.95, q[1], q[0]]); }
  for (const s of [-1, 1]) { const f = [[s * 0.95, 0.1, -1.5], [s * 0.95, 0.1, 1.5], [s * 0.95, 1.35, 2], [s * 0.95, 1.35, -2]]; b.quad(...f); b.quad(...[...f].reverse()); } b.col(0x8a8378, C.STONE); for (let i = 0; i < 9; i++) b.blob((r() - 0.5) * 1.1, 0.95 + r() * 0.25, (r() - 0.5) * 2.4, 0.4, 0.3, 0.42, r, 0.35, 0); b.pop(); });
  T('box', 180, PI / 2, () => { b.push(-18.8, 0, -7.5, PI / 2); b.col(0x35716b, C.CORR).box(0, 0, 0, 1.15, 2.15, 1.15); b.col(0xe9e2d2, C.MATTE).rbox(0, 2.15, 0, 1.25, 0.22, 1.25, 0.1); b.box(0, 0.15, 0.59, 0.8, 1.8, 0.03, 'ZxXY'); b.pop(); });
  b.col(0xc9a468, C.DIRT === 14 ? C.MATTE : 0); b.blob(-17.9, 0.1, -13.2, 2.0, 1.25, 1.9, r, 0.1, 2); b.col(0x9b9184, C.STONE); b.blob(-15.0, 0.1, -18.4, 1.9, 1.0, 1.6, r, 0.16, 2);
  for (const [x, z, a] of [[-6, -18.9, 0.1], [-3.6, -18.7, -0.05], [12.5, -18.8, 0.04]]) T('box', 900, a, () => { b.push(x, 0, z, a); b.col(0x9c7a4f, C.WOOD); for (const k of [-0.5, 0, 0.5]) b.box(k, 0, 0, 0.12, 0.12, 1.1); b.box(0, 0.12, 0, 1.25, 0.05, 1.1); b.col(0xa4553d, C.BRICK).box(0, 0.17, 0, 1.1, 0.7 + r() * 0.35, 0.95); b.pop(); });
  b.col(0x8a8d8c, C.METAL); for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) b.rod([2 + 0.0, 0.32 + i * 0.52, -18.2 - j * 0.6 - i * 0.3], [7.5, 0.32 + i * 0.52, -18.2 - j * 0.6 - i * 0.3], 0.3, 10, 0.3, true);
  // rebar bundles on sleepers
  b.col(0x7a4a30, C.METAL); for (let i = 0; i < 8; i++) b.rod([18.3 + i * 0.16, 0.25 + (i % 3) * 0.06, 2 + (i % 2) * 0.3], [18.3 + i * 0.16, 0.25 + (i % 3) * 0.06, 9], 0.04, 4);
  b.col(0x7d6248, C.WOOD); for (const z of [3, 5.5, 8]) b.box(18.9, 0, z, 1.9, 0.18, 0.22);
  T('digger', 9000, -2.4, () => digger(b, 17.9, -15.2, -2.4)); for (const [x, z] of [[18.9, 15.5], [17.9, -5.0]]) T('lamp', 650, Math.atan2(-x, -z), () => lightTower(b, x, z));
  b.col(0xffffff); for (const [x, z] of [[17.3, 12.4], [18.3, 11.2], [4.2, 20.0], [-4.2, 20.0], [5.6, 19.4], [-5.8, 19.6], [-16.9, 4.4], [17.2, -8.6], [16.9, -10.8], [27.2, 20.5], [26, 22.2], [22.0, 26.5], [-24.6, 22.4], [24.6, -20]]) cone(b, x, z);
  // street closures at the two front corners
  for (const [x, z, a] of [[28, 24.5, 0], [24.5, 28, PI / 2]]) { b.push(x, 0, z, a); for (const k of [-3, 0.0, 3]) T('fence', 45, a, () => { b.col(0xe9e2d2, C.MATTE).box(k, 0.62, 0, 2.5, 0.34, 0.06, 'xXzZYy'); b.col(0xd2542c, C.MATTE); for (let i = 0; i < 4; i++) b.box(k - 0.95 + i * 0.63, 0.615, 0, 0.3, 0.35, 0.07, 'zZY'); b.col(0x3a4347, C.METAL); for (const s of [-1, 1]) { b.beam([k + s, 0, -0.35], [k + s, 0.95, 0], 0.05); b.beam([k + s, 0, 0.35], [k + s, 0.95, 0], 0.05); } b.col(0xffb347, C.LAMP).cyl(k + 1, 0.95, 0, 0.08, 0.07, 0.14, 6); }); b.pop(); }
  // flags by the gate
  for (const x of [-3.6, 3.6]) T('lamp', 70, 0, () => { b.col(0xd4d6d2, C.METAL).cyl(x, 0, 21.9, 0.05, 0.03, 6.4, 6); b.col(x > 0 ? 0xf0431e : 0xf3ecd9, C.CLOTH); b.ao = 0.2; const n = 7; for (let i = 0; i < n; i++) { const u0 = i / n * 1.9, u1 = (i + 1) / n * 1.9, P = [[x + u0, 5.05, 21.9], [x + u1, 5.05, 21.9], [x + u1, 6.25, 21.9], [x + u0, 6.25, 21.9]]; b.quad(...P, [0.05, u0, 0.06, u1]); fixFlag(b, u0, u1); b.quad(P[1], P[0], P[3], P[2], [0.05, u1, 0.06, u0]); fixFlag(b, u1, u0); } b.ao = 1; });
}
/** flag quads need v = distance from the pole at both ends */
function fixFlag(b, ua, ub) { const n = b.uv.length; const v = [ua, ub, ub, ua]; for (let i = 0; i < 4; i++) { b.uv[n - 8 + i * 2] = 0.4; b.uv[n - 8 + i * 2 + 1] = v[i]; } }
function jersey(b, L) { const P = [[0.32, 0], [0.32, 0.1], [0.14, 0.38], [0.09, 0.85], [-0.09, 0.85], [-0.14, 0.38], [-0.32, 0.1], [-0.32, 0]]; for (let i = 0; i < 7; i++) { const p = P[i], q = P[i + 1]; b.quad([-L / 2, p[1], p[0]], [L / 2, p[1], p[0]], [L / 2, q[1], q[0]], [-L / 2, q[1], q[0]]); } for (const s of [-1, 1]) for (const [w, y0, y1, w2] of [[0.3, 0, 0.38, 0.14], [0.14, 0.38, 0.85, 0.09]]) { const f = [[s * L / 2, y0, w], [s * L / 2, y0, -w], [s * L / 2, y1, -w2], [s * L / 2, y1, w2]]; s > 0 ? b.quad(...f) : b.quad(f[1], f[0], f[3], f[2]); } }
function cone(b, x, z) { b.col(0x26282a, C.MATTE).box(x, 0, z, 0.42, 0.05, 0.42); b.col(0xe0521f, C.MATTE).cyl(x, 0.05, z, 0.16, 0.115, 0.25, 8, false); b.col(0xf2ede0, C.MATTE).cyl(x, 0.3, z, 0.115, 0.075, 0.2, 8, false); b.col(0xe0521f, C.MATTE).cyl(x, 0.5, z, 0.075, 0.03, 0.22, 8); }
function lightTower(b, x, z) { b.push(x, 0, z, Math.atan2(-x, -z)); b.col(0xd9a531, C.METAL).rbox(0, 0.35, 0, 1.1, 0.8, 1.6, 0.08, true); b.col(0x1c1e20, C.MATTE); for (const s of [-1, 1]) b.rod([s * 0.62, 0.3, 0], [s * 0.48, 0.3, 0], 0.3, 8, 0.3, true); b.col(0xb9bcb6, C.METAL).cyl(0, 1.1, 0.2, 0.07, 0.05, 5.4, 6); b.box(0, 6.4, 0.2, 1.7, 0.08, 0.08); b.col(0x3a4043, C.METAL); for (const k of [-0.65, -0.22, 0.22, 0.65]) { b.box(k, 6.45, 0.25, 0.36, 0.3, 0.16); b.col(0xfff0cf, C.LAMP).box(k, 6.48, 0.34, 0.3, 0.24, 0.02, 'Z'); b.col(0x3a4043, C.METAL); } b.pop(); }
function digger(b, x, z, a) {
  b.push(x, 0, z, a, 1.0); const Y = 0xe0a52a, K = 0x24272a;
  for (const s of [-1, 1]) { b.col(K, C.METAL); b.pushM(rotZ(0, s * 1.05, 0, 0)); const P = [[-1.75, 0.35], [-1.5, 0.75], [1.5, 0.75], [1.75, 0.35], [1.45, 0.02], [-1.45, 0.02]]; for (let i = 0; i < 6; i++) { const p = P[i], q = P[(i + 1) % 6]; b.quad([0.27, p[1], p[0]], [-0.27, p[1], p[0]], [-0.27, q[1], q[0]], [0.27, q[1], q[0]]); } for (const k of [-1, 1]) for (let i = 1; i < 5; i++) k > 0 ? b.tri([0.27, P[0][1], P[0][0]], [0.27, P[i][1], P[i][0]], [0.27, P[i + 1][1], P[i + 1][0]]) : b.tri([-0.27, P[0][1], P[0][0]], [-0.27, P[i + 1][1], P[i + 1][0]], [-0.27, P[i][1], P[i][0]]); b.pop(); }
  b.push(0, 0.85, 0, 0.5); b.col(K, C.METAL).cyl(0, -0.15, 0, 0.7, 0.7, 0.2, 12); b.col(Y, C.METAL).rbox(0, 0.05, -0.5, 2.4, 1.0, 2.6, 0.18); b.col(K, C.METAL).rbox(0, 0.1, -1.75, 2.3, 0.75, 0.5, 0.12); b.col(Y, C.METAL).rbox(-0.68, 0.1, 0.55, 0.95, 0.75, 1.5, 0.08); b.col(0x2a3a40, C.METAL).rbox(-0.68, 0.85, 0.5, 0.92, 0.95, 1.35, 0.1); b.col(Y, C.METAL).rbox(-0.68, 1.78, 0.45, 1.0, 0.12, 1.45, 0.05);
  const boom = [[0.25, 0.6, 0.7], [0.25, 3.3, 2.5], [0.25, 3.0, 4.0]], stick = [0.25, 0.9, 5.0]; b.beam(boom[0], boom[1], 0.34, 0.5); b.beam(boom[1], boom[2], 0.32, 0.45); b.beam([0.25, 3.35, 3.7], stick, 0.26, 0.34); b.col(0xb9bcb6, C.METAL); b.rod([0.25, 0.7, 1.2], [0.25, 2.5, 2.35], 0.07, 6); b.rod([0.25, 3.7, 2.6], [0.25, 3.5, 3.9], 0.06, 6); b.col(K, C.METAL);
  const B = [[4.6, 0.95], [5.25, 1.0], [5.35, 0.35], [4.9, -0.2], [4.3, 0.0]]; for (const s of [-0.45, 0.45]) for (let i = 1; i < 4; i++) { b.tri([0.25 + s, B[0][1], B[0][0]], [0.25 + s, B[i][1], B[i][0]], [0.25 + s, B[i + 1][1], B[i + 1][0]]); b.tri([0.25 + s, B[0][1], B[0][0]], [0.25 + s, B[i + 1][1], B[i + 1][0]], [0.25 + s, B[i][1], B[i][0]]); } for (let i = 0; i < 4; i++) { const p = B[i], q = B[i + 1]; b.quad([0.7, p[1], p[0]], [-0.2, p[1], p[0]], [-0.2, q[1], q[0]], [0.7, q[1], q[0]]); b.quad([-0.2, p[1], p[0]], [0.7, p[1], p[0]], [0.7, q[1], q[0]], [-0.2, q[1], q[0]]); } b.pop(); b.pop();
}

function courtAndMarket(g, b, green, r, place, hood, T) {
  const y = KERB + 0.014; g.col(0x4d7f78, C.COURT).ground(-19.5, 38, -1, 49, y); g.col(0xc06a42, C.COURT); g.ground(-19.5, 41, -14, 46, y + 0.008); g.ground(-6.5, 41, -1, 46, y + 0.008);
  g.col(0xf0e8d6, C.PAINT); const L = (a, c, d, f) => g.ground(a, c, d, f, y + 0.018); L(-19.3, 38.2, -1.2, 38.32); L(-19.3, 48.7, -1.2, 48.82); L(-19.3, 38.2, -19.18, 48.8); L(-1.32, 38.2, -1.2, 48.8); L(-10.32, 38.2, -10.2, 48.8); L(-14.05, 41, -13.95, 46); L(-6.55, 41, -6.45, 46);
  for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2, c = (i + 1) / 20 * PI * 2, R0 = 1.7, R1 = 1.82, p = (q, R) => [-10.26 + Math.cos(q) * R, y + 0.018, 43.5 + Math.sin(q) * R]; g.quad(p(a, R1), p(a, R0), p(c, R0), p(c, R1)); }
  for (const s of [-1, 1]) { const x = -10.25 + s * 9.6; b.col(0x3a4347, C.METAL).beam([x, 0.1, 43.5], [x, 3.4, 43.5], 0.16); b.beam([x, 3.3, 43.5], [x - s * 1.0, 3.5, 43.5], 0.12); b.col(0xf0e8d6, C.MATTE).box(x - s * 1.05, 3.0, 43.5, 0.06, 1.15, 1.8, 'xXzZYy'); b.col(0xe0521f, C.METAL).cyl(x - s * 1.4, 3.05, 43.5, 0.24, 0.24, 0.05, 10, false); }
  b.col(0x55605e, C.METAL); for (let i = 0; i <= 6; i++) for (const z of [37.6, 49.4]) b.cyl(-20 + i * 3.3, KERB, z, 0.045, 0.045, 3, 5); for (const z of [37.6, 49.4]) for (const h of [1.1, 3.0]) b.box(-10.1, h, z, 19.8, 0.05, 0.05, 'xXzZY');
  for (let i = 0; i < 3; i++) T('bench', 60, 0, b => { b.push(-18 + i * 7.5, KERB, 51.5); b.col(0x8a6a48, C.WOOD).box(0, 0.42, 0, 2, 0.07, 0.5, 'xXzZY'); b.box(0, 0.75, -0.24, 2, 0.3, 0.05, 'xXzZY'); b.col(0x2e3638, C.METAL); for (const k of [-0.8, 0.8]) b.box(k, 0, 0, 0.07, 0.42, 0.45); b.pop(); });
  // open-air market: rows of striped stalls
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) T('stall', 260, 0, b => place(b, 4.8 + i * 4.3, 39.5 + j * 7, 0, 3.2, () => { const c = [0xb8452f, 0x2f6b62, 0xd8a23c, 0x35577a][(i + j * 2) % 4]; b.col(0x8a6a48, C.WOOD).box(0, 0, 0, 3, 0.85, 1.4); for (let k = 0; k < 6; k++) b.col([0xc2513b, 0xd9a03a, 0x6d8b45, 0xb7603a, 0x8a3f4a, 0xd8c070][(k + i) % 6], C.MATTE).box(-1.2 + k * 0.48, 0.85, 0.1, 0.42, 0.16, 1.0); b.col(0xd4d0c4, C.METAL); for (const x of [-1.5, 1.5]) for (const z of [-0.9, 0.9]) b.box(x, 0, z, 0.06, 2.3, 0.06);
    b.col(c, C.CLOTH); b.quad([-1.8, 2.15, 1.3], [1.8, 2.15, 1.3], [1.8, 2.9, 0], [-1.8, 2.9, 0], [0, 0, 3.6, 1.4]); b.quad([1.8, 2.15, -1.3], [-1.8, 2.15, -1.3], [-1.8, 2.9, 0], [1.8, 2.9, 0], [0, 0, 3.6, 1.4]); b.quad([-1.8, 1.9, 1.3], [1.8, 1.9, 1.3], [1.8, 2.15, 1.3], [-1.8, 2.15, 1.3], [0, 0, 3.6, 0.2]); b.tri([1.8, 2.15, 1.3], [1.8, 2.15, -1.3], [1.8, 2.9, 0]); b.tri([-1.8, 2.15, -1.3], [-1.8, 2.15, 1.3], [-1.8, 2.9, 0]); }));
  for (const x of [-15, -2, 12]) place(b, x, 72 - 2, PI, 0, () => building(b, r, { w: 12.5, d: 11, floors: 3, style: x === -2 ? 'plaster' : 'brick', shop: true, garden: true }));
  for (const [x, z] of [[-21, 53], [-9, 54], [2.5, 54], [13, 53.5], [21, 52], [21.3, 40], [1.4, 36.9]]) T('tree', 1000, 0, b => tree(b, r, x, z, 0.85, -1, KERB));
}

function park(g, b, green, r) {
  const y = KERB + 0.012, cx = 59, cz = 59; g.col(0xd2bf99, C.PAVER); // paths
  const path = (ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l * w / 2, nz = dx / l * w / 2; g.quad([ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz]); if (g.n[g.n.length - 3] < 0) for (let i = g.n.length - 15; i < g.n.length; i += 4) g.n[i] = 127; };
  path(35.8, 35.8, 52, 52, 2.4); path(82, 36, 65, 53, 2.2); path(36, 82, 53, 65, 2.2); g.cyl(cx, y - 0.02, cz, 7.4, 7.4, 0.03, 28);
  b.push(cx, KERB, cz); bandstand(b); b.pop();
  // pond with stone rim
  const ring = (R, k, h) => Array.from({ length: 22 }, (_, i) => { const a = i / 22 * PI * 2, q = 1 + 0.16 * Math.sin(a * 2 + 1) + 0.09 * Math.sin(a * 3); return [47 + Math.cos(a) * R * 1.25 * q * k, h, 69 - Math.sin(a) * R * q * k]; });
  const A = ring(7, 1.06, y), B = ring(7, 1, y + 0.16); g.col(0xc9bfa9, C.STONE); for (let i = 0; i < 22; i++) { const j = (i + 1) % 22; g.quad(A[i], A[j], B[j], B[i]); } g.col(0x24473f, C.WATER); for (let i = 1; i < 21; i++) { const w = p => [p[0], y + 0.1, p[2]]; g.tri(w(B[0]), w(B[i]), w(B[i + 1])); }
  const free = (x, z) => { const d = Math.hypot(x - cx, z - cz); if (d < 9.5) return false; if (Math.hypot((x - 47) / 1.3, z - 69) < 9.4) return false; for (const [ax, az, bx, bz] of [[35.8, 35.8, 52, 52], [82, 36, 65, 53], [36, 82, 53, 65]]) { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < 2.6) return false; } return true; };
  const pts = []; for (let k = 0; k < 420 && pts.length < 34; k++) { const x = 37 + r() * 44, z = 37 + r() * 44; if (free(x, z) && pts.every(p => Math.hypot(p[0] - x, p[1] - z) > 5.2)) pts.push([x, z]); }
  pts.forEach(([x, z], i) => i % 9 === 4 ? cypress(green, r, x, z, 1 + r() * 0.3) : tree(green, r, x, z, 0.85 + r() * 0.4, -1, KERB));
  for (let i = 0; i < 26; i++) { const x = 37 + r() * 44, z = 37 + r() * 44; if (free(x, z)) { green.col([0x5f7a34, 0x7d9240, 0xb0503c, 0xd0a23a][i % 4], C.LEAF); green.blob(x, KERB + 0.25, z, 0.7, 0.5, 0.7, r, 0.2, 1); } }
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2 + 0.4; b.push(cx + Math.sin(a) * 6.2, KERB, cz + Math.cos(a) * 6.2, a + PI); b.col(0x8a6a48, C.WOOD).box(0, 0.42, 0, 1.7, 0.07, 0.5, 'xXzZY'); b.box(0, 0.72, -0.24, 1.7, 0.32, 0.05, 'xXzZY'); b.col(0x2e3638, C.METAL); for (const k of [-0.7, 0.7]) b.box(k, 0, 0, 0.07, 0.42, 0.45); b.pop(); }
  // the second, distant park just gets trees
  for (let i = 0; i < 16; i++) tree(green, r, -143 + r() * 44, 38 + r() * 42, 1.1, -1, KERB);
}

function furniture(b, T) {
  // traffic lights at the four corners of the plot
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T('lamp', 220, 0, () => { b.push(sx * 34, KERB, sz * 34, sx * sz > 0 ? PI : 0); b.col(0x2e3638, C.METAL).cyl(0, 0, 0, 0.1, 0.07, 4.6, 6); b.beam([0, 4.5, 0], [0, 4.6, sz * sx * -3.4], 0.07); for (const [p, q] of [[0.16, 0], [0.0, sz * sx * -3.2]]) { b.col(0x1f2426, C.METAL).box(p, q ? 3.7 : 2.6, q, 0.3, 0.85, 0.28, 'xXzZYy'); ['b8452f', 'c98a2b', '4c9a58'].forEach((c, i) => { b.col(parseInt(c, 16), i === 2 ? C.LAMP : C.MATTE, i === 2 ? 0.7 : 0.6); b.box(p + 0.155, (q ? 3.7 : 2.6) + 0.6 - i * 0.26, q, 0.03, 0.18, 0.18, 'X'); }); } b.pop(); });
  // hydrants, bins, benches, bus stop
  for (const [x, z] of [[-33.6, -9], [9, -33.6], [33.6, 6], [-6, 33.6]]) T('box', 110, 0, () => { b.col(0xb8452f, C.METAL).cyl(x, KERB, z, 0.13, 0.12, 0.6, 8); b.cyl(x, KERB + 0.6, z, 0.14, 0.03, 0.16, 8); b.box(x, KERB + 0.35, z, 0.42, 0.13, 0.13); });
  for (const [x, z] of [[-34, 13.5], [-12, -34], [34, -4], [13, 34], [16, -34]]) T('box', 70, 0, () => { b.col(0x35504c, C.METAL).cyl(x, KERB, z, 0.27, 0.3, 0.85, 10); b.col(0x1f2426, C.METAL).cyl(x, KERB + 0.85, z, 0.32, 0.2, 0.12, 10); });
  T('sign', 420, PI / 2, () => { b.push(-34.2, KERB, 3.5, PI / 2); b.col(0x2e3638, C.METAL); for (const x of [-1.8, 1.8]) b.box(x, 0, -0.5, 0.08, 2.5, 0.08); b.box(0, 2.45, -0.05, 4.1, 0.1, 1.5, 'xXzZYy'); b.col(0x9fb8b6, C.WINDOW).quad([-1.75, 0.4, -0.52], [1.75, 0.4, -0.52], [1.75, 2.3, -0.52], [-1.75, 2.3, -0.52], [0.01, 0.01, 2.99, 0.99]); b.col(0x8a6a48, C.WOOD).box(0, 0.45, -0.25, 2.6, 0.07, 0.4, 'xXzZYy'); b.col(0xd2542c, C.METAL).box(2.4, 0, 0, 0.07, 2.8, 0.07); b.box(2.4, 2.3, 0, 0.5, 0.5, 0.05, 'xXzZYy'); b.pop(); });
}
