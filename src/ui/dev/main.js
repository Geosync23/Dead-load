// Dev harness: mock world + a scripted "sim" that answers commands with plausible events.
import { createMockWorld } from './mockworld.js'; import { createUI } from '../ui.js'; import { createFX } from '../../fx/fx.js'; import { createAudio } from '../../audio/audio.js'; import { BUILDINGS } from '../../sim/buildings.js';
const canvas = document.getElementById('view'), world = createMockWorld(canvas), fx = createFX(world), audio = createAudio(), sent = [], stats = { stepMs: 5, bodies: 1, awake: 0, chunks: 1284, standing: 1, topY: 20, maxUtil: .5, strain: .08, rubble: 0, wreck: null };
let ui, ball = null, bt = null, cid = 0; const c4 = []; const emit = ev => { world.event(ev); fx.event(ev); audio.event(ev); ui.event(ev); };
const at = h => h.point.toArray(), nr = h => (h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).toArray() : [0, 1, 0]);
const pop = (p, r) => world.glass.forEach((g, i) => { if (g.visible && g.position.distanceTo({ x: p[0], y: p[1], z: p[2] }) < r) { g.visible = false; emit({ e: 'glass', id: i, p, v: [0, 0, 1], imp: .7 }); } });
function send(m) {
  sent.push(m); let h;
  if (m.o && m.c !== 'wreck') h = world.hit(m.o, m.d);
  if (m.c === 'hammer') { if (!h) return emit({ e: 'miss' }); emit({ e: 'hit', tool: 'hammer', p: at(h), n: nr(h), k: m.power }); stats.strain = Math.min(1, stats.strain + .04); const i = world.glass.indexOf(h.object); if (i >= 0) pop(at(h), .1 + 1.5); }
  if (m.c === 'c4' && h) { const c = { id: cid++, p: at(h), k: m.size }; c4.push(c); emit({ e: 'c4', id: c.id, cid: 0, p: c.p, n: nr(h) }); }
  if (m.c === 'boom') c4.splice(0).forEach((c, i) => setTimeout(() => { emit({ e: 'c4off', id: c.id }); emit({ e: 'blast', p: c.p, r: 2 + c.k * 3, k: c.k }); pop(c.p, 5); stats.strain = Math.min(1, stats.strain + .2); }, i * m.stagger * 1000));
  if (m.c === 'cannon' && h) setTimeout(() => { emit({ e: 'impact', p: at(h), f: .8, m: 'ball' }); pop(at(h), 3); }, 300);
  if (m.c === 'cutTap' && h) emit({ e: 'hit', tool: 'cut', p: at(h), n: nr(h), k: .5 });
  if (m.c === 'cut') { const a = world.hit(...m.rays[0]), b = world.hit(...m.rays[1]); if (a && b) emit({ e: 'cut', pts: [at(a), at(b)] }); }
  if (m.c === 'wreck') { ball = m.on ? { hook: [0, 34, 0], ball: [-11, 9, 6], r: .8 + m.mass * .6 } : null; if (m.on) emit({ e: 'ball', id: 9, slot: 1, r: ball.r, kind: 'wreck', density: 7800 }); }
  if (m.c === 'wreckTo') bt = m.p; if (m.c === 'wreckFree') bt = null;
  if (m.c === 'tips') emit({ e: 'tips', list: world.cols.slice(0, 6) });
}
/** scripted collapse for looking at dust */
function collapse(n = 45) { let k = 0; const t = setInterval(() => { stats.standing = Math.max(.06, 1 - k / 20); stats.strain = Math.max(0, .95 - k / 40); stats.rubble = k * 20; for (let i = 0; i < 40; i++) { const p = [Math.random() * 16 - 8, Math.max(.1, 20 - k * .8 + Math.random() * 3 - (Math.random() < .5 ? 20 : 0)), Math.random() * 11 - 5.5]; emit([{ e: 'impact', p, f: Math.random(), m: 'concrete' }, { e: 'dust', p, s: Math.random(), v: [Math.random() * 4 - 2, -3, Math.random() * 4 - 2] }, { e: 'crack', p, f: Math.random() }, { e: 'powder', p, s: Math.random() }][Math.random() * 4 | 0]); } if (k === 4) pop([0, 10, 5], 30); if (++k > n) { clearInterval(t); emit({ e: 'down', standing: .06 }); emit({ e: 'settled' }); } }, 50); }
ui = createUI({ world, send, audio, fx, buildings: BUILDINGS, onBuilding(id) { sent.push({ onBuilding: id }); stats.standing = 1; stats.strain = .1; stats.rubble = 0; world.glass.forEach(g => g.visible = true); }, onReset() { sent.push({ onReset: 1 }); stats.standing = 1; stats.strain = .1; stats.rubble = 0; world.glass.forEach(g => g.visible = true); } });
const fit = () => world.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, 1.5)); new ResizeObserver(fit).observe(canvas); fit();
Object.assign(window, { dl: { ui, world, fx, audio, stats, sent, emit, collapse, pop } });
if (!new URLSearchParams(location.search).has('hold')) { let p = 0; const t = setInterval(() => { p += .2; ui.loading(p, 'Casting columns'); if (p >= 1) { clearInterval(t); ui.loading(null); } }, 40); } else ui.loading(+new URLSearchParams(location.search).get('hold'), 'Casting columns');
let last = performance.now(); (function loop(t) { const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
  if (ball) { const g = bt || [-6, 6, 5]; for (let i = 0; i < 3; i++) ball.ball[i] += (g[i] - ball.ball[i]) * Math.min(1, dt * 7); } stats.wreck = ball; world.setWreck(ball);
  ui.update(stats, dt); fx.update(dt); audio.update(dt, stats); world.render(dt); requestAnimationFrame(loop); })(last);
