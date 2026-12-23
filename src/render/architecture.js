// Neighbour architecture kit: every function appends to a Builder. Buildings are described in a local frame whose
// front faces +z, x to the right, origin at the middle of the front edge on the pavement.
import { C } from './builder.js';

const pickOne = (r, a) => a[Math.floor(r() * a.length)];
export const BRICKS = [0xa4553d, 0x8c4433, 0xb36a48, 0x9c5f46, 0x7d463a, 0xb98a63];
export const PLASTERS = [0xe3c79c, 0xd9a988, 0xc9cfc0, 0xe8dcc4, 0xb9c6c6, 0xd8b7a0, 0xdcc07f];
const TRIM = [0xe4d9c2, 0xd8ccb4, 0xcfc6b8];
const AWN = [0xb8452f, 0x2f6b62, 0xc98a2b, 0x35577a, 0x7a3b4a, 0x4c7040];

/** one facade in the plane z=0 facing +z, from x0..x1. Punched windows with real reveals, sills and lintels. */
export function facade(b, r, x0, x1, y0, floors, fh, o) {
  const W = x1 - x0, bays = Math.max(1, Math.round(W / (o.bay || 2.7))), bw = W / bays, ww = Math.min(bw * 0.72, o.ww || 1.25), wh = o.wh || 1.75, sill = o.sill ?? 0.85, dp = o.depth || 0.22;
  const wall = () => b.col(o.wall, o.code), trim = () => b.col(o.trim, C.STONE);
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * fh, a = y + sill, t = a + wh;
    wall();
    b.quad([x0, y, 0], [x1, y, 0], [x1, a, 0], [x0, a, 0], [x0, y, x1, a]);
    b.quad([x0, t, 0], [x1, t, 0], [x1, y + fh, 0], [x0, y + fh, 0], [x0, t, x1, y + fh]);
    for (let i = 0; i <= bays; i++) {
      const p = i ? x0 + (i - 0.5) * bw + ww / 2 : x0, q = i < bays ? x0 + (i + 0.5) * bw - ww / 2 : x1;
      b.quad([p, a, 0], [q, a, 0], [q, t, 0], [p, t, 0], [p, a, q, t]);
    }
    for (let i = 0; i < bays; i++) {
      const p = x0 + (i + 0.5) * bw - ww / 2, q = p + ww;
      b.col(o.frame || 0xe9e2d2, C.WINDOW);
      b.quad([p, a, -dp], [q, a, -dp], [q, t, -dp], [p, t, -dp], [i + 0.002, f + 0.002, i + 0.998, f + 0.998]);
      wall(); b.ao = 0.55;
      b.quad([p, a, 0], [p, a, -dp], [p, t, -dp], [p, t, 0]); b.quad([q, a, -dp], [q, a, 0], [q, t, 0], [q, t, -dp]); b.quad([p, t, -dp], [q, t, -dp], [q, t, 0], [p, t, 0]);
      b.ao = 1; trim();
      const s = 0.09, e = 0.12;
      b.quad([p, a, -dp], [p, a, 0], [q, a, 0], [q, a, -dp]);
      b.box((p + q) / 2, a - 0.13, e / 2, ww + s * 2, 0.13, e, 'ZYxX');
      if (o.lintel) { b.box((p + q) / 2, t, 0.03, ww + 0.24, 0.24, 0.06, 'ZYxX'); if (o.lintel > 1) b.box((p + q) / 2, t + 0.02, 0.06, 0.22, 0.3, 0.12, 'ZYxX'); }
      if (o.shutters) { b.col(o.shutters, C.WOOD); for (const k of [p - 0.29, q + 0.29]) b.box(k, a, 0.03, 0.5, wh, 0.06, 'ZYxX'); }
      if (o.boxes && r() < 0.3) { b.col(0x6d4a33, C.MATTE).box((p + q) / 2, a, 0.17, ww * 0.9, 0.2, 0.22, 'ZYxX'); b.col(pickOne(r, [0xc2513b, 0xd9a03a, 0x6d8b45]), C.LEAF).blob((p + q) / 2, a + 0.27, 0.18, ww * 0.42, 0.16, 0.16, r, 0.25, 0); }
      if (o.ac && r() < 0.14) b.col(0xcfd0ca, C.METAL).box((p + q) / 2, a + 0.02, 0.14, 0.62, 0.42, 0.42, 'ZYxX');
      if (o.balcony && i % o.balcony === 1 && f > 0) b.group(() => {
        b.col(o.trim, C.STONE).box((p + q) / 2, y - 0.02, 0.5, ww + 0.9, 0.14, 1.0, 'ZYyxX'); b.col(0x2b3033, C.METAL);
        railing(b, (p + q) / 2 - ww / 2 - 0.4, (p + q) / 2 + ww / 2 + 0.4, y + 0.12, 0.95, 0.9);
      });
    }
    if (o.band && f < floors) { trim(); b.box((x0 + x1) / 2, y - 0.12, 0.05, W + 0.1, 0.2, 0.1, 'ZYyxX'); }
  }
}
/** thin rail with posts parallel to x at depth z, with short returns to the wall */
function railing(b, x0, x1, y, z, h) {
  b.box((x0 + x1) / 2, y + h - 0.05, z, x1 - x0, 0.05, 0.05, 'xXzZY');
  const n = Math.max(2, Math.round((x1 - x0) / 0.24)); for (let i = 0; i <= n; i++) b.box(x0 + (x1 - x0) * i / n, y, z, 0.025, h, 0.025, 'xZX');
  for (const x of [x0, x1]) b.box(x, y + h - 0.05, z / 2, 0.05, 0.05, z, 'xXY');
}
export function cornice(b, x0, x1, y, trim, big = 1, dent = true) {
  b.col(trim, C.STONE); const m = (x0 + x1) / 2, W = x1 - x0;
  b.box(m, y - 0.75 * big, 0.06, W + 0.12, 0.16, 0.12, 'ZYyxX'); b.box(m, y - 0.22 * big, 0.24 * big, W + 0.48 * big, 0.22 * big, 0.48 * big, 'ZYyxX'); b.box(m, y - 0.4 * big, 0.13 * big, W + 0.26 * big, 0.18 * big, 0.26 * big, 'ZYyxX');
  if (dent) { const n = Math.floor(W / 0.62); b.ao = 0.85; for (let i = 0; i < n; i++) b.box(x0 + (i + 0.5) * W / n, y - 0.6 * big, 0.1, 0.2, 0.22 * big, 0.2, 'ZxX'); b.ao = 1; }
}
export function shopfront(b, r, x0, x1, h, o) {
  const W = x1 - x0, n = Math.max(1, Math.round(W / 5.2)), sw = W / n;
  for (let i = 0; i < n; i++) {
    const p = x0 + i * sw, q = p + sw, colr = pickOne(r, [0x24413f, 0x5a2a25, 0x2e3440, 0x6b4a2b, 0xd8cdb6, 0x30503a]), door = r() < 0.5 ? p + 0.9 : q - 0.9, H = h - 0.95;
    b.col(colr, C.MATTE);
    b.box(p + 0.16, 0, 0.04, 0.32, h - 0.1, 0.2, 'ZxX'); b.box(q - 0.16, 0, 0.04, 0.32, h - 0.1, 0.2, 'ZxX');
    b.box((p + q) / 2, 0, 0.0, sw, 0.5, 0.12, 'ZY'); b.box((p + q) / 2, H, 0.06, sw, 0.75, 0.24, 'ZYyxX');
    b.col(pickOne(r, [0xf0e2c0, 0xe8b04a, 0xf3ede0]), C.MATTE); let lx = p + sw * 0.28; while (lx < p + sw * 0.72) { const w = 0.16 + r() * 0.18; b.box(lx, H + 0.2, 0.2, w, 0.3 + (r() < 0.3 ? 0.08 : 0), 0.04, 'ZYxX'); lx += w + 0.12; }
    b.col(colr, C.SHOP); b.quad([p + 0.3, 0.5, -0.12], [q - 0.3, 0.5, -0.12], [q - 0.3, H, -0.12], [p + 0.3, H, -0.12], [i * 3 + 0.002, 0.002, i * 3 + Math.round(sw / 2.2) - 0.002, 0.998]);
    b.col(colr, C.SHOP); b.quad([door - 0.5, 0.03, 0.08], [door + 0.5, 0.03, 0.08], [door + 0.5, 2.35, 0.08], [door - 0.5, 2.35, 0.08], [i * 3 + 7.002, 0.002, i * 3 + 7.998, 0.998]);
    if (r() < 0.8) awning(b, p + 0.25, q - 0.25, H - 0.05, 1.35 + r() * 0.4, pickOne(r, AWN));
  }
}
export function awning(b, ...a) { b.group(() => awningParts(b, ...a)); }
function awningParts(b, x0, x1, y, d, colr) {
  const s = 0.62, z0 = 0.12; b.col(colr, C.CLOTH);
  b.quad([x0, y - s, z0 + d], [x1, y - s, z0 + d], [x1, y, z0], [x0, y, z0], [x0, 0, x1, d]); b.ao = 0.5; b.quad([x1, y - s, z0 + d], [x0, y - s, z0 + d], [x0, y, z0], [x1, y, z0], [x1, 0, x0, d]); b.ao = 1;
  b.quad([x0, y - s - 0.26, z0 + d], [x1, y - s - 0.26, z0 + d], [x1, y - s, z0 + d], [x0, y - s, z0 + d], [x0, 0, x1, 0.2]);
  b.tri([x0, y - s, z0 + d], [x0, y, z0], [x0, y - s, z0]); b.tri([x1, y - s, z0], [x1, y, z0], [x1, y - s, z0 + d]);
}
export function fireEscape(b, x, y0, floors, fh) {
  b.col(0x2a2c2d, C.METAL); const w = 3.4, d = 1.15;
  for (let f = 0; f < floors; f++) b.group(() => {
    const y = y0 + f * fh; b.ao = 0.8; b.box(x, y, d / 2 + 0.05, w, 0.06, d, 'xXZYy'); b.ao = 1;
    railing(b, x - w / 2, x + w / 2, y + 0.06, d, 0.95);
    if (f < floors - 1) { const s = f % 2 ? -1 : 1; for (const z of [0.35, 0.85]) b.beam([x - s * 1.2, y + 0.06, z], [x + s * 1.1, y + fh, z], 0.06, 0.12); for (let k = 1; k < 9; k++) { const t = k / 9; b.box(x - s * 1.2 + s * 2.3 * t, y + 0.06 + (fh - 0.06) * t, 0.6, 0.22, 0.03, 0.5, 'YxXZ'); } }
  });
  b.beam([x + 1.2, y0 - 2.4, d - 0.1], [x + 1.2, y0, d - 0.1], 0.05); b.beam([x + 0.8, y0 - 2.4, d - 0.1], [x + 0.8, y0, d - 0.1], 0.05);
}
export function waterTower(b, ...a) { b.group(() => towerParts(b, ...a)); }
function towerParts(b, x, y, z, s = 1) {
  b.push(x, y, z, 0.4, s); b.col(0x3a3532, C.METAL);
  const R = 1.25; for (const [i, k] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) b.beam([i * R, 0, k * R], [i * R * 0.86, 2.6, k * R * 0.86], 0.16);
  for (const [p, q] of [[[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]], [[-1, 1], [1, 1]]]) { b.beam([p[0] * R, 0.2, p[1] * R], [q[0] * R * 0.88, 2.3, q[1] * R * 0.88], 0.07); b.beam([q[0] * R, 0.2, q[1] * R], [p[0] * R * 0.88, 2.3, p[1] * R * 0.88], 0.07); }
  b.box(0, 2.55, 0, 2.9, 0.18, 2.9, 'xXzZYy'); b.col(0x8a5f3f, C.WOOD).cyl(0, 2.72, 0, 1.5, 1.42, 2.7, 14, false);
  b.col(0x2f2b29, C.METAL); for (const h of [3.1, 3.9, 4.8]) b.cyl(0, h, 0, 1.52, 1.52, 0.07, 14, false);
  b.col(0x5c5148, C.TILE).cyl(0, 5.42, 0, 1.68, 0.05, 1.15, 14, false); b.pop();
}
export function roofGear(b, r, x0, x1, z0, z1, y, o = {}) {
  const rx = m => x0 + m + r() * (x1 - x0 - 2 * m), rz = m => z0 + m + r() * (z1 - z0 - 2 * m);
  if (o.tank) waterTower(b, x0 + (x1 - x0) * 0.3, y, z0 + (z1 - z0) * 0.4, 0.95 + r() * 0.25);
  // stair head
  const bx = x0 + (x1 - x0) * 0.72, bz = z0 + (z1 - z0) * 0.35; b.group(() => { b.col(o.wall || 0xb0a89a, o.code || C.STONE).box(bx, y, bz, 2.6, 2.5, 3.2); b.col(0x5b5a57, C.ROOF).box(bx, y + 2.5, bz, 2.9, 0.14, 3.5, 'xXzZY'); b.col(0x4b5a58, C.METAL).box(bx, y, bz + 1.61, 0.9, 2.0, 0.05, 'ZxXY'); });
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) { const x = rx(1.6), z = rz(1.6); b.group(() => { b.col(0xc3c6c2, C.METAL).rbox(x, y + 0.22, z, 1.7, 1.0, 1.1, 0.06); b.col(0x2c2f31, C.METAL).cyl(x, y + 1.22, z, 0.4, 0.4, 0.05, 10); b.col(0x777a78, C.METAL).box(x, y, z, 1.5, 0.22, 0.9, 'xXzZ'); }); }
  for (let i = 0; i < 3; i++) { const x = rx(1), z = rz(1); b.col(0xa9aaa4, C.METAL).cyl(x, y, z, 0.12, 0.12, 0.8 + r() * 0.6, 6); b.cyl(x, y + 1, z, 0.22, 0.05, 0.2, 6); }
  if (r() < 0.6) { const x = rx(2.2), z = rz(2); b.group(() => { b.col(0x8d9494, C.METAL).box(x, y, z, 2.2, 0.35, 1.5); b.col(0x5b6a6a, C.WINDOW); b.quad([x - 1, y + 0.36, z + 0.65], [x + 1, y + 0.36, z + 0.65], [x + 1, y + 0.62, z - 0.65], [x - 1, y + 0.62, z - 0.65], [0.01, 0.01, 1.99, 0.99]); }); }
  if (o.garden) for (let i = 0; i < 7; i++) { const x = rx(0.9), z = rz(0.9); b.group(() => { b.col(0x8c5a3e, C.MATTE).box(x, y, z, 0.8, 0.5, 0.8); b.col(0x6d8a3f, C.LEAF).blob(x, y + 0.85, z, 0.55, 0.55, 0.55, r, 0.2, 1); }); }
}
export function parapet(b, x0, x1, z0, z1, y, h, wall, code, cap) {
  const t = 0.28; for (const [x, z, w, d] of [[(x0 + x1) / 2, z1 - t / 2, x1 - x0, t], [(x0 + x1) / 2, z0 + t / 2, x1 - x0, t], [x0 + t / 2, (z0 + z1) / 2, t, z1 - z0 - 2 * t], [x1 - t / 2, (z0 + z1) / 2, t, z1 - z0 - 2 * t]]) {
    b.col(wall, code).box(x, y, z, w, h, d, 'xXzZ'); b.col(cap, C.STONE).box(x, y + h, z, w + (w > d ? 0.1 : 0.12), 0.1, d + 0.12, 'xXzZY');
  }
}

/** full building. o: {w,d,floors,style,sides:'fblr' which faces get windows} */
export function building(b, r, o) {
  const { w, d, floors } = o, fh = o.fh || 3.3, st = o.style, gh = o.shop ? 4.1 : 3.5, H = gh + (floors - 1) * fh, trim = pickOne(r, TRIM);
  const brick = st === 'brick', wall = o.wall ?? pickOne(r, brick ? BRICKS : PLASTERS), code = brick ? C.BRICK : st === 'modern' ? C.STONE : C.STONE;
  const fo = { wall, code, trim, lintel: brick ? 1 + (r() < 0.5) : 0, frame: brick ? pickOne(r, [0xe9e2d2, 0x31403c, 0x4a2f28]) : 0xe9e2d2, ac: brick, band: st === 'plaster',
    shutters: st === 'plaster' && r() < 0.6 ? pickOne(r, [0x4f6d62, 0x6b5a48, 0x3e5a70]) : 0, balcony: st === 'plaster' ? 3 : 0, boxes: st !== 'modern' };
  if (st === 'modern') Object.assign(fo, { bay: 3.4, ww: 2.9, wh: 1.7, sill: 0.95, depth: 0.35, frame: 0x2c3438, lintel: 0, ac: false, boxes: false });
  if (st === 'loft') Object.assign(fo, { bay: 3.9, ww: 3.0, wh: 2.35, sill: 0.6, code: C.BRICK, wall: o.wall ?? pickOne(r, BRICKS), frame: 0x2b3532, lintel: 1, ac: false });
  const W2 = w / 2, sides = o.sides || 'fblr';
  const faces = [['f', 0, 0, 0, w], ['b', 0, -d, Math.PI, w], ['r', W2, -d / 2, Math.PI / 2, d], ['l', -W2, -d / 2, -Math.PI / 2, d]];
  for (const [k, x, z, a, fw] of faces) {
    b.push(x, 0, z, a); const x0 = -fw / 2, x1 = fw / 2, front = k === 'f' || (o.corner && k === o.corner);
    if (!sides.includes(k)) { b.col(fo.wall, fo.code).quad([x0, 0, 0], [x1, 0, 0], [x1, H, 0], [x0, H, 0]); }
    else {
      if (front && o.shop) { shopfront(b, r, x0, x1, gh, fo); }
      else { facade(b, r, x0, x1, 0, 1, gh, { ...fo, balcony: 0, band: 0, wh: 2.0, sill: 1.0 });
        if (front) { b.col(trim, C.STONE).box(0, 0, 0.35, 2.0, 0.45, 0.7); b.box(0, 0, 0.55, 2.4, 0.22, 1.1); b.box(-0.85, 0.45, 0.12, 0.3, 2.5, 0.24); b.box(0.85, 0.45, 0.12, 0.3, 2.5, 0.24); b.box(0, 2.95, 0.2, 2.3, 0.3, 0.4, 'xXzZYy'); b.col(pickOne(r, [0x7a2e24, 0x274d4a, 0x3b3f4a]), C.WOOD).box(0, 0.45, 0.06, 1.4, 2.5, 0.12, 'ZxXY'); } }
      if (front) { b.col(trim, C.STONE).box(0, gh - 0.14, 0.09, fw + 0.18, 0.24, 0.18, 'xXZYy'); }
      facade(b, r, x0, x1, gh, floors - 1, fh, fo);
      if (st === 'modern') { b.col(trim, C.STONE); for (let f = 0; f <= floors - 1; f++) b.box(0, gh + f * fh - 0.1, 0.2, fw + 0.4, 0.22, 0.4, 'xXZYy'); }
      if (st !== 'modern') cornice(b, x0, x1, H + 0.5, trim, front ? 1.25 : 0.8, front && brick);
    }
    if (o.escape === k) fireEscape(b, fw * 0.22, gh + 0.1, floors - 1, fh);
    b.pop();
  }
  b.col(0x8c867c, C.ROOF).quad([-W2, H, 0], [W2, H, 0], [W2, H, -d], [-W2, H, -d]);
  if (o.mansard) { const m = 1.5, mh = 2.9, cc = 0x5e6a70; b.col(cc, C.TILE);
    const A = [[-W2, 0], [W2, 0], [W2, -d], [-W2, -d]], B = [[-W2 + m, -m], [W2 - m, -m], [W2 - m, -d + m], [-W2 + m, -d + m]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.quad([A[i][0], H + 0.5, A[i][1]], [A[j][0], H + 0.5, A[j][1]], [B[j][0], H + mh, B[j][1]], [B[i][0], H + mh, B[i][1]]); }
    b.col(0x777672, C.ROOF).quad([B[0][0], H + mh, B[0][1]], [B[1][0], H + mh, B[1][1]], [B[2][0], H + mh, B[2][1]], [B[3][0], H + mh, B[3][1]]);
    const n = Math.floor(w / 3); for (let i = 0; i < n; i++) { const x = -W2 + (i + 0.5) * w / n; b.group(() => { b.col(0xe0d6c2, C.STONE).box(x, H + 0.6, -0.75, 1.3, 1.75, 1.3, 'xXZ'); b.col(0xe9e2d2, C.WINDOW).quad([x - 0.45, H + 0.85, -0.08], [x + 0.45, H + 0.85, -0.08], [x + 0.45, H + 2.1, -0.08], [x - 0.45, H + 2.1, -0.08], [i + 0.01, 9.01, i + 0.99, 9.99]); b.col(cc, C.TILE).quad([x - 0.75, H + 2.3, 0.02], [x + 0.75, H + 2.3, 0.02], [x + 0.75, H + 2.75, -1.6], [x - 0.75, H + 2.75, -1.6]); }); }
    for (let i = 0; i < 2; i++) { const x = -W2 + 1.2 + i * (w - 2.4); b.group(() => { b.col(0xa0573f, C.BRICK).box(x, H, -d / 2, 0.8, 4.4, 1.8); b.col(0xb5764f, C.MATTE); for (const k of [-0.5, 0, 0.5]) b.cyl(x, H + 4.4, -d / 2 + k, 0.14, 0.11, 0.4, 6); }); }
  } else {
    parapet(b, -W2, W2, -d, 0, H, 0.85, fo.wall, fo.code, trim);
    if (w > 7 && d > 7) roofGear(b, r, -W2 + 0.6, W2 - 0.6, -d + 0.6, -0.6, H, { tank: o.tank, garden: o.garden, wall: fo.wall, code: fo.code });
  }
  return H + (o.mansard ? 3 : 0.9);   // roof line: what stays visible when the building sinks out of the view
}

/** art-deco setback tower, the block's landmark */
export function decoTower(b, r, w, floors) {
  const wall = 0xd9c4a0, trim = 0xeadfc6; let y = 0, ww = w; const tiers = [[1, floors * 0.52], [0.78, floors * 0.26], [0.54, floors * 0.22]];
  tiers.forEach(([k, n], ti) => {
    n = Math.round(n); ww = w * k; const h = n * 3.4, half = ww / 2;
    for (let s = 0; s < 4; s++) { b.push(0, y, 0, s * Math.PI / 2); b.push(0, 0, half);
      const nb = Math.round(ww / 2.4), bw = ww / nb;
      b.col(0x46595c, C.FACADE);
      for (let i = 0; i < nb; i++) { const x = -half + (i + 0.5) * bw; for (let f = 0; f < n; f++) { b.col(0x3c3a36, C.WINDOW).quad([x - bw * 0.3, f * 3.4 + 0.9, -0.3], [x + bw * 0.3, f * 3.4 + 0.9, -0.3], [x + bw * 0.3, f * 3.4 + 3.0, -0.3], [x - bw * 0.3, f * 3.4 + 3.0, -0.3], [i + 0.01, f + ti * 20 + 0.01, i + 0.99, f + ti * 20 + 0.99]); b.col(0xa8794f, C.STONE).quad([x - bw * 0.3, f * 3.4 - 0.4, -0.22], [x + bw * 0.3, f * 3.4 - 0.4, -0.22], [x + bw * 0.3, f * 3.4 + 0.9, -0.22], [x - bw * 0.3, f * 3.4 + 0.9, -0.22]); } }
      b.col(wall, C.STONE); for (let i = 0; i <= nb; i++) { const x = -half + i * bw, big = i % 2 === 0; b.box(x, 0, -0.1, bw * 0.4 + 0.02, h + (big ? 1.5 : 0.7), big ? 0.75 : 0.5, 'xXZYz'); }
      b.box(0, h - 0.4, -0.15, ww, 0.9, 0.4, 'ZYy'); b.pop(); b.pop(); }
    y += h; b.col(0x8c867c, C.ROOF).ground(-half, -half, half, half, y);
  });
  b.col(trim, C.STONE).box(0, y, 0, ww * 0.6, 2.4, ww * 0.6); b.box(0, y + 2.4, 0, ww * 0.42, 1.8, ww * 0.42); b.col(0x5d8f80, C.METAL).cyl(0, y + 4.2, 0, ww * 0.22, 0.1, 5, 8, false); b.rod([0, y + 9, 0], [0, y + 14, 0], 0.09, 5, 0.03);
  return y + 14;
}

/** foreground low-rises */
export function diner(b, r) {
  const w = 15, d = 7.5; b.col(0xd9d6cc, C.METAL).rbox(0, 0, -d / 2, w, 0.7, d, 0.05); b.col(0xb63f2c, C.METAL).box(0, 0.7, -d / 2, w + 0.06, 0.22, d + 0.06);
  b.col(0xd5d8d4, C.SHOP); const h0 = 0.92, h1 = 2.7;
  b.quad([-w / 2, h0, 0], [w / 2, h0, 0], [w / 2, h1, 0], [-w / 2, h1, 0], [0.002, 0.002, 7.998, 0.998]); b.quad([w / 2, h0, 0], [w / 2, h0, -d], [w / 2, h1, -d], [w / 2, h1, 0], [9.002, 0.002, 12.998, 0.998]); b.quad([-w / 2, h0, -d], [-w / 2, h0, 0], [-w / 2, h1, 0], [-w / 2, h1, -d], [14.002, 0.002, 17.998, 0.998]); b.quad([w / 2, h0, -d], [-w / 2, h0, -d], [-w / 2, h1, -d], [w / 2, h1, -d], [20.002, 0.002, 27.998, 0.998]);
  b.col(0x3f8a86, C.METAL).rbox(0, h1, -d / 2, w + 0.7, 0.75, d + 0.7, 0.25, true); b.col(0xe9e4d8, C.ROOF).box(0, h1 + 0.75, -d / 2, w - 0.3, 0.05, d - 0.3, 'Y');
  b.col(0xc9ccc6, C.METAL).rbox(-3, h1 + 0.8, -d / 2, 2, 0.9, 1.4); b.rbox(2.6, h1 + 0.8, -d / 2 - 0.8, 1.3, 0.7, 1.3); b.cyl(4.6, h1 + 0.8, -3, 0.25, 0.25, 1.2, 8);
  b.group(() => { b.col(0x2f3436, C.METAL).beam([5.6, h1 + 0.7, -0.5], [5.6, h1 + 3.6, -0.5], 0.14); b.beam([7, h1 + 0.7, -0.5], [7, h1 + 3.0, -0.5], 0.14);
  b.col(0xc9452c, C.METAL).rbox(5.4, h1 + 2.0, -0.5, 3.8, 1.5, 0.35, 0.08, true); b.col(0xffd79a, C.LAMP); for (let i = 0; i < 5; i++) b.box(4.1 + i * 0.65, h1 + 2.45, -0.31, 0.36, 0.62, 0.04, 'ZxXY'); });
  b.col(0xe8dcc0, C.STONE).box(0, 0, 0.7, 1.8, 0.25, 1.4); b.col(0xb63f2c, C.CLOTH); awning(b, -1.1, 1.1, 2.75, 1.2, 0xb63f2c);
}
/** own(name) and thing(type, mass, fn) tell the caller which part of the station is being drawn */
export function gasStation(b, own = () => {}, thing = (t, m, fn) => fn(b)) {
  own('gasshop');
  b.col(0xe9e2d0, C.STONE).box(0, 0, -5, 9, 3.4, 5); b.col(0x35716b, C.SHOP).quad([-4, 0.4, -2.49], [1.6, 0.4, -2.49], [1.6, 2.6, -2.49], [-4, 2.6, -2.49], [0.002, 0.002, 2.998, 0.998]); b.col(0xb9502f, C.CORR).quad([2.2, 0, -2.48], [4.2, 0, -2.48], [4.2, 2.6, -2.48], [2.2, 2.6, -2.48]); b.col(0x8d877c, C.ROOF).box(0, 3.4, -5, 9.3, 0.25, 5.3); b.col(0xc3c6c2, C.METAL).rbox(-2, 3.65, -5.4, 1.6, 0.9, 1.1);
  own('canopy'); b.col(0xefe9da, C.METAL).rbox(0, 4.3, 4, 10, 0.55, 6.5, 0.1, true); b.col(0xc4502c, C.METAL).box(0, 4.42, 4, 10.06, 0.2, 6.56, 'xXzZ'); b.col(0xd4d0c4, C.METAL); for (const x of [-3.6, 3.6]) b.box(x, 0, 4, 0.35, 4.3, 0.35);
  own(''); b.col(0xb5b0a4, C.STONE); for (const x of [-3.6, 3.6]) b.rbox(x, 0, 4, 1.0, 0.18, 4.2, 0.08); for (const x of [-3.6, 3.6]) for (const z of [2.9, 5.1]) thing('pump', 350, () => { b.col(0xc4502c, C.METAL).rbox(x, 0.18, z, 0.6, 1.5, 0.45, 0.06); b.col(0xe9e6da, C.MATTE).box(x, 1.05, z, 0.62, 0.35, 0.3, 'xX'); });
  thing('sign', 500, () => { b.col(0xefe9da, C.METAL).beam([7, 0, 7], [7, 5.5, 7], 0.25); b.col(0xc4502c, C.METAL).rbox(7, 5.2, 7, 2.2, 1.8, 0.35, 0.1, true); });
}
export function bandstand(b) {
  b.col(0xd8cfbc, C.STONE).cyl(0, 0, 0, 3.4, 3.4, 0.55, 8); b.cyl(0, 0, 0, 3.9, 3.9, 0.25, 8); b.col(0xf0e8d6, C.MATTE); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.cyl(Math.sin(a) * 3, 0.55, Math.cos(a) * 3, 0.1, 0.09, 2.7, 6, false); }
  b.cyl(0, 3.2, 0, 3.4, 3.4, 0.22, 8, false, true); b.col(0x4d8076, C.TILE).cyl(0, 3.42, 0, 3.75, 0.7, 1.5, 8); b.col(0xf0e8d6, C.MATTE).cyl(0, 4.9, 0, 0.6, 0.6, 0.6, 8); b.col(0x4d8076, C.TILE).cyl(0, 5.5, 0, 0.85, 0.02, 0.9, 8, false);
}

// ---------- street furniture ----------
const LEAVES = [[0x5f7a34, 0x7d9240], [0x6c8138, 0x99a144], [0xb98a2c, 0xd0a23a], [0xa8602a, 0xc88336], [0x4f6f3a, 0x6a8a44], [0x8a8f35, 0xb1a640]];
export function tree(b, r, x, z, s = 1, kind = -1, y = 0) {
  const [c0, c1] = LEAVES[kind >= 0 ? kind : Math.floor(r() * LEAVES.length)], h = (2.3 + r() * 0.8) * s, lean = (r() - 0.5) * 0.5;
  b.col(0x5b4636, C.MATTE).rod([x, y, z], [x + lean, y + h + 1.2 * s, z + lean * 0.4], 0.17 * s, 6, 0.09 * s);
  const cx = x + lean, cy = y + h + 1.7 * s, n = 5 + Math.floor(r() * 2), soft = [cx, cy - 0.4 * s, z];
  for (let i = 0; i < n; i++) {
    const a = i / (n - 1) * Math.PI * 2 + r(), R = i ? (0.95 + r() * 0.4) * s : 0, up = i ? (r() - 0.42) * 1.5 * s : 1.0 * s, k = (i ? 1.15 + r() * 0.45 : 1.6) * s;
    b.col(r() < 0.5 ? c0 : c1, C.LEAF, 0.92 + r() * 0.16); b.blob(cx + Math.cos(a) * R, cy + up, z + Math.sin(a) * R, k, k * 0.86, k, r, 0.16, i ? 1 : 1, soft);
  }
}
export function cypress(b, r, x, z, s = 1) { b.col(0x3f5c35, C.LEAF); b.blob(x, 2.6 * s, z, 0.75 * s, 2.6 * s, 0.75 * s, r, 0.12, 1); }
export function lamp(b, x, z, a) {
  b.push(x, 0, z, a); b.col(0x2e3638, C.METAL).cyl(0, 0, 0, 0.16, 0.12, 0.7, 6); b.cyl(0, 0.7, 0, 0.07, 0.05, 4.9, 6, false); b.beam([0, 5.4, 0], [0, 5.9, 1.3], 0.07); b.rbox(0, 5.8, 1.55, 0.3, 0.14, 0.8, 0.04, true); b.col(0xffe0a8, C.LAMP, 0.85).box(0, 5.79, 1.55, 0.22, 0.02, 0.62, 'y'); b.pop();
}
export const CAR_COLORS = [0xc7c3b8, 0x2f3a42, 0xa93f2c, 0x3f6d78, 0xd8a23c, 0x8b8f8c, 0xe6e0d2, 0x4d5d3f, 0x5f2d2c, 0x6f8fa0];
/** low-poly car pointing along +z, ~4.3 m */
export function car(b, colr, kind = 0) {
  const L = kind === 1 ? 5.0 : 4.2, W = 1.8, hb = kind === 1 ? 0.95 : 0.62, y0 = 0.32; b.ao = 0.35; b.col(0x15171a, C.MATTE).box(0, 0.16, 0, W * 0.92, 0.3, L * 0.94, 'xXzZ'); b.ao = 1;
  b.col(colr, C.METAL);
  // body: chamfered lower hull
  const P = kind === 1 ? [[-L / 2, y0], [-L / 2, y0 + hb], [L / 2 - 1.0, y0 + hb], [L / 2, y0 + hb * 0.72], [L / 2, y0]] : [[-L / 2, y0], [-L / 2 + 0.06, y0 + hb * 0.95], [-L / 2 + 0.9, y0 + hb + 0.06], [L / 2 - 1.25, y0 + hb + 0.02], [L / 2 - 0.1, y0 + hb * 0.78], [L / 2, y0 + 0.15], [L / 2, y0]];
  extrude(b, P, W, 0.09);
  const G = kind === 1 ? [[-L / 2 + 0.05, y0 + hb], [-L / 2 + 0.12, y0 + hb + 0.98], [L / 2 - 1.75, y0 + hb + 0.98], [L / 2 - 1.0, y0 + hb]] : [[-L / 2 + 0.55, y0 + hb], [-L / 2 + 1.05, y0 + hb + 0.56], [L / 2 - 1.95, y0 + hb + 0.58], [L / 2 - 1.15, y0 + hb]];
  b.col(kind === 1 ? colr : 0x1d262b, C.METAL); extrude(b, G, W - 0.22, 0.14); b.col(colr, C.METAL);
  const g1 = G[1], g2 = G[2]; b.box(0, g1[1] - 0.01, (g1[0] + g2[0]) / 2, W - 0.46, 0.06, g2[0] - g1[0] - 0.02);
  if (kind === 1) { b.col(0x1d262b, C.METAL); b.quad([-0.7, G[3][1] + 0.12, G[3][0] - 0.07], [0.7, G[3][1] + 0.12, G[3][0] - 0.07], [0.66, G[2][1] - 0.1, G[2][0] + 0.1], [-0.66, G[2][1] - 0.1, G[2][0] + 0.1]); for (const s of [-1, 1]) b.box(s * (W / 2 - 0.1), G[0][1] + 0.3, G[2][0] - 0.45, 0.05, 0.5, 0.8, s > 0 ? 'X' : 'x'); }
  b.col(0x17181a, C.MATTE); for (const s of [-1, 1]) for (const z of [-L / 2 + 0.82, L / 2 - 0.86]) { b.pushM(rotZ(s * -Math.PI / 2, s * (W / 2 - 0.2), 0.33, z)); b.cyl(0, 0, 0, 0.33, 0.33, 0.22, 10); b.col(0xa9adab, C.METAL).cyl(0, 0.2, 0, 0.18, 0.16, 0.035, 8); b.col(0x17181a, C.MATTE); b.pop(); }
  b.col(0xfff0d0, C.LAMP, 0.55); for (const s of [-1, 1]) b.box(s * 0.62, y0 + hb * 0.42, L / 2 - 0.02, 0.32, 0.16, 0.06, 'ZY'); b.col(0xa32a1c, C.MATTE); for (const s of [-1, 1]) b.box(s * 0.68, y0 + hb * 0.5, -L / 2 + 0.03, 0.3, 0.18, 0.08, 'zY');
}
import * as THREE from 'three';
export function rotZ(a, x, y, z) { return new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, z); }
/** extrude a z/y profile (clockwise from back-bottom) across width w, with chamfer c on the sides */
export function extrude(b, P, w, c) {
  const n = P.length, cz = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n;
  const I = P.map(p => { const dz = p[0] - cz, dy = p[1] - cy, l = Math.hypot(dz, dy); return [p[0] - dz / l * c * 1.2, p[1] - dy / l * c]; });
  for (let i = 0; i < n - 1; i++) { const p = P[i], q = P[i + 1]; b.quad([w / 2 - c, p[1], p[0]], [-w / 2 + c, p[1], p[0]], [-w / 2 + c, q[1], q[0]], [w / 2 - c, q[1], q[0]]);
    for (const s of [-1, 1]) { const a = [s * (w / 2 - c), p[1], p[0]], d = [s * (w / 2 - c), q[1], q[0]], e = [s * w / 2, I[i][1], I[i][0]], f = [s * w / 2, I[i + 1][1], I[i + 1][0]]; s > 0 ? b.quad(e, a, d, f) : b.quad(a, e, f, d); } }
  for (const s of [-1, 1]) for (let i = 1; i < n - 1; i++) { const a = [s * w / 2, I[0][1], I[0][0]], p = [s * w / 2, I[i][1], I[i][0]], q = [s * w / 2, I[i + 1][1], I[i + 1][0]]; s > 0 ? b.tri(a, p, q) : b.tri(a, q, p); }
}
