// Dot Plumb, site foreman: portrait, speech bubble, and the big calls across the screen.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const DOT = `<svg viewBox="0 0 120 126" aria-hidden="true">
  <rect width="120" height="126" rx="5" fill="#f3b06f"/><path d="M0 84L18 84 18 62 34 62 34 90 52 90 52 72 66 72 66 92 88 92 88 58 104 58 104 80 120 80V126H0z" fill="#d98a5a"/>
  <g class="d-body"><path d="M14 126c1-20 14-28 30-31h32c16 3 29 11 30 31z" fill="#f0431e"/><path d="M44 95l16 17 16-17 7 1-15 30H52L37 96z" fill="#2f4a52"/><path d="M27 101l8-4 9 29h-8zM93 101l-8-4-9 29h8z" fill="#ffe08a"/><rect x="50" y="82" width="20" height="18" rx="7" fill="#9a5f3d"/></g>
  <g class="d-head"><circle cx="93" cy="54" r="11" fill="#d9d5cc"/><path d="M32 48c0-22 12-32 28-32s28 10 28 32c0 26-12 43-28 43S32 74 32 48z" fill="#b87449"/><path d="M31 56c-3-12-1-24 5-30 2 12 10 14 24 14s22-2 24-14c6 6 8 18 5 30-3-9-6-13-9-15-12 3-28 3-40 0-3 2-6 6-9 15z" fill="#e8e4da"/>
    <path d="M27 36c0-22 14-32 33-32s33 10 33 32l4 3c1 3-2 5-6 4-20-4-42-4-62 0-4 1-7-1-6-4z" fill="#ffc22e"/><path d="M53 5h14v29c-5-.6-9-.6-14 0z" fill="#ffd970"/><path d="M27 36c22-5 44-5 66 0" stroke="#d99a12" stroke-width="2" fill="none"/>
    <path d="M84 40l22-9" stroke="#e8b04a" stroke-width="5" stroke-linecap="round"/><path d="M103 32l6-2.4" stroke="#3a2a20" stroke-width="4" stroke-linecap="round"/>
    <g class="d-eyes"><ellipse cx="48" cy="57" rx="3.4" ry="4.4" fill="#2a1a14"/><ellipse cx="72" cy="57" rx="3.4" ry="4.4" fill="#2a1a14"/></g>
    <g fill="#fff" fill-opacity=".16" stroke="#26282b" stroke-width="3"><circle cx="48" cy="57" r="11.5"/><circle cx="72" cy="57" r="11.5"/><path d="M59.5 55h1M36.500 55l-5-3M83.500 55l5-3" fill="none"/></g>
    <g class="d-brow" stroke="#d9d5cc" stroke-width="4" stroke-linecap="round" fill="none"><path class="bl" d="M39 42l14-2"/><path class="br" d="M81 42l-14-2"/></g>
    <path d="M60 60c3 5 4 8 0 9" stroke="#8f5433" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <g class="d-mouth"><path class="m calm" d="M50 78q10 5 20 0" /><path class="m grin" d="M46 75q14 16 28 0z"/><path class="m worry" d="M50 81q10-7 20 0"/><ellipse class="m shock" cx="60" cy="80" rx="6.500" ry="8"/><ellipse class="m open" cx="60" cy="79" rx="7" ry="4.500"/></g></g></svg>`;

export function createPresenter({ hud, deck, audio, buzz }) {
  const el = document.createElement('div'); el.className = 'dot'; el.hidden = true; el.innerHTML = `<div class="d-pic">${DOT}</div><div class="d-say"><b>Dot Plumb</b><p aria-live="polite"></p><div class="d-foot"><button type="button" class="d-skip">Skip</button><span class="d-dots"></span><i class="d-next">Tap</i></div></div>`; deck.prepend(el);
  const call = document.createElement('div'); call.className = 'call'; call.setAttribute('aria-live', 'assertive'); hud.append(call);
  const p = el.querySelector('p'), dots = el.querySelector('.d-dots'); let full = '', shown = 0, acc = 0, hold = 0, step = null, skip = null, talk = 0, last = '', callT = 0; const used = new Map();
  function put(text, mood) { full = text; shown = reduced.matches ? text.length : 0; acc = 0; p.innerHTML = ''; el.dataset.mood = mood || 'calm'; el.hidden = false; el.classList.remove('bye'); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); paint(); }
  function paint() { p.textContent = full.slice(0, shown); const rest = document.createElement('span'); rest.className = 'ghost'; rest.textContent = full.slice(shown); p.append(rest); el.classList.toggle('talking', shown < full.length); }
  function tap() { if (shown < full.length) { shown = full.length; paint(); return; } if (step) { const f = step; step = null; audio.ui('click'); f(); } }
  el.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('.d-skip')) { audio.ui('click'); const f = skip; f && f(); } else tap(); });
  const api = {
    /** one remark; stays for a while. A list gives one of several, never the same twice running */
    say(text, mood = 'calm', secs) { if (api.busy) return; let t = text; if (Array.isArray(text)) { const k = text[0], l = text.slice(1).filter(x => x !== used.get(k)); t = l[(Math.random() * l.length) | 0]; used.set(k, t); } if (t === last && !el.hidden) return; last = t; el.classList.remove('beat'); put(t, mood); hold = secs || 2.6 + t.length * .055; },
    /** a short scene: each beat waits for a tap. Resolves true when it ran to the end or was skipped, false when cancelled */
    scene(beats) { api.cancel(); return new Promise(done => { let i = 0; api.busy = true; el.classList.add('beat'); const end = ok => { api.busy = false; step = skip = null; el.classList.remove('beat'); hold = .01; api.stop = null; done(ok); }; api.stop = () => end(false); skip = () => end(true);
      const next = () => { if (i >= beats.length) return end(true); const b = beats[i++]; dots.innerHTML = beats.map((_, k) => `<i class="${k < i ? 'on' : ''}"></i>`).join(''); b.do && b.do(); put(b.text, b.mood); hold = 0; step = next; }; next(); }); },
    /** the big words: "Your turn", "Hands off" */
    call(text, tone = '') { call.innerHTML = `<span class="${tone}">${text}</span>`; callT = 1.7; buzz(tone === 'hot' ? [30, 40, 30] : 18); audio.ui('stamp', tone === 'good' ? 1 : tone === 'hot' ? -1 : 0); },
    cancel() { const f = api.stop; f && f(); }, hide() { api.cancel(); el.hidden = true; full = last = ''; call.innerHTML = ''; }, busy: false, stop: null,
    get open() { return !el.hidden; },
    update(dt) {
      if (callT > 0 && (callT -= dt) <= 0 && call.firstElementChild) call.firstElementChild.classList.add('out');
      if (el.hidden) return; if (shown < full.length) { acc += dt * 46; const n = Math.floor(acc); if (n) { acc -= n; shown = Math.min(full.length, shown + n); paint(); if ((talk -= n) <= 0 && /\w/.test(full[shown - 1] || '')) { talk = 3; audio.ui('talk'); } } }
      else if (hold > 0 && (hold -= dt) <= 0) { el.classList.add('bye'); hold = 0; setTimeout(() => { if (el.classList.contains('bye')) { el.hidden = true; last = ''; } }, 220); }
    },
  };
  return api;
}
export { DOT };
