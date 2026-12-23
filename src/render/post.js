// One HDR multisampled scene target, a tiny dual-filter bloom pyramid, optional half-res AO + depth based miniature blur,
// and a single composite: exposure, filmic curve, grade, vignette, grain.
import * as THREE from 'three';
import { U } from './materials/glsl.js';

const TIERS = {
  low: { samples: 2, dpr: 1.35, ao: false, tilt: false, type: THREE.UnsignedInt101111Type },
  med: { samples: 4, dpr: 1.75, ao: false, tilt: false, type: THREE.UnsignedInt101111Type },
  high: { samples: 4, dpr: 2, ao: true, tilt: true, type: THREE.HalfFloatType },
};
const VS = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';

export function createPost(renderer) {
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(tri, null), qs = new THREE.Scene(); quad.frustumCulled = false; qs.add(quad);
  const pass = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false });
  const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });

  const down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tA; uniform vec2 px; uniform float knee;
    void main(){ vec3 c = texture2D(tA,vUv).rgb*4.0; c += texture2D(tA,vUv+px*vec2(-1.,-1.)).rgb+texture2D(tA,vUv+px*vec2(1.,-1.)).rgb+texture2D(tA,vUv+px*vec2(-1.,1.)).rgb+texture2D(tA,vUv+px).rgb; c = min(c*0.125, vec3(12.0));
      if(knee > 0.0){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(knee*0.72, knee*1.9, l); } gl_FragColor = vec4(c,1.0); }`, { tA: T(), px: V2(), knee: { value: 0 } });
  const up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tA, tB; uniform vec2 px;
    void main(){ vec3 c = vec3(0.0); c += texture2D(tA,vUv+px*vec2(-2.,0.)).rgb+texture2D(tA,vUv+px*vec2(2.,0.)).rgb+texture2D(tA,vUv+px*vec2(0.,-2.)).rgb+texture2D(tA,vUv+px*vec2(0.,2.)).rgb; c += 2.0*(texture2D(tA,vUv+px*vec2(-1.,1.)).rgb+texture2D(tA,vUv+px).rgb+texture2D(tA,vUv+px*vec2(1.,-1.)).rgb+texture2D(tA,vUv-px).rgb); gl_FragColor = vec4(c/12.0*0.75+texture2D(tB,vUv).rgb*0.6,1.0); }`, { tA: T(), tB: T(), px: V2() });
  const aoM = pass(/* glsl */`varying vec2 vUv; uniform highp sampler2D tD; uniform vec4 uP; uniform vec2 px; uniform float uR, uK; // uP: near, far, tanX, tanY
    float Z(vec2 u){ float d = texture2D(tD,u).r; return uP.x*uP.y/(uP.y-d*(uP.y-uP.x)); }
    vec3 P(vec2 u){ float z = Z(u); return vec3((u*2.0-1.0)*uP.zw*z, -z); }
    void main(){ vec3 p = P(vUv); if(-p.z > uP.y*0.9){ gl_FragColor = vec4(1.0); return; }
      vec3 a = P(vUv+vec2(px.x,0.)), b = P(vUv-vec2(px.x,0.)), c = P(vUv+vec2(0.,px.y)), d = P(vUv-vec2(0.,px.y)); vec3 dx = abs(a.z-p.z)<abs(b.z-p.z)?a-p:p-b, dy = abs(c.z-p.z)<abs(d.z-p.z)?c-p:p-d; vec3 n = normalize(cross(dx,dy));
      vec2 g = mod(floor(gl_FragCoord.xy),4.0); float phi = fract((g.x*4.0+g.y)*0.4375+g.y*0.0625)*6.2832, rad = clamp(uR/(-p.z*uP.w*2.0), px.y*3.0, 0.12), occ = 0.0;
      for(int i=0;i<10;i++){ float r = sqrt((float(i)+0.5)/10.0), t = float(i)*2.39996+phi; vec2 o = vec2(cos(t)*uP.w/uP.z, sin(t))*r*rad; vec3 v = P(vUv+o)-p; float l2 = dot(v,v); occ += max(dot(v,n)-0.012*-p.z*0.06-0.02,0.0)/(l2+0.10)*smoothstep(uR*uR*2.5, 0.0, l2)*uR; }
      gl_FragColor = vec4(vec3(clamp(1.0-occ*uK,0.0,1.0)),1.0); }`, { tD: T(), uP: { value: new THREE.Vector4() }, px: V2(), uR: { value: 1.6 }, uK: { value: 0.2 } });
  const comp = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tA, tB, tC; uniform highp sampler2D tD; uniform sampler2D tO; uniform vec2 px, aopx; uniform float uTime, uLoad, uExp, uWet; uniform vec4 uP; uniform vec2 uFocus;
    vec3 film(vec3 x){ // filmic with a soft toe and gently desaturating shoulder
      x *= uExp; vec3 a = x*(2.43*x+0.045), b = x*(2.35*x+0.62)+0.155; vec3 c = clamp(a/b,0.0,1.0); return c; }
    void main(){ vec4 c4 = texture2D(tA,vUv); vec3 c = c4.rgb;
      #ifdef AO
        vec2 ouv = floor(vUv/aopx+0.5)*aopx;   // snap to a texel corner so four taps average the 4x4 noise tile exactly
        float o = 0.25*(texture2D(tO,ouv+aopx*vec2(-1.0,-1.0)).r+texture2D(tO,ouv+aopx*vec2(1.0,-1.0)).r+texture2D(tO,ouv+aopx*vec2(1.0,1.0)).r+texture2D(tO,ouv+aopx*vec2(-1.0,1.0)).r);
        float lum = dot(c,vec3(0.3,0.6,0.1)); o = mix(o, 1.0, smoothstep(0.6,2.2,lum)*0.6); o = mix(o, 1.0, clamp(c4.a,0.0,1.0)*uWet); c *= mix(mix(vec3(o), vec3(1.0), 0.0)*mix(vec3(1.0,0.96,0.93),vec3(1.0),o), vec3(1.0), uLoad*0.7);
      #endif
      #ifdef TILT
        float d = texture2D(tD,vUv).r, z = uP.x*uP.y/(uP.y-d*(uP.y-uP.x)); float coc = clamp((abs(z-uFocus.x)-uFocus.y)/(uFocus.y*2.6),0.0,1.0); 
        vec2 q = px*(coc*2.2); if(coc > 0.02){ vec3 s = texture2D(tA,vUv+q*vec2(1.,.4)).rgb+texture2D(tA,vUv+q*vec2(-.4,1.)).rgb+texture2D(tA,vUv+q*vec2(-1.,-.4)).rgb+texture2D(tA,vUv+q*vec2(.4,-1.)).rgb; s = min(s*0.25,vec3(6.0)); vec3 s2 = texture2D(tC,vUv).rgb; c = mix(c, mix(s, s2, coc*0.6), smoothstep(0.02,0.35,coc)); }
      #endif
      c += texture2D(tB,vUv).rgb*mix(0.17, 0.20, uLoad);
      c = film(c);
      // grade: cool lifted shadows, warm highlights, touch of extra chroma in the mids
      float l = dot(c,vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, 1.12); c += (vec3(0.006,0.013,0.030)*(1.0-l)*(1.0-l)); c *= mix(vec3(0.985,1.0,1.02), vec3(1.012,1.0,0.985), smoothstep(0.15,0.85,l));
      vec2 v = vUv-0.5; c *= 1.0-dot(v,v)*0.40;
      c = clamp(c,0.0,1.0); c = mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c));
      float n = fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.7,vec2(12.9898,78.233)))*43758.5453); c += (n-0.5)*0.012; gl_FragColor = vec4(c,1.0); }`,
    { tA: T(), tB: T(), tC: T(), tD: T(), tO: T(), px: V2(), aopx: V2(), uTime: U.uTime, uLoad: U.uLoad, uWet: { value: 0 }, uExp: { value: 0.80 }, uP: aoM.uniforms.uP, uFocus: { value: new THREE.Vector2(150, 40) } });

  let q = TIERS.high, rt = null, pyr = [], aoRT = null, W = 0, H = 0, scale = 1, wet = false;
  const small = (w, h, type = THREE.UnsignedInt101111Type) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { depthBuffer: false, type, format: type === THREE.UnsignedInt101111Type ? THREE.RGBFormat : THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  function build() {
    if (!W) return; rt?.depthTexture?.dispose(); rt?.dispose(); pyr.forEach(p => p.dispose()); aoRT?.dispose();
    const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale)), needD = q.ao || q.tilt || wet;
    rt = new THREE.WebGLRenderTarget(w, h, { samples: q.samples, type: q.type, format: q.type === THREE.UnsignedInt101111Type ? THREE.RGBFormat : THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, resolveDepthBuffer: needD });
    if (needD) { rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
    pyr = [4, 8, 16, 32, 8, 4].map((k, i) => small(Math.round(w / k), Math.round(h / k))); pyr.splice(4, 0, small(Math.round(w / 16), Math.round(h / 16)));   // d4 d8 d16 d32 u16 u8 u4
    aoRT = q.ao ? small(Math.round(w / 2), Math.round(h / 2), THREE.UnsignedByteType) : null;
    comp.defines = { ...(q.ao ? { AO: 1 } : {}), ...(q.tilt ? { TILT: 1 } : {}) }; comp.needsUpdate = true;
  }
  const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, cam); };
  return {
    TIERS, comp, get target() { return rt; }, get size() { return [rt.width, rt.height]; },
    setTier(name) { q = TIERS[name] || TIERS.high; build(); return q; },
    resize(w, h) { if (w === W && h === H) return; W = w; H = h; build(); },
    /** water needs the resolved scene depth; tiers without AO only pay for it while there is water */
    setWet(on) { if (on === wet) return; const had = q.ao || q.tilt || wet; wet = on; if ((q.ao || q.tilt || wet) !== had) build(); },
    get scale() { return scale; }, setScale(s) { if (Math.abs(s - scale) < 0.01) return; scale = s; build(); },
    render(scene, camera, focusDist, focusRange, close = 0, water = null) {
      aoM.uniforms.uR.value = 1.6 - 1.15 * close; aoM.uniforms.uK.value = 0.20 - 0.05 * close;
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      const u = down.uniforms, v = up.uniforms, src = (t, s) => { u.tA.value = t.texture; u.px.value.set(s / t.width, s / t.height); };
      const S = water ? water(rt) : rt; comp.uniforms.uWet.value = water ? 1 : 0;      // everything after this point sees the scene with its water
      src(S, 1.3); u.knee.value = 0; run(down, pyr[0]); src(pyr[0], 1); u.knee.value = 1.25; run(down, pyr[1]); u.knee.value = 0; src(pyr[1], 1); run(down, pyr[2]); src(pyr[2], 1); run(down, pyr[3]);
      const mix = (a, b, d) => { v.tA.value = a.texture; v.tB.value = b.texture; v.px.value.set(0.75 / a.width, 0.75 / a.height); run(up, d); };
      mix(pyr[3], pyr[2], pyr[4]); mix(pyr[4], pyr[1], pyr[5]);
      const P = aoM.uniforms.uP.value, ty = Math.tan(camera.fov * Math.PI / 360); P.set(camera.near, camera.far, ty * camera.aspect, ty);
      if (aoRT) { aoM.uniforms.tD.value = rt.depthTexture; aoM.uniforms.px.value.set(1 / aoRT.width, 1 / aoRT.height); run(aoM, aoRT); comp.uniforms.tO.value = aoRT.texture; comp.uniforms.aopx.value.set(1 / aoRT.width, 1 / aoRT.height); }
      const c = comp.uniforms; c.tA.value = S.texture; c.tB.value = pyr[5].texture; c.tC.value = pyr[0].texture; c.tD.value = rt.depthTexture; c.px.value.set(1 / rt.width, 1 / rt.height); c.uFocus.value.set(focusDist, focusRange);
      run(comp, null); renderer.shadowMap.autoUpdate = sh;
    },
  };
}
