// Dead Load renderer: public facade described in CONTRACT.md. Glue only, the work happens in the sibling modules.
import * as THREE from 'three';
import { U } from './materials/glsl.js';
import { createChunks, slotTransform } from './chunks.js';
import { createSky } from './sky.js';
import { buildCity } from './city.js';
import { createHood } from './hood.js';
import { createSteel } from './steel.js';
import { createProps } from './props.js';
import { createGlass } from './glass.js';
import { createRebar } from './rebar.js';
import { createBalls, createCrane, createCharges, createTips, createCuts } from './balls.js';
import { createWeights, createWinch } from './gear.js';
import { createBucket } from './bucket.js';
import { createMarks } from './marks.js';
import { createWater } from './water.js';
import { createPost } from './post.js';
import { createCameraRig } from './camera.js';

const SHADOW = { low: 1024, med: 2048, high: 2048 };

export async function createWorld(canvas, { quality = 'high' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false; renderer.setClearColor(0xe7cfb4);
  const scene = new THREE.Scene(), rig = createCameraRig(), camera = rig.cam; scene.matrixAutoUpdate = false;
  const breathe = () => new Promise(r => setTimeout(r, 0));   // let the loading screen paint between heavy steps

  const sky = createSky(renderer, scene); await breathe();
  const city = buildCity(scene); await breathe();
  const rebake = sky.bakeCityShadow(city.meshes);
  const chunks = createChunks(scene), hood = createHood(scene, city, chunks, rebake), props = createProps(scene), glass = createGlass(scene, chunks), steel = createSteel(scene), rebar = createRebar(scene, chunks);
  const balls = createBalls(scene), crane = createCrane(scene), weights = createWeights(scene), winch = createWinch(scene), charges = createCharges(scene), tips = createTips(scene), cuts = createCuts(scene), post = createPost(renderer), bucket = createBucket(scene), water = createWater(renderer, bucket);
  const marks = createMarks(scene);

  // the building sits on layer 1 as well during x-ray, so the frozen beauty mesh keeps casting its shadow while hidden from view
  sky.sun.shadow.camera.layers.enable(0); sky.sun.shadow.camera.layers.enable(1);

  rig.setCaster((o, d, min) => chunks.raycast(o, d, min));

  let info = { height: 20, footprint: [16, 16] }, tier = quality, W = 1, H = 1, dpr = 1, frame = 0, shadowDirty = true, shadowHold = 0, veiled = false, pail = null;
  let extra = null, load = false, scanT = 0;                      // x-ray blend 0..1
  const stat = { ema: 16, slow: 0, fast: 0, cool: 0, ceil: 1 };

  function setQuality(q) {
    tier = SHADOW[q] ? q : 'high'; const t = post.setTier(tier); water.setTier(tier); fit(); stat.ceil = 1; post.setScale(1); resize(W, H, dpr); void t;
  }
  /** sun shadow frustum around everything that moves */
  let aim = null; const arrow = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.55, 0, 0.1, 0.55, 0, 0.1, 0.42, 0, 0.72, -0.42, 0, 0.72, -1, 0, 0.7, 1, 0, 0.7, 0, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5]);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 1, depthTest: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); m.renderOrder = 30; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'fx-aim'; scene.add(m); return m; })();
  function fit() { const b = bucket.visible ? pail : null; sky.fitShadow(info.height, info.footprint, SHADOW[tier], b, hood.extent); shadowDirty = true; }
  function resize(w, h, d = window.devicePixelRatio || 1) {
    W = Math.max(1, w); H = Math.max(1, h); dpr = d; const k = Math.min(d, post.TIERS[tier].dpr);
    renderer.setPixelRatio(k); renderer.setSize(W, H, false); U.uViewH.value = H * k; post.resize(Math.round(W * k), Math.round(H * k)); rig.resize(W, H);
  }
  /** keep the frame time: nudge internal resolution, the canvas (and HUD) stay crisp */
  function adapt(dt) {
    if (dt <= 0 || dt > 0.12) return; stat.ema += (dt * 1000 - stat.ema) * 0.06; if (stat.cool > 0) { stat.cool -= dt; return; }
    if (stat.ema > 20.5) { stat.slow += dt; stat.fast = 0; } else if (stat.ema < 17.6) { stat.fast += dt; stat.slow = 0; } else stat.slow = stat.fast = 0;
    const floor = Math.min(1, Math.max(0.55, 0.8 / renderer.getPixelRatio()));   // never softer than 0.8 device px per css px
    if (stat.slow > 0.6 && post.scale > floor + 0.01) { stat.ceil = Math.min(stat.ceil, post.scale * 0.97); post.setScale(Math.max(floor, post.scale * 0.86)); stat.slow = 0; stat.cool = 1.0; }
    else if (stat.fast > 5 && post.scale < stat.ceil - 0.02) { post.setScale(Math.min(stat.ceil, post.scale * 1.08)); stat.fast = 0; stat.cool = 1.5; }
  }
  function setPasses() {
    const x = scanT; const on = x > 0, full = x >= 1;
    chunks.solid.visible = chunks.ghost.visible = on; chunks.mesh.layers.set(full ? 1 : 0);
    U.uScan.value = !on ? -1e3 : full ? 1e3 : -0.5 + (info.height + 6) * x; U.uLoad.value = x * x * (3 - 2 * x);
    props.mesh.visible = props.tris > 0 && !full;
  }
  // panes only fade (they are nearly invisible in x-ray), so they never take part in the scan sweep
  glass.mesh.material.uniforms.uScan = { value: -1e3 };

  const world = {
    three: { scene, camera, renderer }, city: city.group, sun: sky.sun, envTint: new THREE.Color(0.62, 0.74, 0.92), camera: null,
    load(built) {
      info = built.info; const pal = info.palette || {}; const set = (u, h) => { if (h !== undefined) U[u].value.set(h); }; set('uExt', pal.ext); set('uAcc', pal.acc); set('uInt', pal.int);
      U.uFoot.value.set(info.footprint[0] / 2, info.footprint[1] / 2); U.uTopY.value = built.floorsY?.length > 1 ? Math.max(...built.floorsY) : info.height;
      chunks.load(built); steel.load(built, chunks); props.load(built.props || [], chunks.cover); glass.load(built.panes || []); rebar.clear(); balls.clear(); charges.clear(); cuts.clear(); tips.set([]); crane.set(null); weights.clear(); winch.set(null); hood.load(built.hood); world.setWater(null);
      sky.fitShadow(info.height, info.footprint, SHADOW[tier]); shadowDirty = true; setPasses();
      try { chunks.mesh.material = chunks.nearMat; renderer.compile(scene, camera); chunks.mesh.material = chunks.farMat; renderer.compile(scene, camera); } catch { /* compile is only a warm-up */ }
    },
    appendGeo(geo) { chunks.append(geo); shadowDirty = true; },
    setBodies(a, slots) {
      const b = chunks.bodies, n = Math.min(slots * 8, a.length, b.length); let i = 0; while (i < n && b[i] === Math.fround(a[i])) i++;
      if (i === n) return; chunks.setBodies(a, slots); hood.bodies(chunks.bodies); shadowDirty = true;
    },
    setChunks(a) { chunks.setChunks(a); shadowDirty = true; },
    event(ev) {
      switch (ev.e) {
        case 'glass': glass.hide(ev.id); break;
        case 'rebar': rebar.add(ev); break;
        case 'rebarSnap': rebar.snap(ev.id); break;
        case 'ball': (ev.kind === 'weight' ? weights : balls).add(ev); break;
        case 'ballGone': balls.remove(ev.id); weights.remove(ev.id); break;
        case 'propBreak': props.hide(ev.id); shadowDirty = true; break;
        case 'propWreck': props.wreck(ev.id); shadowDirty = true; break;
        case 'c4': charges.add(ev); break;
        case 'c4g': charges.regroup(ev.id, ev.g); break;
        case 'c4ghost': charges.ghost(ev.list || [], ev.g); break;
        case 'boomGroup': charges.arm(ev.g); break;
        case 'c4off': charges.remove(ev.id); break;
        case 'tips': tips.set(ev.list || []); break;
        case 'down': tips.set([]); break;
        case 'hood': case 'thingBreak': hood.event(ev); shadowDirty = true; break;
        case 'steelBend': case 'steelTear': steel.event(ev); shadowDirty = true; break;
        case 'cut': if (ev.pts?.length > 1) cuts.add(ev.pts); break;
      }
    },
    /** game modes: a landing zone on the ground, a frame around one piece */
    setZone(z) { marks.setZone(z); }, pulseZone() { marks.pulse(); }, setMark(b) { marks.setMark(b); },
    setWreck(w) { crane.set(w); shadowDirty = shadowDirty || !!w; },
    setWinch(w) { winch.set(w); },
    /** CONTRACT3: moving particles + flood sheet + bucket, see water.js */
    /** the player is holding the bucket: show it standing there with an arrow on the ground */
    setAim(b) { aim = b; arrow.visible = !!b; if (b) { arrow.position.set(b.p[0] + Math.sin(b.yaw) * b.r, 0.25, b.p[2] + Math.cos(b.yaw) * b.r); arrow.rotation.y = b.yaw; arrow.scale.set(b.r * 0.9, 1, 22); arrow.updateMatrix(); arrow.updateMatrixWorld(true); } },
    setWater(w, t = 1) {
      const b = w?.bucket || aim, had = bucket.visible; if (bucket.set(b)) shadowDirty = true;
      if (bucket.visible !== had || b && pail && Math.abs(pail[0] - b.p[0]) + Math.abs(pail[1] - b.p[2]) > 3) { pail = b && [b.p[0], b.p[2], b.r + b.h * 0.6, b.h * 1.4]; fit(); }
      post.setWet(!!w || !!extra?.active); water.set(w, t);
    },
    /** one full-screen effect after the water: { active: needs scene depth, busy: draw this frame, render(sceneRT, waterRT|null, camera) -> RT } (volumetric smoke) */
    addPass(p) { extra = p; },
    setLoadView(b) { load = !!b; }, get loadView() { return load; },
    setTips(b) { tips.show(!!b); },
    setQuality, resize,
    render(dt = 0.016) { marks.update(dt);
      dt = Math.min(Math.max(dt, 0), 0.1); U.uTime.value = (U.uTime.value + dt) % 3600; frame++; adapt(dt); rig.update(dt); tips.update(dt); cuts.update();
      rebar.update(dt); charges.update(); water.update(dt); if (hood.update(dt)) fit(); const want = load ? 1 : 0; if (scanT !== want) { scanT = load ? Math.min(1, scanT + dt / 0.55) : Math.max(0, scanT - dt / 0.40); setPasses(); }
      // shadows: every frame while things move on high, every other frame below, not at all when nothing moves
      if (shadowDirty && scanT < 1 && (tier === 'high' || (frame & 1) || shadowHold < 1)) { sky.sun.shadow.needsUpdate = true; shadowDirty = false; shadowHold = 20; } else shadowHold--;
      const cl = rig.closeness; chunks.mesh.material = cl > 0.02 ? chunks.nearMat : chunks.farMat;
      if (water.active !== veiled) water.veil(veiled = water.active, scene);
      renderer.info.reset(); post.render(scene, camera, rig.dist, Math.max(26, info.height * 0.75 + 12) * (1 - cl) + 11 * cl, cl, water.active || extra?.busy ? rt => {
        let o = null; if (water.active) { o = water.render(rt, camera, sky.sun, rig.dist); water.front(rt, scene, camera); } return extra?.busy ? extra.render(rt, o, camera) : o || rt; } : null);
      world.stats.water = water.active ? water.stats : null;
      world.stats.calls = renderer.info.render.calls; world.stats.tris = renderer.info.render.triangles; world.stats.scale = post.scale; world.stats.ms = stat.ema;
    },
    stats: { calls: 0, tris: 0, scale: 1, ms: 16, city: city.detail },
    shake(a) { rig.shake(a); }, get shaking() { return rig.trauma; },
    focus(b, instant) { rig.focus(b, instant); },
    orbit: (x, y) => rig.orbit(x, y), pan: (x, y) => rig.pan(x, y), zoom: (f, x, y) => rig.zoom(f, x, y), resetView: () => rig.home(),
    /** close-up view (CONTRACT2 section 5) */
    closeTo: (p, n) => rig.closeTo(p, n), move: (f, r, u) => rig.move(f, r, u), get closeness() { return rig.closeness; },
    setQuake(a) { rig.setQuake(a); },
    getPose: () => rig.getPose(), setPose(p) { rig.setPose(p); },
    ray(x, y) { const o = camera.position, v = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(o).normalize(); return { o: [o.x, o.y, o.z], d: [v.x, v.y, v.z] }; },
    slotPoint(cid, p) { const c = chunks.chunks, i = cid * 8; return slotTransform(chunks.bodies, c[i] | 0, p[0] + c[i + 4], p[1] + c[i + 5], p[2] + c[i + 6], [0, 0, 0]); },
    paneInfo: id => glass.info(id),
    rig, _debug: { chunks, props, glass, rebar, balls, charges, post, U, sky, water, bucket, hood, steel },
  };
  world.camera = { orbit: world.orbit, pan: world.pan, zoom: world.zoom, resetView: world.resetView };
  post.setTier(tier); water.setTier(tier); sky.fitShadow(info.height, info.footprint, SHADOW[tier]);
  return world;
}
