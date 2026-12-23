// Close-up controls: thumb-stick for walking, floor stepper, way out. Only there when the camera is close.
import { ICONS } from './icons.js';

export function createNear({ hud, world, send, click, onEnter, onLeave, building }) {
  const el = document.createElement('div'); el.className = 'near'; el.hidden = true;
  el.innerHTML = `<div class="stick" role="application" aria-label="Walk"><i></i></div><div class="lift"><button class="key sq" type="button" data-do="floorUp" aria-label="Up a floor">${ICONS.up}</button><b class="tn" aria-label="Floor"></b><button class="key sq" type="button" data-do="floorDown" aria-label="Down a floor">${ICONS.down}</button></div><button class="key out" type="button" data-do="nearOut">${ICONS.exit}<span>Exit</span></button>`;
  hud.append(el); const st = el.firstElementChild, nub = st.firstElementChild, lab = el.querySelector('.lift b');
  let on = false, want = 0, floor = null, v = [0, 0], id = null, waiting = 0; const keys = new Set();
  const storey = () => { const b = building(); return b && b.floors > 1 ? b.height / b.floors : 3.2; };
  const paint = () => { lab.textContent = floor == null ? '' : floor <= 0 ? 'G' : floor; };
  const mv = e => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .72), y = (e.clientY - r.top - R) / (R * .72); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } v = [x, y]; nub.style.transform = `translate(${x * R * .5}px,${y * R * .5}px)`; };
  const end = () => { id = null; v = [0, 0]; nub.style.transform = ''; };
  st.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; st.setPointerCapture(id); mv(e); }); st.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(n, e => { if (e.pointerId === id) end(); });
  function set(b) { if (b === on) return; on = b; el.hidden = !b; hud.classList.toggle('close', b); if (b) onEnter(); else { end(); keys.clear(); onLeave(); } }
  return {
    get on() { return on; },
    /** double tap: ask the sim what is there, then fly to it */
    go(r) { waiting = 1.2; send({ c: 'pick', o: r.o, d: r.d }); },
    picked(ev) { if (!(waiting > 0)) return; waiting = 0; if (!ev.p || !world.closeTo) return click('deny'); world.closeTo(ev.p, ev.n || [0, 0, 1]); floor = ev.floor == null || ev.floor > 90 ? null : ev.floor; paint(); want = 1.6; click('open'); },
    step(d) { if (world.move) world.move(0, 0, d * storey()); if (floor != null) { floor = Math.max(0, Math.min((building() || { floors: 1 }).floors, floor + d)); paint(); } click(); },
    out() { want = 0; world.resetView(); set(false); click('open'); },
    reset() { want = 0; waiting = 0; floor = null; set(false); },
    key(k, down) { if (!on || !'wasd'.includes(k)) return false; if (down) keys.add(k); else keys.delete(k); return true; },
    update(dt) {
      waiting -= dt; want -= dt; const c = world.closeness || 0; set(on ? c > .22 || want > 0 : c > .5 || (want > 0 && c > .1)); if (!on) return;
      let x = v[0], y = v[1]; if (keys.size) { x += (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0); y += (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0); }
      if ((x || y) && world.move) { const s = 4 * dt * (.35 + .65 * Math.hypot(x, y)); world.move(-y * s, x * s, 0); }
    },
  };
}
