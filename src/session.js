// Recording, watching and restoring, seen from the main thread. The simulation does the work (src/sim/tape.js, loop.js).
export function createSession({ host, start, world }) {
  const fns = new Set(), tell = m => { for (const f of fns) try { f(m); } catch (e) { console.error(e); } }; let asked = new Map(), id = 0, tape = null, sent = 0, last = '', still = true, armed = false;
  const kinds = { boom: 'blast', wave: 'wave', quake: 'quake', hammer: 'hit', cannon: 'hit', cut: 'cut', cutTap: 'cut', wreck: 'ball', winch: 'winch', drop: 'hit', lance: 'cut' };
  const marks = t => { const o = []; let p = null; for (const [n, m] of t.log) { const kind = kinds[m.c]; if (!kind || (m.c === 'quake' && !m.on)) continue; if (p && p.kind === kind && n - p.n < 30) continue; o.push(p = { n, kind }); } return o; };
  const s = {
    mode: 'live', busy: false, follow: true, get tape() { return tape; },
    on(f) { fns.add(f); return () => fns.delete(f); },
    capture(kind = 'replay') { return new Promise((ok, no) => { const k = ++id, t = setTimeout(() => { asked.delete(k); no(new Error('The simulation did not answer.')); }, 8000); asked.set(k, r => { clearTimeout(t); ok({ ...r, kind }); }); host.send({ c: 'tape', id: k }); }); },
    play(t) { begin(t, 'replay'); }, restore(t) { begin(t, 'state'); },
    seek(n) { if (!tape) return; s.busy = true; tell({ type: 'progress', v: 0 }); host.send({ c: 'seek', n: Math.round(n) }); },
    takeOver() { if (s.mode !== 'replay') return; host.send({ c: 'takeOver' }); live(); }, stop() { const b = tape?.building; live(); if (b) start(b); },
    // ---- called by main.js
    reset() { tape = null; s.mode = 'live'; s.busy = false; },
    message(m) {
      if (m.type === 'tape') { asked.get(m.id)?.(m.tape); asked.delete(m.id); }
      else if (m.type === 'arrived') { s.busy = false; if (m.live) { const t = tape; live(); tell({ type: 'arrived', tape: t }); } else tell({ type: 'arrived' }); }
      else if (m.type === 'replayEnd') tell({ type: 'end' }); else if (m.type === 'drift') tell({ type: 'drift' });
      else if (m.type === 'error') { live(); tell({ type: 'error', message: m.message }); } },
    stats(t) { still = !!t.still; if (s.busy && t.tape) tell({ type: 'progress', v: t.tape.end ? t.tape.n / t.tape.end : 1 }); },
    note(e) { if (e.k === 'cam' && s.mode === 'replay' && s.follow && !s.busy) world.setPose(e.v); },
    /** remember where the camera was, a few times a second, while things happen */
    camera(now) { if (s.mode !== 'live' || s.busy || still && !armed || now - sent < 125) return; const v = world.getPose(), k = v.map(x => x.toFixed(2)).join(); if (k === last) return; sent = now; last = k; host.send({ c: 'note', k: 'cam', v }); },
  };
  function live() { tape = null; s.mode = 'live'; s.busy = false; tell({ type: 'live' }); }
  function begin(t, mode) { tape = t; s.mode = mode === 'replay' ? 'replay' : 'live'; s.busy = mode === 'state'; s.follow = true; start(t.building, { tape: t, mode }); tell({ type: 'building', id: t.building }); tell({ type: 'start', tape: t, end: t.n, marks: marks(t), mode }); }
  return s;
}
