// Dead Load - destruction effects. createFX(world) -> { event, update, setQuality, clear }
// Extras used by the UI: setTimeScale(s), setLoadView(b), muzzle(o,d).
//
// Events arrive in bursts of hundreds. They are first merged on a coarse 3 m grid, then the
// strongest cells of the frame are turned into particles; the rest only feed the ground dust.
import * as THREE from 'three';
import { Smoke } from './smoke.js';
import { Glow, SPARK, FLASH, RING, GROUND, DROP } from './glow.js';
import { Crumbs } from './crumbs.js';
import { Glass } from './glass.js';
import { createVolume } from './volume.js';
import { withType } from './things.js';

const TIER = {
  low:  { smoke: 260, fill: 2.4, crumbs: 1500, glass: 1200, glow: 260, cells: 7,  panes: 8,  rate: 36, k: .55 },
  med:  { smoke: 520, fill: 5,   crumbs: 3600, glass: 3200, glow: 420, cells: 12, panes: 14, rate: 58, k: .8 },
  high: { smoke: 900, fill: 8.5, crumbs: 6500, glass: 6500, glow: 700, cells: 20, panes: 24, rate: 80, k: 1 },
};
const DUST = [[.76, .72, .66], [.69, .65, .60], [.80, .76, .71]], SOOT = [.13, .12, .115], CHAR = [.30, .28, .26], STEAM = [.9, .88, .85], MIST = [.88, .93, .95]; // spray and steam are always cards
const R = Math.random, rr = (a, b) => a + R() * (b - a), S = () => R() * 2 - 1;

export function createFX(world) {
  const scene = world.three.scene;
  const sun = { dir: new THREE.Vector3(.6, .45, .5).normalize(), col: new THREE.Color(1.5, 1.2, .9), sky: new THREE.Color(.50, .53, .58) };
  const smoke = new Smoke(TIER.high.smoke, sun), glow = new Glow(TIER.high.glow), crumbs = new Crumbs(TIER.high.crumbs), glass = new Glass(TIER.high.glass, sun);
  scene.add(crumbs.mesh, glass.mesh, smoke.mesh, glow.mesh);
  let T = TIER.high, time = 0, scale = 1, shake = 0, shakeOut = 0, groundE = 0, roll = null, dim = 1, dimTo = 1, idle = 9, big = 0, tierName = 'high', ringCd = 0, tokens = 60, budgeted = false, thin = 1, lastNow = 0, jolt = .5, calm = 1, shakeAmount = 1;
  const cells = new Map(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3();

  // -- helpers ---------------------------------------------------------------------------------
  const pick = () => DUST[(R() * 3) | 0];
  function readSun() { // follow the renderer's sun so dust is lit from the same side as the concrete
    const l = world.sun; if (!l || !l.position) return;
    v0.copy(l.position); if (l.target) v0.sub(l.target.position); if (v0.lengthSq() > 0) sun.dir.copy(v0.normalize());
    if (l.color) { const c = l.color, m = Math.max(c.r, c.g, c.b, .01); sun.col.setRGB(c.r / m * 1.5, (c.g / m * .85 + .15) * 1.42, (c.b / m * .75 + .25) * 1.35); }
    const t = world.envTint; if (t && t.isColor) { const m = Math.max(t.r, t.g, t.b, .01); sun.sky.setRGB(t.r / m * .30 + .24, t.g / m * .30 + .24, t.b / m * .30 + .24); }
  }
  function camDist(p) { return v1.set(p[0], p[1], p[2]).distanceTo(world.three.camera.position); }
  function addShake(a, p) { const ref = world.three.camera.position.length() || 60; shake += a * Math.min(1.6, ref / Math.max(8, p ? camDist(p) : ref)); }

  function puff(p, n, spread, vel, size, grow, life, alpha, col, o = {}) {
    // Air that is already full gets no more dust: another puff there costs fill-rate and shows nothing.
    if (col !== MIST) { const k = Math.max(o.strong ? .35 : 0, 1.45 - smoke.crowd(p[0], p[1], p[2])); if (k <= 0) return; n *= Math.min(1, k); }
    const room = smoke.room(); n *= T.k * room; let c = Math.floor(n) + (R() < n % 1 ? 1 : 0);
    if (budgeted) { c = Math.min(c, Math.floor(tokens)); tokens -= c; alpha *= thin; life *= .55 + .45 * thin; }
    while (c-- > 0) {
      const s = size * rr(.65, 1.35);
      smoke.add(p[0] + S() * spread, Math.max(.1, p[1] + S() * spread * .7), p[2] + S() * spread,
        (o.vx || 0) + S() * vel, (o.vy || 0) + S() * vel * .7 + (o.up || 0) * R(), (o.vz || 0) + S() * vel,
        s, grow * rr(.6, 1.3), life * rr(.65, 1.3), alpha * rr(.7, 1.1), col || pick(), o.drag ?? 1.7, o.buoy ?? .05, o.heat || 0, o.ground || 0, o.fade ?? .1, col === MIST || col === STEAM);
    }
  }
  function chips(p, n, vel, size, dir, up = 1) {
    n = Math.round(n * T.k);
    for (let i = 0; i < n; i++) {
      const g = rr(.42, .78), w = rr(.97, 1.03), s = size * (R() < .12 ? 2.1 : rr(.45, 1.2));
      const dx = dir ? dir[0] : 0, dy = dir ? dir[1] : 0, dz = dir ? dir[2] : 0, k = vel * rr(.25, 1);
      crumbs.add(p[0] + S() * .15, p[1] + S() * .15, p[2] + S() * .15, dx * k + S() * vel * .5, dy * k + R() * vel * .6 * up, dz * k + S() * vel * .5, s, g * w, g * .97, g * .92);
    }
  }
  function sparks(p, n, vel, dir, hot = 1) {
    n = Math.round(n * T.k);
    for (let i = 0; i < n; i++) {
      const d = dir || [0, .4, 0], k = vel * rr(.3, 1);
      glow.add(SPARK, p[0], p[1], p[2], d[0] * k + S() * k * .7, d[1] * k + S() * k * .7 + k * .25, d[2] * k + S() * k * .7, rr(.008, .02), 6 * hot, 3.4 * hot, 1.3 * hot, rr(.25, .9));
    }
  }
  /** pyroclastic ring: heavy dust hugging the street and rolling outwards from (x,z) */
  function groundRing(x, z, r0, speed, n, size, alpha) {
    n = Math.max(3, Math.round(n * T.k * smoke.room() * Math.max(.25, Math.min(1, 1.5 - smoke.crowd(x + r0 * .7, 1, z + r0 * .7))))); const a0 = R() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * 6.283 + S() * .25, c = Math.cos(a), s = Math.sin(a), k = speed * rr(.55, 1.15), q = r0 * rr(.7, 1.1), z0 = size * rr(.6, 1.2);
      smoke.add(x + c * q, z0 * .35, z + s * q, c * k, rr(0, .5), s * k, z0, size * rr(.45, .9), rr(3.5, 7.5), alpha * rr(.7, 1), pick(), rr(.75, 1.15), rr(.02, .1), 0, 1, .25);
    }
  }

  // -- event intake ----------------------------------------------------------------------------
  function cell(p, kind, s, v) {
    const k = kind + (Math.round(p[0] / 3) + 64) * 65536 + (Math.round(p[1] / 3) + 8) * 256 + Math.round(p[2] / 3) + 64;
    let c = cells.get(k);
    if (!c) { if (cells.size > 220) return; cells.set(k, c = { kind, p: [p[0], p[1], p[2]], s: 0, n: 0, v: [0, 0, 0], m: 0 }); }
    c.n++; c.s += s; if (s > c.m) { c.m = s; c.p[0] = p[0]; c.p[1] = p[1]; c.p[2] = p[2]; }
    if (v) for (let i = 0; i < 3; i++) c.v[i] += (v[i] || 0);
  }
  const K_DUST = 1e7, K_POW = 2e7, K_IMP = 3e7, K_CRACK = 4e7, K_BALL = 5e7, K_WET = 6e7;

  function event(ev) {
    switch (ev.e) {
      case 'dust': cell(ev.p, K_DUST, ev.s ?? .4, ev.v); break;
      case 'powder': cell(ev.p, K_POW, ev.s ?? .5); break;
      case 'crack': cell(ev.p, K_CRACK, ev.f ?? .3); break;
      case 'impact': if (ev.m === 'steel') { const f = ev.f ?? .3; if (f > .12) { sparks(ev.p, 4 + f * 18, 3 + f * 6, null, 1.1); if (R() < f) scraps(ev.p, 4, .3, 1.5, .05, SCALE, [0, 0, 0], .5); } if (ev.p[1] < 2.5) groundE += f * .5; if (f > .5 && jolt > 0) { jolt -= f * .06; addShake(f * .06, ev.p); } break; } cell(ev.p, ev.m === 'ball' ? K_BALL : K_IMP, ev.f ?? .3); if (ev.p[1] < 2.5) groundE += (ev.f || 0) * (ev.m === 'prop' ? .2 : 1); break;
      case 'creak': puff(ev.p, .5 * (ev.f ?? .5), .3, .15, .22, .2, 1.6, .4, null, { vy: -.7, buoy: -.5 }); break; // grit trickling from a joint
      case 'glass': { const i = world.paneInfo && world.paneInfo(ev.id); if (i && i.c) glass.shatter(i.c, ev.p, ev.v, ev.imp); break; }
      case 'blast': if (ev.fuel) fuel(ev); else blasts.push(ev); break;
      case 'propWreck': thing('car', ev.p, ev.v || [0, 0, 0]); break;
      case 'lance': lance(ev); break;
      case 'slam': { const k = ev.k ?? .5, p = ev.p; groundRing(p[0], p[2], 4 + k * 6, 8 + k * 12, 14 + k * 16, 1.8 + k * 1.8, .5 + k * .2); glow.add(GROUND, p[0], .25, p[2], 0, 0, 0, 5, .9, .8, .65, .5, 26 + k * 20); chips([p[0], .3, p[2]], 30 * k, 9, .1, null, 1.3); addShake(.3 + k * .6, p); groundE += k * 5; break; }
      case 'steelBend': if (ev.p) { scraps(ev.p, 5, .3, .9, .05, SCALE, [0, 0, 0], .3); if (R() < .5) sparks(ev.p, 4, 2.4, null, .8); } break;
      case 'clang': hit({ tool: 'hammer', m: 'steel', p: ev.p, n: ev.n, k: ev.k }); break;
      case 'steelTear': if (ev.p) metalTear(ev.p); break;
      case 'splash': cell(ev.p, K_WET, ev.s ?? .5, Array.isArray(ev.v) ? ev.v : null); break;
      case 'bucketIn': { const r = ev.r || 7; groundRing(ev.p[0], ev.p[2], r * 1.05, 10, 26, 2, .6); glow.add(GROUND, ev.p[0], .3, ev.p[2], 0, 0, 0, r, 1.3, 1.1, .9, .5, r * 4); for (let i = 0; i < 10; i++) { const a = i * .628; chips([ev.p[0] + Math.cos(a) * r, .2, ev.p[2] + Math.sin(a) * r], 7, 7, .09, null); } addShake(1.5, ev.p); break; }
      case 'bucketTip': addShake(.25, ev.p); break;
      case 'bucketOut': puff([ev.p[0], 5, ev.p[2]], 14, 5, 1.6, 1.6, 1.4, 1.6, .4, MIST, { up: 1 }); break;
      case 'winchOn': sparks(ev.p, 14, 4, null, 1); puff(ev.p, 2, .1, .4, .2, .5, .9, .4); break;
      case 'hit': hit(ev); break;
      case 'cut': cut(ev.pts); break;
      case 'c4': break;
      case 'thingBreak': withType(ev, t => thing(t, ev.p, ev.v || [0, 0, 0])); break;
      case 'hood': if (ev.p) puff(ev.p, 5, 1.2, 1.4, .8, 1, 2.4, .6); break;
      case 'propBreak': chips(ev.p, 7, 2.2, .07, null); puff(ev.p, 1, .3, .4, .35, .5, 1.2, .35); break;
      case 'rebarSnap': if (ev.p) sparks(ev.p, 8, 4); break;
      case 'muzzle': muzzle(ev.p, ev.d); break;
    }
  }
  // A packed building can fire dozens of charges in one frame: neighbours merge into one bigger
  // blast, a handful get the full treatment and the rest only flash.
  const blasts = [];
  function flushBlasts() {
    if (!blasts.length) return; const out = [];
    for (const b of blasts) { const near = blasts.length > 6 && out.find(o => Math.hypot(o.p[0] - b.p[0], o.p[1] - b.p[1], o.p[2] - b.p[2]) < 3.4); if (near) { near.r = Math.min(7, Math.cbrt(near.r ** 3 + b.r ** 3 * .5)); near.k = Math.min(1, near.k + .06); } else out.push({ ...b }); }
    blasts.length = 0; out.sort((a, b) => b.r - a.r); recent = Math.min(24, recent + out.length); const crowd = Math.min(1, 7 / recent + .25);
    out.forEach((b, i) => { if (i < 5) blast(b, crowd); else { const p = b.p; glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, b.r * 1.6, 8, 5, 2.4, .16, b.r * 4); if (i < 14) { sparks(p, 8, 12, null, 1.4); chips(p, 6, 10, .08, null); } groundE += .25; } });
  }
  let recent = 0;
  /** thermal lance: white-hot contact, a fountain of sparks, slag that drips and bounces */
  function lance(ev) {
    const p = ev.p, n = ev.n || [0, 1, 0]; glow.add(FLASH, p[0] + n[0] * .06, p[1] + n[1] * .06, p[2] + n[2] * .06, 0, 0, 0, rr(.4, .75), 7, 3.6, 1.2, .09); sparks(p, 7, 5.5, n, 1.5);
    const m = Math.round(3 * T.k); for (let i = 0; i < m; i++) glow.add(SPARK, p[0] + S() * .1, p[1] - .05, p[2] + S() * .1, n[0] * rr(.2, 1) + S() * .4, rr(-1.2, .2), n[2] * rr(.2, 1) + S() * .4, rr(.02, .05), 7, 2.6, .5, rr(.7, 1.5));
    if (R() < .3) puff(p, 1, .06, .3, .16, .6, 1.5, .3, CHAR, { up: 1.1, buoy: .7 });
  }
  /** water striking something: fast drops, a burst of spray, mist that hangs for a moment */
  function spray(p, s, v, n) {
    const vx = v[0] / n * .35, vy = Math.min(6, Math.abs(v[1] / n) * .4), vz = v[2] / n * .35, m = Math.round((5 + 20 * s) * T.k), k = 3 + 8 * s;
    for (let i = 0; i < m; i++) glow.add(DROP, p[0] + S() * .7, p[1] + R() * .4, p[2] + S() * .7, vx + S() * k * .6, vy * R() + rr(.35, 1.1) * k, vz + S() * k * .6, rr(.015, .045), .42, .5, .55, rr(.5, 1.3));
    puff(p, 2 + s * 5, .5, 1 + s * 2.4, .45 + s * .7, 1.1 + s * 1.3, .7 + s * .7, .5, MIST, { vx, vz, vy: .6 + vy * .4, up: 2 + s * 4.5, buoy: -1.6, drag: 1.3, fade: .06 });
    if (s > .45) puff(p, .8 + s, 1.2, .6, 1.5, 1.2, 2.6, .17, MIST, { vx: vx * .4, vz: vz * .4, up: 1.4, buoy: .03 });
    if (s > .5) addShake(.05 + s * .1, p);
  }
  // -- the street ------------------------------------------------------------------------------
  const LEAF = [[.36, .5, .13], [.62, .6, .12], [.78, .45, .1], [.27, .4, .14]], CAR = [[.52, .13, .1], [.16, .32, .38], [.72, .5, .12], [.75, .74, .7]], fires = [];
  /** coloured scraps: leaves, paint, planks. They lie about afterwards like any other crumb */
  function scraps(p, n, spread, vel, size, cols, v, up = 1) {
    n = Math.round(n * T.k); for (let i = 0; i < n; i++) { const c = cols[(R() * cols.length) | 0], k = rr(.75, 1.15), s = size * rr(.5, 1.4); crumbs.add(p[0] + S() * spread, Math.max(.1, p[1] + S() * spread * .7), p[2] + S() * spread, v[0] * rr(.2, .7) + S() * vel, v[1] * .3 + R() * vel * up, v[2] * rr(.2, .7) + S() * vel, s, c[0] * k, c[1] * k, c[2] * k); }
  }
  const glint = (p, n, v) => { n = Math.round(n * T.k); for (let i = 0; i < n; i++) glow.add(DROP, p[0] + S() * .8, p[1] + R() * .5, p[2] + S() * .8, v[0] * .3 + S() * 3, rr(1, 4.5), v[2] * .3 + S() * 3, rr(.012, .03), .8, .95, 1, rr(.4, .9)); };
  function thing(type, p, v) {
    switch (type) {
      case 'car': case 'van': { const c = [CAR[(Math.abs(p[0] * 7 + p[2] * 3) | 0) % 4], [.09, .09, .1]]; glint(p, 30, v); scraps(p, 26, .9, 3.2, .09, [[.7, .85, .88], [.8, .9, .92]], v); scraps(p, 12, .9, 2.6, .13, c, v); sparks(p, 16, 6, null, 1); puff(p, 3, .8, 1, .5, .8, 1.5, .45); addShake(.12, p); break; }
      case 'tree': scraps([p[0], p[1] + 1, p[2]], 90, 1.5, 2.4, .1, LEAF, v, .8); scraps(p, 10, .4, 2, .1, [[.36, .25, .16], [.5, .38, .25]], v); puff(p, 1.5, .8, .6, .5, .7, 1.4, .25); break;
      case 'lamp': sparks([p[0], p[1] * 1.6, p[2]], 34, 7, null, 1.5); glow.add(FLASH, p[0], p[1] * 1.6, p[2], 0, 0, 0, 1.2, 6, 4.5, 2.2, .14, 3); glint(p, 10, v); break;
      case 'pump': scraps(p, 18, .5, 6, .12, [[.75, .2, .1], [.8, .78, .72], [.1, .1, .1]], v, 1.6); sparks(p, 30, 10, null, 1.6); break;
      case 'stall': scraps(p, 34, 1.1, 2.6, .12, [[.8, .3, .18], [.85, .82, .74], [.2, .5, .45], [.55, .4, .25]], v); puff(p, 2, .8, .7, .5, .7, 1.4, .3); break;
      case 'fence': scraps(p, 16, .9, 2.4, .1, [[.85, .28, .1], [.85, .83, .78]], v); sparks(p, 5, 4, null, .8); break;
      case 'digger': case 'hut': case 'sign': scraps(p, 22, 1, 2.8, .12, [[.8, .55, .1], [.2, .2, .2], [.6, .6, .58]], v); sparks(p, 22, 6, null, 1.1); puff(p, 3, .9, 1, .6, .9, 1.6, .42); break;
      default: scraps(p, 14, .5, 2.2, .1, [[.5, .37, .24], [.62, .5, .36]], v); puff(p, 1, .4, .5, .4, .5, 1.2, .3);
    }
  }
  /** burning fuel where a pump stood: short flames, black smoke leaning away, light on everything near */
  function burn(dt) {
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i], k = Math.min(1, f.t / 4); if ((f.t -= dt) <= 0) { fires.splice(i, 1); continue; } if (camDist(f.p) > 260) continue; f.e += dt * (9 + 9 * T.k) * Math.min(3, f.w || 1);
      while (f.e > 1) { f.e--; const w = f.w || 1, h = w > 1 ? Math.floor(R() * 4) * 1.7 + f.p[0] : 0, wide = w > 1 ? 1.7 : 1, q = [f.p[0] + S() * .9 * k + (w > 1 ? Math.cos(h) * w : 0), .4, f.p[2] + S() * .9 * k + (w > 1 ? Math.sin(h) * w : 0)]; // a big fire burns in a few places, not as scattered dots
        smoke.add(q[0], q[1], q[2], S() * .5, rr(2, 4) * (.5 + .5 * k), S() * .5, rr(.45, .85) * (.5 + .5 * k) * wide, .7 * wide, rr(.45, .8), .9, CHAR, 1.4, 1.5, 1.05, 0, .04);
        if (R() < .32) smoke.add(q[0], 2.6 * k + .8, q[2], .5 + S() * .3, rr(1.6, 2.6), S() * .4, .9 * k + .3, 1.2, rr(2.2, 3.6), .55, SOOT, .7, .5, 0, 0, .25);
        if (R() < .3) glow.add(FLASH, q[0], .8, q[2], 0, 0, 0, 2.6 * k, 1.5, .62, .16, .2); if (R() < .25) sparks(q, 1, 3, [0, 1, 0], 1); }
      if (volume.active && R() < dt * 9) volume.flash([f.p[0], 1.2, f.p[2]], .45 * k);
    }
  }
  // flakes of paint and mill scale
  const SCALE = [[.42, .2, .13], [.3, .16, .12], [.22, .21, .21], [.48, .3, .2]];
  function metalTear(p) {
    sparks(p, 34, 7.5, null, 1.5); sparks(p, 14, 3, [0, -1, 0], 1.2); glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, .7, 6, 3.6, 1.5, .1, 2); scraps(p, 9, .3, 2.2, .06, SCALE, [0, 0, 0], .6); puff(p, 1, .15, .5, .2, .4, .8, .3);
  }
  function hit(ev) {
    const p = ev.p, n = ev.n || [0, 1, 0], k = Math.max(.08, ev.k ?? .3);
    if (ev.m === 'steel' && ev.tool !== 'c4') { if (ev.tool === 'cut') return metalTear(p); sparks(p, 10 + k * 34, 4 + k * 8, n, 1.3); glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, .3 + k * .4, 4, 2.8, 1.4, .07); scraps(p, 3 + k * 8, .15, 1.6, .045, SCALE, n, .6); addShake(.03 + k * k * .4, p); return; }
    if (ev.tool === 'cut') { sparks(p, 26, 7, n, 1.4); glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, .7, 5, 2.2, .7, .16); puff(p, 3, .15, .5, .3, .8, 1.4, .4, STEAM, { up: .8, buoy: .5 }); return; }
    if (ev.tool === 'c4') { puff(p, 1, .05, .2, .14, .3, .5, .35); return; }
    chips(p, 7 + k * 34, 2.4 + k * 7, .035 + k * .05, n);
    sparks(p, 3 + k * 16, 3 + k * 6, n, .8);
    puff(p, 2.5 + k * 8, .1 + k * .35, .5 + k * 1.6, .28 + k * .75, .7 + k * 1.3, 1.3 + k * 1.6, .62, null, { vx: n[0] * (1 + k * 3), vy: n[1] * (1 + k * 3), vz: n[2] * (1 + k * 3), drag: 2.6 });
    if (k > .8) { glow.add(RING, p[0], p[1], p[2], 0, 0, 0, .4, 1.1, .95, .75, .3, 16); groundE += .5; }
    addShake(.04 + k * k * .5, p);
  }
  function cut(pts) {
    if (!pts || !pts.length) return; const n = Math.min(pts.length, 10);
    for (let i = 0; i < n; i++) { const p = pts[Math.floor(i * pts.length / n)]; sparks(p, 7, 4.5, null, 1.3); if (R() < .5) puff(p, .8, .05, .25, .2, .5, 1.1, .3, STEAM, { up: .7, buoy: .5 }); }
    const m = pts[pts.length >> 1]; glow.add(FLASH, m[0], m[1], m[2], 0, 0, 0, .55, 4, 1.7, .5, .12);
  }
  function blast(ev, crowd = 1) {
    idle = 0; volume.flash(ev.p, Math.min(1.6, .5 + (ev.k ?? .6))); const p = ev.p, k = Math.max(.15, ev.k ?? .6), r = Math.max(1, ev.r || 3) * (.55 + k * .35), q = r / 3;
    glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, r * 2.6, 9, 6, 3, .13, r * 6);
    glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, r * 1.2, 5, 2, .5, .42, 0);
    glow.add(RING, p[0], p[1], p[2], 0, 0, 0, r * .4, .9, .8, .68, .36, r * 11);
    if (p[1] < 5) glow.add(GROUND, p[0], .12, p[2], 0, 0, 0, r * .5, .55, .48, .4, .5, r * 11);
    puff(p, 9 * Math.min(1.5, q + .3), r * .22, 5.5 * q + 1, r * .34, r * 1.0, 1.0, .95, CHAR, { heat: 1.05, drag: 4.2, up: 2, fade: .02 }); // fireball that burns out to grey
    puff(p, 8 * crowd, r * .3, 4 * q + 1, r * .36, r * .55, 3.4, .72, SOOT, { drag: 2.8, buoy: .9, up: 2.4, fade: .1 });
    puff(p, 13 * crowd, r * .5, 8 * q + 2, r * .42, r * .6, 5, .8, null, { drag: 2.5, up: 2, buoy: .08, fade: .07 });
    sparks(p, 46 * Math.min(1.4, q), 13 + 8 * k, null, 1.5);
    chips(p, 60 * crowd * Math.min(1.6, q), 11 + 8 * k, .085, null, 1.3);
    if (p[1] < 9) groundRing(p[0], p[2], r * .5, 9 * q + 4, 12 * crowd, r * .5, .55);
    addShake((.55 + k * .8) * crowd, p);
  }
  /** Petrol. A wide, rolling fireball that climbs and turns to black smoke, burning scraps on long arcs, and a fire that stays. Drawn with the same
   *  puffs as everything else, so with volumetric smoke switched on it is a real volume. */
  const trails = [];
  function fuel(ev) {
    const p = ev.p, big = ev.fuel > 1, r = ev.r || 7; idle = 0; volume.flash([p[0], p[1] + r * .4, p[2]], big ? 2.4 : 1.4);
    glow.add(FLASH, p[0], p[1] + 1, p[2], 0, 0, 0, r * 2.2, 11, 7, 3, .16, r * 7); glow.add(FLASH, p[0], p[1] + r * .4, p[2], 0, 2, 0, r * 1.5, 6, 2.6, .7, big ? 1.1 : .6, r * .6);
    glow.add(RING, p[0], p[1] + .5, p[2], 0, 0, 0, r * .4, 1.3, 1, .7, .42, r * 8); glow.add(GROUND, p[0], .14, p[2], 0, 0, 0, r * .5, .9, .6, .35, .8, r * 8); groundRing(p[0], p[2], r * .5, r * 1.5, 16 + r, r * .32, .6);
    const n = Math.round((big ? 58 : 24) * (.5 + .5 * T.k)); // the ball: hot inside, rolling outwards and up
    for (let i = 0; i < n; i++) { const a = R() * 6.283, u = Math.sqrt(R()), v = (big ? 11 : 8) * u, up = rr(3, big ? 15 : 9) * (1.15 - u * .7); smoke.add(p[0] + Math.cos(a) * u * r * .25, p[1] + R() * r * .2, p[2] + Math.sin(a) * u * r * .25, Math.cos(a) * v, up, Math.sin(a) * v, r * rr(.13, .24), r * rr(.16, .3), rr(1.5, big ? 3.6 : 2.4), .97, CHAR, 1.9, 1.7, rr(1.9, 2.7), 0, .02); }
    for (let i = 0; i < n * .5; i++) { const a = R() * 6.283, v = rr(1, 5); smoke.add(p[0] + S() * r * .3, p[1] + rr(.1, .5) * r, p[2] + S() * r * .3, Math.cos(a) * v, rr(3, 9), Math.sin(a) * v, r * rr(.12, .22), r * rr(.16, .28), rr(3.5, big ? 8 : 5), .7, SOOT, 1.1, .9, 0, 0, .12); }
    sparks(p, big ? 130 : 60, big ? 26 : 17, null, 2.2); chips(p, big ? 90 : 40, big ? 19 : 13, .1, null, 1.5); addShake(big ? 1.1 : .6, p); groundE += big ? 8 : 3;
    for (let i = 0; i < Math.round((big ? 16 : 5) * (.6 + .4 * T.k)); i++) { const a = R() * 6.283, v = rr(7, big ? 20 : 12); trails.push({ p: [p[0], p[1] + 1, p[2]], v: [Math.cos(a) * v, rr(9, big ? 23 : 14), Math.sin(a) * v], t: rr(2.4, 4.5), e: R() }); }
    fires.push({ p: [p[0], .3, p[2]], t: big ? 26 : 13, e: 0, w: big ? 3.2 : 1 }); if (fires.length > 5) fires.shift();
  }
  /** burning scraps drag fire and smoke behind them and go on burning for a moment where they land */
  function fly(dt) {
    for (let i = trails.length - 1; i >= 0; i--) { const q = trails[i]; if ((q.t -= dt) <= 0) { trails.splice(i, 1); continue; } if (q.p[1] > .25 || q.v[1] > 0) { q.v[1] -= 9.8 * dt; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; if (q.p[1] < .2) { q.p[1] = .2; q.v = [0, 0, 0]; sparks(q.p, 8, 4, null, 1); } }
      q.e += dt * 26 * (.5 + .5 * T.k); while (q.e > 1) { q.e--; const l = q.v[1] ? 1 : .6; smoke.add(q.p[0], q.p[1], q.p[2], q.v[0] * .15 + S() * .4, q.v[1] * .1 + 1, q.v[2] * .15 + S() * .4, rr(.22, .45) * l, .7, rr(.4, .8), .9, CHAR, 1.6, 1, 1.7, 0, .03); if (R() < .35) smoke.add(q.p[0], q.p[1], q.p[2], S() * .4, .8, S() * .4, .3, .9, rr(1.4, 2.6), .45, SOOT, 1, .4, 0, 0, .15); } }
  }
  /** smoke kicked up around the muzzle, just below the lens */
  function muzzle(o, d) {
    const cam = world.three.camera; v0.set(0, -1, 0).applyQuaternion(cam.quaternion); const tan = Math.tan((cam.fov || 22) * Math.PI / 360), D = 12, h = D * tan;
    const p = [o[0] + d[0] * D + v0.x * h * 1.0, o[1] + d[1] * D + v0.y * h * 1.0, o[2] + d[2] * D + v0.z * h * 1.0];
    if (p[1] < 1) return;
    glow.add(FLASH, p[0], p[1], p[2], 0, 0, 0, h * .8, 5, 2.6, .9, .12);
    for (let i = 0; i < 6; i++) smoke.add(p[0] + S() * h * .3, p[1] + S() * h * .1, p[2] + S() * h * .3, d[0] * rr(1, 7) + S() * .4, rr(.1, .7), d[2] * rr(1, 7) + S() * .4, h * rr(.12, .26), h * .5, rr(.35, .8), .42, STEAM, 3, .3, 0, 0, .03, 1);
    shake += .16;
  }

  // -- turning merged cells into particles -------------------------------------------------------
  function flush() {
    if (!cells.size) return;
    let list = [...cells.values()]; cells.clear();
    // Only real events keep a cloud alive. Once nothing big has happened for a while, the grinding of a settling pile stops feeding it.
    for (const c of list) if (c.m > .42 && c.kind !== K_CRACK && c.kind !== K_WET) big++;
    if (big > 3) idle = 0; // a lone slab shifting still puffs, but does not hold the whole cloud up
    if (idle > 1.2 && smoke.n > 50) list = list.filter(c => c.kind === K_WET || c.kind === K_BALL || c.m > .3 || R() < .25);
    if (!list.length) return;
    if (list.length > T.cells) { list.sort((a, b) => b.s * (b.kind === K_CRACK ? .4 : 1) - a.s * (a.kind === K_CRACK ? .4 : 1)); }
    const N = Math.min(list.length, T.cells), crowd = Math.min(1, 6 / Math.max(6, N) + .3);
    // sustained collapse: a steady trickle of thinner puffs, so the breaking pieces stay in view
    budgeted = true; thin = .45 + .55 * Math.min(1, tokens / (T.rate * .6));
    for (let i = 0; i < N; i++) {
      const c = list[i], p = c.p, s = Math.min(1.8, c.m + (c.s - c.m) * .25), v = c.v.map(x => x / c.n);
      switch (c.kind) {
        case K_DUST: puff(p, (1 + s * 3.4) * crowd, .5 + s, .5 + s * 1.2, .55 + s * 1.25, .6 + s * 1.0, 2.6 + s * 3, .34 + s * .26, null, { vx: v[0] * .5, vy: v[1] * .35, vz: v[2] * .5, buoy: .06 }); break;
        case K_POW: puff(p, (2 + s * 5) * crowd, .35 + s * .5, 1.2 + s * 2.4, .5 + s * 1.0, .9 + s * 1.3, 2.4 + s * 3, .72, null, { up: 1, drag: 2.4 }); chips(p, 4 + s * 12, 2 + s * 3, .05 + s * .03, null); break;
        case K_IMP:
          if (s < .08) break;
          puff(p, (.6 + s * 3.5) * crowd, .3 + s, .6 + s * 2, .4 + s * 1.3, .6 + s * 1.3, 2 + s * 3, .3 + s * .35, null, { drag: 2, ground: p[1] < 2 ? 1 : 0 });
          chips(p, s * 13, 1.5 + s * 4, .045 + s * .05, null);
          if (s > .55 && p[1] < 2.5) groundRing(p[0], p[2], 1 + s, 3 + s * 4, 6 * crowd, 1 + s * 1.1, .42);
          if (jolt > 0) { const a = s * s * .16; jolt -= a; addShake(a, p); } break;
        case K_WET: spray(p, s, c.v, c.n); break;
        case K_BALL: puff(p, 3 + s * 8, .4, 1.5 + s * 4, .5 + s * .9, 1 + s * 1.2, 2 + s * 2, .66, null, { drag: 2.6 }); chips(p, 10 + s * 34, 4 + s * 9, .06 + s * .04, null); if (p[1] > .6) sparks(p, 6 + s * 22, 5 + s * 9, null, 1); addShake(.1 + s * .5, p); break;
        case K_CRACK: puff(p, .5 + s * 1.6, .2, .5 + s, .2 + s * .35, .4, 1.1 + s, .45, null, { vy: -.4 }); if (s > .25) chips(p, 1 + s * 5, 1.2 + s * 2, .035 + s * .03, null); break;
      }
    }
    budgeted = false;
    for (let i = N; i < list.length; i++) if (list[i].p[1] < 4) groundE += list[i].s * .12;
  }
  /** a lot of mass meeting the street: let the dust wave travel out in a few pulses */
  function collapseDust(dt) {
    ringCd -= dt; groundE *= Math.exp(-1.1 * dt);
    if (groundE > 1.6 && ringCd <= 0) {
      const e = Math.min(1, groundE / 14), ring = .5 + e * 1.0; ringCd = .34 - e * .1;
      groundRing(S() * 2, S() * 2, 8 + e * 4, 4 + e * 9, 10 + e * 13, 1.7 + e * 2.1, .42 + e * .24);
      if (e > .35) puff([S() * 6, 1.5 + e * 1.5, S() * 6], 1 + e * 2.5, 3 + e * 2, 1 + e * 1.5, 1.8 + e * 1.6, 1 + e, 5 + e * 3, .32 + e * .15, null, { up: .8 + e, drag: .8, buoy: .08, fade: .4 });
      groundE *= .62; if (jolt > 0) { jolt -= e * .2; shake += e * .2 * ring; }
    }
  }

  let quake = null, qAmp = 0;
  function quakeDust(t) { // the street shivers: low dust along the plot, grit sifting off the building
    if (!quake) return; const a = qAmp * (.5 + .7 * Math.min(1, quake.res || 0));
    if (R() < t * 16 * a) { const g = R() * 6.283, r = rr(9, 20); puff([Math.cos(g) * r, .3, Math.sin(g) * r], 2, 1.4, .5, .5 + a, .7, 1.8, .34, null, { up: .5, ground: 1 }); }
    if (a > .3 && R() < t * 10 * a) puff([S() * 7, rr(3, 22), S() * 7], 1, .6, .3, .3, .4, 1.6, .3, null, { vy: -.8, buoy: -.4 });
    if (a > .45 && R() < t * 8) chips([S() * 9, .1, S() * 9], 3, 2.4, .05, null, 1.4);
  }
  const volume = createVolume(world, smoke, sun);
  if (world.addPass) world.addPass(volume);
  const api = {
    event, volume,
    /** 'classic' (cards) or 'volumetric'; onFail is called if this device cannot hold it */
    setSmoke(mode, onFail) { if (onFail) volume.onFail = onFail; volume.enable(mode === 'volumetric' && !!world.addPass, tierName === 'low' ? 1 : 0); },
    /** 0 off .. 1 full */
    setShake(v) { shakeAmount = v; },
    /** stats.quake while the shaker runs, else null */
    setQuake(q, amp) { quake = q; qAmp = amp || 0; },
    muzzle(o, d) { muzzle(o, d); },
    setTimeScale(s) { scale = s; },
    setLoadView(b) { dimTo = b ? .17 : 1; },
    setQuality(q) { tierName = q; if (volume.active) volume.enable(true, q === 'low' ? 1 : 0); T = TIER[q] || TIER.med; smoke.limit = T.smoke; smoke.fillBudget = T.fill; glow.limit = T.glow; crumbs.limit = T.crumbs; glass.limit = T.glass; glass.perFrame = T.panes;
      smoke.n = Math.min(smoke.n, T.smoke); glow.n = Math.min(glow.n, T.glow); crumbs.head %= T.crumbs; glass.head %= T.glass; },
    /** dt is real seconds; the effects follow the game's time scale themselves */
    update(dt) {
      // follow the wall clock even when frames are long, or dust would outlast the collapse on slow devices
      const now = performance.now(); if (lastNow) dt = Math.min(.3, Math.max(dt, (now - lastNow) / 1000)); lastNow = now;
      tokens = Math.min(T.rate * .6, tokens + T.rate * dt); jolt = Math.min(.5, jolt + dt * .45); readSun(); idle += dt * Math.max(.4, scale); big *= Math.exp(-dt * 1.3); smoke.hurry = 1 + Math.min(2.2, Math.max(0, idle - 1.6) * .7) * Math.min(1, Math.max(0, smoke.n - 40) / 90); // the air clears within a few seconds of the last strong event
      dim += (dimTo - dim) * Math.min(1, dt * 7); smoke.uni.uTone.value = .45 + .55 * dim; smoke.uni.dim.value = glass.uni.dim.value = dim;
      const t = dt * Math.max(0, scale === 0 ? 0 : .25 + scale * .75); // dust runs a touch quicker than slow-mo concrete
      recent *= Math.exp(-dt * 1.6); flushBlasts(); quakeDust(t); if (t > 0) { burn(t); fly(t); } flush(); collapseDust(t); time += t;
      const cam = world.three.camera; cam.updateMatrixWorld();
      if (t > 0) for (let n = Math.ceil(t / .05), i = 0; i < n; i++) { crumbs.update(t / n); glass.update(t / n); glow.update(t / n); }
      smoke.update(t, cam, time); smoke.uni.uVol.value = volume.cards ? 0 : 1; volume.update(t, dim);
      crumbs.mesh.material.color.setScalar(.15 + .85 * dim); if (dim < .5) crumbs.mesh.count = Math.ceil(crumbs.count * .35); // load view: keep the structure readable
      // The camera gets used to it: a hit out of the quiet lands in full, what follows is felt less and less, and a long rumble is only a tremble.
      calm = Math.min(1, calm + dt * .22);
      if (shake > .012 && world.shake) { const hit = Math.min(1, shake), out = hit * (hit > .35 ? .3 + .7 * calm : calm * calm) * shakeAmount, now = world.shaking || 0; calm = Math.max(0, calm - hit * .55); if (out > now) world.shake(out - now); } shake = 0;
    },
    clear() { cells.clear(); fires.length = 0; trails.length = 0; blasts.length = 0; quake = null; groundE = 0; shake = 0; smoke.clear(); glow.clear(); crumbs.clear(); glass.clear(); },
    get counts() { return { smoke: smoke.n, idle, fill: smoke.fill, glow: glow.n, crumbs: crumbs.count, glass: glass.count, moving: crumbs.act.length + glass.act.length }; },
  };
  api.setQuality('high');
  return api;
}
