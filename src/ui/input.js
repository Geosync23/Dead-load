// Pointer input on the canvas.
//   tap          -> the tool acts. Double tap -> close-up at that place, with any tool (a tap waits a moment to be sure).
//   one finger   -> drag looks around, unless the tool wants the drag (see kinds)
//   two fingers  -> camera, in every tool and at any time: drag slides it (never turns it), pinch zooms, a deliberate twist turns.
//   three fingers-> drag orbits, for the tools that need the one-finger drag themselves.
//   mouse        -> right-drag orbits, middle- or shift-drag pans, wheel zooms.
// kinds: look | tap | hold (repeats while held) | place (tap places, press-and-hold then drag paints or aims)
//        grab (short hold or a small move takes hold) | slice (a drag is a cut)
const TURN = .21, SPREAD = 1.07; // a twist (radians) or pinch (ratio) must get this far before it counts, so that sliding stays pure sliding
const SLOP = 12, TWIST = 260, PAIR = 200, HOLD = { hold: 260, tapRepeat: 420, place: 260, grab: 200 };
let pair = PAIR; // stretched when frames are slow, or the second tap of a pair arrives too late

export function createInput(canvas, world, on) {
  const pts = new Map(); let mode = null, prim = null, cx = 0, cy = 0, dist = 0, ang = 0, holdT = 0, hits = 0, inertia = null, vx = 0, vy = 0;
  let pend = null, second = false, moving = false, turned = 0, spread = 1, turning = false, pinching = false;
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const ray = (x, y) => world.ray(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2);
  const ctx = () => ({ x: prim.x, y: prim.y, sx: prim.sx, sy: prim.sy, ray });
  const setMoving = b => { if (b !== moving) { moving = b; on.moving && on.moving(b); } };

  function measure() { let x = 0, y = 0; const a = [...pts.values()]; for (const p of a) { x += p.x; y += p.y; } cx = x / a.length; cy = y / a.length;
    if (a.length > 1) { dist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); ang = Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x); } }
  const fresh = () => { turned = 0; spread = 1; turning = pinching = false; measure(); };
  function endTool(cancel) { clearTimeout(holdT); holdT = 0; if (mode === 'drag') on.dragEnd(ctx(), cancel); else if (mode === 'press') on.pressEnd && on.pressEnd(); mode = null; }
  const stopSpin = () => { inertia = null; };

  // taps: held back for a moment, because a second one means "take me there" and must not fire the tool
  function flush() { if (!pend) return; const p = pend; pend = null; clearTimeout(p.t); on.act(p.c, 0); }
  function tap() {
    const c = ctx();
    if (second) { second = false; if (pend) clearTimeout(pend.t); pend = null; on.double(c); return; }
    if (on.eager && on.eager()) { on.act(c, 0); return; }
    on.windup && on.windup(c); pend = { c, t: setTimeout(() => { const p = pend; pend = null; if (p) on.act(p.c, 0); }, pair) };
  }
  function dragStart() { clearTimeout(holdT); flush(); second = false; mode = 'drag'; setMoving(true); on.dragStart(ctx()); }
  function held() {
    if (mode !== 'press' && mode !== 'hammering') return; const k = on.kind();
    if (k === 'place' || k === 'grab') return dragStart();
    flush(); second = false; mode = 'hammering'; hits++; on.act(ctx(), hits); holdT = setTimeout(held, on.holdEvery ? on.holdEvery() : 245);
  }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); stopSpin(); on.any && on.any(); try { canvas.setPointerCapture(e.pointerId); } catch {}
    const [x, y] = pos(e), p = { id: e.pointerId, x, y, sx: x, sy: y, b: e.button, type: e.pointerType }; pts.set(e.pointerId, p);
    if (pts.size > 1) { if (pend) { clearTimeout(pend.t); pend = null; } second = false; endTool(true); mode = 'multi'; setMoving(true); fresh(); return; }
    prim = p; hits = 0; vx = vy = 0; second = false;
    if (e.pointerType === 'mouse' && (e.button === 1 || (e.button === 0 && e.shiftKey))) { mode = 'pan'; setMoving(true); return; }
    if (e.pointerType === 'mouse' && e.button === 2) { mode = 'orbit'; setMoving(true); return; }
    if (pend) { if (Math.hypot(pend.c.x - x, pend.c.y - y) < 34) { second = true; clearTimeout(pend.t); } else flush(); }
    const kind = on.kind(); if (kind === 'look') { mode = 'lookpress'; return; }
    mode = 'press'; on.press && on.press(ctx()); if (HOLD[kind]) holdT = setTimeout(held, HOLD[kind]);
  });

  canvas.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (mode === 'drag' && p === prim && e.getCoalescedEvents) for (const c of e.getCoalescedEvents()) { const q = pos(c); p.x = q[0]; p.y = q[1]; on.drag(ctx()); }
    const [x, y] = pos(e), dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
    if (mode === 'multi') {
      if (pts.size < 2) return; const ox = cx, oy = cy, od = dist, oa = ang; measure(); const mx = cx - ox, my = cy - oy;
      if (pts.size > 2) { world.orbit(mx, my); return; } world.pan(mx, my);
      if (od > 20 && dist > 20) { const f = dist / od; spread *= f; if (!pinching && (spread > SPREAD || spread < 1 / SPREAD)) pinching = true; if (pinching && Math.abs(f - 1) > .0005) world.zoom(f, cx, cy); let t = ang - oa; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; if (dist > 70) { turned += t; if (!turning && Math.abs(turned) > TURN) turning = true; if (turning) world.orbit(-t * TWIST, 0); } }
      return;
    }
    if (p !== prim) return;
    if (mode === 'pan') return world.pan(dx, dy);
    if (mode === 'orbit') { vx = vx * .6 + dx * .4; vy = vy * .6 + dy * .4; p.t = performance.now(); return world.orbit(dx, dy); }
    if (mode === 'press' || mode === 'lookpress') {
      const tx = x - p.sx, ty = y - p.sy, k = on.kind(); if (tx * tx + ty * ty < (k === 'grab' ? 49 : SLOP * SLOP)) return;
      if (mode === 'press' && (k === 'slice' || k === 'grab')) { dragStart(); on.drag(ctx()); return; }
      clearTimeout(holdT); if (mode === 'press') on.pressEnd && on.pressEnd(); flush(); second = false; mode = 'orbit'; setMoving(true); world.orbit(tx, ty);
    } else if (mode === 'drag') on.drag(ctx());
  });

  function up(e) {
    const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); const cancelled = e.type !== 'pointerup'; if (!pts.size) setMoving(false);
    if (mode === 'multi') { if (pts.size) { fresh(); if (pts.size === 1) mode = 'done'; } else mode = null; return; }
    if (p !== prim) return;
    if ((mode === 'press' || mode === 'lookpress') && !cancelled) { const pr = mode === 'press'; clearTimeout(holdT); mode = null; tap(); if (pr) on.pressEnd && on.pressEnd(); return; }
    if (mode === 'orbit' && performance.now() - (p.t || 0) < 60 && Math.hypot(vx, vy) > 1.5) inertia = [vx, vy];
    if (!pts.size) endTool(cancelled);
  }
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); stopSpin(); const [x, y] = pos(e), k = e.deltaMode ? 24 : 1; world.zoom(Math.exp(-Math.max(-160, Math.min(160, e.deltaY * k)) * (e.ctrlKey ? .008 : .0016)), x, y); }, { passive: false });
  for (const t of ['touchstart', 'touchmove', 'gesturestart']) canvas.addEventListener(t, e => e.preventDefault(), { passive: false });
  addEventListener('blur', () => { if (pts.size) { endTool(true); pts.clear(); setMoving(false); } });

  return {
    ray, flush,
    update(dt) { pair = Math.min(520, Math.max(PAIR, dt * 2500)); if (inertia) { world.orbit(inertia[0], inertia[1]); const k = Math.exp(-dt * 6); inertia[0] *= k; inertia[1] *= k; if (Math.hypot(...inertia) < .15) inertia = null; } },
    get dragging() { return mode === 'drag'; },
  };
}
