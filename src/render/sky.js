// Sky dome, sun light with one fitted shadow map, PMREM environment and the once-only static city shadow map.
import * as THREE from 'three';
import { U, SUN_DIR, SKY, pick } from './materials/glsl.js';

export function createSky(renderer, scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({
    uniforms: pick('uSunDir', 'uNoise', 'uFogCol', 'uFogSun', 'uLoad'), side: THREE.BackSide, depthWrite: false, depthTest: true,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `${SKY} varying vec3 vD; uniform vec3 uFogCol, uFogSun; uniform float uLoad;
      void main(){ vec3 d = normalize(vD); vec3 c = dlSky(d, 1.0); float s = max(dot(normalize(d.xz+1e-5), normalize(uSunDir.xz)),0.0);
        c = mix(mix(uFogCol,uFogSun,s*s), c, smoothstep(-0.005,0.055,d.y)); c += vec3(6.0,4.2,2.4)*smoothstep(0.9993,0.9997,dot(d,uSunDir));
        c = mix(c, mix(vec3(0.030,0.052,0.080), vec3(0.008,0.016,0.030), smoothstep(0.0,0.5,d.y)), uLoad*0.97); gl_FragColor = vec4(c,1.0); }` }));
  dome.frustumCulled = false; dome.renderOrder = 4; dome.matrixAutoUpdate = false; scene.add(dome);

  // environment for ambient + rough reflections: sky above, sun-warmed streets below
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 40, 24), new THREE.ShaderMaterial({
    uniforms: pick('uSunDir', 'uNoise'), side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `${SKY} varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = dlSky(d, 0.8);
      vec3 g = mix(vec3(0.30,0.235,0.175), vec3(0.42,0.32,0.23), max(dot(normalize(d.xz+1e-4), -normalize(uSunDir.xz)),0.0)); gl_FragColor = vec4(mix(g, c, smoothstep(-0.10,0.05,d.y)),1.0); }` })));
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(envScene, 0.02, 0.1, 200);
  scene.environment = rt.texture; scene.environmentIntensity = 0.70; pm.dispose();

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.color.copy(U.uSunCol.value); sun.position.copy(SUN_DIR).multiplyScalar(150); sun.castShadow = true;
  sun.shadow.autoUpdate = false; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.085; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const bounce = new THREE.HemisphereLight(0x8fb6f5, 0xb8917a, 0.42); scene.add(bounce);

  /** fit the ortho shadow frustum to the standing building and its immediate rubble field */
  function fitShadow(height, foot, size, extra = null, boxes = []) {   // extra: [x, z, radius, height] of something large outside the plot (the bucket); boxes: [x0, z0, x1, z1, height] of awake neighbours
    const cam = sun.shadow.camera, H = height + 4, R = Math.max(foot[0], foot[1]) / 2 + 9;
    sun.target.position.set(0, H * 0.46, 0); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 150);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const m = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up).setPosition(sun.position).invert(), v = new THREE.Vector3();
    let x = 0, y0 = 1e9, y1 = -1e9;
    for (const a of [-R, R]) for (const b of [-R, R]) for (const h of [0, H]) { const q = h ? 0.72 : 1; v.set(a * q, h, b * q).applyMatrix4(m); x = Math.max(x, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    if (extra) for (const a of [-1, 1]) for (const b of [-1, 1]) for (const h of [0, extra[3]]) { v.set(extra[0] + a * extra[2] * 1.3, h, extra[1] + b * extra[2] * 1.3).applyMatrix4(m); x = Math.max(x, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    for (const q of boxes) for (const a of [q[0], q[2]]) for (const b of [q[1], q[3]]) for (const h of [0, q[4]]) { v.set(a, h, b).applyMatrix4(m); x = Math.max(x, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    cam.left = -x; cam.right = x; cam.bottom = y0; cam.top = y1; cam.near = 20; cam.far = 420; cam.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.depthTexture?.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    sun.shadow.needsUpdate = true;
  }

  /** render the scenery into its own depth map: once at start, and again when part of the neighbourhood wakes up. Returns the function that repeats it */
  function bakeCityShadow(meshes, size = 2048) {
    const cam = new THREE.OrthographicCamera(-125, 125, 95, -95, 10, 700); cam.position.copy(SUN_DIR).multiplyScalar(320); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const rtS = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: false }); const dt = rtS.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    const s = new THREE.Scene(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    for (const m of meshes) { const c = new THREE.Mesh(m.geometry, mat); c.frustumCulled = false; s.add(c); }
    const bake = () => { const au = renderer.shadowMap.autoUpdate, ac = renderer.autoClear; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setRenderTarget(rtS); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = au; renderer.autoClear = ac; }; bake();
    U.uCityShadow.value = dt;
    U.uCityShadowM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    return bake;
  }
  return { dome, sun, bounce, fitShadow, bakeCityShadow };
}
