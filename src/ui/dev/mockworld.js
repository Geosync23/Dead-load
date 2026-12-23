// Stand-in for src/render/world.js: a plain slab-and-column building, enough to exercise UI, FX and audio.
import * as THREE from 'three';
export function createMockWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe8cfac); const camera = new THREE.PerspectiveCamera(22, 1, 1, 600);
  const sun = new THREE.DirectionalLight(0xffd9a8, 3.2); sun.position.set(-40, 38, 30); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 160 }); sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun, new THREE.HemisphereLight(0xbcd3e6, 0x9a8a78, 1.5));
  const M = c => new THREE.MeshLambertMaterial({ color: c }), add = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), M(0xb9ab98)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const solids = [], panes = [], cols = []; const F = 6, H = 3.3;
  for (let f = 0; f < F; f++) { solids.push(add(16, .3, 11, 0, f * H + H, 0, 0xcfc6b6)); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const m = add(.5, H - .3, .5, -7.5 + i * 5, f * H + H / 2 - .15, -5 + j * 5, 0xb4aca0); solids.push(m); if (!f) cols.push({ id: i * 3 + j, p: [m.position.x, 0, m.position.z], h: H, why: ['Corner column. It holds two edges, so the slab folds outward.', 'Carries 214 t, more than any other column here.', 'With its neighbour gone this one takes both loads.'][(i + j) % 3], score: 1 - i * .1 - j * .05 }); }
    for (let i = 0; i < 6; i++) { const x = -7.5 + i * 2.5, y = f * H + .15; panes.push({ c: [x, y, 5.4, x + 2.4, y, 5.4, x + 2.4, y + 2.8, 5.4, x, y + 2.8, 5.4], n: [0, 0, 1] }); } }
  const glass = panes.map(p => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), new THREE.MeshStandardMaterial({ color: 0x6fa5a5, transparent: true, opacity: .55, roughness: .1 })); m.position.set(p.c[0] + 1.2, p.c[1] + 1.4, 5.4); scene.add(m); return m; });
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, h = 8 + (i * 7 % 11); add(12, h, 12, Math.cos(a) * 46, h / 2, Math.sin(a) * 46, [0xc98f6b, 0xd8c3a3, 0xb7836a][i % 3]); }
  const bm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M(0x2b2b2b)); bm.visible = false; scene.add(bm); const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x222222 })); line.visible = false; scene.add(line);
  let th = .75, ph = .5, R = 95, tgt = new THREE.Vector3(0, 9, 0), sh = 0; const rc = new THREE.Raycaster();
  const place = () => { camera.position.set(tgt.x + R * Math.cos(ph) * Math.sin(th), tgt.y + R * Math.sin(ph), tgt.z + R * Math.cos(ph) * Math.cos(th)); camera.lookAt(tgt); camera.updateMatrixWorld(); };
  const w = {
    calls: [], three: { scene, camera, renderer }, sun, envTint: new THREE.Color(.7, .82, 1), cols, panes, solids, glass,
    setLoadView(b) { w.lv = b; }, setTips() {}, setQuality() {}, load() {}, event() {},
    resize(W, Hh, d) { renderer.setPixelRatio(d); renderer.setSize(W, Hh, false); camera.aspect = W / Hh; R = W < Hh ? 125 : 95; camera.updateProjectionMatrix(); place(); },
    render() { sh *= .85; camera.position.x += (Math.random() - .5) * sh; camera.position.y += (Math.random() - .5) * sh; renderer.render(scene, camera); place(); },
    shake(a) { sh = Math.max(sh, a); }, orbit(x, y) { w.calls.push(['orbit', x, y]); th -= x * .006; ph = Math.max(.05, Math.min(1.45, ph + y * .005)); place(); }, pan(x, y) { w.calls.push(['pan', x, y]); tgt.y += y * .05; place(); }, zoom(f) { w.calls.push(['zoom', f]); R = Math.max(20, Math.min(260, R / f)); place(); }, resetView() { w.calls.push(['reset']); th = .75; ph = .5; tgt.set(0, 9, 0); place(); },
    ray(x, y) { rc.setFromCamera(new THREE.Vector2(x, y), camera); return { o: rc.ray.origin.toArray(), d: rc.ray.direction.toArray() }; }, paneInfo: id => panes[id],
    hit(o, d) { rc.set(new THREE.Vector3(...o), new THREE.Vector3(...d)); return rc.intersectObjects([...solids, ...glass, ground].filter(m => m.visible))[0]; },
    setWreck(k) { bm.visible = line.visible = !!k; if (k) { bm.position.set(...k.ball); bm.scale.setScalar(k.r); line.geometry.setFromPoints([new THREE.Vector3(...k.hook), new THREE.Vector3(...k.ball)]); } },
  };
  place(); return w;
}
