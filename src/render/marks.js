// Marks the game modes draw into the world: a landing zone painted on the ground, and a frame around the piece under discussion.
import * as THREE from 'three';

export function createMarks(scene) {
  const time = { value: 0 }, size = { value: new THREE.Vector2(10, 10) }, glow = { value: 0 };
  const paint = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide, uniforms: { time, size, glow },
    vertexShader: 'varying vec2 p; uniform vec2 size; void main(){ p = position.xz * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform vec2 size; uniform float time, glow; float h(vec2 q){ return fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 43758.5); }
      void main(){ vec2 e = size * .5 - abs(p); float d = min(e.x, e.y), wear = .82 + .18 * h(p * 2.2), a; vec3 c;
        if (d < 1.1) { float s = step(.5, fract((p.x + p.y) * .32 - time * .12)); c = mix(vec3(.93, .9, .84), vec3(1.15, .19, .05), s); a = .95 * wear; }       // hazard tape
        else if (d < 1.35) { c = vec3(.03); a = .5; }
        else { float g = step(.93, fract((p.x - p.y) * .16)); c = vec3(1.1, .3, .1); a = (.1 + .2 * g + glow * .25) * wear; }
        gl_FragColor = vec4(c, a); }` });
  const wall = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { time, glow },
    vertexShader: 'varying float y; void main(){ y = position.y + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float y; uniform float time, glow; void main(){ float a = pow(1. - y, 2.) * (.34 + .08 * sin(time * 2.4) + glow * .5); gl_FragColor = vec4(vec3(1.3, .34, .1) * a, a); }' });
  const zone = new THREE.Group(), plane = new THREE.Mesh(new THREE.BoxGeometry(1, 0.001, 1), paint), curtain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wall); zone.name = 'fx-zone'; zone.visible = false; plane.renderOrder = 2; curtain.renderOrder = 19;
  curtain.geometry.setIndex([...curtain.geometry.index.array].filter((_, i) => Math.floor(i / 6) !== 2 && Math.floor(i / 6) !== 3)); zone.add(plane, curtain); scene.add(zone);

  const fill = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false, fog: false }), line = new THREE.MeshBasicMaterial({ color: 0xfff3e0, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, fog: false });
  const mark = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), fill), edges = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), line, 12); mark.name = 'fx-mark'; mark.visible = false; body.renderOrder = 28; edges.renderOrder = 29; edges.frustumCulled = false; mark.add(body, edges); scene.add(mark);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(); let flash = 0, pop = 0, box = null;
  function frame(k) { // twelve bars with real thickness, so the frame reads from any distance
    const { lo, hi } = box, pad = 0.09 + k * 0.5, a = lo.map(v => v - pad), b = hi.map(v => v + pad), t = Math.max(0.045, Math.min(0.13, (hi[1] - lo[1]) * 0.03)); let i = 0;
    for (let ax = 0; ax < 3; ax++) for (const u of [0, 1]) for (const v of [0, 1]) { const c = [0, 0, 0], s = [t, t, t], q = (ax + 1) % 3, w = (ax + 2) % 3; c[ax] = (a[ax] + b[ax]) / 2; s[ax] = b[ax] - a[ax] + t; c[q] = u ? b[q] : a[q]; c[w] = v ? b[w] : a[w]; edges.setMatrixAt(i++, M.compose(P.set(...c), Q, S.set(...s))); }
    edges.instanceMatrix.needsUpdate = true; body.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); body.scale.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return {
    /** {x, z, w, d, yaw} in metres and radians, or null */
    setZone(z) { zone.visible = !!z; if (!z) return; size.value.set(z.w, z.d); zone.position.set(z.x, 0.21, z.z); zone.rotation.y = z.yaw || 0; plane.scale.set(z.w, 1, z.d); curtain.scale.set(z.w, 3.2, z.d); curtain.position.y = 1.6; },
    pulse() { flash = 1; },
    /** {lo, hi, tone: 'safe' | 'risky' | 'mad'} or null */
    setMark(b) { mark.visible = !!b; box = b; if (b) { pop = 1; fill.color.set(b.tone === 'mad' ? 0xff2a0a : b.tone === 'risky' ? 0xffa51f : 0x2aa7a0); frame(1); } },
    update(dt) { if (zone.visible) { time.value += dt; flash = Math.max(0, flash - dt * 0.7); glow.value = flash; } if (mark.visible) { time.value += dt; if (pop > 0) { pop = Math.max(0, pop - dt * 5); frame(pop * pop); } fill.opacity = 0.2 + 0.1 * Math.sin(time.value * 5); } },
  };
}
