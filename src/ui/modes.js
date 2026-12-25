// Main menu and game modes. The free game stays what it is; a mode borrows its building, camera and C4 tray, hides the rest, and runs its own rounds.
import { createPresenter, DOT } from './presenter.js';
import { ICONS } from './icons.js';

const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), t0 = n => Math.round(n).toLocaleString('en-US'), clean = v => (v && typeof v === 'object' ? v : {});
const pic = d => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true">${d}</svg>`, hot = 'stroke="var(--hot)"', hotf = 'fill="var(--hot)" stroke="none"';
export const MODES = [
  { id: 'stand', name: 'Keep It Standing', line: 'Pull it apart, piece by piece. Stop before it does.', pic: pic(`<path d="M12 42V8h24v34M12 19h24M12 30h24M5 42h38"/><path d="M27 25h16" ${hot}/><path d="M38 20l6 5-6 5" ${hot}/>`) },
  { id: 'zone', name: 'Drop Zone', line: 'The city painted a box. Land the building in it.', pic: pic(`<path d="M8 40V12h12v28"/><path d="M24 16q12 2 13 14" ${hot}/><path d="M31 27l6 5 4-7" ${hot}/><path d="M22 41h22" stroke-width="5" stroke-dasharray="5 3" ${hot}/>`) },
  { id: 'contracts', name: 'Contracts', line: 'A budget, a target, and neighbours with lawyers.', pic: pic('<path d="M11 6h20l7 7v29H11z"/><path d="M17 20h14M17 27h14M17 34h7"/>') },
  { id: 'one', name: 'One Shot', line: 'One charge. One building a day. No second go.', pic: pic(`<circle cx="24" cy="24" r="16"/><path d="M24 3v10M24 35v10M3 24h10M35 24h10"/><circle cx="24" cy="24" r="4" ${hotf}/>`) },
  { id: 'acts', name: 'Three Acts', line: 'Three turns. The building moves in between.', pic: pic('<path d="M6 42V16h9v26M19.500 42V10h9v32M33 42l4-29 8 1-3 28zM3 42h42"/>') },
  { id: 'chain', name: 'Chain Reaction', line: 'Touch one. Watch the street go.', pic: pic('<path d="M5 42V14h6v28M17 42l4-27 6 1-4 26M29 42l11-24 5 3-9 21M3 42h42"/>') },
  { id: 'inspector', name: 'Inspector', line: 'One hidden flaw. Listen, look, then tap it once.', pic: pic(`<circle cx="21" cy="21" r="14"/><path d="M31 31l12 12"/><path d="M14 24l5-6 4 5 5-7" ${hot}/>`) },
];
/** Keep It Standing: marks are tonnes for one, two and three stars */
const SITES = [
  { b: 'court', mat: 'default', marks: [110, 220, 320], tag: 'Patient', line: 'Marlow Court. Columns everywhere. Forgiving, up to a point, and the point is not marked.' },
  { b: 'topheavy', mat: 'default', marks: [250, 500, 800], tag: 'Generous', line: 'Top Heavy. It is upside down and it knows it. Take from the edges before you take from the middle.' },
  { b: 'stilts', mat: 'default', marks: [220, 420, 620], tag: 'Leggy', line: 'The Overhang. Eight legs, five floors of furniture. The legs are worth a fortune. You see the problem.' },
  { b: 'exchange', mat: 'default', marks: [180, 330, 470], tag: 'Tricky', line: 'Harbor Exchange. The core does the heavy lifting. Upset the core and you upset me.' },
  { b: 'loop', mat: 'default', marks: [450, 750, 1050], tag: 'Heavy', line: 'The Loop. Two towers holding hands. Big numbers in there, if you mind the hands.' },
  { b: 'xtower', mat: 'steel', marks: [150, 280, 420], tag: 'Steel', line: 'Two Belts. Steel. It groans before it goes, so do listen.' },
];
/** Drop Zone: z is the paint, n the charges, marks are per cent */
const JOBS = [
  { b: 'stilts', mat: 'default', n: 12, z: { x: 0, z: 0, w: 27, d: 21 }, marks: [50, 68, 82], name: 'Sit Down', line: 'Straight down, please. Same place it is now, just flatter. Eight legs, twelve charges.', cam: 40 },
  { b: 'stack', mat: 'default', n: 14, z: { x: 0, z: 19, w: 20, d: 50 }, marks: [45, 62, 75], name: 'The Classic', line: 'One chimney, one lane. Notch it on the side you want it to fall and stand somewhere else.', cam: 60 },
  { b: 'crooked', mat: 'default', n: 6, z: { x: 11, z: -2, w: 27, d: 18 }, marks: [50, 68, 82], name: 'Helping Hand', line: 'Crooked Tom is halfway there already. Six charges. Two would probably do.', cam: 50 },
  { b: 'twins', mat: 'default', n: 24, z: { x: 0, z: 0, w: 37, d: 26 }, marks: [44, 57, 69], name: 'Both at Once', line: 'Two towers and a bridge, one box. If they go down together, they stay together.', cam: 55 },
  { b: 'spire', mat: 'default', n: 24, z: { x: 32, z: -2, w: 74, d: 27 }, marks: [38, 54, 70], name: 'Close the Street', line: 'Twenty-six floors, lying down. They closed the whole street for you. No pressure.', cam: 95 },
];
const L = { // each list starts with a key, then the ways to say it
  first: ['first', 'Your go. Tap a piece and I’ll tell you what it’s holding. Columns are where the money is.', 'You’re up. Tap something that’s working for a living, I’ll weigh it.'],
  turn: ['turn', 'Your go again. Clock’s stopped, take your time.', 'Back to you. What’s next?', 'Still up. So are you.', 'Pick another. Mind what the last one did.', 'Your turn. Load view, if you want to see who’s sweating.'],
  tired: ['tired', 'Your go. It’s limping, mind. Go somewhere it isn’t.', 'Your go. I’d leave that corner alone if I were you.', 'It held, but it’s tired. Pick with care.'],
  wait: ['wait', 'Hands off. Let it think.', 'Nobody breathe.', 'Out she comes. Now we wait.', 'Right. Ten seconds. Don’t touch anything.'],
  creak: ['creak', 'Hear that? That’s the weight moving house.', 'It’s looking for somewhere to put it.', 'Creaking’s fine. Creaking’s fine.', 'Come on, old thing. Share it out.'],
  bad: ['bad', 'Ooh. I don’t like that noise.', 'Step back. No, further.', 'That’s going. Is that going?'],
  held: ['held', 'It held! That’s yours.', 'Look at that. Didn’t even spill the tea.', 'Settled. Well picked.', 'Still standing. Bank it.', 'Lovely. Barely noticed.'],
  heldBig: ['heldBig', 'You absolute lunatic. It held.', 'I’d have bet my pension against that.', 'That should not have worked. Bank it quick.'],
  lost: ['lost', 'It held. Mostly. I’m docking you for the bits.', 'Still up, less some of it. That comes off your score.'],
  fell: ['fell', 'And there it goes. One too many.', 'Timber. Well, concrete.', 'That was the one it needed.', 'Down! Everybody’s a critic, even the building.'],
  safe: ['safe', 'Barely working, that one. Safe, and worth about as much.', 'Decoration, mostly. Won’t miss it.'],
  fair: ['fair', 'Honest day’s work, that one. Its neighbours should cope.', 'Decent weight. I’d allow it.'],
  risky: ['risky', 'That’s doing a lot. Its friends had better be strong.', 'Bold. Check who’s standing next to it.'],
  mad: ['mad', 'That one’s holding the place together. I’ll be over here.', 'You can. I’m only asking whether you should.'],
};

export function createModes({ S, hud, deck, top, world, send, audio, fx, click, buzz, buildings, store, goSite, setTool, setLoad, setTime, c4, canvas, onFree, isReady }) {
  const dot = createPresenter({ hud, deck, audio, buzz }), $ = (s, r = document) => r.querySelector(s), meta = id => buildings.find(b => b.id === id) || { name: id };
  const best = store.get('modes', {}) || {}, seen = store.get('modesSeen', {}) || {}, stars = (v, m) => m.filter(x => v >= x).length, starRow = n => `<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  const get = (m, id) => clean(clean(best[m])[id]); function record(m, id, v, s) { const o = get(m, id), up = !(o.v >= v); if (up) { best[m] = { ...clean(best[m]), [id]: { v: Math.round(v), s: Math.max(s, o.s || 0) } }; store.set('modes', best); } return up; }
  let page = '', mode = null, G = null, latest = null, spin = 0, freshAt = 0, pending = null, token = 0;

  // ---- menu ----------------------------------------------------------------------------------------
  const menu = document.createElement('div'); menu.id = 'menu'; menu.hidden = true; hud.after(menu);
  const head = (t, back) => `<header>${back ? `<button class="key sq" type="button" data-m="${back}" aria-label="Back">${ICONS.prev}</button>` : ''}<h1>${t}</h1></header>`;
  const doneStars = m => Object.values(clean(best[m])).reduce((s, x) => s + (x.s || 0), 0);
  function show(p) {
    page = p; menu.hidden = !p; hud.classList.toggle('behind', !!p); if (!p) return; let h = '';
    if (p === 'main') h = `<div class="m-word" aria-label="Dead Load">DEAD<br>LOAD</div><nav>
      <button class="m-big hotb" type="button" data-m="free"><b>Free destruction</b><small>Every building, every tool. No rules.</small></button>
      <button class="m-big" type="button" data-m="modes"><b>Game modes</b><small>Rules, rounds, and Dot.</small></button></nav>`;
    if (p === 'modes') h = `${head('Game modes', 'main')}<div class="m-list">${MODES.map((m, i) => { const on = i < 2, n = doneStars(m.id), all = 3 * (m.id === 'stand' ? SITES : JOBS).length; return `<button class="m-row${on ? '' : ' off'}" type="button" data-m="${on ? 'mode:' + m.id : 'later'}" ${on ? '' : 'aria-disabled="true"'}><span class="m-pic">${m.pic}</span><span class="m-tx"><b>${m.name}</b><small>${m.line}</small></span><em class="tn">${on ? `${n}/${all}<i></i>` : 'Later'}</em></button>`; }).join('')}</div>`;
    if (p === 'stand') h = `${head('Keep It Standing', 'modes')}<div class="m-brief"><div class="d-pic">${DOT}</div><p>One piece a turn. Ten seconds to survive it. Walk away before it falls, or lose half.</p></div><div class="m-list">${SITES.map((s, i) => site(s, i, 'stand', meta(s.b).name, s.tag, s.b, v => t0(v) + ' t')).join('')}</div>`;
    if (p === 'zone') h = `${head('Drop Zone', 'modes')}<div class="m-brief"><div class="d-pic">${DOT}</div><p>Three tries a job. What counts is how much of it lands in the paint.</p></div><div class="m-list">${JOBS.map((s, i) => site(s, i, 'zone', s.name, `${meta(s.b).name}, ${s.n} charges`, s.b, v => v + '%')).join('')}</div>`;
    menu.dataset.p = p; menu.innerHTML = `<div class="m-in">${h}</div>`; menu.scrollTop = 0;
  }
  const site = (s, i, m, name, sub, id, fmt) => { const r = get(m, id); return `<button class="m-row site-r" type="button" data-m="play:${m}:${i}"><span class="m-no tn">${i + 1}</span><span class="m-tx"><b>${name}</b><small>${sub}</small></span><em class="tn">${starRow(r.s || 0)}<small>${r.v ? 'Best ' + fmt(r.v) : `${fmt(s.marks[0])} to pass`}</small></em></button>`; };
  menu.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const [a, x, y] = b.dataset.m.split(':');
    if (a === 'later') { audio.ui('deny'); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); const s = b.querySelector('small'); s.textContent = 'Still on the drawing board.'; return; }
    click('open'); if (a === 'free') { show(''); world.resetView(); onFree(); } else if (a === 'mode') show(x); else if (a === 'play') play(x, +y); else show(a); });

  // ---- the frame around a mode ---------------------------------------------------------------------
  const bar = document.createElement('div'); bar.className = 'plate mbar'; bar.hidden = true; bar.innerHTML = `<button class="key sq" type="button" data-x="quit" aria-label="Leave">${ICONS.close}</button><span class="mb-t"><b></b><small class="tn"></small></span><span class="mb-s tn"><small></small><b></b></span>`; top.prepend(bar);
  const panel = document.createElement('div'); panel.className = 'plate mdeck'; panel.hidden = true; deck.append(panel);
  const card = document.createElement('div'); card.className = 'mcard'; card.hidden = true; hud.append(card);
  const head2 = (a, b, c, d) => { const q = bar.querySelectorAll('b,small'); q[0].textContent = a; q[1].textContent = b; q[2].textContent = c; q[3].textContent = d; };
  hud.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b || b.disabled) return; e.stopPropagation(); const f = ACT[b.dataset.x]; f && f(b); }, true);
  const ACT = { quit: () => { click(); leave(mode); }, pull: () => pull(), walk: () => { click('open'); finish('walk'); }, again: () => { click('open'); play(mode, G.i); }, next: () => { click('open'); play(mode, G.i + 1); }, list: () => { click(); leave(mode); }, retry: () => { click('open'); attempt(); }, more: () => { click('open'); card.hidden = true; plan(true); }, takeit: () => { click('open'); zoneResult(); } };
  function play(m, i) {
    show(''); dot.cancel(); mode = m; const J = (m === 'stand' ? SITES : JOBS)[i]; G = { i, J, state: 'load', turn: 0, score: 0, tries: 0, best: -1, used: 0, tired: false, id: ++token }; hud.dataset.mode = m; hud.classList.remove('mini'); bar.hidden = false; card.hidden = true; panel.hidden = true; world.setMark(null); world.setZone(null); setLoad(false, true); setTime(1, true);
    setTool(m === 'zone' ? 'c4' : 'look', true); if (m === 'zone') { Object.assign(S, { spread: 'one', floors: 'this', c4: .45 }); c4.sized(); } head2(m === 'stand' ? meta(J.b).name : J.name, m === 'stand' ? 'Keep It Standing' : 'Drop Zone', '', ''); goSite(J.b);
  }
  function leave(to) { dot.hide(); world.setMark(null); world.setZone(null); mode = null; G = null; delete hud.dataset.mode; bar.hidden = panel.hidden = card.hidden = true; send({ c: 'time', scale: 1 }); send({ c: 'limit', c4: 400 }); setLoad(false, true); setTool('hammer', true); goSite(S.building); world.resetView(); show(to || 'main'); }
  /** the building is up: called for every fresh build while a mode runs */
  async function begin() {
    const g = G, J = g.J; if (mode === 'zone') { const z = zoneOf(J); world.setZone(z); send({ c: 'zone', ...z }); send({ c: 'limit', c4: J.n }); }
    if (g.tries || g.intro) { if (mode === 'zone') { survey(J)(); plan(); } else turn(); return; } g.state = 'intro'; g.intro = true; const pose = world.getPose(), k = seen[mode];
    const at = (x, y, z, yaw, pitch, dist) => () => world.setPose([x, y, z, yaw * RAD, pitch * RAD, dist]), b = meta(J.b), h = b.height, beats = mode === 'stand' ? (k ? [] : [
      { text: 'Dot Plumb. Thirty-one years of knocking things down. Today we’re trying not to.', mood: 'grin', do: at(0, h * .45, 0, 75, 16, Math.max(70, h * 2.3)) },
      { text: 'Each turn you pull out one piece. The more weight it was holding, the more you score.', mood: 'sly', do: at(0, 3, 0, 30, 8, 38) },
      { text: 'Then hands off for ten seconds. Still standing when the clock’s out? The weight is yours.', mood: 'calm', do: at(0, h * .5, 0, 50, 22, Math.max(70, h * 2.4)) },
      { text: 'Walk away whenever you like and keep the lot. If it comes down first, you keep half. Load view shows who’s doing the work.', mood: 'worry' }]) : (k ? [] : [
      { text: 'Dot Plumb, site foreman. The city painted me a box. They’d like the building to end up inside it.', mood: 'grin', do: mode === 'zone' ? survey(J, 56) : null },
      { text: 'A building falls towards the side that lost its legs. Cut one side and over it goes. Cut them all and it comes straight down.', mood: 'sly', do: at(0, 3, 0, 40, 12, 42) },
      { text: 'You’ve so many charges and three tries. Tap a column to stick one on. Spread and Floors place several at once.', mood: 'calm' },
      { text: 'What counts is how much lands in the paint. Leave the neighbours out of it, they write letters.', mood: 'worry', do: mode === 'zone' ? survey(J, 44) : null }]);
    beats.push({ text: J.line, mood: 'grin', do: mode === 'zone' ? survey(J) : at(0, h * .45, 0, 45, 24, Math.max(74, h * 2.5)) });
    const ok = await dot.scene(beats); if (!ok || G !== g) return; seen[mode] = 1; store.set('modesSeen', seen); if (mode === 'stand') world.setPose(pose); mode === 'zone' ? plan() : turn();
  }
  const zoneOf = J => ({ ...J.z, yaw: 0 });
  /** far enough back to see the paint and the whole building above the controls, whatever the screen */
  function survey(J, pitch = 36) { const h = meta(J.b).height, asp = innerWidth / innerHeight, wide = (Math.hypot(J.z.w, J.z.d) * .82 + 4) / (.389 * Math.min(asp, 1.5)), high = (h + Math.max(J.z.w, J.z.d) * .4) / (.389 * (asp > 1 ? .72 : .5)), D = clamp(Math.max(wide, high), 90, 300); return () => world.setPose([J.z.x * .55, h * .28 - D * (asp > 1 ? .03 : .055), J.z.z * .55, 40 * RAD, pitch * RAD, D]); }

  // ---- Keep It Standing ----------------------------------------------------------------------------
  const MAXT = 12, CLOCK = 10;
  function turn() { G.state = 'pick'; G.turn++; G.sel = null; world.setMark(null); send({ c: 'time', scale: 0 }); dot.call('Your turn'); dot.say(G.turn === 1 ? L.first : G.tired ? L.tired : L.turn, G.tired ? 'worry' : 'calm'); standPanel(); }
  function standPanel() {
    const g = G, s = g.sel; panel.hidden = false; head2(meta(g.J.b).name, `Turn ${g.turn} of ${MAXT}`, 'Banked', t0(g.score) + ' t');
    if (g.state === 'wait') { panel.innerHTML = `<div class="m-wait"><span class="ring"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26"/><circle class="r" cx="30" cy="30" r="26" pathLength="100"/></svg><b class="tn">10</b></span><div><b>Hands off</b><small class="tn">${t0(g.stake)} t if it stands</small></div></div>`; return; }
    const need = g.J.marks.find(m => g.score < m);
    panel.innerHTML = (s ? `<div class="m-piece ${s.tone}"><div><b>${s.name}</b><small>${s.floor ? 'Floor ' + (s.floor + 1) : 'Ground floor'}</small></div><p class="tn"><b>${t0(s.pts)} t</b><small>${{ safe: 'Safe bet', fair: 'Fair', risky: 'Risky', mad: 'Madness' }[s.word]}</small></p></div>` : `<p class="say">Tap a piece of the building to weigh it up.${need ? ` <span class="tn">${t0(need - g.score)} t to the next star.</span>` : ' <span>Three stars. Anything more is showing off.</span>'}</p>`) +
      `<div class="m-btns"><button class="btn" type="button" data-x="walk" ${g.score ? '' : 'disabled'}>Walk away</button><button class="det" type="button" data-x="pull" ${s ? '' : 'disabled'}><span>Pull it out</span></button></div>`;
  }
  function peeked(ev) {
    if (!G || G.state !== 'pick' || mode !== 'stand') return; if (!ev.cid) { audio.ui('deny'); G.sel = null; world.setMark(null); standPanel(); dot.say(ev.why === 'cladding' ? 'That’s only cladding. Holds up the wallpaper. Aim for columns, floors and proper walls.' : ev.why === 'neighbour' ? 'That’s next door’s. We’ve talked about this.' : ev.why === 'loose' ? 'That’s rubble. No points for rubble.' : 'You’ve pointed at the weather. Try the building.', 'sly'); return; }
    const pts = Math.max(1, ev.load), r = pts / Math.max(1, G.mass) + ev.util * .05, word = r < .028 ? 'safe' : r < .062 ? 'fair' : r < .115 ? 'risky' : 'mad', tone = word === 'mad' ? 'mad' : word === 'risky' ? 'risky' : 'safe'; click('select'); buzz(12);
    G.sel = { ...ev, pts, word, tone }; world.setMark({ lo: ev.lo, hi: ev.hi, tone }); standPanel(); dot.say(L[word], { safe: 'calm', fair: 'calm', risky: 'sly', mad: 'shock' }[word]);
  }
  function pull() {
    const g = G; if (g.state !== 'pick' || !g.sel) return; g.state = 'wait'; g.stake = g.sel.pts; g.big = g.sel.word === 'mad' || g.sel.word === 'risky'; g.t = null; g.base = null; g.quiet = 0; g.said = 0; g.peak = 0; world.setMark(null); audio.ui('release'); buzz([20, 30, 50]);
    send({ c: 'time', scale: 1 }); send({ c: 'take', cid: g.sel.cid }); dot.call('Hands off', 'hot'); dot.say(L.wait, 'worry'); standPanel();
  }
  function standTick(st) {
    const g = G; if (g.state !== 'wait' || st.t == null) return; if (g.t == null) { g.t = st.t; return; } const e = st.t - g.t; if (g.base == null) { if (e > .08 || st.still) g.base = st.standing; if (!st.still) return; }
    const left = clamp(CLOCK - e, 0, CLOCK), n = panel.querySelector('.ring b'), ring = panel.querySelector('.ring .r'); if (n) { const v = String(Math.ceil(left)); if (n.textContent !== v) { n.textContent = v; audio.ui(left < 3.5 ? 'tock' : 'tick'); } ring.style.strokeDashoffset = 100 - left * 10; }
    g.peak = Math.max(g.peak, st.strain || 0); if (g.said < 1 && e > 1.6 && st.over > 6) { g.said = 1; dot.say(L.creak, 'worry'); } if (g.said < 2 && e > 2.5 && g.base - st.standing > .05) { g.said = 2; dot.say(L.bad, 'shock'); }
    if (g.base - st.standing > .2) { fell(); return; } g.quiet = !st.over && st.moving < 3 && e > 3 ? g.quiet + 1 : 0; if (left <= 0 || g.quiet > 25 || st.still) held(st, g.quiet > 25 || st.still);
  }
  function held(st, solid) {
    const g = G, lost = Math.max(0, g.base - st.standing), dock = lost > .03 ? lost * g.mass * .5 : 0; g.state = 'held'; const win = Math.max(0, g.stake - dock), was = stars(g.score, g.J.marks); g.score += win; g.tired = st.over > 12 || st.strain > .9; const now = stars(g.score, g.J.marks);
    dot.call(solid ? 'Rock solid' : 'It held', 'good'); dot.say(dock ? L.lost : g.big ? L.heldBig : L.held, dock ? 'worry' : 'grin'); head2(meta(g.J.b).name, `Turn ${g.turn} of ${MAXT}`, 'Banked', t0(g.score) + ' t'); bump(); panel.innerHTML = `<div class="m-held tn"><b>+${t0(win)} t</b>${dock ? `<small>${t0(dock)} t docked for what fell off</small>` : ''}${now > was ? `<span class="got">${starRow(now)}</span>` : ''}</div>`;
    later(now > was ? 2.6 : 1.9, () => g.turn >= MAXT ? finish('whistle') : turn());
  }
  function fell() { const g = G; g.state = 'fell'; g.lostRun = true; panel.hidden = true; dot.call('Down she goes', 'hot'); dot.say(L.fell, 'shock', 5); buzz([60, 40, 120]); later(5.5, () => finish('fell')); }
  function finish(how) {
    const g = G; if (g.state === 'done') return; g.state = 'done'; send({ c: 'time', scale: 1 }); world.setMark(null); panel.hidden = true; const v = how === 'fell' ? g.score / 2 : g.score, s = stars(v, g.J.marks), up = record('stand', g.J.b, v, s), n = g.turn - (how === 'whistle' ? 0 : 1);
    const say = how === 'fell' ? (g.score ? 'One too many. Half’s still yours, for the nerve.' : 'First one out and down it came. That’s a record of sorts.') : how === 'whistle' ? 'Twelve turns and it’s still up. I’ll be telling people about this.' : s === 3 ? 'Knew when to stop. That’s the whole trade, that is.' : s ? 'Sensible. There was more in it, mind.' : 'Walked away early. The building thanks you. I’m less sure.';
    result(how === 'fell' ? 'It fell' : how === 'whistle' ? 'Full time' : 'You walked', s, `<b>${t0(v)} t</b><small>${how === 'fell' && g.score ? `half of ${t0(g.score)} t` : `${n} ${n === 1 ? 'piece' : 'pieces'} out`}</small>`, up && v >= 1, say, how === 'fell' ? 'worry' : s ? 'grin' : 'calm', [['again', 'Go again'], g.i + 1 < SITES.length ? ['next', 'Next building'] : null, ['list', 'All buildings']], g.J.marks.map(m => t0(m) + ' t'));
  }

  // ---- Drop Zone -----------------------------------------------------------------------------------
  function attempt() { const g = G; g.state = 'load'; g.used = 0; card.hidden = true; dot.hide(); goSite(g.J.b); }
  function plan(more) {
    const g = G; g.state = 'plan'; if (!more) { g.tries++; g.houses = null; g.spots = []; g.used = 0; } g.told = more ? 9 : 0; send({ c: 'limit', c4: g.J.n - g.used }); setTool('c4', true); dot.call(more ? 'Again' : g.tries === 1 ? 'Rig it' : `Try ${g.tries} of 3`);
    dot.say(more ? 'Still up. Use what’s left, and aim for whatever’s still holding.' : g.tries === 1 ? 'Rig it. Tap the columns on the side it should fall towards, then Detonate.' : g.hint || 'Clean slate. Same building, same paint. Do it better.', 'calm', 6); zoneHead();
  }
  function zoneHead() { const g = G; if (!g || mode !== 'zone') return; head2(g.J.name, `Try ${Math.max(1, g.tries)} of 3`, g.state === 'fall' ? 'In the paint' : 'Charges', g.state === 'fall' ? Math.round((latest?.zone?.in || 0) * 100) + '%' : `${c4.count} of ${g.J.n - g.used}`); }
  function placed(ev) { // one remark about where the charges are going, once there are enough to tell
    const g = G; if (!g || g.state !== 'plan' || !ev.p) return; g.spots.push(ev.p); const z = g.J.z, far = Math.hypot(z.x, z.z), n = g.spots.length, max = g.J.n - g.used; clearTimeout(pending); pending = setTimeout(() => { if (G !== g || g.state !== 'plan') return; const m = g.spots.length; zoneHead();
      if (m >= max && g.told < 3) { g.told = 3; dot.say('That’s the lot. Detonate when you’re ready. I’ll be behind the digger.', 'calm'); return; } if (g.told || m < 3) return; g.told = 1; const cx = g.spots.reduce((s, p) => s + p[0], 0) / m, cz = g.spots.reduce((s, p) => s + p[2], 0) / m;
      if (far < 8) dot.say(Math.hypot(cx, cz) > 3 ? 'You’re all on one side. It’ll lean that way, and we want straight down.' : 'Nice and even. That’ll sit down where it stands.', Math.hypot(cx, cz) > 3 ? 'worry' : 'grin');
      else { const k = (cx * z.x + cz * z.z) / far; dot.say(k > 1.2 ? 'Right side. It’ll lean into the paint.' : k < -1.2 ? 'Wrong side. It falls towards the legs you cut, and that’s away from the paint.' : 'Those are spread about. It’ll drop where it is. Stay on the painted side.', k > 1.2 ? 'grin' : 'worry'); } }, 350);
  }
  function fired() { const g = G; if (!g || g.state !== 'plan') return; g.state = 'fall'; g.t = null; g.quiet = 0; g.used += g.count || c4.count || 1; g.said = 0; world.pulseZone(); setTool('look', true); survey(g.J, 30)(); dot.call('Fire in the hole', 'hot'); zoneHead(); }
  function zoneTick(st, dt) {
    const g = G; if (g.state === 'plan') { g.count = c4.count || g.count; zoneHead(); return; } if (g.state !== 'fall') return; if (g.t == null) g.t = st.t; const e = st.t - g.t; if ((g.head = (g.head || 0) + dt) > .25) { g.head = 0; zoneHead(); }
    if (!g.said && e > 2.2 && st.standing < .5) { g.said = 1; dot.say(['going', 'There it goes. In the box, in the box…', 'Come on. Lie down nicely.', 'That’s a lot of building in the air.'], 'shock'); } if (g.said < 2 && e > 7 && st.standing > .6) { g.said = 2; dot.say('It’s thinking about it. Give it a moment.', 'worry'); }
    const sink = Math.abs((g.topWas ?? st.topY) - st.topY) / Math.max(dt, .001); g.topWas = st.topY; g.sink = (g.sink || 0) * .9 + sink * .1; // one huge part counts as a single moving body, so watch its speed and the skyline too
    g.quiet = st.moving < 5 && (st.lab?.v || 0) < .3 && g.sink < .12 && e > 5 && (!st.over || st.standing < .3) ? g.quiet + dt : 0; if (g.quiet < 1.2 && e < 28 && !(st.still && e > .5)) return; if (st.standing > .35 && g.used < g.J.n) { g.state = 'still'; stillUp(st); } else zoneResult();
  }
  function stillUp(st) { const g = G, left = g.J.n - g.used; card.innerHTML = `<section class="plate"><h2>Still standing</h2><p class="mc-line">${Math.round(st.standing * 100)}% of it, anyway. You have ${left} ${left === 1 ? 'charge' : 'charges'} left.</p><div class="mc-b"><button class="btn hotb" type="button" data-x="more">Place the rest</button><button class="btn" type="button" data-x="takeit">Count it as it is</button></div></section>`; card.hidden = false; dot.say('Stubborn. You’ve charges left, so we’re not done.', 'sly'); }
  function zoneResult() {
    const g = G, J = g.J, z = latest?.zone || { in: 0, out: 0, up: 1 }, down = latest?.hood?.down || 0, fine = Math.min(30, down * 5), v = clamp(Math.round(z.in * 100) - fine, 0, 100), s = stars(v, J.marks); g.state = 'done'; g.best = Math.max(g.best, v); const up = record('zone', J.b, v, s), again = g.tries < 3 && s < 3;
    g.hint = z.up > .4 ? 'It barely moved last time. Bigger charges, or more floors. Try Low 3.' : v >= J.marks[1] ? 'Close. Tidy up the edges.' : Math.hypot(J.z.x, J.z.z) < 8 ? 'It wandered off. Cut every leg on the floor, all at once.' : 'It missed. Keep every charge on the painted side.';
    const say = s === 3 ? 'In the box. I’d frame that, if I had a frame that size.' : s === 2 ? 'Good drop. A few bits got ideas of their own.' : s === 1 ? 'It’ll pass. The painters are being polite about it.' : z.up > .4 ? 'It’s a demolition, not a haircut.' : 'Well, it’s down. Just not there.';
    result(s ? `${v}% on target` : 'Missed', s, `<b>${v}%</b><small>${Math.round(z.in * 100)}% in the paint${fine ? `, less ${fine} for ${down} ${down === 1 ? 'house' : 'houses'}` : ''}</small>`, up && v > 0, say, s > 1 ? 'grin' : s ? 'calm' : 'worry', [again ? ['retry', `Try ${g.tries + 1} of 3`] : ['again', 'Start over'], s && g.i + 1 < JOBS.length ? ['next', 'Next job'] : null, ['list', 'All jobs']], J.marks.map(m => m + '%'));
  }

  function result(title, s, big, rec, line, mood, btns, marks) {
    dot.hide(); const g = G; card.innerHTML = `<section class="plate" role="dialog" aria-label="${title}"><div class="mc-top"><div class="d-pic dot-in" data-mood="${mood}">${DOT}</div><div><h2>${title}</h2><p class="mc-line">${line}</p></div></div><div class="mc-score tn">${big}${rec && s ? '<em>New best</em>' : ''}</div><div class="mc-stars">${[0, 1, 2].map(i => `<span class="${i < s ? 'on' : ''}" style="--i:${i}"><i></i><small class="tn">${marks[i]}</small></span>`).join('')}</div><div class="mc-b">${btns.filter(Boolean).map(([x, t], i) => `<button class="btn${i ? '' : ' hotb'}" type="button" data-x="${x}">${t}</button>`).join('')}</div></section>`; card.hidden = false; g.shownAt = freshAt;
    for (let i = 0; i < s; i++) later(.45 + i * .32, () => audio.ui('stamp', 1), true); buzz(s ? [20, 60, 20, 60, 40] : 40);
  }
  const bump = () => { const b = bar.querySelector('.mb-s'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }; const timers = []; function later(s, f, keep) { const g = G; timers.push({ t: s, f: () => { if (G === g && (keep || !page)) f(); } }); }

  return {
    get on() { return !!mode; }, get menu() { return !!page; }, get quiet() { return !!mode || !!page; }, dot, open: p => show(p || 'main'), leave,
    /** what a finger means right now; null leaves it to the tools */
    get kind() { return page ? 'look' : !mode ? null : mode === 'stand' ? (G.state === 'pick' ? 'tap' : 'look') : G.state === 'plan' ? null : 'look'; },
    get eager() { return mode === 'stand'; },
    /** true when the mode dealt with the tap */
    act(r) { if (!mode) return false; if (dot.busy) return true; if (mode === 'stand') { if (G.state === 'pick') send({ c: 'peek', o: r.o, d: r.d }); return true; } return G.state !== 'plan'; },
    init() { return mode ? { mat: G.J.mat, phys: {} } : null; },
    built(i) { if (!mode) return; G.mass = (i.mass || 1e6) / 1000; const g = G, id = g.id; later(.35, () => { if (G === g && g.id === id && (g.state === 'load')) begin(); }); },
    event(ev) { if (!mode) return; if (ev.e === 'peek') peeked(ev); else if (mode === 'zone') { if (ev.e === 'c4') placed(ev); else if (ev.e === 'c4off' && G.state === 'plan') G.spots.pop(); else if (ev.e === 'boomGroup' || ev.e === 'blast') fired(); } },
    back() { if (page) { if (page === 'main') return false; show(page === 'modes' ? 'main' : 'modes'); return true; } if (mode) { leave(mode); return true; } return false; },
    update(dt, st) { dot.update(dt); if (st) latest = st; for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) { const f = timers.splice(i, 1)[0].f; f(); }
      if (page && !reducedMotion.matches) world.orbit(dt * 5, 0); if (mode && st) { if (mode === 'stand') standTick(st); else zoneTick(st, dt); } },
  };
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
