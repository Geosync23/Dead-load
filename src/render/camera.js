// Damped orbit camera. One continuous zoom range: a long-lens isometric diorama far out (fov 22) that widens into a
// person-scale lens (fov ~48) when close, so the same gestures work for the whole block and for one column.
import * as THREE from 'three';
import { U } from './materials/glsl.js';

const RAD = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HOME = { yaw: 45 * RAD, pitch: 27 * RAD }, FAR_TAN = Math.tan(11 * RAD), NEAR = 9, MID = 34, MIN = 1.5;

export function createCameraRig() {
  const cam = new THREE.PerspectiveCamera(22, 1, 1, 1200);
  let W = 400, H = 800, bld = { height: 20, footprint: [14, 12] }, rate = 12, trauma = 0, t = 0, first = true, quake = [0, 0], cast = null, lastCast = -1;
  const goal = { yaw: HOME.yaw, pitch: HOME.pitch, dist: 160, x: 0, y: 8, z: 0 }, cur = { ...goal }, v = new THREE.Vector3(), off = new THREE.Vector3();
  /** 0 = diorama .. 1 = standing next to it */
  const close = d => 1 - smooth(Math.log(NEAR), Math.log(MID), Math.log(d));
  const tanAt = d => { const asp = W / H, wide = 48 + clamp(1 - asp, 0, 0.6) * 24; return Math.tan((22 + (wide - 22) * close(d)) * RAD / 2); };   // portrait needs a taller fov to see as much

  /** solve distance + target height so the building box fills the free screen area */
  function solve(yaw, pitch) {
    const tan = FAR_TAN, land = W > H, top = H < 520 ? 52 : land ? 84 : 136, bot = H < 520 ? 118 : land ? 200 : Math.min(290, H * 0.33), side = land ? 0.06 : 0.07;
    const y1 = 1 - 2 * top / H, y0 = -1 + 2 * bot / H, x1 = 1 - 2 * side, hh = bld.height + 1.5, a = bld.footprint[0] / 2 + 1.5, b = bld.footprint[1] / 2 + 1.5, asp = W / H;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch); let dist = 120, ty = hh / 2;
    for (let k = 0; k < 40; k++) {
      let lo = 9, hi = -9, mx = 0;
      for (const X of [-a, a]) for (const Z of [-b, b]) for (const Y of [0, hh]) { const f = X * sy + Z * cy, r = X * cy - Z * sy, q = Y - ty, depth = dist - (f * cp + q * sp), up = (q * cp - f * sp) / (depth * tan), rt = Math.abs(r) / (depth * tan * asp); lo = Math.min(lo, up); hi = Math.max(hi, up); mx = Math.max(mx, rt); }
      const need = Math.max((hi - lo) / (y1 - y0), mx / x1); dist *= 1 + (need - 1) * 0.6; ty += ((hi + lo) / 2 - (y1 + y0) / 2) * dist * tan / cp * 0.6;
    }
    return { dist: Math.max(dist, land ? 78 : 86), ty };
  }
  const nearestTurn = y => { while (y - cur.yaw > Math.PI) y -= 2 * Math.PI; while (cur.yaw - y > Math.PI) y += 2 * Math.PI; return y; };
  function home(anim = true) {
    const s = solve(HOME.yaw, HOME.pitch);
    Object.assign(goal, { yaw: nearestTurn(HOME.yaw), pitch: HOME.pitch, dist: s.dist, x: 0, y: s.ty, z: 0 }); rate = 3.0; if (!anim) Object.assign(cur, goal);
  }
  const user = () => { rate = 13; };
  const maxD = () => clamp(solve(goal.yaw, 27 * RAD).dist * 1.7, 180, 460);
  const keepIn = () => { const r = Math.hypot(goal.x, goal.z); if (r > 45) { goal.x *= 45 / r; goal.z *= 45 / r; } };
  const minPitch = d => (3.5 - 32 * close(d)) * RAD;                 // up close you may look up at a ceiling
  const place = (c, out) => { const cp = Math.cos(c.pitch); return out.set(c.x + Math.sin(c.yaw) * cp * c.dist, c.y + Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist); };
  return {
    cam, cur, goal,
    /** f(o, d, min) -> metres | null, used to pull the pivot onto whatever is under the cursor while zooming in */
    setCaster(f) { cast = f; },
    get closeness() { return close(cur.dist); },
    resize(w, h) { const was = W / H; W = w; H = h; cam.aspect = w / h; if (Math.abs(was - w / h) > 0.15 && close(goal.dist) < 0.3) home(!first); },
    focus(b, instant) { bld = { height: b.height || 20, footprint: b.footprint || [14, 12] }; home(); if (first || instant) { Object.assign(cur, goal); if (!instant) { cur.yaw -= 0.55; cur.pitch += 0.16; cur.dist *= 1.5; } first = false; } else cur.dist *= 1.12; },
    home,
    /** fly to ~7 m in front of p, looking against its (flattened) normal from about head height */
    closeTo(p, n) {
      const flat = n ? Math.hypot(n[0], n[2]) : 0; goal.x = p[0]; goal.y = clamp(p[1], 0.35, bld.height + 6); goal.z = p[2]; keepIn();
      goal.yaw = nearestTurn(flat > 0.35 ? Math.atan2(n[0], n[2]) + 0.22 : cur.yaw); goal.pitch = (flat > 0.35 ? 6 : n && n[1] < 0 ? -14 : 20) * RAD; goal.dist = 7; rate = 3.4;
    },
    /** walk: metres, relative to where the camera looks, flattened */
    move(f, r, u = 0) {
      rate = Math.max(rate, 7); const s = Math.sin(cur.yaw), c = Math.cos(cur.yaw); goal.x += -s * f + c * r; goal.z += -c * f - s * r; goal.y = clamp(goal.y + u, 0.35, bld.height + 6); keepIn();
    },
    orbit(dx, dy) { user(); const k = 1 - 0.35 * close(goal.dist); goal.yaw -= dx * 0.0062 * k; goal.pitch = clamp(goal.pitch + dy * 0.0050 * k, minPitch(goal.dist), 84 * RAD); },
    pan(dx, dy) {
      user(); const s = 2 * goal.dist * tanAt(goal.dist) / H, c = Math.cos(goal.yaw), n = Math.sin(goal.yaw); goal.x -= dx * s * c; goal.z += dx * s * n;
      // from the side the picture follows the finger up and down; looking steeply down, height would not show, so it slides over the ground instead
      const flat = smooth(45 * RAD, 70 * RAD, goal.pitch), ny = goal.y + dy * s * (1 - flat) / Math.max(0.3, Math.cos(goal.pitch)), y = clamp(ny, 0.35, bld.height + 6), rest = clamp(((ny - y) * Math.cos(goal.pitch) + dy * s * flat) / Math.max(0.35, Math.sin(goal.pitch)), -9, 9); goal.y = y; goal.x -= rest * n; goal.z -= rest * c; keepIn();
    },
    zoom(f, cx = W / 2, cy = H / 2) {
      user();
      if (f > 1 && goal.dist < 75 && cast && t - lastCast > 0.09) {  // re-anchor: same view, but the pivot now sits on the surface under the finger
        lastCast = t; const o = cam.position, d = new THREE.Vector3(cx / W * 2 - 1, 1 - cy / H * 2, 0.5).unproject(cam).sub(o).normalize(), fw = new THREE.Vector3(); cam.getWorldDirection(fw);
        const hit = cast([o.x, o.y, o.z], [d.x, d.y, d.z], close(cur.dist) > 0.3 ? cur.dist * 0.72 : 0.5);
        if (hit) { const depth = clamp(hit * d.dot(fw), MIN, 120); place(goal, off); if (Math.abs(depth - goal.dist) > 0.25) { const g = goal.dist; goal.dist = depth; v.copy(off); const cp = Math.cos(goal.pitch); goal.x = v.x - Math.sin(goal.yaw) * cp * depth; goal.z = v.z - Math.cos(goal.yaw) * cp * depth; goal.y = Math.max(0.2, v.y - Math.sin(goal.pitch) * depth); const k = depth / g; cur.dist *= k; const cq = Math.cos(cur.pitch); cur.x = o.x - Math.sin(cur.yaw) * cq * cur.dist; cur.y = o.y - Math.sin(cur.pitch) * cur.dist; cur.z = o.z - Math.cos(cur.yaw) * cq * cur.dist; } }
      }
      const d0 = goal.dist, d1 = clamp(d0 / f, MIN, maxD()); goal.dist = d1; goal.pitch = Math.max(goal.pitch, minPitch(d1));
      const s0 = 2 * d0 * tanAt(d0) / H, s1 = 2 * d1 * tanAt(d1) / H, k = 1 - s1 / s0; this.pan(-(cx - W / 2) * s0 * k / s1, -(cy - H / 2) * s0 * k / s1);
    },
    getPose() { return [goal.x, goal.y, goal.z, goal.yaw, goal.pitch, goal.dist]; },
    /** glide to a recorded view */
    setPose(p) { [goal.x, goal.y, goal.z, goal.yaw, goal.pitch] = p; goal.dist = clamp(p[5], MIN, maxD()); rate = 5; },
    shake(a) { trauma = Math.min(1, trauma + a); }, get trauma() { return trauma; },
    /** earthquake: the ground (with everything on it) is offset by a, which on screen is the camera offset by -a */
    setQuake(a) { quake[0] = a ? a[0] || 0 : 0; quake[1] = a ? a[1] || 0 : 0; },
    update(dt) {
      t += dt; const k = 1 - Math.exp(-dt * rate); for (const q in goal) if (q !== 'dist') cur[q] += (goal[q] - cur[q]) * k; cur.dist *= Math.pow(goal.dist / cur.dist, k);
      if (rate < 12 && Math.abs(goal.dist / cur.dist - 1) < 0.01 && Math.abs(goal.yaw - cur.yaw) < 0.01) rate = 12;
      const c = close(cur.dist), tan = tanAt(cur.dist); cam.fov = 2 * Math.atan(tan) / RAD; U.uPxScale.value = 2 * tan / H;
      const sp = Math.sin(cur.pitch), cp = Math.cos(cur.pitch), sy = Math.sin(cur.yaw), cy = Math.cos(cur.yaw); v.set(cur.x, cur.y, cur.z);
      place(cur, cam.position); cam.position.y = Math.max(1.1 - 0.75 * c, cam.position.y); cam.up.set(0, 1, 0); cam.lookAt(v);
      U.uPivot.value.copy(v); U.uClose.value = c;
      if (trauma > 0) { const a = trauma * trauma, A = a * Math.min(1.6, 0.03 + cur.dist * 0.011); off.set(Math.sin(t * 61) + Math.sin(t * 37.3), Math.sin(t * 53.7 + 1) + Math.sin(t * 41.1), 0).multiplyScalar(A * 0.5).applyQuaternion(cam.quaternion); cam.position.add(off); cam.rotateZ(Math.sin(t * 47) * a * 0.012); trauma = Math.max(0, trauma - dt * 1.25); }
      cam.position.x -= quake[0]; cam.position.z -= quake[1];
      cam.near = Math.max(clamp(cur.dist * 0.03, 0.10, 0.6), Math.min(cur.dist * 0.35, cur.dist - bld.height - 26)); cam.far = cur.dist + 900; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      U.uCamDir.value.set(sy, cy, sp / Math.max(cp, 0.05), smooth(9, 24, cur.dist));      // neighbours stop ducking once the camera is inside the plot
    },
    get dist() { return cur.dist; },
  };
}
