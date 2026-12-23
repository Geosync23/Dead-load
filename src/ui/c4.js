// The C4 workbench: what a tap places (spread x floors x size), which blast group it joins, filling whole
// buildings, editing, phase timing, and the detonation countdown.
import { GROUP_COLORS, GROUP_INK } from './groups.js';
import { SPREADS, FLOORS, FILLS, PHASERS, find } from './pictos.js';
import { ICONS } from './icons.js';

const G8 = [1, 2, 3, 4, 5, 6, 7, 8], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), secs = v => (Math.round(v * 10) / 10).toFixed(1) + ' s';
const SIZES = v => v < .25 ? 'Small' : v < .6 ? 'Medium' : v < .87 ? 'Large' : 'Huge';

export const C4_TRAY = `<div class="pane c4p" data-p="c4">
  <div class="groups" role="radiogroup" aria-label="Blast group">${G8.map(g => `<button type="button" role="radio" class="grp tn" data-g="${g}" style="--g:${GROUP_COLORS[g]};--gi:${GROUP_INK[g]}" aria-label="Group ${g}"><b>${g}</b><i></i></button>`).join('')}</div>
  <div class="opts">
    <button type="button" class="opt" data-pop="spread" aria-expanded="false"><span class="o-pic"></span><span><small>Spread</small><b></b></span></button>
    <button type="button" class="opt" data-pop="floors" aria-expanded="false"><span class="o-pic"></span><span><small>Floors</small><b></b></span></button>
    <button type="button" class="opt" data-pop="size" aria-expanded="false"><span class="o-pic">${ICONS.brick}</span><span><small>Size</small><b></b></span></button>
    <button type="button" class="opt" data-pop="fill" aria-expanded="false"><span class="o-pic">${ICONS.fill}</span><span><small>Fill</small><b>Rig all</b></span></button>
  </div>
  <div class="editbar" hidden><p></p><button class="btn" type="button" data-do="editDone">Done</button></div>
  <div class="boom"><button class="key sq" type="button" data-do="undo" aria-label="Undo last placement" title="Undo (Z)" disabled>${ICONS.undo}</button><button class="key sq" type="button" data-pop="edit" aria-label="Edit charges" title="Edit charges" disabled>${ICONS.edit}</button>
    <button class="det" type="button" data-do="boom" disabled><span>Detonate</span><b class="tn">0</b></button><button class="key sq ph-b" type="button" data-do="phases" aria-label="Blast phases" title="Blast phases">${ICONS.phases}<i class="tn"></i></button><button class="key sq" type="button" data-do="setups" aria-label="Saved setups" title="Saved setups">${ICONS.save}</button></div></div>`;

export function createC4({ S, send, hud, click, buzz, store, toast, began, setTime, slider, paintSlider, world, onBoom, beforeBoom }) {
  const $ = (s, r = hud) => r.querySelector(s), all = s => [...hud.querySelectorAll(s)];
  Object.assign(S, { g: 1, spread: store.get('spread', 'one'), floors: store.get('floors', 'this'), gap: 1, parts: 4 });
  const charges = new Map(), batches = []; let mode = 'place', dirty = true, auto = true, delays = {}, cd = null, purge = 0, added = 0, addT = 0, open = '', sheet = false;

  // ---- elements outside the tray -------------------------------------------------------------------
  const pop = document.createElement('div'); pop.className = 'plate pop'; pop.hidden = true; $('.tray').before(pop);
  const ph = document.createElement('section'); ph.className = 'plate phases'; ph.hidden = true; ph.setAttribute('aria-label', 'Blast phases'); $('.deck').append(ph);
  const count = document.createElement('div'); count.className = 'count'; count.hidden = true; count.setAttribute('aria-hidden', 'true'); hud.append(count);
  const chip = document.createElement('div'); chip.className = 'fchip tn'; chip.hidden = true; hud.append(chip);

  const by = () => { const n = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (const c of charges.values()) n[c.g]++; return n; };
  const used = () => { const n = by(); return G8.filter(g => n[g]); };
  const delayOf = (g, u = used()) => auto || delays[g] == null ? Math.max(0, u.indexOf(g)) * S.gap : delays[g];

  // ---- painting ------------------------------------------------------------------------------------
  function paint() {
    dirty = false; const n = by(), tot = charges.size, u = used();
    for (const b of all('.grp')) { const g = +b.dataset.g; b.classList.toggle('on', g === S.g); b.setAttribute('aria-checked', g === S.g); b.lastElementChild.textContent = n[g] || ''; }
    hud.style.setProperty('--gc', GROUP_COLORS[S.g]); hud.style.setProperty('--gk', GROUP_INK[S.g]);
    const opt = (k, pic, t) => { const b = $(`.opt[data-pop=${k}]`); if (pic) b.firstElementChild.innerHTML = pic; $('b', b).textContent = t; b.setAttribute('aria-expanded', open === k); b.classList.toggle('on', open === k); };
    const sp = find(SPREADS, S.spread), fl = find(FLOORS, S.floors); opt('spread', sp[3], sp[1]); opt('floors', fl[3], ({ this: 'This', up: 'And up', low3: 'Low 3', alt: 'Every 2nd', all: 'All' })[S.floors]); opt('size', '', SIZES(S.c4)); opt('fill', '', 'Rig all');
    for (const d of all('.det[data-do=boom]')) { d.disabled = !tot || !!cd; d.classList.toggle('armed', !!tot && !cd); if (!cd) { d.firstElementChild.textContent = 'Detonate'; $('b', d).textContent = tot; } }
    for (const b of [...all('[data-do=undo]'), $('[data-pop=edit]')]) b.disabled = !tot || !!cd; $('.ph-b i').textContent = u.length > 1 ? u.length : ''; const e = $('.tool[data-tool=c4] em'); e.hidden = !tot; e.textContent = tot;
    for (const b of all('.bub em')) { b.hidden = !tot || S.tool !== 'c4'; b.textContent = S.g; }
    $('.editbar').hidden = mode === 'place'; $('.opts').hidden = mode !== 'place'; $('.editbar p').textContent = mode === 'group' ? `Tap or drag over charges to move them into group ${S.g}.` : 'Tap or drag over charges to take them off.';
    if (sheet) paintPhases();
  }

  // ---- pop-ups ---------------------------------------------------------------------------------------
  const grid = (l, k, cols) => `<div class="pgrid" style="--c:${cols}">${l.map(([id, t, d, p]) => `<button type="button" data-${k}="${id}" class="${S[k] === id ? 'on' : ''}">${p}<b>${t}</b><small>${d}</small></button>`).join('')}</div>`;
  function popup(k) {
    click('toggle'); open = open === k ? '' : k; pop.hidden = !open; hud.classList.toggle('popping', !!open); pop.dataset.k = open; if (!open) return paint();
    if (k === 'spread') pop.innerHTML = grid(SPREADS, 'spread', 3);
    if (k === 'floors') pop.innerHTML = grid(FLOORS, 'floors', 3);
    if (k === 'size') { pop.innerHTML = `<div class="ppad">${slider('c4', 'Charge size', '<span class="ends"><span>Small</span><span>Medium</span><span>Large</span><span>Huge</span></span>')}</div>`; paintSlider('c4'); }
    if (k === 'fill') pop.innerHTML = `<p class="ptx">Rig ${S.floors === 'all' || S.floors === 'this' ? 'every floor' : find(FLOORS, S.floors)[1].toLowerCase()} at once, into group ${S.g}.</p><div class="pgrid" style="--c:4">${FILLS.map(([id, t, p]) => `<button type="button" data-fill="${id}">${p}<b>${t}</b></button>`).join('')}</div><button type="button" class="btn hotb pack" data-fill="max"><span>Pack it</span><small>As much C4 as the building will hold</small></button>`;
    if (k === 'edit') pop.innerHTML = `<div class="plist"><button type="button" data-do="retag"><i class="sq8" style="background:${GROUP_COLORS[S.g]}">${''}</i><b>Move to group ${S.g}</b><small>Tap charges to change their group</small></button><button type="button" data-do="strip">${ICONS.bin}<b>Take off</b><small>Tap charges to remove them</small></button><button type="button" data-do="clearG" ${by()[S.g] ? '' : 'disabled'}>${ICONS.close}<b>Clear group ${S.g}</b><small>${by()[S.g]} charges</small></button><button type="button" data-do="c4clear">${ICONS.close}<b>Clear everything</b><small>${charges.size} charges</small></button></div>`;
    paint();
  }
  const shut = () => { if (open) { open = ''; pop.hidden = true; hud.classList.remove('popping'); dirty = true; } };

  // ---- phases sheet ------------------------------------------------------------------------------------
  function togglePhases(b = !sheet) { sheet = b; shut(); ph.hidden = !b; hud.classList.toggle('phasing', b); click(b ? 'open' : 'click'); if (b) paintPhases(); }
  const span = u => Math.max(3, Math.ceil(Math.max(0, ...u.map(g => delayOf(g, u))) + .75));
  let dragG = 0;
  function paintPhases() {
    const u = used().sort((a, b) => delayOf(a) - delayOf(b) || a - b), n = by(), T = span(u);
    if (!ph.firstChild) ph.innerHTML = `<header><h2>Blast phases</h2><button class="key sq" type="button" data-do="phases" aria-label="Close">${ICONS.close}</button></header><div class="lanes"></div>
      <div class="pline"><span>Gap between phases</span><span class="step"><button type="button" data-gap="-1" aria-label="Shorter gap">&minus;</button><b class="tn"></b><button type="button" data-gap="1" aria-label="Longer gap">+</button></span></div>
      <div class="pline"><span>Split everything into</span><span class="step"><button type="button" data-parts="-1" aria-label="Fewer phases">&minus;</button><b class="tn"></b><button type="button" data-parts="1" aria-label="More phases">+</button></span></div>
      <div class="pgrid phz" style="--c:6">${PHASERS.map(([id, t, p]) => `<button type="button" data-by="${id}">${p}<b>${t}</b></button>`).join('')}</div>
      <div class="pfoot"><div>${slider('stagger', 'Ripple')}</div><button class="det" type="button" data-do="boom"><span>Detonate</span><b class="tn">0</b></button></div>`;
    $('.pfoot .det b', ph).textContent = charges.size; $('.pfoot .det', ph).disabled = !charges.size; paintSlider('stagger'); const [a, b] = ph.querySelectorAll('.pline .step b'); a.textContent = secs(S.gap); b.textContent = `${S.parts} phases`; for (const x of ph.querySelectorAll('[data-by],[data-parts]')) x.disabled = !charges.size;
    const L = $('.lanes', ph), key = u.join() + '|' + T;
    if (!u.length) { L.innerHTML = '<p class="none">No charges yet. Place some, give them groups 1 to 8, and time each group here.</p>'; L.dataset.k = ''; return; }
    if (L.dataset.k !== key && !dragG) { L.dataset.k = key; L.innerHTML = u.map(g => `<div class="lane" data-lane="${g}" style="--g:${GROUP_COLORS[g]};--gi:${GROUP_INK[g]}"><span class="lc tn"><b>${g}</b><small></small></span><span class="lt"><i></i><em></em></span><span class="step"><button type="button" data-dt="-1" aria-label="Group ${g} earlier">&minus;</button><b class="tn"></b><button type="button" data-dt="1" aria-label="Group ${g} later">+</button></span></div>`).join(''); }
    for (const l of L.children) { const g = +l.dataset.lane, d = delayOf(g); $('small', l).textContent = n[g]; $('.step b', l).textContent = secs(d); l.style.setProperty('--t', Math.min(1, d / (dragG ? L._T : T))); l.style.setProperty('--n', dragG ? L._T : T); }
    L._T = dragG ? L._T : T;
  }
  const own = () => { if (auto) { const u = used(), d = {}; u.forEach(g => d[g] = delayOf(g, u)); delays = d; auto = false; } }; // first manual change freezes the even spacing
  ph.addEventListener('pointerdown', e => { const t = e.target.closest('.lt'); if (!t) return; dragG = +t.parentNode.dataset.lane; own(); t.setPointerCapture(e.pointerId); slide(e, t); });
  ph.addEventListener('pointermove', e => { const t = e.target.closest('.lt'); if (dragG && t) slide(e, t); });
  for (const n of ['pointerup', 'pointercancel']) ph.addEventListener(n, () => { if (dragG) { dragG = 0; $('.lanes', ph).dataset.k = ''; paintPhases(); } });
  function slide(e, t) { const r = t.getBoundingClientRect(), v = Math.round(clamp((e.clientX - r.left - 13) / (r.width - 26), 0, 1) * $('.lanes', ph)._T * 10) / 10; if (v !== delays[dragG]) { delays[dragG] = v; click('slide', v / 5); paintPhases(); } }

  // ---- placing -----------------------------------------------------------------------------------------
  let preT = 0, clrT = 0, ghosting = false, lastPre = 0, painting = null, at = [0, 0], strokeN = 0, lastPick = 0;
  const base = () => ({ size: S.c4, g: S.g, spread: S.spread, floors: S.floors });
  const preview = c => { clearTimeout(clrT); const r = c.ray(c.x, c.y); at = [c.x, c.y]; ghosting = true; lastPre = performance.now(); send({ c: 'c4preview', o: r.o, d: r.d, ...base() }); };
  const unghost = () => { clearTimeout(preT); if (!ghosting) return; ghosting = false; chip.hidden = true; send({ c: 'c4preview' }); };
  const place = (o, d) => { began(); send({ c: 'c4', o, d, ...base() }); buzz(12); };
  const pick = c => { const r = c.ray(c.x, c.y); send({ c: 'c4pick', o: r.o, d: r.d, action: mode, g: S.g }); };
  const single = () => S.spread === 'one' && S.floors === 'this';

  function detonate() {
    const n = charges.size; if (!n || cd) return click('deny'); if (S.time === 0) setTime(.6); if (beforeBoom) beforeBoom(); began(); const u = used(), k = S.time, nn = by(), d = {};
    u.forEach(g => d[g] = +(delayOf(g, u) * k).toFixed(3)); const big = Math.max(...u.map(g => nn[g])), stag = Math.min(S.stagger * .6, 3 / big); // a packed group still goes off within about 3 s
    send({ c: 'boom', delays: d, stagger: +(stag * k).toFixed(4) }); onBoom(n); click('detonate'); buzz([30, 40, 90]); shut(); if (sheet) togglePhases(false); mode = 'place'; batches.length = 0;
    const order = u.map(g => ({ g, t: d[g], n: nn[g], done: false })).sort((a, b) => a.t - b.t), end = order[order.length - 1].t; cd = { t: 0, order, end, tick: -1, tail: big * stag * k + .4 }; purge = 0;
    count.hidden = end <= 0; if (end > 0) count.innerHTML = `<b class="tn"></b><div class="ct"><i></i>${order.map(o => `<span class="tn" data-c="${o.g}" style="left:${o.t / end * 100}%;--g:${GROUP_COLORS[o.g]};--gi:${GROUP_INK[o.g]}">${o.g}</span>`).join('')}</div>`; dirty = true;
  }

  const api = {
    get count() { return charges.size; }, get busy() { return !!cd; }, get ghosting() { return ghosting; },
    press(c) { if (mode !== 'place') return; clearTimeout(preT); const q = { ...c }; preT = setTimeout(() => preview(q), 70); },
    pressEnd() { clearTimeout(preT); clearTimeout(clrT); clrT = setTimeout(unghost, 260); },
    act(c) { clearTimeout(clrT); unghost(); shut(); if (mode !== 'place') return pick(c); const r = c.ray(c.x, c.y); batches.push(1); place(r.o, r.d); },
    /** press and hold: paints single charges a metre apart, or drags the pattern about until it is let go */
    dragStart(c) { buzz(16); shut(); if (mode !== 'place') { painting = 'pick'; pick(c); return; } painting = single() ? { last: null } : 'aim'; strokeN = 0; preview(c); },
    drag(c) { const now = performance.now(); if (painting === 'pick') { if (now - lastPick > 70) { lastPick = now; pick(c); } return; } at = [c.x, c.y]; if (now - lastPre > (single() ? 45 : 100)) preview(c); },
    dragEnd(c, cancel) { const p = painting; painting = null; if (p && p !== 'pick') { if (p === 'aim') { if (!cancel) { const r = c.ray(c.x, c.y); batches.push(1); place(r.o, r.d); } } else { if (!cancel && !p.last) { const r = c.ray(c.x, c.y); strokeN = 1; place(r.o, r.d); } if (strokeN) batches.push(strokeN); } } unghost(); },
    detonate, popup, shut, togglePhases,
    undo() { if (cd) return; const n = batches.pop() || 1; for (let i = 0; i < n; i++) send({ c: 'c4undo' }); click(); buzz(8); },
    clear(g) { send(g ? { c: 'c4clear', g } : { c: 'c4clear' }); for (const [id, c] of charges) if (!g || c.g === g) charges.delete(id); if (!charges.size) { batches.length = 0; mode = 'place'; auto = true; } shut(); click(); dirty = true; },
    setMode(m) { mode = m; shut(); click('toggle'); paint(); },
    /** clicks on workbench buttons; true when handled */
    click(d, b) {
      if (d.g) { S.g = +d.g; click('select'); paint(); if (open) { open = open === 'spread' || open === 'floors' || open === 'size' ? open : ''; pop.hidden = !open; hud.classList.toggle('popping', !!open); paint(); } return true; }
      if (d.pop) { popup(d.pop); return true; }
      if (d.spread) { S.spread = d.spread; store.set('spread', d.spread); shut(); click('select'); paint(); return true; } if (d.floors) { S.floors = d.floors; store.set('floors', d.floors); shut(); click('select'); paint(); return true; }
      if (d.fill) { const m = d.fill; began(); batches.push(1); send({ c: 'c4fill', size: S.c4, g: S.g, mode: m, floors: m === 'max' || S.floors === 'this' ? 'all' : S.floors }); shut(); click('detonate'); buzz(m === 'max' ? [20, 30, 20, 30, 60] : 20); paint(); return true; }
      if (d.gap) { S.gap = clamp(Math.round((S.gap + d.gap * .25) * 100) / 100, .25, 5); auto = true; click('slide', S.gap / 5); $('.lanes', ph).dataset.k = ''; paintPhases(); return true; }
      if (d.parts) { S.parts = clamp(S.parts + +d.parts, 2, 8); click('slide', S.parts / 8); paintPhases(); return true; }
      if (d.by) { auto = true; send({ c: 'c4group', by: d.by, n: S.parts }); click('select'); return true; }
      if (d.dt) { const g = +b.closest('.lane').dataset.lane; own(); delays[g] = Math.max(0, Math.round((delays[g] + d.dt * .5) * 10) / 10); $('.lanes', ph).dataset.k = ''; click('slide', delays[g] / 6); paintPhases(); return true; }
      return false;
    },
    event(ev) {
      if (ev.e === 'c4') { charges.set(ev.id, { g: ev.g || 1 }); added++; addT = .22; dirty = true; }
      else if (ev.e === 'c4off') { charges.delete(ev.id); dirty = true; }
      else if (ev.e === 'c4g') { const c = charges.get(ev.id); if (c) c.g = ev.g; dirty = true; }
      else if (ev.e === 'boomGroup') { if (cd) { const o = cd.order.find(x => x.g === ev.g); if (o) o.done = true; const m = $(`[data-c="${ev.g}"]`, count); if (m) m.classList.add('go'); } }
      else if (ev.e === 'c4ghost') {
        const l = ev.list || []; chip.hidden = !ghosting || l.length < 2; if (!chip.hidden) { chip.textContent = l.length + ' charges'; chip.style.transform = `translate(${at[0]}px,${at[1]}px)`; }
        if (painting && painting.last !== undefined && l.length) { const p = l[0].p, q = painting.last; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > .95) { painting.last = p; strokeN++; const o = world.three.camera.position, d = [p[0] - o.x, p[1] - o.y, p[2] - o.z], k = 1 / Math.hypot(...d); place([o.x, o.y, o.z], d.map(v => v * k)); } }
      }
    },
    sized() { dirty = true; },
    /** everything about the bench that is not in the simulation: for saved setups */
    snap() { const u = used(), d = {}; for (const g of u) d[g] = delayOf(g, u); return { g: S.g, delays: d, auto, gap: S.gap, parts: S.parts, stagger: S.stagger, size: S.c4, batches: [...batches] }; }, by,
    load(o) { added = 0; if (!o) { dirty = true; return; } S.g = o.g; S.gap = o.gap; S.parts = o.parts; S.stagger = o.stagger; S.c4 = o.size; auto = o.auto; delays = auto ? {} : { ...o.delays }; batches.length = 0; batches.push(...o.batches); $('.lanes', ph) && ($('.lanes', ph).dataset.k = ''); dirty = true; },
    hush() { added = 0; },
    reset() { charges.clear(); batches.length = 0; cd = null; count.hidden = true; mode = 'place'; auto = true; delays = {}; added = 0; purge = 0; shut(); dirty = true; },
    update(dt, stats) {
      if (added && (addT -= dt) <= 0) { if (added > 3) toast(`${added} charges placed`); added = 0; }
      if (cd) {
        cd.t += dt * S.time; const left = cd.order.find(o => o.t > cd.t + 1e-4), k = Math.max(.05, S.time);
        if (cd.end > 0) { $('i', count).style.transform = `scaleX(${Math.min(1, cd.t / cd.end)})`; for (const o of cd.order) if (o.t <= cd.t && !o.done) { o.done = true; $(`[data-c="${o.g}"]`, count).classList.add('go'); }
          const s = left ? (left.t - cd.t) / k : 0; $('b', count).textContent = left ? s.toFixed(1) : 'Fire'; const tk = Math.ceil(s); if (left && tk !== cd.tick) { cd.tick = tk; click('tick'); }
          for (const d of all('.det[data-do=boom]')) { d.firstElementChild.textContent = left ? `Phase ${left.g} in` : 'Fire'; $('b', d).textContent = left ? s.toFixed(1) : charges.size; } }
        if (cd.t > cd.end + cd.tail) { cd = null; purge = 1.5; count.hidden = true; dirty = true; }
      } else if (purge > 0 && (purge -= dt) <= 0 && !(stats && stats.c4 && stats.c4.total)) { charges.clear(); dirty = true; } // the sim has forgotten them; so do we
      if (dirty) paint();
    },
  };
  return api;
}
