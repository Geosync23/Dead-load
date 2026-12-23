// Replay player: timeline with markers, speeds, recorded or free camera. The simulation re-runs the recording, so everything stays 3D.
import { ICONS } from './icons.js';
import { clockText } from './saved.js';

const SPEEDS = [.1, .25, .6, 1], WORD = { .1: '0.1×', .25: '¼×', .6: '0.6×', 1: '1×' }, KIND = { blast: 'Blast', wave: 'Wave', quake: 'Quake', hit: 'Hit', cut: 'Cut', ball: 'Ball', winch: 'Winch' };

export function createPlayer({ hud, session, click, getTime, setTime }) {
  const el = document.createElement('div'); el.className = 'player plate'; el.hidden = true; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Replay');
  el.innerHTML = `<div class="pl-l"><b class="tn pl-n">0.0 s</b><div class="pl-t" role="slider" tabindex="0" aria-label="Position in the replay" aria-valuemin="0"><u><i></i></u><span class="pl-m"></span><em></em></div><b class="tn pl-e"></b></div>
    <div class="pl-c"><button class="key sq" type="button" data-pl="again" aria-label="From the start">${ICONS.restart}</button><button class="key sq pl-p" type="button" data-pl="play" aria-label="Pause"></button><button class="key tn pl-s" type="button" data-pl="speed" aria-label="Speed"></button><button class="key pl-cam" type="button" data-pl="cam" aria-pressed="true">${ICONS.camera}<span></span></button><button class="key sq load-b" type="button" data-do="load" aria-pressed="false" aria-label="Load view">${ICONS.load}</button><button class="key sq smoke-b" type="button" data-do="smoke" aria-pressed="false" aria-label="Volumetric smoke">${ICONS.smoke}</button></div>
    <div class="pl-a"><button class="btn hotb" type="button" data-pl="over">Take over</button><button class="btn" type="button" data-pl="save">Save</button><button class="btn" type="button" data-pl="export">Export</button><button class="btn" type="button" data-pl="close">Close</button></div>`;
  hud.append(el); const $ = s => el.querySelector(s), bar = $('.pl-t');
  let on = false, n = 0, end = 1, over = false, drag = null, idle = 0, before = .6, speed = .6, wait = false;
  const paintBar = () => { const v = drag != null ? drag : Math.min(1, n / end); bar.style.setProperty('--v', v); $('.pl-n').textContent = clockText(v * end); bar.setAttribute('aria-valuenow', Math.round(v * end / 60)); bar.setAttribute('aria-valuetext', clockText(v * end)); };
  const paint = () => { const p = over || getTime() === 0, b = $('.pl-p'); b.innerHTML = p ? ICONS.play : ICONS.pause; b.setAttribute('aria-label', p ? 'Play' : 'Pause'); $('.pl-s').textContent = WORD[speed]; const c = $('.pl-cam'); c.lastElementChild.textContent = session.follow ? 'Recorded' : 'Free'; c.classList.toggle('on', session.follow); c.setAttribute('aria-pressed', session.follow); };
  const wake = () => { idle = 0; el.classList.remove('dim'); };
  const seek = m => { over = false; wait = true; n = m; session.seek(m); paint(); paintBar(); };
  const at = e => { const r = bar.getBoundingClientRect(); drag = Math.max(0, Math.min(1, (e.clientX - r.left - 11) / (r.width - 22))); paintBar(); };
  bar.addEventListener('pointerdown', e => { e.preventDefault(); wake(); bar.setPointerCapture(e.pointerId); at(e); }); bar.addEventListener('pointermove', e => { if (drag != null) { wake(); at(e); } });
  bar.addEventListener('pointerup', () => { if (drag == null) return; let m = drag * end; for (const k of marks) if (Math.abs(k.n - m) < end * .015) m = Math.max(0, k.n - 20); drag = null; click('select'); seek(Math.round(m)); }); bar.addEventListener('pointercancel', () => { drag = null; paintBar(); });
  bar.addEventListener('keydown', e => { const d = { ArrowLeft: -120, ArrowRight: 120 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); wake(); seek(Math.max(0, Math.min(end, n + d))); } });
  el.addEventListener('pointerdown', wake);
  let marks = [];
  return {
    get on() { return on; }, el, wake,
    start(m) { if (!on) before = getTime() || .6; on = true; end = Math.max(1, m.end); marks = m.marks; n = 0; over = false; wait = false; speed = .6; el.hidden = false; hud.classList.add('replay'); setTime(speed, true);
      $('.pl-e').textContent = clockText(end); $('.pl-m').innerHTML = marks.slice(0, 300).map(k => `<i class="k-${k.kind}" style="--v:${Math.min(1, k.n / end)}" title="${KIND[k.kind] || ''}"></i>`).join(''); wake(); paint(); paintBar(); },
    leave() { if (!on) return; on = false; el.hidden = true; hud.classList.remove('replay'); setTime(before, true); },
    ended() { over = true; wake(); paint(); }, arrived() { wait = false; paint(); }, paint,
    free() { if (on && session.follow) { session.follow = false; paint(); } }, toggle() { if (el.classList.contains('dim')) wake(); else { idle = 9; } },
    /** true when it was one of the player's own buttons that needs nothing from outside */
    click(k) {
      wake(); if (k === 'again') { click('open'); seek(0); if (!getTime()) setTime(speed, true); paint(); return true; }
      if (k === 'play') { if (over) { seek(0); setTime(speed, true); } else setTime(getTime() ? 0 : speed, true); click('toggle'); paint(); return true; }
      if (k === 'speed') { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setTime(speed, true); click('toggle'); paint(); return true; }
      if (k === 'cam') { session.follow = !session.follow; click('toggle'); paint(); return true; } return false;
    },
    update(dt, stats) {
      if (!on) return; const t = stats && stats.tape; if (t && !wait && !session.busy) { n = t.n; end = Math.max(1, t.end); } if (drag == null) paintBar();
      if (getTime() && !over && drag == null && !session.busy) { if ((idle += dt) > 4) el.classList.add('dim'); } else wake();
    },
  };
}
