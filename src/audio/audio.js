// Dead Load - fully synthesised sound. Everything percussive is rendered once into small
// AudioBuffers (in idle slices after unlock), so playing a hit costs one BufferSource + gain.
// createAudio() -> { unlock, event, update(dt,stats), setMuted, ui(name) }, plus setView(camera), setTimeScale(s).

const R = Math.random, rr = (a, b) => a + R() * (b - a), TAU = Math.PI * 2;

import { withType } from '../fx/things.js';
export function createAudio() {
  let ctx = null, master, dry, wet, muted = false, SR = 32000, view = null, scale = .6, hidden = false;
  const bank = {}, last = {}, voices = []; const MAXV = 30;
  let rumble, rumbleE = 0, ambience, drone, cutter, whoosh, lance, quakeL, motor, lanceOn = 0, tense = 0, roar, surf, lap, dripT = 1, fire, fireT = 0, metal = false, alarms = [], creakT = 1.2, birdT = 4, patter = 0, patterT = 0, strain = 0, prevBall = null, prevStand = 1;

  // ---- offline synthesis ------------------------------------------------------------------------
  const make = (sec, fn) => { const n = Math.floor(sec * SR), b = ctx.createBuffer(1, n, SR), d = b.getChannelData(0); fn(d, n); norm(d); return b; };
  function norm(d) { let m = 1e-6; const n = d.length; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const k = .95 / m; for (let i = 0; i < n; i++) d[i] *= k; for (let i = 0, f = Math.min(400, n); i < f; i++) d[n - 1 - i] *= i / f; }
  /** one-pole low-pass; kf returns the cutoff at time t */
  const lp = (d, kf) => { let y = 0; for (let i = 0; i < d.length; i++) { const k = 1 - Math.exp(-TAU * (typeof kf === 'number' ? kf : kf(i / SR)) / SR); y += (d[i] - y) * k; d[i] = y; } return d; };
  const mode = (d, f, a, dec, at = 0) => { const s0 = Math.floor(at * SR), w = TAU * f / SR, ph = R() * 6; for (let i = s0; i < d.length; i++) { const t = (i - s0) / SR; if (t > dec * 6) break; d[i] += Math.sin(w * (i - s0) + ph) * a * Math.exp(-t / dec); } };
  const noise = (d, a, dec, at = 0, hold = 0) => { const s0 = Math.floor(at * SR); for (let i = s0; i < d.length; i++) { const t = (i - s0) / SR; d[i] += (R() * 2 - 1) * a * (t < hold ? 1 : Math.exp(-(t - hold) / dec)); } };
  /** resonator: 2-pole band-pass applied to an excitation, summed into out */
  const reso = (x, out, f, bw, g) => { const r = Math.exp(-Math.PI * bw / SR), c = 2 * r * Math.cos(TAU * f / SR), a = (1 - r * r) * g; let y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const y = a * x[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] += y; } };

  const RECIPES = {
    // sledge on concrete: dull body, a hard tick, then grit
    hammer: [4, () => make(.5, d => { const f = rr(82, 118); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * (f * t + 26 * (1 - Math.exp(-t * 38)) / 38)) * Math.exp(-t / .06) * 1.1; } const n = new Float32Array(d.length); noise(n, 1, .035); lp(n, 2300); const g = new Float32Array(d.length); for (let k = 0; k < 26; k++) noise(g, rr(.05, .2), .004, rr(.03, .32)); for (let i = 0; i < d.length; i++) d[i] += n[i] * 1.5 + g[i] * .32; mode(d, rr(760, 1200), .18, .018); mode(d, rr(1900, 2700), .1, .01); })],
    // brittle snap: several clicks in quick succession through short concrete modes
    crack: [6, () => make(.42, d => { const x = new Float32Array(d.length); let t = 0; const n = 3 + (R() * 5 | 0); for (let k = 0; k < n; k++) { noise(x, rr(.4, 1) * (k ? .6 : 1), rr(.002, .008), t); t += rr(.006, .05); } for (let k = 0; k < 6; k++) reso(x, d, rr(260, 3100), rr(60, 260), rr(.5, 1)); for (let i = 0; i < d.length; i++) d[i] += x[i] * .3; lp(d, 5200); })],
    // slab meets ground
    thud: [5, () => make(.95, d => { const f = rr(38, 60); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * (f * t + 30 * (1 - Math.exp(-t * 26)) / 26)) * Math.exp(-t / .17); } const n = new Float32Array(d.length); noise(n, 1, .16); lp(n, t => 200 + 1500 * Math.exp(-t * 16)); for (let i = 0; i < d.length; i++) d[i] += n[i] * 2.1; for (let k = 0; k < 12; k++) noise(d, rr(.03, .1), .006, rr(.05, .6)); })],
    // C4: crack of the shock, sub drop, long crumbling tail
    boom: [3, () => make(3.4, d => { const f = rr(30, 38); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * (f * t + 95 * (1 - Math.exp(-t * 15)) / 15)) * Math.exp(-t / .42) * 1.25; } const n = new Float32Array(d.length); noise(n, 1, .5, 0, .025); lp(n, t => 90 + 6500 * Math.exp(-t * 11)); const m = new Float32Array(d.length); noise(m, 1, .9, .05); lp(m, 170); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.tanh((d[i] + n[i] * 1.7 + m[i] * 2.2 * (.6 + .4 * Math.sin(t * 17 + Math.sin(t * 9) * 2))) * 1.7); } })],
    cannon: [2, () => make(1.7, d => { for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * (44 * t + 130 * (1 - Math.exp(-t * 24)) / 24)) * Math.exp(-t / .2); } const n = new Float32Array(d.length); noise(n, 1, .2, 0, .012); lp(n, t => 130 + 4200 * Math.exp(-t * 20)); for (let i = 0; i < d.length; i++) d[i] = Math.tanh((d[i] + n[i] * 1.8) * 1.6); })],
    // whole pane going: noise burst + a cloud of inharmonic pings
    glass: [5, () => make(1.15, d => { const x = new Float32Array(d.length); noise(x, .55, .045); for (let i = 1, p = 0; i < x.length; i++) { const v = x[i]; x[i] = v - p; p = v; } d.set(x); for (let k = 0; k < 44; k++) { const t = Math.pow(R(), 2.1) * .8, f = rr(2100, 9200); mode(d, f, rr(.05, .3) * (1 - t * .8), rr(.012, .07), t); if (R() < .4) mode(d, f * 1.52, .08, .03, t); } })],
    tinkle: [6, () => make(.35, d => { for (let k = 0; k < 6; k++) mode(d, rr(3000, 10500), rr(.2, .6), rr(.01, .06), k ? rr(0, .22) : 0); })],
    pebble: [6, () => make(.3, d => { for (let k = 0; k < 6; k++) { const t = rr(0, .22); noise(d, rr(.2, .6), .0035, t); mode(d, rr(700, 2600), rr(.2, .5), .009, t); } lp(d, 4600); })],
    clang: [3, () => make(1.9, d => { const f = rr(105, 140); [1, 1.52, 2.76, 3.41, 5.4, 6.7, 8.93].forEach((q, i) => mode(d, f * q, .8 / (1 + i * .55), 1.0 / (1 + i * .5))); noise(d, .7, .012); lp(d, 3600); })],
    // Stick-slip friction: an accelerating/decelerating pulse train excites wooden, steel and
    // concrete resonances. This is the building talking.
    creak: [7, k => make(rr(1.1, 2.3), (d, n) => { const x = new Float32Array(n), dur = n / SR, r0 = rr(18, 46), r1 = r0 * rr(1.4, 3.4), up = R() < .5; let ph = 0, jit = 1; for (let i = 0; i < n; i++) { const u = i / n, e = Math.sin(Math.PI * Math.pow(u, .7)), rate = (up ? r0 + (r1 - r0) * u : r1 + (r0 - r1) * u) * (1 + .22 * Math.sin(u * dur * 7 + k)); ph += rate * jit / SR; if (ph >= 1) { ph -= 1; jit = rr(.72, 1.35); const a = e * rr(.35, 1); for (let j = 0; j < 14 && i + j < n; j++) x[i + j] += a * (1 - j / 14); } x[i] += (R() * 2 - 1) * .015 * e; } const base = rr(95, 210); [1, 1.93, 2.71, 4.1, 5.63, 7.9, 11.2].forEach((q, i) => reso(x, d, base * q * rr(.95, 1.06), 9 + i * 13, 1 / (1 + i * .22))); lp(d, 2600); })],
    // slow, very low bending groan of loaded steel and slab: detuned saws through moving formants
    groan: [5, k => make(rr(2.6, 4.2), (d, n) => { const x = new Float32Array(n), f0 = rr(42, 66), bend = (R() < .6 ? -1 : 1) * rr(.12, .32); let p1 = 0, p2 = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = i / n, f = f0 * (1 + bend * u * u + .025 * Math.sin(t * 5.2 + k) + .012 * Math.sin(t * 13)); p1 = (p1 + f / SR) % 1; p2 = (p2 + f * 1.507 / SR) % 1; const e = Math.pow(Math.sin(Math.PI * Math.pow(u, .6)), 1.4), rough = .62 + .38 * Math.sin(TAU * t * (9 + 13 * u) + 2 * Math.sin(t * 6)); x[i] = ((p1 * 2 - 1) + (p2 * 2 - 1) * .55 + (R() * 2 - 1) * .16) * e * rough; } [[f0 * 2.02, 9, 1.3], [f0 * 3.1, 14, 1], [f0 * 4.9, 22, .8], [f0 * 7.3, 40, .5], [f0 * 12, 90, .3]].forEach(m => reso(x, d, ...m)); for (let i = 0; i < n; i++) d[i] += x[i] * .05; lp(d, 1500); })],
    // rebar parting
    // shackle and hook seating on steel
    clank: [3, () => make(.5, d => { const f = rr(420, 620); [1, 1.63, 2.41, 3.9, 5.2].forEach((q, i) => mode(d, f * q, .8 / (1 + i * .6), .09 / (1 + i * .3))); [1, 1.7, 2.9].forEach(q => mode(d, f * .8 * q, .5, .05, .085)); noise(d, .8, .006); lp(d, 5200); })],
    // a bucket the size of a house landing: sub thump, then a long hollow bell that beats against itself
    bucket: [1, () => make(4.6, d => { for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * (36 * t + 60 * (1 - Math.exp(-t * 20)) / 20)) * Math.exp(-t / .3) * 1.5; } [54, 55.1, 88, 89.4, 133, 171, 236, 241, 318, 447, 612, 905].forEach((f, i) => mode(d, f, .9 / (1 + i * .22), 1.9 / (1 + i * .3))); noise(d, 1.1, .03); [.34, .52, .63].forEach((t, i) => { mode(d, 88, .4 / (1 + i), .5, t); mode(d, 318, .3 / (1 + i), .16, t); noise(d, .35 / (1 + i), .012, t); }); lp(d, t => 500 + 3600 * Math.exp(-t * 3)); })],
    // body of water slapping a wall, then the spray coming down
    splash: [5, () => make(rr(1.1, 1.7), d => { const n = new Float32Array(d.length); noise(n, 1, .22, 0, .03); lp(n, t => 300 + 5200 * Math.exp(-t * 5)); for (let i = 0; i < d.length; i++) d[i] = n[i] * Math.min(1, i / SR * 60); const h = new Float32Array(d.length); noise(h, .2, .4, .12); for (let i = 1, q = 0; i < h.length; i++) { const x = h[i]; d[i] += (x - q) * .5 * (.5 + .5 * R()); q = x; } for (let k = 0; k < 9; k++) mode(d, rr(320, 1500), rr(.05, .14), rr(.012, .03), rr(.1, .9)); })],
    // one drop into a puddle: the pitch of the bubble rises
    drip: [6, () => make(.16, d => { const f = rr(620, 1250); let p = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; p += f * (1 + t * 9) / SR; d[i] = Math.sin(TAU * p) * Math.exp(-t / .028) * Math.min(1, t * 900); } })],
    // sheet metal folding, with the windows going at the same time
    crunch: [4, () => make(.9, d => { const x = new Float32Array(d.length); for (let k = 0; k < 9; k++) noise(x, rr(.3, 1), rr(.01, .05), rr(0, .32)); for (let k = 0; k < 8; k++) reso(x, d, rr(190, 2300), rr(40, 160), rr(.4, 1)); mode(d, rr(70, 95), 1, .07); lp(d, t => 1400 + 3600 * Math.exp(-t * 5)); })],
    // horn, or a cheap siren. Nobody ever comes to turn it off
    alarm: [2, k => make(6.5, d => { let p = 0, q = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, u = (t % .74) / .74, f = k ? 620 + 520 * (1 - Math.abs(2 * ((t * 1.7) % 1) - 1)) : 415; p += f / SR; q += f * 1.26 / SR; const on = k ? 1 : u < .5 ? Math.min(1, u * 60, (.5 - u) * 60) : 0; d[i] = (Math.sign(Math.sin(TAU * p)) + Math.sign(Math.sin(TAU * q)) * .7) * on * Math.min(1, (6.5 - t) * 1.5); } lp(d, 2100); })],
    // a trunk going, then a crown of leaves hitting the street
    timber: [3, () => make(1.5, d => { const x = new Float32Array(d.length); for (let k = 0; k < 6; k++) noise(x, rr(.4, 1), .004, k * k * .012); for (let k = 0; k < 5; k++) reso(x, d, rr(300, 1500), rr(60, 160), .9); const n = new Float32Array(d.length); let y = 0; for (let i = 0; i < n.length; i++) { const t = i / SR, w = R() * 2 - 1; n[i] = (w - y) * .3 * Math.min(1, t * 6) * Math.exp(-t / .4) * (.4 + .6 * R()); y = w; } for (let i = 0; i < d.length; i++) d[i] += n[i]; })],
    // a loaded beam giving way: long, low and wandering, with the ring of a big plate in it
    moan: [5, k => make(rr(1.8, 3.2), (d, n) => { const x = new Float32Array(n), f0 = rr(58, 96), up = R() < .4 ? 1 : -1; let a = 0, b = 0; for (let i = 0; i < n; i++) { const u = i / n, t = i / SR, f = f0 * (1 + up * .28 * u * u + .04 * Math.sin(t * 3.1 + k) + .02 * Math.sin(t * 17)); a += f / SR; b += f * 2.41 / SR; const e = Math.pow(Math.sin(Math.PI * Math.pow(u, .55)), 1.4); x[i] = ((a % 1) * 2 - 1 + .5 * Math.sin(TAU * b) + (R() - .5) * .3) * e; } for (const [f, w, g] of [[210, 22, 1], [347, 18, .9], [598, 20, .7], [913, 26, .45], [1490, 40, .25]]) reso(x, d, f * rr(.92, 1.08), w, g); })],
    // a bolt or weld letting go far up in the frame
    ping: [6, () => make(1.6, d => { const f = rr(780, 1900); [1, 1.48, 2.76, 3.93, 5.4].forEach((q, i) => { mode(d, f * q, .8 / (1 + i * .9), .42 / (1 + i * .6)); mode(d, f * q * 1.004, .5 / (1 + i * .9), .4 / (1 + i * .6)); }); noise(d, .5, .003); lp(d, 7000); })],
    // plate steel ripping: a shriek made of many small tears, then the snap
    tear: [4, () => make(rr(.8, 1.2), (d, n) => { const x = new Float32Array(n), end = n * .68; let p = 0; for (let i = 0; i < end; i++) { const u = i / end; p += (70 + 240 * u * u) / SR; if (p > 1) { p -= rr(.8, 1.2); const a = rr(.4, 1) * (.35 + .65 * u); for (let j = 0; j < 40 && i + j < n; j++) x[i + j] += (R() * 2 - 1) * a * (1 - j / 40); } } noise(x, 1.5, .02, end / SR); for (let k = 0; k < 7; k++) reso(x, d, rr(420, 3300), rr(30, 110), rr(.4, 1)); [310, 742, 1180].forEach(f => mode(d, f * rr(.9, 1.1), .6, .16, end / SR)); lp(d, 6200); })],
    twang: [3, () => make(1.0, d => { const f = rr(240, 420); [1, 2.02, 3.05, 4.13, 5.3].forEach((q, i) => mode(d, f * q, .7 / (1 + i), .35 / (1 + i * .5))); noise(d, .6, .006); })],
    thunk: [2, () => make(.14, d => { mode(d, 210, 1, .022); noise(d, .3, .006); lp(d, 1900); })],
    // interface: relay clicks and a stamped key
    click: [2, () => make(.05, d => { noise(d, .8, .0016); mode(d, 1700, .5, .005); lp(d, 5200); })],
    key: [2, () => make(.09, d => { mode(d, 330, .9, .013); noise(d, .7, .0024); mode(d, 2100, .22, .005, .032); noise(d, .25, .002, .032); lp(d, 4200); })],
    chirp: [4, () => make(.34, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = (t % .085) / .085, on = t < .29 ? Math.sin(Math.PI * u) : 0; p += (4300 + 1500 * Math.sin(u * 5 + 1) - 900 * t) / SR; d[i] = Math.sin(TAU * p) * on * on; } })],
  };
  const LOOPS = {
    brown: () => make(3, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { y = y * .996 + (R() * 2 - 1) * .06; d[i] = y; } seam(d); }),
    white: () => make(2, d => { for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; seam(d); }),
  };
  function seam(d) { const n = d.length, f = 3000; for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; } d.copyWithin(0, f); }
  function impulse() { // open city square: a few hard facade slaps, then a diffuse tail
    const n = Math.floor(SR * 2.3), b = ctx.createBuffer(2, n, SR);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / SR; y += ((R() * 2 - 1) - y) * (.5 * Math.exp(-t * 1.4) + .05); d[i] = y * Math.exp(-t / .5) * .35 * Math.min(1, t * 14); }
      for (const [t, a] of [[.043, .5], [.089, .42], [.137, .3], [.21, .26], [.33, .2], [.49, .12]]) { const s = Math.floor((t + c * .007) * SR); for (let j = 0; j < 90; j++) d[s + j] += a * (R() * 2 - 1) * (1 - j / 90); } }
    return b;
  }

  // ---- playback ----------------------------------------------------------------------------------
  function place(p) { // screen-space pan and gentle distance loss
    if (!p || !view) return [0, 1];
    const e = view.matrixWorldInverse.elements, x = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], z = -(e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]), h = z / view.projectionMatrix.elements[0];
    const c = view.position, ref = Math.hypot(c.x, c.y, c.z) || 60; return [Math.max(-.8, Math.min(.8, x / Math.max(h, 1) * .7)), Math.min(1.3, ref / Math.max(ref * .4, z))];
  }
  /** o: gap (min seconds between same-name voices), send (reverb 0..1), rate, lp, delay */
  function play(name, gain, o = {}) {
    if (!ctx || muted || !bank[name] || ctx.state !== 'running' || gain < .004) return;
    const t = ctx.currentTime, key = o.key || name; if (t - (last[key] || -9) < (o.gap ?? .03)) return; last[key] = t;
    for (let i = voices.length; i--;) if (voices[i].end < t) voices.splice(i, 1);
    if (voices.length >= MAXV) { let w = 0; for (let i = 1; i < voices.length; i++) if (voices[i].g < voices[w].g) w = i; if (voices[w].g > gain) return; try { voices[w].s.stop(); } catch {} voices.splice(w, 1); }
    const set = bank[name], s = ctx.createBufferSource(), g = ctx.createGain(), [pan, att] = place(o.p); s.buffer = set[(R() * set.length) | 0]; s.playbackRate.value = o.rate || rr(.9, 1.1);
    const G = gain * att; g.gain.value = G; let n = s;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
    n.connect(g); let out = g; if (ctx.createStereoPanner && pan) { out = ctx.createStereoPanner(); out.pan.value = pan; g.connect(out); }
    out.connect(o.ui ? master : dry); if (o.send) { const w = ctx.createGain(); w.gain.value = o.send; out.connect(w); w.connect(wet); }
    s.start(t + (o.delay || 0)); voices.push({ s, g: G, end: t + (o.delay || 0) + s.buffer.duration / s.playbackRate.value });
  }
  function loop(buf, type, freq, q = .7) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - 3000 / SR; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(dry); s.start(0, R() * 1.5); return { s, f, g }; }
  const to = (param, v, tc = .08) => param.setTargetAtTime(v, ctx.currentTime, tc);

  function build() {
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3.2; comp.attack.value = .006; comp.release.value = .22;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .09;
    master = ctx.createGain(); master.gain.value = muted ? 0 : .9; master.connect(comp); comp.connect(lim); lim.connect(ctx.destination);
    dry = ctx.createGain(); dry.connect(master); wet = ctx.createGain(); const cv = ctx.createConvolver(), keep = SR; SR = ctx.sampleRate; cv.buffer = impulse(); SR = keep; /* convolvers insist on the context rate */ wet.connect(cv); const wg = ctx.createGain(); wg.gain.value = .75; cv.connect(wg); wg.connect(master);
    const brown = LOOPS.brown(), white = LOOPS.white();
    rumble = loop(brown, 'lowpass', 90); ambience = loop(brown, 'bandpass', 420, .35); const air = loop(white, 'bandpass', 900, .3); to(ambience.g.gain, .05, 1.5); to(air.g.gain, .006, 1.5);
    drone = loop(brown, 'bandpass', 62, 7); whoosh = loop(white, 'bandpass', 260, 1.3); cutter = loop(white, 'bandpass', 3400, 2.2);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), og = ctx.createGain(), of = ctx.createBiquadFilter(); o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 118; o2.frequency.value = 237.3; of.type = 'lowpass'; of.frequency.value = 1300; og.gain.value = 0; o1.connect(of); o2.connect(of); of.connect(og); og.connect(dry); o1.start(); o2.start(); cutter.og = og; cutter.o1 = o1;
    lance = loop(white, 'bandpass', 2100, .5); lance.lo = loop(brown, 'lowpass', 420); quakeL = loop(brown, 'lowpass', 60); // oxygen roar; ground rumble
    fire = loop(brown, 'bandpass', 700, .4); roar = loop(brown, 'lowpass', 380); surf = loop(white, 'bandpass', 1300, .35); lap = loop(brown, 'bandpass', 520, 1.1); // wave body, its hiss, and calm water against walls
    const w1 = ctx.createOscillator(), wf = ctx.createBiquadFilter(), wg2 = ctx.createGain(); w1.type = 'sawtooth'; w1.frequency.value = 70; wf.type = 'lowpass'; wf.frequency.value = 700; wg2.gain.value = 0; w1.connect(wf); wf.connect(wg2); wg2.connect(dry); w1.start(); motor = { o: w1, g: wg2, f: wf };
    // render the banks a slice at a time, the ones needed first in front
    const jobs = []; for (const n of ['click', 'key', 'thunk', 'hammer', 'crack', 'thud', 'boom', 'glass', 'creak', 'cannon', 'groan', 'pebble', 'tinkle', 'clang', 'clank', 'twang', 'chirp', 'splash', 'drip', 'bucket', 'moan', 'ping', 'tear', 'crunch', 'timber', 'alarm']) { bank[n] = null; const [c, fn] = RECIPES[n]; for (let k = 0; k < c; k++) jobs.push([n, fn, k]); }
    const step = () => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 9) { const [n, fn, k] = jobs.shift(); (bank[n] || (bank[n] = [])).push(fn(k)); } if (jobs.length) setTimeout(step, 4); }; step();
  }

  function thing(type, p) {
    if (type === 'car' || type === 'van') { play('crunch', .6, { p, gap: .06, rate: rr(.85, 1.15), send: .3 }); play('glass', .3, { p, gap: .06, rate: rr(.9, 1.2) }); const now = ctx.currentTime; alarms = alarms.filter(t => now - t < 9); if (alarms.length < 2 && R() < .6) { alarms.push(now); play('alarm', .055, { p, delay: rr(.4, 1), gap: 0, rate: rr(.92, 1.08), send: .5, key: 'alarm' + alarms.length }); } }
    else if (type === 'tree') play('timber', .5, { p, gap: .08, rate: rr(.8, 1.2), send: .25 });
    else if (type === 'lamp' || type === 'sign') { play('clank', .45, { p, gap: .06, rate: rr(.6, .9), send: .3 }); play('tinkle', .3, { p, delay: .05, gap: .05 }); play('twang', .15, { p, gap: .1, rate: 1.7 }); }
    else if (type === 'pump') { fireT = 11; play('crunch', .7, { p, gap: .06, send: .4 }); }
    else if (type === 'digger' || type === 'hut') { play('crunch', .7, { p, gap: .06, rate: .7, send: .35 }); play('clang', .3, { p, gap: .1, send: .3 }); }
    else { play('thunk', .4, { p, gap: .05, rate: rr(.5, .8) }); play('timber', .2, { p, gap: .1, rate: 1.3 }); }
  }

  // ---- public --------------------------------------------------------------------------------------
  const api = {
    unlock() {
      if (!ctx) { const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return; try { ctx = new A({ latencyHint: 'interactive' }); } catch { return; } SR = Math.min(ctx.sampleRate, 32000);
        try { build(); } catch (e) { console.warn('sound is off:', e); ctx = null; return; }
        document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (hidden) ctx.suspend(); else ctx.resume(); }); }
      if (ctx.state === 'suspended' && !hidden) ctx.resume().catch(() => {});
    },
    /** steel frames moan and ping under load where concrete creaks */
    setMaterial(m) { metal = m === 'steel'; },
    setMuted(b) { muted = b; if (ctx) to(master.gain, b ? 0 : .9, .04); },
    setView(cam) { view = cam; }, setTimeScale(s) { scale = s; },
    event(ev) {
      if (!ctx) return; const p = ev.p, slow = .82 + .18 * Math.min(1, scale); // slow motion also sounds a little lower and bigger
      switch (ev.e) {
        case 'slam': { const k = ev.k ?? .5; play('boom', .5 + k * .5, { p, rate: .62 - k * .12, lp: 900, gap: .2, send: .6 }); play('thud', 1, { p, rate: .6, gap: .1, send: .5 }); rumbleE += .6 + k; patter = 3; break; }
        case 'steelBend': { const k = ev.k ?? .5; if (R() < .55) play('moan', .16 + k * .4, { p, gap: .35, rate: rr(.75, 1.2) - k * .15, send: .5 }); if (R() < .6) play('ping', .08 + k * .16, { p, gap: .08, delay: rr(0, .25), rate: rr(.7, 1.4), send: .45 }); break; }
        case 'clang': { const k = ev.k ?? .3; play('clang', .3 + k * .5, { p, gap: .03, rate: rr(1.25, 1.6) - k * .5, send: .35 }); play('clank', .35, { p, gap: .03, rate: rr(.8, 1.1) }); if (k > .5) play('moan', k * .25, { p, gap: .5, delay: .12, send: .5 }); break; }
        case 'steelTear': play('tear', .55, { p, gap: .09, rate: rr(.75, 1.15), send: .35 }); play('clang', .3, { p, gap: .12, delay: rr(.5, .7), rate: rr(.7, 1), send: .45 }); break;
        case 'hit':
          if (ev.m === 'steel' && ev.tool !== 'c4') { if (ev.tool === 'cut') play('tear', .35, { p, gap: .08, rate: 1.4 }); else api.event({ e: 'clang', p, k: ev.k }); break; }
          if (ev.tool === 'hammer') { const k = ev.k ?? .3; play('hammer', .35 + k * .65, { p, rate: rr(1.12, 1.3) - k * .5, gap: .02, send: .12 + k * .4 }); play('pebble', .12 + k * .2, { p, delay: .09, gap: .06 }); if (k > .55) play('thud', k * .8, { p, rate: rr(.8, .95), send: .4, gap: .04 }); if (k > .85) play('boom', .5, { p, rate: 1.35, send: .4, gap: .08 }); }
          else if (ev.tool === 'cut') { play('crack', .35, { p, send: .15 }); play('twang', .1, { p, rate: 1.5, gap: .1 }); }
          else play('thunk', .5, { p, gap: .02 }); break;
        case 'c4': play('thunk', .55, { p, gap: .02 }); play('click', .3, { p, delay: .07, gap: .02, rate: 1.4 }); break;
        case 'propWreck': thing('car', p); break;
        case 'blast': { if (ev.fuel) { fireT = Math.max(fireT, ev.fuel > 1 ? 26 : 12); play('boom', ev.fuel > 1 ? 1.25 : .9, { p, rate: ev.fuel > 1 ? .5 : .68, gap: .03, key: 'fuel', send: .7 }); play('boom', .5, { p, rate: .42, lp: 300, delay: .16, gap: .05, key: 'fuel2', send: .8 }); } const k = ev.k ?? .6; play('boom', .6 + k * .5, { p, rate: rr(.86, 1.05) - k * .16, gap: .035, send: .55 }); play('boom', .16, { p, rate: .7, lp: 420, delay: .42, gap: .12, key: 'echo', send: .7 }); play('crack', .7, { p, gap: .05, send: .3 }); rumbleE += .5 + k * .5; patter = Math.min(3, patter + 1.2); break; }
        case 'impact': { const f = ev.f ?? .3; if (ev.m === 'steel') { play('clang', .1 + f * .4, { p, gap: .06, rate: rr(.75, 1.25) - f * .25, send: .3 }); if (f > .35) play('thud', f * .6, { p, gap: .06, rate: rr(.8, 1) }); rumbleE += f * .1; break; } if (ev.m === 'ball') { play('clang', .22 + f * .35, { p, gap: .09, send: .3, rate: rr(.8, 1.05) }); play('thud', .4 + f * .6, { p, gap: .05, send: .35, rate: rr(.8, 1) }); }
          else if (ev.m === 'prop') play('thunk', .1 + f * .3, { p, gap: .06, rate: rr(.6, 1) });
          else { play('thud', Math.min(1, .1 + f * .95), { p, gap: f > .5 ? .05 : .085, rate: (1.28 - f * .55) * slow * rr(.92, 1.08), send: f * .4 }); if (f > .3) play('crack', f * .3, { p, gap: .07, key: 'crk2' }); patter = Math.min(3, patter + f * .12); } rumbleE += f * f * .22; break; }
        case 'crack': { const f = ev.f ?? .3; play('crack', .12 + f * .55, { p, gap: .05, rate: (1.2 - f * .5) * rr(.8, 1.15), send: .2 }); break; }
        case 'powder': play('pebble', .2 + (ev.s ?? .5) * .25, { p, gap: .07, rate: rr(.6, .9) }); patter = Math.min(3, patter + .1); break;
        case 'creak': { const f = ev.f ?? .5; play(R() < .35 + f * .3 ? 'groan' : 'creak', .22 + f * .4, { p, gap: .5, rate: rr(.62, 1.05) * slow, send: .45 }); break; }
        case 'glass': play('glass', .2 + (ev.imp ?? .5) * .35, { p, gap: .045, rate: rr(.8, 1.25), send: .22 }); play('tinkle', .16, { p, delay: rr(.35, .9), gap: .07 }); break;
        case 'bucketIn': play('bucket', 1.15, { p, gap: .5, send: .6 }); play('thud', .9, { p, gap: .1, rate: .6, send: .5 }); play('glass', .1, { p, delay: .2, gap: .2 }); patter = 2; rumbleE += .8; break;
        case 'bucketTip': play('groan', .6, { p, gap: .4, rate: .7, send: .6 }); play('creak', .4, { p, delay: .25, gap: .3, rate: .6, send: .5 }); break;
        case 'bucketOut': play('bucket', .16, { p, gap: .5, rate: 1.7, send: .7 }); break;
        case 'splash': { const k = ev.s ?? .5; play('splash', .12 + k * .5, { p, gap: .07, rate: rr(.8, 1.25) - k * .3, send: .3 }); if (k > .7) play('thud', k * .4, { p, gap: .14, rate: .75 }); break; }
        case 'winchOn': play('clank', .5, { p, gap: .1, send: .25 }); break;
        case 'lance': if (R() < .25) play('pebble', .1, { p, gap: .12, rate: rr(1.4, 2) }); break;
        case 'rebarSnap': play('twang', .3, { p, gap: .08, rate: rr(.6, 1.2), send: .25 }); break;
        case 'hood': play('crack', .7, { p, gap: .2, send: .4 }); play('groan', .3, { p, gap: 1, rate: .8, send: .5 }); break;
        case 'thingBreak': withType(ev, t => thing(t, p)); break;
        case 'propBreak': play('thunk', .4, { p, gap: .05, rate: rr(.5, .8) }); play('pebble', .2, { p, gap: .05 }); break;
        case 'down': play('groan', .4, { rate: .6, send: .6, gap: 1 }); break;
      }
    },
    ui(name, v) {
      if (!ctx) return;
      if (name === 'talk') { play('key', .1, { rate: rr(.62, .98), gap: .03, key: 'talk' }); return; }
      if (name === 'stamp') { play('thud', .55, { rate: v > 0 ? 1.25 : v < 0 ? .7 : 1, gap: .05, key: 'stamp', send: .25 }); if (v > 0) { play('ping', .3, { rate: 1.1, gap: .05, key: 'st1' }); play('ping', .28, { rate: 1.65, delay: .09, gap: .05, key: 'st2' }); } return; }
      if (name === 'tick' || name === 'tock') { play('key', name === 'tock' ? .5 : .22, { rate: name === 'tock' ? .8 : 1.5, gap: .05, key: 'tick' }); return; }
      if (name === 'cutOn' || name === 'cutOff') { const on = name === 'cutOn' && !muted; to(cutter.g.gain, on ? .11 : 0, on ? .02 : .06); to(cutter.og.gain, on ? .07 : 0, on ? .02 : .06); return; }
      if (name === 'lanceOn' || name === 'lanceOff') { lanceOn = name === 'lanceOn' && !muted ? 1 : 0; to(lance.g.gain, lanceOn * .17, lanceOn ? .05 : .1); to(lance.lo.g.gain, lanceOn * .8, lanceOn ? .04 : .12); if (lanceOn) play('hammer', .15, { rate: 2, gap: .3 }); return; }
      if (name === 'drain') { play('splash', .3, { gap: .1, rate: .5, send: .3 }); return; }
      if (name === 'release') { play('clank', .4, { gap: .05, rate: .7, send: .2 }); play('thunk', .4, { gap: .05 }); return; }
      if (name === 'tick') return play('click', .3, { ui: 1, gap: .05, rate: .8 });
      if (name === 'cannon') return play('cannon', .75 + (v || 0) * .3, { gap: .05, rate: 1.12 - (v || 0) * .25, send: .45 });
      if (name === 'detonate') { play('key', .7, { ui: 1, rate: .6 }); return; }
      if (name === 'slide') return play('click', .13, { ui: 1, gap: .035, rate: 1 + (v || 0) * .7 });
      play(name === 'select' || name === 'toggle' || name === 'open' ? 'key' : 'click', name === 'deny' ? .2 : .34, { ui: 1, gap: .02, rate: name === 'open' ? .85 : name === 'deny' ? .6 : 1 });
    },
    update(dt, stats) {
      if (!ctx || ctx.state !== 'running') return; const live = scale > 0 ? 1 : 0;
      const s = stats ? Math.max(0, Math.min(1, ((stats.strain || 0) - .42) / .55)) : 0; // an untouched building idles near 0.4 strain += (s - strain) * Math.min(1, dt * 3);
      if (stats && stats.standing != null) { rumbleE += Math.max(0, prevStand - stats.standing) * 9; prevStand = stats.standing; }
      rumbleE = Math.min(2.2, rumbleE * Math.exp(-dt * 1.15)); to(rumble.g.gain, live * Math.min(1.5, rumbleE * .95)); to(rumble.f.frequency, 70 + Math.min(1.4, rumbleE) * 190);
      to(drone.g.gain, live * Math.max(0, strain - .4) * 1.1, .4); to(drone.f.frequency, 50 + strain * 26 + Math.sin(ctx.currentTime * .7) * 5, .3);
      // The building moans on its own, more often, louder and lower as it nears failure.
      creakT -= dt * live;
      if (creakT <= 0) { if (strain > .16) { const g = .06 + strain * strain * .5; play(metal ? R() < .35 + strain * .4 ? 'moan' : 'ping' : R() < strain * .75 ? 'groan' : 'creak', metal ? g * .8 : g, { gap: .15, rate: rr(.95, 1.25) - strain * .45, send: .5, p: [rr(-9, 9), 6, rr(-9, 9)] }); if (strain > .6 && R() < .55) play('crack', .1 + strain * .16, { delay: rr(.1, .9), rate: rr(.5, .8), send: .4 }); } creakT = rr(.6, 1.5) * (.55 + 4.2 * Math.pow(1 - strain, 1.8)); }
      patter *= Math.exp(-dt * .75); patterT -= dt * live; if (patter > .12 && patterT <= 0) { play(R() < .8 ? 'pebble' : 'tinkle', Math.min(.3, .05 + patter * .1), { gap: .03, rate: rr(.6, 1.4), p: [rr(-14, 14), 0, rr(-14, 14)] }); patterT = rr(.04, .2) / Math.min(1.5, patter + .2); }
      const w = stats && stats.wreck; if (w && w.ball) { let v = 0; if (prevBall && dt > 0) { v = Math.hypot(w.ball[0] - prevBall[0], w.ball[1] - prevBall[1], w.ball[2] - prevBall[2]) / dt; } prevBall = [...w.ball]; to(whoosh.g.gain, live * Math.min(.32, Math.pow(Math.max(0, v - 3) / 30, 1.4) * .5), .09); to(whoosh.f.frequency, 170 + Math.min(40, v) * 17, .09); } else if (prevBall) { prevBall = null; to(whoosh.g.gain, 0); }
      if (lanceOn) to(lance.f.frequency, 1700 + R() * 900, .05);
      const qk = stats && stats.quake && stats.quake.on ? stats.quake : null; if (qk) { const a = Math.min(1, Math.hypot(...(qk.a || [0, 0])) * 8 + .25 + (qk.res || 0) * .3); to(quakeL.g.gain, live * a * 1.7, .06); to(quakeL.f.frequency, 55 + a * 70, .1); } else to(quakeL.g.gain, 0, .35);
      const wn = stats && stats.winch, T = wn && wn.held ? wn.t || 0 : 0; to(motor.g.gain, live * (wn && wn.held ? .035 + T * .05 : 0), .07); to(motor.o.frequency, 92 - T * 40, .1); to(motor.f.frequency, 380 + T * 800, .1); tense -= dt * live; if (T > .45 && tense <= 0) { play('creak', .1 + T * .22, { p: wn.a, gap: .2, rate: rr(1.1, 1.6), send: .3 }); tense = rr(.5, 1.4); }
      const wt = stats && stats.water, wr = wt ? Math.min(1, wt.rate || 0) : 0, still = wt ? Math.min(1, (wt.pooled || 0) / 250) : 0;
      to(roar.g.gain, live * Math.pow(wr, .75) * 1.5, .12); to(roar.f.frequency, 180 + wr * 520, .15); to(surf.g.gain, live * wr * wr * .2, .12); to(surf.f.frequency, 900 + wr * 900, .2);
      const lt = ctx.currentTime; to(lap.g.gain, live * still * (1 - Math.min(1, wr * 2.5)) * (.05 + .1 * Math.max(0, Math.sin(lt * 1.9) * Math.sin(lt * .53 + 1))), .15);
      dripT -= dt * live; if (dripT <= 0) { dripT = rr(.12, .9); if (wt && wr < .5 && (wt.pooled + wt.moving) > 5) play('drip', rr(.03, .1), { gap: .05, rate: rr(.7, 1.4), p: [rr(-10, 10), 2, rr(-10, 10)], send: .5 }); }
      fireT = Math.max(0, fireT - dt * live); to(fire.g.gain, live * Math.min(1, fireT / 4) * .5 * (.75 + R() * .5), .05); if (fireT > .5 && R() < dt * 14 * live) play('pebble', rr(.03, .1), { gap: .03, rate: rr(1.4, 2.4) });
      birdT -= dt; if (birdT <= 0) { birdT = rr(5, 14); if (rumbleE < .05 && strain < .4) { const x = [rr(-60, 60), 30, -60]; play('chirp', .035, { rate: rr(.85, 1.15), p: x, send: .5 }); if (R() < .6) play('chirp', .03, { rate: rr(.9, 1.2), delay: .45, gap: 0, p: x, send: .5 }); } }
    },
    _debug: { get bank() { return bank; }, get ctx() { return ctx; }, get voices() { return voices.length; } },
  };
  return api;
}
