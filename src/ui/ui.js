// Dead Load - heads-up display and tool interaction.
// createUI({world,send,audio,fx,buildings,onBuilding,onReset}) -> { update(stats,dt), event(ev), loading(p|null,text) }
import { Vector3 } from 'three';
import { TOOL_ICONS, ICONS } from './icons.js';
import { elevation } from './elevations.js';
import { createInput } from './input.js';
import { title } from './title.js';
import { createC4, C4_TRAY } from './c4.js';
import { createNear } from './near.js';
import { createSaved, cleanUI } from './saved.js';
import { createPlayer } from './player.js';
import { createLab } from './lab.js';
import { MATS, matById, allowed, matFor } from './materials.js';
import { needRebuild } from './physset.js';
import { DEFAULTS, cleanPhysics } from '../shared/physics.js';
import { ramp, RAMP_CSS } from './ramp.js';
import { withType } from '../fx/things.js';
import { createModes } from './modes.js';

const $ = (s, r = document) => r.querySelector(s), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = { get(k, d) { try { const v = localStorage.getItem('deadload.ui.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('deadload.ui.' + k, JSON.stringify(v)); } catch {} } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const TOOLS = [
  { id: 'look', name: 'Look', kind: 'look' }, { id: 'hammer', name: 'Hammer', kind: 'hold' }, { id: 'c4', name: 'C4', kind: 'place' }, { id: 'ball', name: 'Ball', kind: 'grab' }, { id: 'cannon', name: 'Cannon', kind: 'tapRepeat' },
  { id: 'cut', name: 'Cutter', kind: 'slice' }, { id: 'lance', name: 'Lance', kind: 'grab' }, { id: 'winch', name: 'Winch', kind: 'grab' }, { id: 'drop', name: 'Weight', kind: 'tap' }, { id: 'quake', name: 'Quake', kind: 'look' }, { id: 'wave', name: 'Wave', kind: 'grab' },
];
const SPEEDS = [.25, .6, 1], speedName = v => v === .25 ? '¼×' : v === 1 ? '1×' : v + '×';
const MATERIALS = [[300, 'Foam'], [650, 'Pumice'], [1000, 'Water'], [2400, 'Concrete'], [7870, 'Iron'], [11340, 'Lead'], [19000, 'Tungsten']];

// ---- slider maths --------------------------------------------------------------------------------
const hammerWord = v => v < .22 ? 'Tap' : v < .55 ? 'Pound' : v < .86 ? 'Wreck' : 'Absurd';
const density = t => 300 * Math.pow(19000 / 300, t), matName = d => MATERIALS.reduce((a, m) => Math.abs(Math.log(m[0] / d)) < Math.abs(Math.log(a[0] / d)) ? m : a)[1];
const tonnes = kg => kg >= 9950 ? Math.round(kg / 1000) + ' t' : kg >= 1000 ? (kg / 1000).toFixed(1) + ' t' : Math.round(kg / 10) * 10 + ' kg';
const num = n => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, ',');

export function createUI({ world, send, audio, fx, buildings, onBuilding, onReset, current, quality, session, platform }) {
  const hud = $('#hud') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'hud' })), canvas = $('#view');
  const S = { // everything the player can set
    tool: 'hammer', hammer: .38, c4: .45, stagger: .12, lance: .5, winch: .6, wmass: .5, wh: .4, amp: .45, freq: .45, wave: .45, wpow: .45, mass: .5, speed: .42, dens: .72, rad: .45, time: 1, load: false,
    tips: store.get('tips', false), sound: store.get('sound', true), buzz: store.get('buzz', true), smoke: store.get('smoke', 'classic'), hood: store.get('hood', true) !== false, camShake: store.get('camShake', 1), mats: store.get('mats', {}) || {}, quality: quality || 'high', building: current || (buildings[0] && buildings[0].id),
  };
  const speed = () => 15 + 145 * Math.pow(S.speed, 1.35), radius = () => .2 + .9 * S.rad, dens = () => density(S.dens);
  const cubic = v => Math.round(v / (v < 100 ? 1 : 10)) * (v < 100 ? 1 : 10) >= 1 ? (Math.round(v / (v < 100 ? 1 : 10)) * (v < 100 ? 1 : 10)).toLocaleString('en-US') + ' m³' : '0 m³';
  const HZ = 4 / .3, freq = () => .3 * Math.pow(HZ, S.freq), dropH = () => Math.round(5 + 55 * S.wh); // log frequency scale 0.3..4 Hz

  // ---- markup --------------------------------------------------------------------------------------
  const slider = (key, label, ends = '') => `<label class="sl" data-k="${key}"><span class="sl-top"><span class="sl-name">${label}</span><output class="sl-val tn"></output></span><input type="range" min="0" max="1" step="0.01" aria-label="${label}">${ends}</label>`;
  hud.innerHTML = `
  <div class="top">
    <div class="bar">
      <button class="plate site" type="button" data-do="sites" aria-haspopup="dialog"><span class="site-mat"></span><span class="site-tx"><b class="site-name"></b><span class="site-sub tn"></span></span>${ICONS.chevron}</button>
      <button class="key sq" type="button" data-do="rebuild" aria-label="Rebuild this building" title="Rebuild (R)">${ICONS.rebuild}</button>
      <button class="key sq" type="button" data-do="settings" aria-haspopup="dialog" aria-label="Settings" title="Settings">${ICONS.gear}</button>
      <button class="key sq labkey" type="button" data-do="lab" aria-expanded="false" aria-label="Physics lab" title="Physics lab (P)">${ICONS.lab}<em class="tn" hidden></em></button>
      <button class="key sq hide-b" type="button" data-do="mini" aria-label="Hide controls" title="Hide controls (H)">${ICONS.hide}</button>
    </div>
    <div class="plate gauge">
      <div class="strain"><div class="g-top"><span>Strain</span><b class="g-word">Steady</b></div>
        <div class="g-scale" role="meter" aria-label="Structural strain" aria-valuemin="0" aria-valuemax="100"><i class="g-fill"></i><i class="g-ticks"></i><i class="g-pin"></i></div></div>
      <div class="cell"><span>Standing</span><b class="tn" data-v="standing">100%</b></div>
      <div class="cell"><span>Pieces</span><b class="tn" data-v="pieces">0</b></div>
    </div>
    <div class="legend" hidden><i style="background:${RAMP_CSS}"></i><div><span>Idle</span><span>Carrying</span><span>Near limit</span><span>Failing</span></div></div>
    <div class="tip" hidden><button class="tip-nav" type="button" data-do="tipPrev" aria-label="Previous tip">${ICONS.prev}</button><p><b class="tn"></b><span></span></p><button class="tip-nav" type="button" data-do="tipNext" aria-label="Next tip">${ICONS.next}</button></div>
    <div class="banner" role="status" aria-live="polite"></div>
    <div class="result" hidden></div>
  </div>
  <div class="pins" aria-hidden="true"></div><svg class="hotline" aria-hidden="true"><path class="h2"/><path class="h1"/></svg><div class="swing" aria-hidden="true">${TOOL_ICONS.hammer}</div>
  <div class="deck">
    <div class="hint" hidden><p><b>Tap</b> to hit, <b>drag</b> to look, <b>two fingers</b> to slide, <b>pinch</b> to zoom, <b>double tap</b> to go in close.</p><button type="button" data-do="hintOk" aria-label="Dismiss">${ICONS.close}</button></div>
    <div class="switches">
      <button class="key sq pause-b" type="button" data-do="pause" aria-pressed="false" aria-label="Pause" title="Pause (Space)">${ICONS.pause}</button>
      <button class="key speed-b tn" type="button" data-do="speed" aria-label="Speed" title="Speed"></button>
      <button class="key tg tips-b" type="button" data-do="tips" aria-pressed="false" title="Tips (T)">${ICONS.tips}<span>Tips</span></button>
      <button class="key tg load-b" type="button" data-do="load" aria-pressed="false" aria-label="Load view" title="Load view (L)">${ICONS.load}<span>Load<span class="lv"> view</span></span><i class="lamp" style="background:${RAMP_CSS}"></i></button>
    </div>
    <div class="plate tray">
      <div class="pane" data-p="look"><p class="say">Double tap any spot to go right up to it. Drag to orbit, two fingers to slide, pinch to zoom.</p><button class="btn" type="button" data-do="home">Reset view</button></div>
      <div class="pane" data-p="hammer">${slider('hammer', 'Swing', '<span class="ends"><span>Tap</span><span>Pound</span><span>Wreck</span><span>Absurd</span></span>')}</div>
      ${C4_TRAY}
      <div class="pane" data-p="ball">${slider('mass', 'Ball mass', '<span class="ends"><span>Quick</span><span>Heavy</span></span>')}<p class="say">Drag anywhere to pull the ball. Let go to swing it.</p></div>
      <div class="pane cn" data-p="cannon">${slider('speed', 'Speed')}${slider('dens', 'Density')}${slider('rad', 'Size')}</div>
      <div class="pane" data-p="cut"><p class="say">Tap a pillar to sever it. Drag to slice along a line.</p></div>
      <div class="pane" data-p="lance">${slider('lance', 'Heat')}<p class="say">Hold to burn through. Drag to carve.</p></div>
      <div class="pane" data-p="winch">${slider('winch', 'Pull')}<p class="say wtx"></p><button class="btn" type="button" data-do="unhook" disabled>Unhook</button></div>
      <div class="pane cn" data-p="drop">${slider('wmass', 'Weight')}${slider('wh', 'Drop height')}</div>
      <div class="pane wv" data-p="wave">${slider('wave', 'Size')}${slider('wpow', 'Force')}<div class="wr tn"><p class="say">Tap what it should hit. Hold and drag to swing the bucket around.</p><div class="wm" hidden><span>Moving <b></b></span><span>Standing <b></b></span><u><i></i><i></i></u></div></div><button class="btn" type="button" data-do="drain" disabled>Drain</button></div>
      <div class="pane qk" data-p="quake">${slider('amp', 'Shake')}<div class="fq">${slider('freq', 'Rhythm')}<i class="nat" hidden></i></div><button class="det shake" type="button" data-do="shake" aria-pressed="false"><span>Start</span></button></div>
    </div>
    <div class="plate dock" role="radiogroup" aria-label="Tools">${TOOLS.map((t, i) => `<button class="tool" type="button" role="radio" data-tool="${t.id}" title="${t.name} (${i < 10 ? (i + 1) % 10 : '-'})">${TOOL_ICONS[t.id]}<span>${t.name}</span>${t.id === 'c4' ? '<em class="tn" hidden></em>' : ''}</button>`).join('')}</div>
  </div>
  <div class="strip" hidden><button class="bub" type="button" data-do="picker" aria-label="Tools" aria-expanded="false"><span></span><em class="tn" hidden></em></button><button class="key sq load-b" type="button" data-do="load" aria-pressed="false" aria-label="Load view">${ICONS.load}<i class="lamp" style="background:${RAMP_CSS}"></i></button><button class="key sq pause-b" type="button" data-do="pause" aria-pressed="false" aria-label="Pause">${ICONS.pause}</button><span class="s-main"><button class="det s-c4" type="button" data-do="boom" disabled><span>Detonate</span><b class="tn">0</b></button><button class="det shake s-q" type="button" data-do="shake" aria-pressed="false"><span>Start</span></button><button class="btn s-w" type="button" data-do="drain" disabled>Drain</button></span><button class="key sq" type="button" data-do="mini" aria-label="Show controls" title="Show controls (H)">${ICONS.show}</button><u class="s-bar"><i></i></u></div>
  <div class="toast tn" role="status" hidden></div>
  <div class="busy" hidden><div class="plate"><b></b><i><u></u></i></div></div>
  <div class="sheet" hidden><div class="scrim" data-do="close"></div><section class="plate" role="dialog" aria-modal="true"><header><h2></h2><button class="key sq" type="button" data-do="close" aria-label="Close">${ICONS.close}</button></header><div class="body"></div></section></div>`;

  const el = { root: hud, word: $('.g-word', hud), fill: $('.g-fill', hud), pin: $('.g-pin', hud), scale: $('.g-scale', hud), gauge: $('.gauge', hud), standing: $('[data-v=standing]', hud), pieces: $('[data-v=pieces]', hud),
    legend: $('.legend', hud), tip: $('.tip', hud), banner: $('.banner', hud), result: $('.result', hud), pins: $('.pins', hud), hint: $('.hint', hud), strip: $('.strip', hud), sbar: $('.s-bar i', hud), toast: $('.toast', hud), deck: $('.deck', hud), nat: $('.nat', hud), wtx: $('.wtx', hud), unhook: $('[data-do=unhook]', hud), sheet: $('.sheet', hud), busy: $('.busy', hud), swing: $('.swing', hud), h1: $('.h1', hud), h2: $('.h2', hud), tray: $('.tray', hud) };
  const buzz = p => { if (S.buzz && navigator.vibrate) { try { navigator.vibrate(p); } catch {} } };
  const click = (n = 'click', v) => audio.ui(n, v);

  // ---- sliders ------------------------------------------------------------------------------------
  const FMT = {
    hammer: v => hammerWord(v), c4: v => v < .25 ? 'Small' : v < .6 ? 'Medium' : v < .87 ? 'Large' : 'Huge', stagger: v => v < .01 ? 'All at once' : (v * .6).toFixed(2) + ' s',
    mass: v => wreckBall ? tonnes(4.18879 * wreckBall.r ** 3 * wreckBall.density) : v < .3 ? 'Light' : v < .7 ? 'Medium' : 'Heavy', speed: () => Math.round(speed()) + ' m/s', dens: () => matName(dens()), rad: () => tonnes(4.18879 * radius() ** 3 * dens()),
    lance: v => v < .3 ? 'Red hot' : v < .7 ? 'White hot' : 'Blinding', winch: v => v < .3 ? 'Steady' : v < .7 ? 'Strong' : 'Brutal', wmass: v => tonnes(8 * (.7 + v * 1.3) ** 3 * 7800), wh: () => dropH() + ' m', wave: v => cubic(400 + 2200 * v ** 1.3), wpow: v => v < .12 ? 'Gentle' : v < .3 ? 'Real' : v < .55 ? 'Angry' : v < .82 ? 'Furious' : 'Biblical',
    amp: v => v < .25 ? 'Tremor' : v < .55 ? 'Strong' : v < .85 ? 'Severe' : 'Ruinous', freq: () => freq().toFixed(1) + ' Hz',
  };
  let wreckBall = null, massT = 0, notch = {};
  function paintSlider(k) { const e = $(`.sl[data-k=${k}]`, hud); if (!e) return; const i = $('input', e), v = S[k]; i.value = v; i.style.setProperty('--v', v); const t = FMT[k](v); $('output', e).textContent = t; i.setAttribute('aria-valuetext', t); if (k === 'hammer') { e.dataset.w = t; [...e.querySelectorAll('.ends span')].forEach(s => s.classList.toggle('on', s.textContent === t)); } }
  hud.addEventListener('input', e => {
    const s = e.target.closest('.sl'); if (!s) return; const k = s.dataset.k; S[k] = +e.target.value; if (k === 'mass') wreckBall = null; paintSlider(k); if (k === 'dens') paintSlider('rad'); if (k === 'c4') c4.sized(); if ((k === 'amp' || k === 'freq') && shaking) sendQuake();
    const n = Math.round(S[k] * 20); if (notch[k] !== n) { notch[k] = n; click('slide', S[k]); }
    if (k === 'mass') { clearTimeout(massT); massT = setTimeout(() => S.tool === 'ball' && showBall(), 140); }
  });

  // ---- tools --------------------------------------------------------------------------------------
  const run = { t: 0, on: false, hits: 0, charges: 0, balls: 0, cuts: 0, swings: 0, drops: 0, pulls: 0, waves: 0, down: 0, stood: 1 }; // one attempt, for the result card
  const began = () => { if (!run.on && !run.down) { run.on = true; run.t = 0; } if (!el.hint.hidden) hideHint(); };
  let hoodNow = null, cars = 0; // stats.hood, and the cars that will not be driven home
  let water = null; // stats.water while there is any
  const inTool = t => S.tool === t;
  function showBall() { const w = canvas.clientWidth, h = canvas.clientHeight, r = input.ray(w * (w > h ? .3 : .16), h * .42); send({ c: 'wreck', on: true, o: r.o, d: r.d, mass: S.mass }); }
  function setTool(id, quiet) {
    if (id === S.tool && !quiet) return; const was = S.tool; S.tool = id; if (!quiet) { click('select'); if (!el.hint.hidden) hideHint(); }
    if (was === 'ball' && id !== 'ball') { send({ c: 'wreck', on: false }); wreckBall = null; } if (id === 'ball') showBall(); if (was === 'winch' && id !== 'winch') send({ c: 'winchOff' }); if (was === 'quake' && id !== 'quake') shake(false); if (was === 'c4') c4.shut();
    if (hud.classList.contains('picking')) { hud.classList.remove('picking'); $('.bub', hud).setAttribute('aria-expanded', false); } $('.bub span', hud).innerHTML = TOOL_ICONS[id];
    hud.dataset.tool = id; for (const b of hud.querySelectorAll('.tool')) { const on = b.dataset.tool === id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    for (const p of hud.querySelectorAll('.pane')) p.hidden = p.dataset.p !== id; paintSlider('mass'); c4.sized(); const cur = $('.tool.on', hud); if (cur && cur.scrollIntoView) cur.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: quiet ? 'auto' : 'smooth' }); placeNotch();
  }
  function placeNotch() { const b = $('.tool.on', hud); if (!b) return; const a = b.getBoundingClientRect(), t = el.tray.getBoundingClientRect(); el.tray.style.setProperty('--nx', clamp(a.left + a.width / 2 - t.left, 14, t.width - 14) + 'px'); el.tray.style.setProperty('--ny', clamp(a.top + a.height / 2 - t.top, 14, t.height - 14) + 'px'); }

  const tmp = new Vector3(), project = p => { tmp.set(p[0], p[1], p[2]).project(world.three.camera); return tmp.z > 1 ? null : [(tmp.x * .5 + .5) * canvas.clientWidth, (.5 - tmp.y * .5) * canvas.clientHeight]; };

  // Ball: the finger drives a target on the camera-facing vertical plane through the building's
  // centre, so sweeping across the screen sweeps through the structure. Below the foot of that
  // plane the target runs along the ground towards the viewer: pull down to wind up, flick up to hit.
  let wt = null, grab = null, wreckNow = null, wreckDirty = false, held = 0;
  function dragPoint(x, y, at, rad, m) { // at = a point the vertical plane passes through, rad = lowest height, m = furthest reach
    const r = input.ray(x, y), o = r.o, d = r.d, l = Math.hypot(d[0], d[2]) || 1, nx = d[0] / l, nz = d[2] / l;
    const lim = q => { const k = Math.hypot(q[0], q[2]); return k > m ? [q[0] * m / k, q[1], q[2] * m / k] : q; };
    if (l > .02) { const dn = d[0] * nx + d[2] * nz, t = ((at[0] - o[0]) * nx + (at[2] - o[2]) * nz) / dn, y1 = o[1] + d[1] * t; if (t > 0 && y1 >= rad) return lim([o[0] + d[0] * t, Math.min(y1, 74), o[2] + d[2] * t]); }
    if (d[1] < -.01) { const t = (rad - o[1]) / d[1]; return lim([o[0] + d[0] * t, rad, o[2] + d[2] * t]); }
    return [at[0], 40, at[2]];
  }
  const ballTarget = (x, y) => dragPoint(x, y, [0, 0, 0], (wreckNow && wreckNow.r || 1) + .25, 34);
  const sendTarget = () => { const p = ballTarget(wt[0] + grab[0], wt[1] + grab[1]); send({ c: 'wreckTo', p }); };

  // Cutter: consecutive rays at least 14 px apart, long flicks subdivided so the plane stays clean
  let lastCut = null, trail = [], cutting = false;
  function slice(x, y, force) {
    if (!lastCut) { lastCut = [x, y]; return; } let dx = x - lastCut[0], dy = y - lastCut[1], L = Math.hypot(dx, dy); if (L < (force ? 4 : 14)) return; const n = Math.max(1, Math.round(L / 40)), a = lastCut;
    for (let i = 1; i <= n; i++) { const q = [a[0] + dx * i / n, a[1] + dy * i / n], p = [a[0] + dx * (i - 1) / n, a[1] + dy * (i - 1) / n], r0 = input.ray(...p), r1 = input.ray(...q); send({ c: 'cut', rays: [[r0.o, r0.d], [r1.o, r1.d]] }); } lastCut = [x, y];
  }
  const addTrail = (x, y) => { const l = trail[trail.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - y) > 3) trail.push([x, y, performance.now()]); };
  function drawTrail() {
    if (!trail.length) return; const now = performance.now(); while (trail.length && now - trail[0][2] > (cutting ? 420 : 260)) trail.shift();
    const d = trail.length > 1 ? 'M' + trail.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') : ''; el.h1.setAttribute('d', d); el.h2.setAttribute('d', d);
  }
  function swingFx(x, y, power) { if (reduced.matches) return; el.swing.style.cssText = `left:${x}px;top:${y}px;--s:${.75 + power * .7}`; el.swing.classList.remove('go'); void el.swing.offsetWidth; el.swing.classList.add('go'); }

  // Winch: tap (or press) hooks the cable; dragging pulls the free end about, letting go slackens it
  let winch = null, pull = null, hookAt = null, pullT = 0, hookT = 0;
  const hook = c => { const r = c.ray(c.sx, c.sy); began(); run.pulls++; hookT = .8; send({ c: 'winch', o: r.o, d: r.d, power: S.winch }); };
  function sendPull() { const a = winch && winch.a || hookAt; if (a && pull) send({ c: 'winchTo', p: dragPoint(pull[0], pull[1], a, .6, 45), power: S.winch }); }
  // Lance: a steady stream of rays while the finger is down
  let burn = null, burnT = 0; const sendBurn = () => { const r = input.ray(burn[0], burn[1]); send({ c: 'lance', o: r.o, d: r.d, power: S.lance }); };
  // Quake: shakes across the screen, so the sway is always in view
  let shaking = false, quakeNow = null;
  function sendQuake() { const e = world.three.camera.matrixWorld.elements; send({ c: 'quake', on: true, amp: S.amp, freq: freq(), dir: Math.atan2(e[2], e[0]) }); }
  function shake(b) { if (b === shaking) return; shaking = b; if (b) { if (S.time === 0) setTime(1); began(); sendQuake(); buzz([20, 30, 20, 30, 40]); } else send({ c: 'quake', on: false }); for (const k of hud.querySelectorAll('.shake')) { k.setAttribute('aria-pressed', b); k.classList.toggle('run', b); k.firstElementChild.textContent = b ? 'Stop' : 'Start'; } }

  // Water: how much is on the move and how much has settled
  function paintWater() {
    const w = water; for (const b of hud.querySelectorAll('[data-do=drain]')) b.disabled = !w; $('.wr .say', hud).hidden = !!w; $('.wm', hud).hidden = !w; if (!w) return;
    const [m, s] = hud.querySelectorAll('.wm b'), [a, b] = hud.querySelectorAll('.wm i'), T = Math.max(1, w.total), mv = w.bucket + w.moving; m.previousSibling.nodeValue = w.bucket < 1 && w.rate < .02 ? 'Trapped ' : 'Moving '; m.textContent = cubic(mv); s.textContent = cubic(w.pooled); a.style.transform = `scaleX(${clamp((mv + w.pooled) / T, 0, 1)})`; b.style.transform = `scaleX(${clamp(w.pooled / T, 0, 1)})`;
  }

  let lastSwing = -9;
  const input = createInput(canvas, world, {
    kind: () => watching() ? 'look' : modes.kind || TOOLS.find(t => t.id === S.tool).kind, holdEvery: () => S.tool === 'cannon' ? 330 : 245, any() { audio.unlock(); }, 
    eager: () => modes.eager || S.tool === 'hammer' || (world.closeness || 0) > .6, /* rapid hammering must never read as a double tap; close up, every tool answers at once */ windup(c) { if (inTool('hammer') && !modes.on) swingFx(c.x, c.y, S.hammer); }, // the hammer is already falling while we wait for a second tap
    press(c) { if (inTool('c4')) c4.press(c); }, pressEnd() { if (inTool('c4')) c4.pressEnd(); },
    double(c) { if (watching()) player.free(); c4.pressEnd(); near.go(c.ray(c.x, c.y)); }, moving(b) { if (b && watching()) player.free(); fingerT = b ? .001 : 0; if (b && collapseT > 0) collapseT = Math.max(collapseT, 1); },
    act(c) {
      if (watching()) { player.toggle(); return; }
      if (modes.on && modes.act(c.ray(c.x, c.y))) return;
      const r = c.ray(c.x, c.y);
      switch (S.tool) {
        case 'look': { let best = -1, bd = 40; pins.forEach((p, i) => { const q = p.at; if (q && S.tips) { const d = Math.hypot(q[0] - c.x, q[1] - c.y); if (d < bd) { bd = d; best = i; } } }); if (best >= 0) { showTip(best); click(); } break; }
        case 'hammer': began(); run.swings++; if (clock - lastSwing < .7 || arguments[1]) swingFx(c.x, c.y, S.hammer); lastSwing = clock; send({ c: 'hammer', o: r.o, d: r.d, power: S.hammer }); buzz(8 + S.hammer * 34 | 0); break;
        case 'c4': c4.act(c); break;
        case 'winch': hook(c); break;
        case 'lance': burn = [c.x, c.y]; began(); run.cuts++; sendBurn(); audio.ui('lanceOn'); setTimeout(() => { if (!input.dragging) { burn = null; audio.ui('lanceOff'); } }, 220); break;
        case 'wave': if (S.time === 0) setTime(S.speedV || 1); began(); run.waves++; send({ c: 'wave', o: r.o, d: r.d, size: S.wave, power: S.wpow }); buzz(14); break;
        case 'drop': began(); run.drops++; send({ c: 'drop', o: r.o, d: r.d, mass: S.wmass, height: dropH() }); audio.ui('release'); buzz([10, 30, 10]); break;
        case 'cannon': began(); run.balls++; send({ c: 'cannon', o: r.o, d: r.d, speed: speed(), density: dens(), radius: radius() }); audio.ui('cannon', S.rad); fx.muzzle && fx.muzzle(r.o, r.d); buzz(26); break;
        case 'cut': began(); run.cuts++; send({ c: 'cutTap', o: r.o, d: r.d }); audio.ui('cutOn'); setTimeout(() => cutting || audio.ui('cutOff'), 150); trail = [[c.x - 34, c.y + 9, performance.now()], [c.x + 34, c.y - 9, performance.now()]]; buzz(10); break;
      }
    },
    dragStart(c) {
      if (inTool('wave')) { aimStart(c); aimAt(c); buzz(12); return; }
      if (inTool('c4')) return c4.dragStart(c);
      if (inTool('lance')) { began(); run.cuts++; burn = [c.x, c.y]; burnT = 0; audio.ui('lanceOn'); return; }
      if (inTool('winch')) { pull = [c.x, c.y]; if (!winch) hook(c); else sendPull(); buzz(10); return; }
      if (inTool('ball')) { began(); wt = [c.x, c.y]; const b = wreckNow && project(wreckNow.ball); grab = b ? [b[0] - c.x, b[1] - c.y] : [0, 0]; sendTarget(); buzz(10); }
      else { began(); cutting = true; run.cuts++; lastCut = [c.sx, c.sy]; trail = []; addTrail(c.sx, c.sy); audio.ui('cutOn'); }
    },
    drag(c) { if (inTool('wave')) aimAt(c); else if (inTool('c4')) c4.drag(c); else if (inTool('lance')) burn = [c.x, c.y]; else if (inTool('winch')) pull = [c.x, c.y]; else if (inTool('ball')) { wt = [c.x, c.y]; wreckDirty = true; } else { addTrail(c.x, c.y); slice(c.x, c.y); } },
    dragEnd(c, cancel) { if (inTool('wave')) { const a = aim; aimFrom = null; aim = null; world.setAim && world.setAim(null); if (!a || cancel || (water && water.bucket > 1)) return; if (S.time === 0) setTime(S.speedV || 1); began(); run.waves++; send({ c: 'wave', o: [0, 60, 0], d: [0, -1, 0], from: a.from, to: a.to, size: S.wave, power: S.wpow }); buzz(18); return; } if (inTool('c4')) c4.dragEnd(c, cancel); else if (inTool('lance')) { burn = null; audio.ui('lanceOff'); } else if (inTool('winch')) { pull = null; send({ c: 'winchFree' }); } else if (inTool('ball')) { if (wt) { if (wreckDirty) sendTarget(); send({ c: 'wreckFree' }); } wt = null; wreckDirty = false; } else { if (!cancel) slice(c.x, c.y, true); cutting = false; lastCut = null; audio.ui('cutOff'); } },
  });

  // ---- aiming the bucket ---------------------------------------------------------------------------
  // Press on the building: the bucket stands on your side of it, dragging swings it around. Press on open ground: it stands there and pours to
  // where the finger goes (or at the building, as long as the finger has hardly moved).
  let aimFrom = null, aim = null, foot = null, tall = 20;
  function ground(x, y) { const r = input.ray(x, y); if (r.d[1] > -.02) return null; const t = -r.o[1] / r.d[1]; return [r.o[0] + r.d[0] * t, r.o[2] + r.d[2] * t]; }
  function overTarget(x, y) { const r = input.ray(x, y), F = foot || [14, 12], lo = [-F[0] / 2, 0, -F[1] / 2], hi = [F[0] / 2, tall, F[1] / 2]; let a = 0, b = 1e9; for (let k = 0; k < 3; k++) { const u = (lo[k] - r.o[k]) / r.d[k], v = (hi[k] - r.o[k]) / r.d[k]; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); } return a < b; }
  function aimStart(c) { const r = input.ray(c.sx, c.sy); if (overTarget(c.sx, c.sy)) aimFrom = { swing: Math.atan2(r.o[0], r.o[2]) }; else { const g = ground(c.sx, c.sy); aimFrom = g ? { at: g } : null; } }
  function aimAt(c) {
    if (!aimFrom) return; const V = 400 + 2200 * S.wave ** 1.3, R = Math.cbrt(V / (Math.PI * 1.44)), F = foot || [14, 12], keep = v => v.map(q => Math.max(-34 + R, Math.min(52, q))); let p, to = [0, 0];
    const clear = (p, u) => { for (let i = 0; i < 90 && Math.abs(p[0]) < F[0] / 2 + R + 3 && Math.abs(p[1]) < F[1] / 2 + R + 3; i++) { p[0] += u[0] * .6; p[1] += u[1] * .6; } return p; };
    if (aimFrom.at) { p = aimFrom.at.slice(); const l = Math.hypot(p[0], p[1]) || 1; p = keep(clear(p, [p[0] / l || 1, p[1] / l])); const g = ground(c.x, c.y); if (g && Math.hypot(c.x - c.sx, c.y - c.sy) > 26) to = g; }
    else { const a = aimFrom.swing - (c.x - c.sx) * .012, u = [Math.sin(a), Math.cos(a)]; p = keep(clear([0, 0], u)); }
    aim = { from: p, to }; if (world.setAim) world.setAim({ p: [p[0], 0, p[1]], yaw: Math.atan2(to[0] - p[0], to[1] - p[1]), tilt: .22 + Math.sin(clock * 5) * .03, r: R, h: 1.6 * R, fill: 1, k: 1 });
  }

  // ---- C4 and close-up ------------------------------------------------------------------------------
  let toastT = 0; const toast = t => { el.toast.textContent = t; el.toast.hidden = false; toastT = Math.max(1.8, t.length * .075); };
  const c4 = createC4({ S, send, hud, click, buzz, store, toast, began, setTime: v => setTime(v), slider, paintSlider, world, onBoom: n => { run.charges += n; shotT = 1.3; }, beforeBoom: () => keepSetup() });
  let autoMini = false;
  const near = createNear({ hud, world, send, click, building: () => buildings.find(b => b.id === S.building), onEnter() { if (!hud.classList.contains('mini')) { autoMini = true; setMini(true); } }, onLeave() { if (autoMini) setMini(false); autoMini = false; } });

  // ---- saved setups and replays ----------------------------------------------------------------------
  let shot = '', shotT = 0, playing = null, setupOf = 0; const watching = () => !!player && player.on;
  /** a small picture of the scene as it is now; the canvas can only be read right after drawing */
  const snapshot = () => {
    try { const c = document.createElement('canvas'), w = canvas.width, h = canvas.height, k = Math.min(w / 4, h / 3) * .86; c.width = 176; c.height = 132; world.render(0); c.getContext('2d').drawImage(canvas, (w - 4 * k) / 2, Math.max(0, h * .46 - 1.5 * k), 4 * k, 3 * k, 0, 0, 176, 132); return c.toDataURL('image/jpeg', .72); } catch { return ''; }
  };
  const uiData = thumb => ({ name: '', date: Date.now(), thumb: thumb || '', by: c4.by(), run: { ...run }, c4: c4.snap() });
  async function capture(kind, thumb) { const asked = session.capture(kind), u = uiData(thumb || snapshot()), t = await asked; t.ui = u; return t; }
  /** the moment before a detonation; asked for first, so the simulation answers before it obeys the blast */
  function keepSetup() { if (!session || watching()) return; const k = ++setupOf; capture('state').then(t => { if (k === setupOf) saved.keepLast(t); }).catch(e => console.warn('last setup', e)); }
  const saved = session && createSaved({
    platform, buildings, click, toast: t => toast(t), body: () => el.sheet.dataset.s === 'saved' && !el.sheet.hidden ? $('.body', el.sheet) : null, canSave: () => !watching() && !session.busy,
    makeState: () => capture('state'), makeReplay: () => capture('replay', shot), onRestore(t) { if (!t) return; after = null; if (t === saved.last) return DO.runBack(); closeSheet(); if (watching()) player.leave(); fx.clear(); session.restore(t); }, onPlay: t => watch(t),
  });
  const player = session && createPlayer({ hud, session, click, getTime: () => S.time, setTime: (v, q) => setTime(v, q) });
  function watch(t) { closeSheet(); playing = t; if (!watching()) toolWas = S.tool; setTool('look', true); if (autoMini) near.reset(); fx.clear(); session.play(t); }
  function busyBar(v, text) { el.busy.hidden = v == null; if (v != null) { $('b', el.busy).textContent = text; $('u', el.busy).style.transform = `scaleX(${clamp(v, .02, 1)})`; } }
  if (session) session.on(m => {
    if (m.type === 'building') { S.building = m.id; tapeMat = session.tape && session.tape.mat || 'default'; resetRun(); fx.clear(); paintSite(); shot = ''; }
    else if (m.type === 'start') { rushText = m.mode === 'state' ? 'Bringing it back' : ''; if (m.mode === 'replay') { player.start(m); recordedView(0); lab.watch(m.tape.phys || {}); } else busyBar(.02, rushText); }
    else if (m.type === 'progress') { c4.hush(); busyBar(m.v, rushText || 'Finding the moment'); }
    else if (m.type === 'arrived') {
      busyBar(null); c4.hush(); fx.clear(); lastTop = 0; topV = 0; run.down = 0; downT = 0; standWas = lastStand; collapseT = 0; if (player.on) { player.arrived(); recordedView(lastN); }
      if (m.tape) { if (after) lab.impose(after.base); else lab.adopt(physAt(m.tape)); after = null; if (lab.armed()) { const o = cleanUI(m.tape.ui).c4; setTool('c4', true); c4.load(o); mine = .5; return; } const u = cleanUI(m.tape.ui); Object.assign(run, u.run, { on: false, down: 0 }); setTool('c4', true); c4.load(u.c4); paintSlider('c4'); paintSlider('stagger'); toast((u.name || 'Last setup') + ' is back'); }
    }
    else if (m.type === 'end') player.ended(); else if (m.type === 'live') { busyBar(null); if (watching()) { lab.watch(null); player.leave(); setTool(toolWas === 'ball' ? 'look' : toolWas, true); } }
    else if (m.type === 'drift') toast('Recorded in another version of the game. It may end differently.');
    else if (m.type === 'error') { busyBar(null); after = null; tapeMat = null; lab.watch(null); player.leave(); resetRun(); fx.clear(); paintSite(); toast(m.message || 'This file could not be played.'); }
  });
  let rushText = '', toolWas = 'c4';
  let lastN = 0;
  /** the recorded camera at a step: notes are sparse, so after a jump the latest one before it counts */
  function recordedView(n) { if (!session.follow || !playing) return; let v = null; for (const [k, m] of playing.log) { if (k > n && v) break; if (m.c === 'note' && m.k === 'cam') v = m.v; } if (v && v.length === 6) world.setPose(v); }
  async function playerDo(k) {
    if (player.click(k)) return; click(k === 'close' ? 'open' : 'click');
    if (k === 'over') { const p = playing ? physAt(playing, lastN) : {}; session.takeOver(); lab.adopt(p); run.on = lastStand < .995; const u = cleanUI(playing && playing.ui); c4.load(u.c4 && { ...u.c4, batches: [] }); toast('Your turn'); }
    if (k === 'close') { tapeMat = null; resetRun(); fx.clear(); session.stop(); }
    if (k === 'save') { const t = playing; if (!t.ui) t.ui = uiData(''); if (!t.ui.thumb) t.ui.thumb = snapshot(); await saved.addReplay(t); }
    if (k === 'export') { const t = playing; if (!t.ui) t.ui = uiData(''); await saved.export(t); }
  }
  // ---- physics lab ---------------------------------------------------------------------------------
  // tapeMat: while a recording or saved state is on the site, its material counts, not the one remembered for this building
  let tapeMat = null, mine = 0; const meta = id => buildings.find(b => b.id === id), matNow = () => tapeMat || matFor(meta(S.building), S.mats[S.building]);
  /** The last setup again, but under the physics that are set now: that is the point of trying them. The tape is replayed exactly as it was
   *  and the live values follow when it has arrived. Only values that shape the building itself have to go into the tape, which can shift its timing. */
  let after = null;
  function restoreLast(p) {
    const t = saved.last, base = cleanPhysics(physAt(t)); if (needRebuild(base, p)) { after = null; session.restore({ ...t, phys: p, hash: [], log: t.log.map(e => e[1].c === 'phys' ? [e[0], { c: 'phys', set: { ...DEFAULTS, ...p } }] : e) }); } else { after = { base }; session.restore(t); }
  }
  /** a recording's physics at step n: what it was built with, plus every change made on the way */
  const physAt = (t, n = 1e9) => { const o = { ...t.phys }; for (const [k, m] of t.log) { if (k > n) break; if (m.c === 'phys') Object.assign(o, m.set); } return o; };
  const lab = createLab({
    hud, S, store, platform, world, send, click, buzz, toast: t => toast(t), canEdit: () => !watching() && !(session && session.busy), rebuild: () => rebuild(), hasMine: () => !!(saved && saved.last),
    runMine: p => { fx.clear(); restoreLast(p); }, about: () => ({ building: S.building, name: (meta(S.building) || { name: '' }).name, mat: matNow(), pieces }), onChange: () => paintLab(),
  });
  function paintLab() { if (!lab) return; const n = lab.count, b = $('.labkey', hud), e = b.querySelector('em'); b.setAttribute('aria-expanded', lab.open); b.setAttribute('aria-label', n ? `Physics lab, ${n} changed` : 'Physics lab'); b.classList.toggle('mod', n > 0); e.hidden = !n; e.textContent = n; }
  function setMat(id, m) { S.mats = { ...S.mats, [id]: m }; store.set('mats', S.mats); }
  /** Android's back button and Escape: close the topmost thing. True when there was something to close */
  function back() {
    if (title.active) return false; if (!el.sheet.hidden) { closeSheet(); return true; } if (modes.quiet) return modes.back(); if (hud.classList.contains('phasing')) { c4.togglePhases(false); return true; } if (hud.classList.contains('popping')) { c4.shut(); return true; }
    if (hud.classList.contains('picking')) { DO.picker(); return true; } if (lab.back()) { paintLab(); return true; } if (near.on) { near.out(); return true; } if (watching()) { playerDo('close'); return true; } if (!el.result.hidden) { el.result.hidden = true; return true; } return false;
  }
  window.DeadLoadBack = back;

  // ---- quiet HUD: everything folds into one strip, and steps aside by itself while you drag or it falls -----
  function setMini(b) { hud.classList.toggle('mini', b); hud.classList.remove('picking'); el.strip.hidden = !b; if (b) { c4.shut(); if (hud.classList.contains('phasing')) c4.togglePhases(false); } $('.bub', hud).setAttribute('aria-expanded', false); placeNotch(); }
  let waveT = 0, fingerT = 0, collapseT = 0, standWas = 1;
  function peek(dt) {
    if (fingerT > 0) fingerT += dt; if (collapseT > 0) collapseT -= dt; if (waveT > 0) { waveT -= dt; if (water && (water.bucket > 1 || water.rate > .15)) collapseT = Math.max(collapseT, .5); }
    const fell = standWas - lastStand; standWas += (lastStand - standWas) * Math.min(1, dt * 1.5); if (fell > .05 && run.on && collapseT <= 0) collapseT = 3; else if (fell > .05 && collapseT > 0) collapseT = Math.max(collapseT, 1.2);
    hud.classList.toggle('peek', (fingerT > .18 || (collapseT > 0 && !lab.open) || (downT > 0 && !!run.down)) && el.sheet.hidden && !hud.classList.contains('phasing'));
  }

  // ---- global switches ----------------------------------------------------------------------------
  function setTime(v, quiet) { S.time = v; if (v) S.speedV = v; send({ c: 'time', scale: v }); fx.setTimeScale && fx.setTimeScale(v); audio.setTimeScale && audio.setTimeScale(v); for (const b of hud.querySelectorAll('.pause-b')) { b.classList.toggle('on', v === 0); b.setAttribute('aria-pressed', v === 0); b.setAttribute('aria-label', v ? 'Pause' : 'Play'); b.innerHTML = v ? ICONS.pause : ICONS.play; } $('.speed-b', hud).textContent = speedName(S.speedV || 1); hud.classList.toggle('paused', v === 0); if (!quiet) click('toggle'); }
  function setLoad(b, quiet) { S.load = b; world.setLoadView(b); fx.setLoadView && fx.setLoadView(b); for (const k of hud.querySelectorAll('.load-b')) { k.classList.toggle('on', b); k.setAttribute('aria-pressed', b); } el.legend.hidden = !b; hud.classList.toggle('xray', b); if (!quiet) click('toggle'); }
  function setTips(b, quiet) { S.tips = b; store.set('tips', b); world.setTips(b); const k = $('.tips-b', hud); k.classList.toggle('on', b); k.setAttribute('aria-pressed', b); if (b) send({ c: 'tips' }); paintTip(); if (!quiet) click('toggle'); }

  // ---- tips: numbered pins on the columns and one line of reasoning ---------------------------------
  let tips = [], tipI = 0, tipsAt = 0; const pins = [];
  function paintTip() {
    const on = S.tips && !!tips.length && !run.down; el.tip.hidden = !on; pins.forEach((p, i) => { p.el.hidden = !on || i >= tips.length; p.el.classList.toggle('on', i === tipI); });
    if (on) { const t = tips[tipI]; $('b', el.tip).textContent = tipI + 1; $('span', el.tip).textContent = t.why || 'This column is carrying a lot. Try it first.'; }
  }
  function showTip(i) { tipI = (i + tips.length) % Math.max(1, tips.length); paintTip(); }
  function setTipList(l) { tips = (l || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5); tipI = Math.min(tipI, Math.max(0, tips.length - 1)); while (pins.length < tips.length) { const e = document.createElement('i'); e.className = 'pin tn'; e.textContent = pins.length + 1; el.pins.append(e); pins.push({ el: e, at: null }); } paintTip(); }
  function movePins() { if (!S.tips || el.tip.hidden) return; pins.forEach((p, i) => { const t = tips[i]; if (!t) { p.at = null; return; } const q = p.at = project([t.p[0], t.p[1] + (t.h || 3) * .55, t.p[2]]); if (q) p.el.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; }); }

  // ---- banners and result ---------------------------------------------------------------------------
  let banT = 0, banK = '', banCd = {}, downT = 0;
  function banner(text, hot, key = text, cool = 9) { if (title.active || modes.quiet || run.down || (banCd[key] || 0) > clock) return; banCd[key] = clock + cool; el.banner.innerHTML = `<span class="${hot ? 'hot' : ''}">${text}</span>`; banT = 2.3; }
  function plural(n, w, p = w + 's') { return n ? `${num(n)} ${n === 1 ? w : p}` : ''; }
  /** what the street has to say about it */
  function hoodLine() {
    const h = hoodNow; if (!S.hood || !h) return ''; const hit = h.hit || 0, lost = h.down || 0, n = h.things || 0; if (!hit && !lost && !n && !cars) return 'Neighbours: untouched. They will complain anyway.';
    const odd = Math.max(0, n - cars), t = [hit ? plural(hit, 'house') + ' hit' : '', lost ? num(lost) + ' lost' : '', plural(cars, 'car'), odd ? plural(odd, 'thing') + ' in the street' : ''].filter(Boolean).join(', ');
    return `Neighbours: ${t}. ${lost > 1 ? 'You are not getting this deposit back.' : lost ? 'That one was not on the plan.' : hit ? 'Expect letters.' : cars > 3 ? 'The insurers have your number.' : 'A broom will do.'}`;
  }
  function showResult() {
    const again = saved && run.charges && saved.last && saved.last.building === S.building, b = buildings.find(x => x.id === S.building), used = [plural(run.charges, 'charge'), plural(run.swings, 'swing'), plural(run.balls, 'cannonball'), plural(run.cuts, 'cut'), plural(run.drops, 'drop'), plural(run.pulls, 'pull'), plural(run.waves, 'wave')].filter(Boolean).slice(0, 3).join(', ');
    el.banner.innerHTML = ''; el.result.innerHTML = `<button class="x" type="button" data-do="resClose" aria-label="Dismiss">${ICONS.close}</button><h2>It's down</h2><p class="tn"><b>${Math.max(1, Math.round(run.t))} s</b>${used ? `<span>${used}</span>` : ''}<span>${num(pieces)} pieces</span></p>${hoodLine() ? `<p class="r-n tn">${hoodLine()}</p>` : ''}<div class="r-b">${session ? `${again ? '<button class="btn hotb" type="button" data-do="runBack">Run it back</button>' : ''}<button class="btn${again ? '' : ' hotb'}" type="button" data-do="watchRun">Watch replay</button>` : ''}<button class="btn" type="button" data-do="rebuild">Start fresh</button><button class="btn" type="button" data-do="nextSite">Next building</button></div>`;
    el.result.hidden = false; el.result.setAttribute('aria-label', `${b ? b.name : 'Building'} is down`); buzz([20, 60, 20]); paintTip();
  }

  // ---- sheets -------------------------------------------------------------------------------------
  let opener = null;
  function openSheet(name, tab) {
    opener = document.activeElement; const h = $('h2', el.sheet), b = $('.body', el.sheet); el.sheet.dataset.s = name; click('open');
    if (name === 'saved') { h.textContent = 'Saved'; el.sheet.hidden = false; saved.open(tab); $('header button', el.sheet).focus({ preventScroll: true }); return; }
    if (name === 'sites') {
      h.textContent = 'Pick a building'; paintStreet();
    } else {
      h.textContent = 'Settings'; const row = (l, k, d) => `<div class="row"><span><b>${l}</b><small>${d}</small></span><button class="sw" type="button" role="switch" data-set="${k}" aria-checked="${S[k]}" aria-label="${l}"><i></i></button></div>`;
      b.innerHTML = `<div class="row two"><button class="btn hotb" type="button" data-do="menu">Main menu</button></div>${session ? `<div class="row two"><button class="btn" type="button" data-do="setups">${ICONS.save}Saved setups</button><button class="btn" type="button" data-do="replays">${ICONS.film}Replays</button></div>` : ''}<div class="row q"><span><b>Quality</b><small>Lower it if the game stutters.</small></span><div class="seg" role="radiogroup" aria-label="Quality">${[['low', 'Low'], ['med', 'Medium'], ['high', 'High']].map(([v, t]) => `<button type="button" role="radio" data-q="${v}" class="${S.quality === v ? 'on' : ''}" aria-checked="${S.quality === v}">${t}</button>`).join('')}</div></div>
        <div class="row q"><span><b>Smoke</b><small class="sm-t">${smokeText()}</small></span><div class="seg" role="radiogroup" aria-label="Smoke">${[['classic', 'Classic'], ['volumetric', 'Volumetric']].map(([v, t]) => `<button type="button" role="radio" data-smoke="${v}" class="${S.smoke === v ? 'on' : ''}" aria-checked="${S.smoke === v}">${t}</button>`).join('')}</div></div>
        <div class="row q"><span><b>Neighbourhood</b><small class="hd-t">${hoodText()}</small></span><div class="seg" role="radiogroup" aria-label="Neighbourhood">${[[true, 'Destructible'], [false, 'Scenery']].map(([v, t]) => `<button type="button" role="radio" data-hood="${v ? 1 : 0}" class="${S.hood === v ? 'on' : ''}" aria-checked="${S.hood === v}">${t}</button>`).join('')}</div></div>
        <div class="row q"><span><b>Camera shake</b><small>Big hits only. A long rumble stays gentle.</small></span><div class="seg" role="radiogroup" aria-label="Camera shake">${[[0, 'Off'], [.5, 'Light'], [1, 'Full']].map(([v, t]) => `<button type="button" role="radio" data-shake="${v}" class="${S.camShake === v ? 'on' : ''}" aria-checked="${S.camShake === v}">${t}</button>`).join('')}</div></div>
        ${row('Sound', 'sound', 'Impacts, creaks and the city.')}${row('Tips', 'tips', 'Mark the columns worth hitting.')}${navigator.vibrate ? row('Vibration', 'buzz', 'A tap in the hand with every hit.') : ''}
        <div class="row ends2"><button class="btn" type="button" data-do="home">Reset view</button><button class="btn" type="button" data-do="clearBalls">Clear cannonballs</button><button class="btn" type="button" data-do="hintShow">Show controls</button></div>`;
    }
    el.sheet.hidden = false; const cur = $('.lot.on', b); if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' }); $('header button', el.sheet).focus({ preventScroll: true });
  }
  const matChips = () => { const b = meta(S.building), l = allowed(b), on = matNow(); return `<div class="mats"><p>${b ? b.name : 'This building'} is made of</p><div role="radiogroup" aria-label="Material">${MATS.map(m => `<button type="button" role="radio" data-mat="${m.id}" class="${m.id === on ? 'on' : ''}" aria-checked="${m.id === on}" ${l.includes(m) ? '' : 'disabled'}>${m.pic}<b>${m.name}</b><small>${l.includes(m) ? m.line : 'Not for this one'}</small></button>`).join('')}</div></div>`; };
  // 16 buildings are a long street: a row of kinds narrows it down. Newcomers without a kind still show under All.
  const KINDS = [['all', 'All'], ['low', 'Low', 'corner court stilts garage'], ['tall', 'Towers', 'exchange needle spire twins crooked'], ['odd', 'Odd', 'gate loop logs topheavy crooked stilts'], ['works', 'Works', 'stack cooling viaduct garage clearspan'], ['steel', 'Steel', 'scales xtower longarm fourlegs clearspan']]; let siteKind = 'all';
  function paintStreet() {
    const b = $('.body', el.sheet), K = KINDS.map(([id, t, l]) => [id, t, l ? buildings.filter(x => l.split(' ').includes(x.id)) : buildings]), list = K.find(k => k[0] === siteKind)[2], tall = Math.max(30, ...list.map(x => x.height)), H = innerHeight < 520 ? 118 : 220, k = (H - 24) / tall;
    b.innerHTML = `<div class="kinds" role="radiogroup" aria-label="Kind">${K.map(([id, t, l]) => `<button type="button" role="radio" data-kind="${id}" class="${id === siteKind ? 'on' : ''}" aria-checked="${id === siteKind}">${t}<i class="tn">${l.length}</i></button>`).join('')}</div>${matChips()}
      <div class="street">${list.map(x => `<div class="lot${x.id === S.building ? ' on' : ''}"><button class="lot-m" type="button" data-site="${x.id}">${elevation(x, 132, H, k * Math.min(2, Math.pow(tall / x.height, .32)))}<b>${x.name}</b><span class="tn lot-n">${kindOf(x)}, ${Math.round(x.height)} m</span><span class="lot-b">${x.blurb || ''}</span></button><div class="lot-s">${allowed(x).map(m => `<button type="button" data-build="${x.id}" data-as="${m.id}" class="${m.id === matFor(x, S.mats[x.id]) ? 'on' : ''}" aria-label="${x.name} in ${m.name}" title="${m.name}">${m.pic}</button>`).join('')}</div></div>`).join('')}</div>`;
    const cur = $('.lot.on', b); if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function closeSheet() { if (el.sheet.hidden) return; el.sheet.hidden = true; if (opener && opener.focus) opener.focus({ preventScroll: true }); }
  function hideHint() { el.hint.hidden = true; store.set('hinted', true); }

  function resetRun() { Object.assign(run, { t: 0, on: false, charges: 0, balls: 0, cuts: 0, swings: 0, drops: 0, pulls: 0, waves: 0, down: 0 }); water = null; hoodNow = null; cars = 0; waveT = 0; c4.reset(); near.reset(); shake(false); winch = pull = hookAt = null; collapseT = 0; standWas = lastStand = 1; tips = []; tipsAt = clock + .8; el.result.hidden = true; el.banner.innerHTML = ''; banCd = {}; strain = shownStrain = 0; downT = 0; wreckNow = null; wt = null; trail = []; audio.ui('cutOff'); paintTip(); }
  let ballAgain = 0;
  function rebuild() { tapeMat = null; resetRun(); paintSite(); fx.clear(); onReset(); if (S.tool === 'ball') ballAgain = .7; }
  function goSite(id) { closeSheet(); tapeMat = null; S.building = id; paintSite(); resetRun(); fx.clear(); onBuilding(id); if (S.tool === 'ball') ballAgain = .7; }
  const kindOf = b => ({ stack: 'Chimney', cooling: 'Cooling tower', viaduct: 'Road bridge' })[b.id] || plural(b.floors, 'floor');
  function paintSite() { const b = buildings.find(x => x.id === S.building) || buildings[0]; if (!b) return; $('.site-name', hud).textContent = b.name; const m = matById(matNow()); $('.site-sub', hud).textContent = `${m.id === 'default' ? '' : m.name + ', '}${kindOf(b)}, ${Math.round(b.height)} m`; $('.site-mat', hud).innerHTML = m.pic; $('.site', hud).setAttribute('aria-label', `${b.name}, ${m.name}. Pick a building`); if (audio.setMaterial) audio.setMaterial(m.id); }

  const DO = {
    menu: () => { closeSheet(); if (watching()) player.leave(); if (lab.open) { lab.toggle(); paintLab(); } c4.shut(); setTips(false, true); shake(false); el.result.hidden = true; near.reset(); hideHint(); click('open'); modes.open(); },
    setups: () => openSheet('saved', 'setups'), replays: () => openSheet('saved', 'replays'), smoke: () => { setSmoke(S.smoke === 'classic' ? 'volumetric' : 'classic'); click('toggle'); },
    runBack: () => { if (!saved.last) return; click('open'); closeSheet(); if (watching()) player.leave(); lab.watch(null); fx.clear(); restoreLast(lab.diff()); },
    lab: () => { if (!lab.open) { closeSheet(); if (hud.classList.contains('phasing')) c4.togglePhases(false); c4.shut(); el.result.hidden = true; } lab.toggle(); paintLab(); }, watchRun: () => { click('open'); capture('replay', shot).then(watch).catch(() => toast('The recording could not be read')); },
    sites: () => openSheet('sites'), settings: () => openSheet('settings'), close: () => { click(); closeSheet(); }, rebuild: () => { click('open'); rebuild(); }, load: () => setLoad(!S.load), tips: () => setTips(!S.tips), boom: () => { if (hud.classList.contains('picking')) DO.picker(); c4.detonate(); },
    pause: () => setTime(S.time ? 0 : S.speedV || 1), speed: () => setTime(SPEEDS[(SPEEDS.indexOf(S.speedV || 1) + 1) % SPEEDS.length]), mini: () => { autoMini = false; click('toggle'); setMini(!hud.classList.contains('mini')); }, picker: () => { const b = hud.classList.toggle('picking'); $('.bub', hud).setAttribute('aria-expanded', b); if (!b) c4.shut(); click(b ? 'open' : 'click'); placeNotch(); },
    undo: () => c4.undo(), phases: () => c4.togglePhases(), retag: () => c4.setMode('group'), strip: () => c4.setMode('remove'), editDone: () => c4.setMode('place'), clearG: () => c4.clear(S.g), shake: () => shake(!shaking), drain: () => { send({ c: 'waterClear' }); audio.ui('drain'); click(); }, unhook: () => { send({ c: 'winchOff' }); winch = pull = null; click(); },
    floorUp: () => near.step(1), floorDown: () => near.step(-1), nearOut: () => near.out(),
    c4clear: () => c4.clear(), home: () => { near.reset(); world.resetView(); click(); closeSheet(); }, clearBalls: () => { send({ c: 'clearBalls' }); click(); closeSheet(); }, hintOk: () => { hideHint(); click(); }, hintShow: () => { closeSheet(); el.hint.hidden = false; click(); },
    tipPrev: () => { showTip(tipI - 1); click(); }, tipNext: () => { showTip(tipI + 1); click(); }, resClose: () => { el.result.hidden = true; click(); }, nextSite: () => { const i = buildings.findIndex(x => x.id === S.building); click('open'); goSite(buildings[(i + 1) % buildings.length].id); },
  };
  hud.addEventListener('click', e => {
    const b = e.target.closest('button,[data-do]'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.pl) { playerDo(d.pl); return; } if (saved && (d.sv || d.tab)) { saved.click(d, b); return; }
    if (d.do) DO[d.do](); else if (c4.click(d, b)) return; else if (d.tool) setTool(d.tool); else if (d.site) { click('open'); goSite(d.site); }
    else if (d.build) { setMat(d.build, d.as); click('open'); goSite(d.build); }
    else if (d.mat) { setMat(S.building, d.mat); click('open'); goSite(S.building); }
    else if (d.q) { S.quality = d.q; applyQuality(); click('toggle'); for (const x of hud.querySelectorAll('[data-q]')) { x.classList.toggle('on', x.dataset.q === d.q); x.setAttribute('aria-checked', x.dataset.q === d.q); } }
    else if (d.hood) { setHood(d.hood === '1'); }
    else if (d.kind) { siteKind = d.kind; click('toggle'); paintStreet(); }
    else if (d.smoke) { setSmoke(d.smoke); click('toggle'); }
    else if (d.shake) { setShake(+d.shake); click('toggle'); }
    else if (d.set) { const v = !S[d.set]; if (d.set === 'tips') setTips(v); else { S[d.set] = v; store.set(d.set, v); if (d.set === 'sound') audio.setMuted(!v); click('toggle'); if (d.set === 'buzz') buzz(20); } b.setAttribute('aria-checked', v); }
  });
  hud.addEventListener('change', e => { if (saved && e.target.dataset.name) saved.rename(e.target); });
  hud.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.name) e.target.blur(); });
  const hoodText = () => S.hood ? 'Houses, cars and trees can go too.' : 'Untouchable. Lighter on the phone.';
  const setShake = v => { S.camShake = v; store.set('camShake', v); fx.setShake && fx.setShake(v); for (const x of hud.querySelectorAll('[data-shake]')) { const on = +x.dataset.shake === v; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); } };
  fx.setShake && fx.setShake(S.camShake);
  /** read by main.js when it builds; an untouched site is rebuilt at once, a run in progress is left alone */
  function setHood(v) {
    if (v === S.hood) return; S.hood = v; store.set('hood', v); click('toggle'); for (const x of hud.querySelectorAll('[data-hood]')) { const on = (x.dataset.hood === '1') === v; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); } const t = $('.hd-t', hud); if (t) t.textContent = hoodText();
    if (!run.on && !run.down && !c4.count && !watching()) rebuild(); else toast('From the next rebuild on');
  }
  const smokeText = () => S.smoke === 'classic' ? 'Light on the phone.' : 'Real depth and shadows. Heavier.';
  function setSmoke(v) { // the renderer may hand it back if this device cannot hold it
    S.smoke = v; store.set('smoke', v); if (fx.setSmoke) fx.setSmoke(v, () => { setSmoke('classic'); toast('Volumetric smoke is too heavy here. Back to Classic.'); });
    for (const x of hud.querySelectorAll('[data-smoke]')) { x.classList.toggle('on', x.dataset.smoke === v); x.setAttribute('aria-checked', x.dataset.smoke === v); } const t = $('.sm-t', hud); if (t) t.textContent = smokeText(); for (const x of hud.querySelectorAll('.smoke-b')) { x.classList.toggle('on', v !== 'classic'); x.setAttribute('aria-pressed', v !== 'classic'); }
  }
  function applyQuality() { world.setQuality(S.quality); fx.setQuality(S.quality); send({ c: 'quality', quality: S.quality }); }
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') { back(); return; } if (title.active || modes.quiet || !el.sheet.hidden || (e.target.matches && e.target.matches('input[type=text],input[type=search],textarea'))) return;
    if (watching()) { if (e.key === ' ' && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); playerDo('play'); } else if (e.key === 'l') setLoad(!S.load); else near.key(e.key.toLowerCase(), true); return; }
    const k = e.key.toLowerCase(); if (near.key(k, true)) return; if (k >= '0' && k <= '9') setTool(TOOLS[(+k + 9) % 10].id); else if (k === '-') setTool('wave'); else if (k === 'h') DO.mini(); else if (k === 'p') DO.lab(); else if (k === 'z') c4.undo(); else if (k === 'l') setLoad(!S.load); else if (k === 't') setTips(!S.tips); else if (k === 'r') DO.rebuild(); else if (k === 'enter' && !(e.target.closest && e.target.closest('button'))) c4.detonate(); else if (k === ' ' && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); DO.pause(); }
  });
  addEventListener('keyup', e => near.key(e.key.toLowerCase(), false));

  // ---- per frame ----------------------------------------------------------------------------------
  let clock = 0, strain = 0, shownStrain = 0, slow = 0, pieces = 0, lastWord = '', lastStand = 1, rest = 1, failAt = 0; // rest = this building's strain when untouched
  let lastNow = 0, lastTop = 0, topV = 0;
  function update(stats, dt) {
    const now = performance.now(); if (lastNow) dt = Math.min(.5, Math.max(dt, (now - lastNow) / 1000)); lastNow = now; // true time, whatever the frame rate
    clock += dt; if (run.on && !run.down && S.time > 0 && !watching()) run.t += dt; input.update(dt);
    if (audio.setView) audio.setView(world.three.camera);
    if (stats) {
      if (stats.tape) lastN = stats.tape.n;
      wreckNow = stats.wreck || null; quakeNow = stats.quake || null; if (stats.hood) hoodNow = stats.hood; water = stats.water && stats.water.bucket + stats.water.moving + stats.water.pooled > .5 ? stats.water : null; if (stats.winch) { winch = stats.winch; hookT = 0; } else if ((hookT -= dt) <= 0) winch = null; strain = clamp(stats.strain || 0, 0, 1); pieces = stats.chunks || pieces; if (stats.bodies > 1 && stats.rubble) pieces = Math.max(stats.chunks || 0, stats.rubble);
      if (stats.standing != null) lastStand = stats.standing;
    }
    if (wt) { const k = Math.exp(-dt * 9); if (Math.abs(grab[0]) + Math.abs(grab[1]) > .6) { grab[0] *= k; grab[1] *= k; wreckDirty = true; } if (wreckDirty || (held += dt) > .06) { wreckDirty = false; held = 0; sendTarget(); } }
    if (pull && (pullT += dt) > .045) { pullT = 0; sendPull(); } if (burn && (burnT += dt) >= .048) { burnT = 0; sendBurn(); }
    if (toastT > 0 && (toastT -= dt) <= 0) el.toast.hidden = true; c4.update(dt, stats); near.update(dt); lab.update(dt, stats); if (mine > 0 && (mine -= dt) <= 0) c4.detonate(); if (player) player.update(dt, stats); if (shotT > 0 && !watching() && (shotT -= dt) <= 0) shot = snapshot() || shot; peek(dt); if (fx.setQuake) fx.setQuake(shaking ? quakeNow : null, S.amp); if (hud.classList.contains('mini')) el.sbar.style.transform = `scaleX(${shownStrain.toFixed(3)})`;
    if (ballAgain > 0 && el.busy.hidden && (ballAgain -= dt) <= 0) showBall();
    // the needle climbs with weight behind it, and trembles harder the closer things are to letting go
    const goal = run.down ? 0 : strain; shownStrain += (goal - shownStrain) * Math.min(1, dt * (goal > shownStrain ? 5 : 1.6));
    const nerves = reduced.matches || S.time === 0 ? 0 : Math.max(0, shownStrain - .5) ** 1.2 * 1.5, j = clamp(shownStrain + (Math.sin(clock * 47) + Math.sin(clock * 71.3) * .7 + Math.random() - .5) * nerves * .022, 0, 1);
    el.fill.style.transform = `scaleX(${j.toFixed(4)})`; el.pin.style.transform = `translateX(${(j * el.scale.clientWidth).toFixed(1)}px)`; el.gauge.style.setProperty('--sh', (nerves * (Math.random() - .5) * 3).toFixed(2) + 'px');
    drawTrail(); movePins();
    if ((slow += dt) > .16) {
      slow = 0; const w = run.down ? 'Down' : shownStrain < .48 ? 'Steady' : shownStrain < .62 ? 'Working' : shownStrain < .78 ? 'Creaking' : shownStrain < .93 ? 'Straining' : 'Failing'; if (w !== lastWord) { el.word.textContent = lastWord = w; el.gauge.dataset.s = w; }
      el.standing.textContent = Math.round(lastStand * 100) + '%'; el.pieces.textContent = num(pieces); el.scale.setAttribute('aria-valuenow', Math.round(shownStrain * 100)); el.sbar.style.backgroundColor = el.fill.style.backgroundColor = ramp(Math.min(.93, .12 + shownStrain * .85));
      if (!run.on) { rest = strain || rest; failAt = clock + .5; }
      if (run.on && !run.down) { if (strain > .95 && clock > failAt) banner('Structure failing', true, 'fail', 14); else if (strain > Math.max(.5, rest + .12)) banner('Load is shifting', false, 'shift', 16); }
      if (inTool('winch')) { const t = winch ? winch.t || 0 : 0; el.unhook.disabled = !winch; el.wtx.textContent = !winch ? 'Tap the building to hook the cable, then drag to pull.' : pull ? (t > .7 ? 'Cable is singing. Keep pulling.' : 'Pulling') : 'Hooked. Drag to pull.'; }
      if (inTool('wave')) paintWater();
      if (inTool('quake')) { const n = quakeNow && quakeNow.nat; el.nat.hidden = !n; if (n) { const v = clamp(Math.log(n / .3) / Math.log(HZ), 0, 1), hit = Math.abs(v - S.freq) < .05; el.nat.style.setProperty('--v', v); el.nat.classList.toggle('hit', hit); } }
      if (S.tips && clock > tipsAt && !run.down && !watching() && !modes.quiet) { tipsAt = clock + 2; send({ c: 'tips' }); }
    }
    if (banT > 0 && (banT -= dt) <= 0) { const s = el.banner.firstElementChild; if (s) s.classList.add('out'); }
    // hold the card back while anything tall is still coming down
    const top = stats && stats.topY || 0; topV += ((lastTop - top) / Math.max(dt, .001) - topV) * Math.min(1, dt * 2); lastTop = top;
    if (downT > 0 && (downT -= dt) <= 0) { if (topV > .15 && clock - run.down < 18) downT = .3; else if (!lab.running && !lab.open && !modes.quiet) showResult(); }
    modes.update(dt, stats);
  }

  function event(ev) {
    modes.event(ev);
    switch (ev.e) {
      case 'c4': case 'c4off': case 'c4g': case 'c4ghost': case 'boomGroup': c4.event(ev); break;
      case 'pick': near.picked(ev); break;
      case 'bucketIn': buzz([60, 30, 30]); break;
      case 'bucketTip': collapseT = Math.max(collapseT, 2.2); waveT = 7; break; // stand aside for the show
      case 'winchOn': hookAt = ev.p; buzz(20); if (pull) sendPull(); break;
      case 'ball': if (ev.kind === 'wreck') { wreckBall = ev; paintSlider('mass'); } break;
      case 'hood': if (ev.on && !watching()) banner('That was the neighbours', false, 'hood', 40); break;
      case 'thingBreak': withType(ev, t => { if (t === 'car' || t === 'van') cars++; }); break;
      case 'tips': setTipList(ev.list); break;
      case 'blast': buzz(40); break;
      case 'miss': if (S.tool !== 'hammer' && S.tool !== 'cannon' && !burn) click('deny'); break;
      case 'down': if (watching() || modes.quiet) break; if (!run.down && !title.active) { run.down = clock; run.on = false; downT = 2.6; el.banner.innerHTML = ''; paintTip(); } break; // let the dust have its moment first
      case 'error': el.result.innerHTML = `<h2>Site closed</h2><p>${ev.message || 'Something went wrong.'}</p><div><button class="btn hotb" type="button" data-do="rebuild">Try again</button></div>`; el.result.hidden = false; break;
    }
  }

  function loading(p, text) {
    if (title.active) { if (p == null || p >= 1) title.ready(); else title.progress(p, text); return; }
    el.busy.hidden = p == null || p >= 1; if (!el.busy.hidden) { $('b', el.busy).textContent = text || 'Rebuilding'; $('u', el.busy).style.transform = `scaleX(${p})`; }
  }
  const freePlay = () => { hud.classList.add('live'); setTime(S.time, true); requestAnimationFrame(placeNotch); if (!store.get('hinted', false)) setTimeout(() => { if (!run.on && !modes.quiet) el.hint.hidden = false; }, 1500); };
  const modes = createModes({ S, hud, deck: el.deck, top: $('.top', hud), world, send, audio, fx, click, buzz, buildings, store, goSite, setTool, setLoad, setTime, c4, canvas, onFree: freePlay });
  title.onStart(() => { audio.unlock(); audio.setMuted(!S.sound); click('open'); hud.classList.add('live'); setTime(S.time, true); if (location.hash === '#free') freePlay(); else modes.open(); }); // #free goes straight to the sandbox: for tests and shortcuts

  canvas.addEventListener('pointerdown', () => { c4.shut(); if (hud.classList.contains('picking')) DO.picker(); });
  Object.keys(FMT).forEach(paintSlider); paintSite(); paintLab(); setTool(S.tool, true); setTips(S.tips, true); if (S.smoke !== 'classic') setSmoke(S.smoke); setTime(S.time, true); audio.setMuted(!S.sound);
  new ResizeObserver(placeNotch).observe(hud); const ro = new ResizeObserver(() => { hud.style.setProperty('--deck', (hud.classList.contains('mini') && !hud.classList.contains('picking') ? 64 : el.deck.offsetHeight) + 'px'); }); ro.observe(el.deck);
  /** facts from the sim once a building is up */
  function info(i) { pieces = i.chunks || pieces; lastStand = 1; foot = i.footprint || foot; tall = i.height || tall; lab.ready(); paintLab(); modes.built(i); }
  /** what a new building is made with; called by main.js right before it builds */
  function init(id) { return modes.init() || { mat: matFor(meta(id), S.mats[id]), phys: lab.building() }; }
  return { update, event, loading, info, init, state: S };
}
