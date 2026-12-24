// The physics lab: every parameter of src/shared/physics.js as a slider, presets, two complete sets to switch between,
// and tests that repeat the same demolition so that a change can be judged by numbers. Built from the table: a new parameter shows up by itself.
import { GROUPS, PARAMS, PRESETS, byId, cleanPhysics } from '../shared/physics.js';
import { toPos, fromPos, snap, stepAt, show, valueOf, same, changed, toText, fromText } from './physset.js';
import { ICONS } from './icons.js';
import { matById } from './materials.js';

const MAX_OWN = 12, esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BENCH = [['fell', 'Fell it', 'Lowest supports on one side'], ['low', 'Drop it', 'All of the lowest supports'], ['top', 'Top down', 'The upper third falls'], ['half', 'Cut in half', 'Straight through the middle'], ['mine', 'My last setup', 'Your own charges once more']];
const DIRS = [['left', 'Left'], ['right', 'Right'], ['away', 'Away'], ['near', 'Towards me']];
const READ = [['speed', 'Top speed', 'm/s', 1], ['hit', 'Hardest impact', 'MN', 1], ['drop', 'Fallen', 'm', 1], ['fallTime', 'Fall time', 's', 1], ['energy', 'Energy', 'MJ', 0], ['tilt', 'Furthest tilt', '°', 0], ['pieces', 'Pieces', '', 0], ['standing', 'Left standing', '%', 0]];
const reading = (v, unit, d) => v == null || !Number.isFinite(v) ? '–' : (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(v < 100 ? d : 0)) + (unit === '%' || unit === '°' ? unit : unit ? ' ' + unit : '');

export function createLab({ hud, S, store, platform, world, send, click, buzz, toast, canEdit, rebuild, runMine, hasMine, about, onChange }) {
  const el = document.createElement('section'); el.className = 'lab plate'; el.hidden = true; el.setAttribute('aria-label', 'Physics lab');
  el.innerHTML = `<div class="lab-h"><i class="grip" aria-hidden="true"></i><h2>Lab</h2><div class="seg ab" role="radiogroup" aria-label="Settings to compare"><button type="button" role="radio" data-lb="ab" data-v="A">A</button><button type="button" role="radio" data-lb="ab" data-v="B">B</button></div><button class="key sq" type="button" data-lb="undo" aria-label="Undo">${ICONS.undo}</button><button class="key sq" type="button" data-lb="find" aria-label="Search" aria-expanded="false">${ICONS.search}</button><button class="key sq size-b" type="button" data-lb="size" aria-label="Larger">${ICONS.show}</button><button class="key sq" type="button" data-lb="close" aria-label="Close the lab">${ICONS.close}</button></div>
    <div class="lab-live tn" hidden></div><div class="lab-q" hidden><input type="search" placeholder="Search all settings" aria-label="Search all settings" autocomplete="off" spellcheck="false" enterkeyhint="search"></div><div class="lab-t" role="tablist"></div><div class="lab-b"></div><div class="lab-f" hidden><p></p><button class="btn hotb" type="button" data-lb="apply"></button></div>`;
  hud.append(el); const $ = s => el.querySelector(s), body = $('.lab-b'), tabs = $('.lab-t'), live = $('.lab-live'), foot = $('.lab-f'), query = $('.lab-q input');
  const portrait = () => matchMedia('(max-width:759px) and (min-height:521px)').matches;

  // ---- state: two sets, each only holding what differs from the default --------------------------------
  const kept = store.get('lab', null) || {}; const sets = { A: cleanPhysics(kept.A), B: cleanPhysics(kept.B) }; let cur = kept.cur === 'B' ? 'B' : 'A', own = (store.get('labPresets', []) || []).filter(p => p && p.name).map(p => ({ name: String(p.name).slice(0, 30), set: cleanPhysics(p.set) })).slice(0, MAX_OWN);
  let built = {}, foreign = null, tab = 'tests', height = 'half', undo = [], arm = '', armT = 0, msg = '', pasting = false, finding = false, pend = new Set(), sendT = 0, dir = store.get('labDir', 'left');
  const now = () => foreign || sets[cur], count = () => Object.keys(now()).length, waiting = () => changed(now(), built).filter(id => !byId[id].live);
  const keep = () => store.set('lab', { A: sets.A, B: sets.B, cur });
  const push = key => { const t = performance.now(), l = undo[undo.length - 1]; if (l && key && l.key === key && t - l.t < 900) { l.t = t; return; } undo.push({ key, t, A: sets.A, B: sets.B, cur }); if (undo.length > 60) undo.shift(); };
  /** put a complete set in place; only what changed goes to the simulation */
  function swap(set) { const old = now(); sets[cur] = cleanPhysics(set); for (const id of changed(old, now())) pend.add(id); keep(); onChange(); }
  function put(id, v, key) { if (!canEdit()) { toast('This is the recording’s physics. Take over to change it.'); return false; } const q = byId[id], n = Math.round(clamp(v, q.min, q.max) * 1e4) / 1e4; if (n === valueOf(now(), id)) return false; push(key || id); const s = { ...sets[cur] }; s[id] = n; swap(s); return true; }
  function flush() { if (!pend.size) return; const set = {}; for (const id of pend) if (byId[id].live) set[id] = valueOf(now(), id); pend.clear(); if (canEdit() && Object.keys(set).length) send({ c: 'phys', set }); }

  // ---- painting ----------------------------------------------------------------------------------------
  const row = (q, withGroup) => { const v = valueOf(now(), q.id), t = toPos(q, v), d = toPos(q, q.def), on = v !== q.def, wait = !q.live && v !== valueOf(built, q.id);
    if (q.toggle) return `<div class="lp flip${on ? ' on' : ''}" data-id="${q.id}"><div class="lp-h"><b>${q.old ? '<em class="old">Old way</em>' : ''}${q.label}${withGroup ? `<small>${GROUPS.find(g => g[0] === q.group)[1]}</small>` : ''}</b><button class="sw" type="button" role="switch" data-lb="flip" aria-checked="${v > 0}" aria-label="${q.old ? 'Old way: ' : ''}${q.label}"><i></i></button></div><p>${q.note || ''}</p></div>`;
    return `<div class="lp${on ? ' on' : ''}" data-id="${q.id}" style="--v:${t};--d:${d}"><div class="lp-h"><b>${q.label}${withGroup ? `<small>${GROUPS.find(g => g[0] === q.group)[1]}</small>` : ''}</b><button class="lp-r" type="button" data-lb="one" aria-label="Back to default: ${show(q, q.def)}" ${on ? '' : 'hidden'}>${ICONS.undo}</button><button class="lp-v tn" type="button" data-lb="type" aria-label="${q.label}: type a value">${show(q, v)}</button></div>
      <div class="lp-s" role="slider" tabindex="0" aria-label="${q.label}" aria-valuemin="${q.min}" aria-valuemax="${q.max}" aria-valuenow="${v}" aria-valuetext="${show(q, v)}"><u></u><i></i><s></s><em></em></div><p>${q.note || ''}${q.live ? '' : `<span class="nr${wait ? ' now' : ''}">Needs a rebuild</span>`}<span class="df">Default ${show(q, q.def)}</span></p></div>`; };
  function paintRow(id) {
    const r = body.querySelector(`.lp[data-id="${id}"]`); if (!r) return; const q = byId[id], v = valueOf(now(), id); if (q.toggle) { r.classList.toggle('on', v !== q.def); r.querySelector('.sw').setAttribute('aria-checked', v > 0); return; } const s = r.querySelector('.lp-s'), b = r.querySelector('.lp-v'), n = r.querySelector('.nr');
    r.style.setProperty('--v', toPos(q, v)); r.classList.toggle('on', v !== q.def); r.querySelector('.lp-r').hidden = v === q.def; if (b) b.textContent = show(q, v); s.setAttribute('aria-valuenow', v); s.setAttribute('aria-valuetext', show(q, v)); if (n) n.classList.toggle('now', v !== valueOf(built, id));
  }
  function paintHead() {
    for (const b of el.querySelectorAll('.ab button')) { const v = b.dataset.v, on = v === cur && !foreign; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.innerHTML = `${v}<sup class="tn">${Object.keys(sets[v]).length || ''}</sup>`; }
    $('[data-lb=undo]').disabled = !undo.length || !!foreign; const all = changed(now(), {}), n = g => all.filter(id => byId[id].group === g).length, T = [['tests', 'Tests', 0], ['presets', 'Presets', 0], ...(all.length ? [['changed', 'Changed', all.length]] : []), ...GROUPS.map(g => [g[0], g[1], n(g[0])])];
    if (tab === 'changed' && !all.length) tab = 'tests';
    const key = T.map(t => t.join()).join('|') + tab; if (tabs.dataset.k !== key) { const x = tabs.scrollLeft; tabs.dataset.k = key; tabs.innerHTML = T.map(([id, t, c]) => `<button type="button" role="tab" data-lb="tab" data-v="${id}" aria-selected="${id === tab}">${t}${c ? `<i class="tn">${c}</i>` : ''}</button>`).join(''); tabs.scrollLeft = x; }
    const w = waiting(); foot.hidden = !w.length || !!foreign || !!run; if (w.length) { foot.firstElementChild.textContent = w.length === 1 ? `${byId[w[0]].label} takes effect with a rebuild.` : `${w.length} changes take effect with a rebuild.`; foot.lastElementChild.textContent = lastKind ? 'Rebuild and run' : 'Rebuild'; }
    tabs.hidden = finding; $('.lab-q').hidden = !finding; $('[data-lb=find]').setAttribute('aria-expanded', finding); $('[data-lb=find]').classList.toggle('on', finding); const z = $('.size-b'); z.innerHTML = height === 'tall' ? ICONS.hide : ICONS.show; z.setAttribute('aria-label', height === 'tall' ? 'Smaller' : 'Larger');
  }
  const sure = (act, i, label, word, icon) => arm === act + i ? `<button class="btn hotb" type="button" data-lb="${act}" data-v="${i}">${word}</button>` : `<button class="btn${icon ? ' ic' : ''}" type="button" data-lb="${act}" data-v="${i}" ${icon ? `aria-label="${label}"` : ''}>${icon || label}</button>`;
  const heavy = () => PRESETS.find(p => p.id === 'heavy');
  function presets() {
    const s = now(), card = (name, text, set, key) => `<button class="pc${same(cleanPhysics(set), s) ? ' on' : ''}" type="button" data-lb="preset" data-v="${key}"><b>${esc(name)}</b><small>${esc(text)}</small></button>`;
    const H = heavy(); return `${H ? `<button class="pc star${same(cleanPhysics(H.set), s) ? ' on' : ''}" type="button" data-lb="preset" data-v="p${PRESETS.indexOf(H)}"><b>${H.name}</b><small>For towers that should crash down. Adds a push that real physics would not give.</small></button>` : ''}<div class="pcs">${PRESETS.map((p, i) => p === H ? '' : card(p.name, p.text, p.set, 'p' + i)).join('')}</div>
      <h3>Yours</h3>${own.map((p, i) => `<div class="mine"><label class="nm"><input type="text" data-own="${i}" value="${esc(p.name)}" maxlength="30" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="Name"></label><small>${Object.keys(p.set).length} changed</small><div><button class="btn dark" type="button" data-lb="preset" data-v="o${i}">Use</button>${sure('over', i, 'Save over', 'Replace it?')}${sure('del', i, 'Delete', 'Delete?', ICONS.bin)}</div></div>`).join('')}
      <button class="btn wide" type="button" data-lb="keep" ${own.length >= MAX_OWN || !count() ? 'disabled' : ''}>${ICONS.save}${own.length >= MAX_OWN ? 'All 12 places are taken' : count() ? 'Save these settings as a preset' : 'Change something, then save it here'}</button>
      <h3>Move them around</h3>${msg ? `<p class="imp" role="status">${esc(msg)}</p>` : ''}${pasting ? '<div class="paste"><textarea rows="4" placeholder="gravity = 9.81" aria-label="Settings as text" spellcheck="false"></textarea><button class="btn dark" type="button" data-lb="use">Use</button></div>' : ''}
      <div class="two"><button class="btn" type="button" data-lb="copy">${ICONS.export}Copy settings</button><button class="btn" type="button" data-lb="paste">${ICONS.paste}Paste settings</button><button class="btn" type="button" data-lb="file">${ICONS.save}Save as file</button><button class="btn" type="button" data-lb="open">${ICONS.import}Open file</button><button class="btn" type="button" data-lb="other">Copy ${cur} to ${cur === 'A' ? 'B' : 'A'}</button>${arm === 'all' ? '<button class="btn hotb" type="button" data-lb="all">Reset everything?</button>' : `<button class="btn" type="button" data-lb="all" ${count() ? '' : 'disabled'}>Reset everything</button>`}</div>`;
  }
  function paint() {
    paintHead(); if (el.hidden) return; const top = body.dataset.k === tab + finding ? body.scrollTop : 0, tx = body.querySelector('textarea'), old = tx ? tx.value : ''; body.dataset.k = tab + finding; const group = GROUPS.find(g => g[0] === tab);
    if (finding) { const w = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = PARAMS.filter(q => w.every(x => `${q.id} ${q.label} ${q.note || ''} ${GROUPS.find(g => g[0] === q.group)[1]}`.toLowerCase().includes(x))); body.innerHTML = !w.length ? '<p class="none">Try “tip”, “steel”, “wind” or “speed”.</p>' : hit.length ? hit.map(q => row(q, true)).join('') : '<p class="none">Nothing by that name.</p>'; }
    else if (tab === 'tests') body.innerHTML = tests(); else if (tab === 'presets') body.innerHTML = presets();
    else if (tab === 'changed') body.innerHTML = `<div class="gl"><p>Everything that differs from the default</p>${arm === 'all' ? '<button class="btn hotb" type="button" data-lb="all">Reset all?</button>' : '<button class="btn" type="button" data-lb="all">Reset all</button>'}</div>` + changed(now(), {}).map(id => row(byId[id], true)).join('') + `<button class="btn wide" type="button" data-lb="copy">${ICONS.export}Copy settings</button>`;
    else if (group) body.innerHTML = `<div class="gl"><p>${group[2] || ''}</p><button class="btn" type="button" data-lb="group" ${PARAMS.some(q => q.group === tab && now()[q.id] !== undefined) ? '' : 'disabled'}>Reset group</button></div>` + PARAMS.filter(q => q.group === tab).map(q => row(q)).join('');
    if (foreign) body.insertAdjacentHTML('afterbegin', '<p class="imp">These are the recording’s settings. Take over to change them.</p>');
    body.scrollTop = top; const t2 = body.querySelector('textarea'); if (t2) t2.value = old;
  }

  // ---- sliders: a vertical move scrolls the list, a sideways one moves the value from where it is, a tap jumps -----
  let g = null;
  body.addEventListener('pointerdown', e => { const s = e.target.closest('.lp-s'); if (!s || g || e.button) return; const r = s.parentNode, id = r.dataset.id; g = { s, r, id, q: byId[id], x: e.clientX, y: e.clientY, pid: e.pointerId, from: toPos(byId[id], valueOf(now(), id)), w: s.clientWidth - 26, on: false, key: id + e.timeStamp, at: valueOf(now(), id) }; });
  body.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.pid) return; const dx = e.clientX - g.x; if (!g.on) { if (Math.abs(dx) < 6) return; if (!canEdit()) { put(g.id, 1e9); g = null; return; } g.on = true; g.x += Math.sign(dx) * 6; g.s.setPointerCapture(g.pid); el.classList.add('sliding'); g.r.classList.add('act'); hud.classList.add('sliding'); }
    let t = clamp(g.from + (e.clientX - g.x) / g.w, 0, 1), v = snap(g.q, fromPos(g.q, t)); if (Math.abs(t - toPos(g.q, g.q.def)) < .012) v = g.q.def; if (t <= 0) v = g.q.min; if (t >= 1) v = g.q.max;
    if (put(g.id, v, g.key)) { if (v === g.q.def) buzz(12); click('slide', t); paintRow(g.id); }
  });
  const letGo = e => {
    if (!g || e.pointerId !== g.pid) return; const G = g; g = null; el.classList.remove('sliding'); hud.classList.remove('sliding'); G.r.classList.remove('act');
    if (!G.on && e.type === 'pointerup' && Math.hypot(e.clientX - G.x, e.clientY - G.y) < 8) { const b = G.s.getBoundingClientRect(), t = clamp((e.clientX - b.left - 13) / G.w, 0, 1); if (put(G.id, Math.abs(t - toPos(G.q, G.q.def)) < .03 ? G.q.def : snap(G.q, fromPos(G.q, t)), G.key)) { click('select'); paintRow(G.id); } }
    paintHead();
  };
  body.addEventListener('pointerup', letGo); body.addEventListener('pointercancel', letGo);
  body.addEventListener('keydown', e => {
    e.stopPropagation(); if (e.target.matches('input,textarea')) { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); if (e.key === 'Escape') { e.target.dataset.no = 1; e.target.blur(); } return; }
    const s = e.target.closest('.lp-s'); if (e.key === 'Escape') return api.back(); if (!s) return; const id = s.parentNode.dataset.id, q = byId[id], v = valueOf(now(), id), d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; let n = null;
    if (d) n = snap(q, v + d * stepAt(q, v)); if (e.key === 'Home') n = q.min; if (e.key === 'End') n = q.max; if (n != null) { e.preventDefault(); put(id, n, id); paintRow(id); paintHead(); }
  });
  function type(r) { // the value turns into a field
    const id = r.dataset.id, q = byId[id], b = r.querySelector('.lp-v'), i = document.createElement('input'); if (!canEdit()) return put(id, 1e9); i.className = 'lp-v tn'; i.type = 'text'; if (q.min >= 0) i.inputMode = 'decimal'; i.enterKeyHint = 'done'; i.value = String(valueOf(now(), id)); i.setAttribute('aria-label', `${q.label}, ${q.min} to ${q.max}`); b.replaceWith(i); i.focus(); i.select();
    i.addEventListener('blur', () => { const v = parseFloat(i.value.replace(',', '.')); i.replaceWith(b); if (!i.dataset.no && Number.isFinite(v)) { if (v < q.min || v > q.max) toast(`${q.label} goes from ${show(q, q.min)} to ${show(q, q.max)}`); put(id, v); } paintRow(id); paintHead(); }, { once: true });
  }

  // ---- tests -------------------------------------------------------------------------------------------
  const runs = (store.get('labRuns', []) || []).filter(r => r && r.max && Array.isArray(r.trace)).slice(0, 6); let run = null, lastKind = null, pin = null;
  const ref = () => pin && pin !== runs[0] ? pin : runs[1], kindName = k => (BENCH.find(b => b[0] === k) || ['', 'Test'])[1];
  function degrees() { const e = world.three.camera.matrixWorld.elements, a = { left: [-e[0], -e[2]], right: [e[0], e[2]], away: [-e[8], -e[10]], near: [e[8], e[10]] }[dir]; return (Math.round(Math.atan2(a[1], a[0]) * 36 / Math.PI) * 5 + 360) % 360; }
  function start(kind, again) {
    if (!canEdit()) return toast('Leave the replay first'); if (kind === 'mine' && !hasMine()) return toast('Blow something up first'); const a = about();
    run = { kind, dir: again && runs[0] && runs[0].building === a.building ? runs[0].dir : degrees(), building: a.building, name: a.name, mat: a.mat, set: cur, phys: { ...now() }, max: {}, trace: [], t: 0, wait: null, still: 0, stage: 'build' }; lastKind = kind; pend.clear(); if (portrait()) size('peek'); live.hidden = false; readout(null); click('detonate');
    if (kind === 'mine') runMine(now()); else rebuild();
  }
  function finish() {
    const r = run; run = null; live.hidden = true; if (r.t > 1) { delete r.wait; delete r.still; delete r.stage; const n = Math.max(1, Math.ceil(r.trace.length / 160)); r.trace = r.trace.filter((_, i) => i % n === 0); runs.unshift(r); runs.length = Math.min(6, runs.length); store.set('labRuns', runs); }
    tab = 'tests'; finding = false; if (!el.hidden) { if (height === 'peek') size('half'); click('open'); } paint(); const x = body.querySelector('.again'); if (x && r.t > 1) body.scrollTop = x.offsetTop - body.offsetTop - 6; if (r.t > 1 && el.hidden) toast('Test finished. The numbers are in the lab.');
  }
  function measure(dt, s) {
    if (run.wait != null) { if ((run.wait -= dt) > 0) return; run.wait = null; run.stage = 'run'; if (run.kind !== 'mine') send({ c: 'bench', kind: run.kind, dir: run.dir }); return; }
    if (run.stage !== 'run' || !S.time) return; run.t += dt * S.time; const l = s && s.lab, m = run.max; if (l) for (const k of ['speed', 'hit', 'drop', 'fallTime', 'energy', 'tilt']) if (Number.isFinite(l[k])) m[k] = Math.max(m[k] ?? 0, l[k]);
    if (s) { m.standing = Math.round((s.standing ?? 1) * 100); m.pieces = about().pieces; } const last = run.trace[run.trace.length - 1]; if (l && Number.isFinite(l.v) && !l.done && (!last || l.fallTime - last[0] >= .1)) run.trace.push([l.fallTime, +l.v.toFixed(1)]); // needs the speed of the moment, not the top speed
    run.still = run.t > 2.5 && (s && s.still || l && l.done) ? run.still + dt : 0; if (run.still > .8 || run.t > 90 || l && l.fallTime > 22) finish(); else readout(l);
  }
  const readout = l => { live.innerHTML = `<b>${kindName(run.kind)}</b>${l ? `<span>${reading(l.v ?? l.speed, 'm/s', 0)}</span><span>${reading(l.hit, 'MN', 0)}</span><span>${reading(l.tilt, '°', 0)}</span>` : `<span>${run.stage === 'build' ? 'Rebuilding' : 'Falling'}</span>`}<button class="btn" type="button" data-lb="stop">Stop</button>`; };
  /** speed of the largest falling part over time, this run over the one it is compared with */
  function graph(a, b) {
    const L = [b, a].filter(r => r && r.trace.length > 2); if (!L.length) return ''; const W = 340, H = 84, T = Math.max(4, ...L.map(r => r.trace[r.trace.length - 1][0])), V = Math.max(5, ...L.flatMap(r => r.trace.map(p => p[1]))) * 1.08, d = r => 'M' + r.trace.map(p => (p[0] / T * W).toFixed(1) + ' ' + (H - p[1] / V * H).toFixed(1)).join('L');
    return `<figure><figcaption>Speed of the largest falling part, up to ${V < 10 ? V.toFixed(1) : Math.round(V / 1.08)} m/s in ${Math.round(T)} s</figcaption><svg viewBox="0 -4 ${W} ${H + 6}" preserveAspectRatio="none" aria-hidden="true"><path class="ax" d="M0 ${H}H${W}M0 ${H / 2}H${W}"/>${b && L.includes(b) ? `<path class="p0" d="${d(b)}"/>` : ''}${L.includes(a) ? `<path class="p1" d="${d(a)}"/>` : ''}</svg></figure>`;
  }
  const tryHeavy = () => heavy() && !same(cleanPhysics(heavy().set), now()) ? '<button class="btn wide" type="button" data-lb="heavy">Try Heavy fall and compare</button>' : '';
  function tests() {
    const a = runs[0], b = ref(), who = r => `${r.set}, ${kindName(r.kind)}`; let out = `<div class="bch">${BENCH.map(([id, t, d]) => `<button type="button" data-lb="bench" data-v="${id}" ${id === 'mine' && !hasMine() ? 'disabled' : ''}><b>${t}</b><small>${d}</small></button>`).join('')}</div><div class="dirs"><span>Falls</span><div class="seg" role="radiogroup" aria-label="Direction">${DIRS.map(([id, t]) => `<button type="button" role="radio" data-lb="dir" data-v="${id}" class="${dir === id ? 'on' : ''}" aria-checked="${dir === id}">${t}</button>`).join('')}</div></div>`;
    if (!a) return out + '<p class="none">Each test rebuilds the site and does exactly the same demolition with the settings you have now. Run one, change something, run it again and compare.</p>' + tryHeavy();
    if (!b) out += tryHeavy(); const diff = b ? changed(a.phys, b.phys).map(id => `<li><b>${byId[id].label}</b> ${show(byId[id], valueOf(b.phys, id))} to ${show(byId[id], valueOf(a.phys, id))}</li>`) : []; if (b && a.kind !== 'mine' && b.dir !== a.dir) diff.push(`<li><b>Direction</b> ${b.dir}° to ${a.dir}°</li>`); if (b && b.building !== a.building) diff.unshift(`<li><b>Building</b> ${esc(b.name)} to ${esc(a.name)}</li>`); if (b && b.mat !== a.mat) diff.unshift(`<li><b>Material</b> ${matById(b.mat).name} to ${matById(a.mat).name}</li>`); if (b && b.kind !== a.kind) diff.unshift(`<li><b>Test</b> ${kindName(b.kind)} to ${kindName(a.kind)}</li>`);
    out += `<div class="again"><button class="btn dark" type="button" data-lb="again">Run it again</button>${b ? `<button class="btn" type="button" data-lb="pin" aria-pressed="${!!pin}">${pin ? 'Compare with previous' : 'Always compare with this run'}</button>` : ''}</div>
      <table class="tn"><thead><tr><th></th><th class="c1">This run<small>${who(a)}</small></th>${b ? `<th class="c0">${pin ? 'Kept run' : 'Previous'}<small>${who(b)}</small></th><th></th>` : ''}</tr></thead><tbody>${READ.map(([k, t, u, d]) => { const x = a.max[k], y = b && b.max[k], p = b && x != null && y ? (x - y) / Math.abs(y) * 100 : null; return `<tr><th>${t}</th><td class="c1">${reading(x, u, d)}</td>${b ? `<td class="c0">${reading(y, u, d)}</td><td class="dl">${p == null ? '' : Math.abs(p) < 1 ? 'same' : (p > 0 ? '+' : '−') + Math.min(999, Math.abs(Math.round(p))) + '%'}</td>` : ''}</tr>`; }).join('')}</tbody></table>${graph(a, b)}`;
    if (b) out += diff.length ? `<h3>What changed between them</h3><ul class="chg">${diff.join('')}</ul>` : '<p class="none">Both runs had the same settings.</p>'; if (!Object.keys(a.max).some(k => k === 'speed')) out += '<p class="none">This version of the simulation reports no speeds or impacts yet.</p>'; return out;
  }

  // ---- buttons ------------------------------------------------------------------------------------------
  const use = (set, text) => { if (!canEdit()) return toast('Leave the replay first'); push(); swap(set); if (text) toast(text); paint(); };
  function take(text) { const r = fromText(text); if (!r) { msg = 'There are no settings in that text. A line looks like: gravity = 9.81'; return false; } use(r.set); msg = `${r.n} ${r.n === 1 ? 'value' : 'values'} set.` + (r.unknown.length ? ` Not known here: ${r.unknown.slice(0, 5).join(', ')}.` : '') + (r.clamped.length ? ` Out of range and trimmed: ${r.clamped.slice(0, 5).join(', ')}.` : ''); pasting = false; return true; }
  const label = () => { const a = about(); return `${a.name}, ${matById(a.mat).name}`; };
  const risky = a => { if (arm === a) { arm = ''; return true; } arm = a; clearTimeout(armT); armT = setTimeout(() => { arm = ''; paint(); }, 3200); click('toggle'); paint(); return false; };
  const ACT = {
    close: () => api.close(), size: () => { size(height === 'tall' ? 'half' : 'tall'); click('toggle'); }, tab: v => { tab = v; msg = ''; arm = ''; if (height === 'peek') size('half'); click('toggle'); paint(); const b = tabs.querySelector('[aria-selected=true]'); if (b) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); },
    find: () => { finding = !finding; click('toggle'); if (height === 'peek') size('half'); paint(); if (finding) query.focus(); }, undo: () => { const u = undo.pop(); if (!u) return; const old = now(); sets.A = u.A; sets.B = u.B; cur = u.cur; for (const id of changed(old, now())) pend.add(id); keep(); onChange(); click(); paint(); },
    ab: v => { if (v === cur || !canEdit()) return; const old = now(); cur = v; for (const id of changed(old, now())) pend.add(id); keep(); onChange(); click('toggle'); buzz(14); paint(); },
    flip: (v, b) => { const id = b.closest('.lp').dataset.id, on = valueOf(now(), id) > 0; if (put(id, on ? 0 : 1, 'f' + id)) { click('toggle'); if (tab === 'changed' && !finding) paint(); else { paintRow(id); paintHead(); } } },
    one: (v, b) => { const id = b.closest('.lp').dataset.id; put(id, byId[id].def, 'r' + id); click(); if (tab === 'changed' && !finding) paint(); else { paintRow(id); paintHead(); } }, type: (v, b) => type(b.closest('.lp')),
    group: () => { const s = { ...now() }; for (const q of PARAMS) if (q.group === tab) delete s[q.id]; use(s); click(); }, all: () => { if (risky('all')) { use({}, 'Everything is back to default'); click('open'); } },
    preset: v => { const p = v[0] === 'p' ? PRESETS[+v.slice(1)] : own[+v.slice(1)]; click('open'); use(p.set, p.name + ' is on'); }, keep: () => { own.push({ name: 'Preset ' + (own.length + 1), set: { ...now() } }); store.set('labPresets', own); click('select'); paint(); const i = body.querySelector(`[data-own="${own.length - 1}"]`); if (i) { i.focus(); i.select(); } },
    over: v => { if (risky('over' + v)) { own[v].set = { ...now() }; store.set('labPresets', own); click('select'); paint(); toast('Saved'); } }, del: v => { if (risky('del' + v)) { own.splice(+v, 1); store.set('labPresets', own); click(); paint(); } },
    copy: async () => { click(); toast(await platform.copyText(toText(now(), label())) ? 'Copied. Paste it anywhere.' : 'Copying is blocked here. Use Save as file.'); }, paste: async () => { click(); const t = await platform.pasteText(); if (t && fromText(t)) take(t); else { pasting = true; msg = ''; } paint(); const a = body.querySelector('textarea'); if (a) a.focus(); },
    use: () => { take(body.querySelector('textarea').value); paint(); }, file: async () => { click(); const r = await platform.exportFile('Dead Load physics.txt', toText(now(), label())); toast({ saved: 'File saved', shared: 'Shared', copied: 'Copied as text', cancelled: 'Cancelled' }[r] || 'That did not work here'); }, open: async () => { const t = await platform.importFile(); if (t != null) { take(t); paint(); } },
    other: () => { const o = cur === 'A' ? 'B' : 'A'; push(); sets[o] = { ...sets[cur] }; keep(); click('select'); toast(`${o} is now the same as ${cur}`); paint(); }, apply: () => { if (lastKind) start(lastKind, true); else { click('open'); rebuild(); } },
    heavy: () => { use(heavy().set); start(runs[0] ? runs[0].kind : 'fell', true); }, bench: v => start(v), again: () => start(runs[0].kind, true), dir: v => { dir = v; store.set('labDir', v); click('toggle'); paint(); }, pin: () => { pin = pin ? null : ref(); click('toggle'); paint(); }, stop: () => { if (run) { click(); if (run.stage === 'run') finish(); else { run = null; live.hidden = true; size('half'); paint(); } } },
  };
  el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-lb]'); if (b && !b.disabled) ACT[b.dataset.lb](b.dataset.v, b); });
  el.addEventListener('change', e => { const i = e.target.dataset.own; if (i != null && own[i]) { own[i].name = e.target.value.trim().slice(0, 30) || own[i].name; e.target.value = own[i].name; store.set('labPresets', own); } });
  query.addEventListener('input', paint); query.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') api.back(); if (e.key === 'Enter') query.blur(); });

  // ---- size: the sheet can be a strip, half the screen or tall; beside the building where there is room ----------------
  let shifted = null;
  function size(h) { height = h; el.dataset.h = h; el.style.height = ''; paintHead(); }
  /** keep the building in the free part of the screen, and put the view back if nobody moved it meanwhile */
  function shift(on) { if (!world.getPose || !world.setPose) return; if (on) { const p = world.getPose(), r = el.getBoundingClientRect(); if (portrait()) world.pan(0, -Math.max(0, innerHeight * .5) * .42); else world.pan(-r.width * .4, 0); shifted = [p, world.getPose()]; } else if (shifted) { const p = world.getPose(); if (p.every((v, i) => Math.abs(v - shifted[1][i]) < .02)) world.setPose(shifted[0]); shifted = null; } }
  const head = $('.lab-h'); let d0 = null;
  head.addEventListener('pointerdown', e => { if (!portrait() || e.target.closest('button')) return; d0 = { y: e.clientY, h: el.offsetHeight }; head.setPointerCapture(e.pointerId); el.classList.add('drag'); });
  head.addEventListener('pointermove', e => { if (d0) el.style.height = clamp(d0.h + d0.y - e.clientY, 60, innerHeight * .88) + 'px'; });
  const drop = e => { if (!d0) return; const dy = d0.y - e.clientY, h = el.offsetHeight / innerHeight; d0 = null; el.classList.remove('drag'); if (Math.abs(dy) < 6) size(height === 'peek' ? 'half' : height === 'half' ? 'tall' : 'half'); else size(h < .28 ? 'peek' : h < .64 ? 'half' : 'tall'); click('toggle'); };
  head.addEventListener('pointerup', drop); head.addEventListener('pointercancel', drop);

  const api = {
    get open() { return !el.hidden; }, get count() { return count(); }, get running() { return !!run; }, diff: () => ({ ...now() }),
    toggle() { if (el.hidden) { el.hidden = false; hud.classList.add('labbing'); onChange(); size(run ? 'peek' : 'half'); paint(); shift(true); click('open'); } else api.close(); },
    close() { if (el.hidden) return; if (body.contains(document.activeElement)) document.activeElement.blur(); el.hidden = true; hud.classList.remove('labbing'); onChange(); shift(false); click(); },
    back() { if (el.hidden) return false; if (finding) ACT.find(); else api.close(); return true; },
    /** main is about to build with these */
    building() { built = { ...now() }; pend.clear(); return { ...now() }; },
    /** the new building stands */
    ready() { if (!el.hidden) shift(true); if (run) { if (run.stage === 'build') { if (run.kind !== 'mine') run.wait = .8; } else { run = null; live.hidden = true; if (height === 'peek') size('half'); } } paint(); },
    /** my own setup is back and about to go off */
    armed() { if (run && run.kind === 'mine') { run.wait = 0; return true; } return false; },
    /** a saved state brings its own physics along; undo returns to yours */
    adopt(p) { const s = cleanPhysics(p); foreign = null; built = { ...s }; if (!same(s, sets[cur])) { push(); sets[cur] = s; keep(); toast('With the physics it was saved with'); } pend.clear(); onChange(); paint(); },
    /** the site came back with other values than the ones set here: send ours */
    impose(base) { built = { ...now() }; pend.clear(); for (const id of changed(base, now())) pend.add(id); paint(); },
    /** while a recording plays, its physics show and cannot be changed */
    watch(p) { foreign = p ? cleanPhysics(p) : null; run = null; live.hidden = true; pend.clear(); onChange(); paint(); },
    update(dt, stats) { if ((sendT += dt) > .06) { sendT = 0; flush(); } if (run) measure(dt, stats); },
  };
  return api;
}
