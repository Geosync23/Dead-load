// One liquid out of two sources: moving particles and the calm flood sheet. Screen-space fluid:
//   1 splat   particles (stretched sphere impostors) + sheet grid + bucket surface into one RGBA16F buffer at 1/2 or 1/3 resolution.
//             RGB blends with MAX: nearness, foam, turbulence. A blends additively: optical thickness. No depth buffer, scene depth is sampled.
//   2 smooth  separable narrow-range blur, radius tied to the particle size on screen: this is what turns balls into a surface (1 or 2 rounds)
//   3 shade   full resolution: refraction of the scene, absorption along the true path to whatever is behind, sky + screen-space reflections, foam
// Nothing here runs, and no target exists, while there is no water.
import * as THREE from 'three';
import { U, pick, SKY, CITY_SHADOW } from './materials/glsl.js';

const N = 128, MAXP = 8192;
export const WATER_TIERS = { low: { div: 3, rounds: 1, ssr: 0 }, med: { div: 2, rounds: 2, ssr: 0 }, high: { div: 2, rounds: 2, ssr: 14 } };
const FS = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';
const LINZ = 'float linZ(float d){ return uP.x*uP.y/(uP.y-d*(uP.y-uP.x)); }';

export function createWater(renderer, bucketState) {
  const gl = renderer.getContext(), scene = new THREE.Scene(); scene.matrixAutoUpdate = scene.matrixWorldAutoUpdate = false;
  const shared = { tD: { value: null }, uP: { value: new THREE.Vector4() }, uRef: { value: 0 }, uRes: { value: new THREE.Vector2() } };
  const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide };
  const PARS = /* glsl */`uniform highp sampler2D tD; uniform vec4 uP; uniform float uRef; uniform vec2 uRes; ${LINZ} float sceneZ(){ return linZ(texture2D(tD, gl_FragCoord.xy/uRes).r); }`;

  // ---- particles ------------------------------------------------------------
  const pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); pg.instanceCount = 0;
  const at = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); pg.setAttribute(k, a); return a; }, A = at('iA'), B = at('iB');
  const pm = new THREE.ShaderMaterial({ ...blend, uniforms: { ...shared, uT: { value: 0 }, uR: { value: 0.4 }, uPxScale: U.uPxScale },
    vertexShader: /* glsl */`attribute vec4 iA, iB; uniform float uT, uR, uPxScale; varying vec2 vQ; flat varying vec4 vC; flat varying float vTh;
      void main(){ vec4 w = mix(iA,iB,uT); vec3 dv = iB.xyz-iA.xyz; if(dot(dv,dv) > 36.0){ w = iB; dv = vec3(0.0); }
        vec4 c = viewMatrix*vec4(w.xyz,1.0); vec2 v = (viewMatrix*vec4(dv,0.0)).xy; float l = length(v), st = min(l*1.1, 1.1); vec2 d = l > 1e-4 ? v/l : vec2(1.0,0.0);
        float z = -c.z, R = uR*mix(1.75,1.45,w.w); R = max(R, 1.6*uPxScale*z); vQ = position.xy; vec2 q = position.xy*vec2(1.0+st, 1.0-0.22*st)*R; c.xy += d*q.x+vec2(-d.y,d.x)*q.y;
        vC = vec4(z, R, w.w, 0.0); vTh = uR*uR*uR*4.2/(R*R*(1.0+st)*(1.0-0.22*st)); gl_Position = z < 0.7+R*0.5 || w.y < -5.0 ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*c; }`,
    fragmentShader: /* glsl */`${PARS} varying vec2 vQ; flat varying vec4 vC; flat varying float vTh;
      void main(){ float r2 = dot(vQ,vQ); if(r2 > 1.0) discard; float h = sqrt(1.0-r2), z = vC.x-h*vC.y*0.62, s = sceneZ(); if(vC.x-h*vC.y*0.10 > s) discard;   // its centre must be in front, or water would leak through thin walls
        float k = (1.0-r2); gl_FragColor = vec4(uRef-min(z,s-0.01), vC.z*(0.75+0.25*k), smoothstep(0.0,0.5,k), vTh*k*2.0); }` });
  const particles = new THREE.Mesh(pg, pm);

  // ---- flood sheet ----------------------------------------------------------
  const cur = new Float32Array(N * N * 4), goal = new Float32Array(N * N * 4);          // y, coverage 0..1, foam, speed
  const st = new THREE.DataTexture(cur, N, N, THREE.RGBAFormat, THREE.FloatType); st.minFilter = st.magFilter = THREE.NearestFilter;
  const sg = new THREE.BufferGeometry(); { const p = new Float32Array(N * N * 3), ix = new Uint32Array((N - 1) * (N - 1) * 6); let k = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) p.set([i, j, 0], (j * N + i) * 3); for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; ix.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], k); k += 6; } sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setIndex(new THREE.BufferAttribute(ix, 1)); }
  const sm = new THREE.ShaderMaterial({ ...blend, uniforms: { ...shared, tS: { value: st }, uTime: U.uTime, uNoise: U.uNoise },
    vertexShader: /* glsl */`uniform highp sampler2D tS; uniform float uTime; varying vec4 vS; varying vec3 vW; varying float vZ;
      void main(){ ivec2 c = ivec2(position.xy); vS = texelFetch(tS, c, 0); vW = vec3(position.x-63.5, vS.x, position.y-63.5); vec2 q = vW.xz; float a = (0.02+0.09*min(vS.w*0.4,1.0))*vS.y;
        vW.y += a*(sin(q.x*0.9+uTime*1.7)*0.5+sin(q.y*1.3-uTime*2.1+q.x*0.4)*0.35+sin((q.x-q.y)*2.1+uTime*3.1)*0.15);
        vec4 p = viewMatrix*vec4(vW,1.0); vZ = -p.z; gl_Position = projectionMatrix*p; }`,
    fragmentShader: /* glsl */`${PARS} uniform sampler2D uNoise; uniform float uTime; varying vec4 vS; varying vec3 vW; varying float vZ;
      void main(){ if(vS.y < 0.004) discard; float n = texture2D(uNoise, vW.xz*0.11).r*0.6+texture2D(uNoise, vW.xz*0.37).g*0.4, cv = smoothstep(0.0,0.16, vS.y-0.52+(n-0.5)*0.75); if(cv < 0.02) discard;
        float s = sceneZ(); if(vZ > s+0.5+0.03*vZ) discard;   // overrun walls a little: the exact shoreline is cut at full resolution
        gl_FragColor = vec4(uRef-vZ, vS.z*cv, 0.02+min(vS.w*0.05,0.30), cv*8.0); }` });
  const sheet = new THREE.Mesh(sg, sm);

  // ---- water standing in the bucket: a horizontal disc clipped by the bucket's inside --------------------------------
  const bm = new THREE.ShaderMaterial({ ...blend, uniforms: { ...shared, uB: { value: new THREE.Matrix4() }, uC: { value: new THREE.Vector4() }, uD: { value: new THREE.Vector3() }, uTime: U.uTime },
    vertexShader: 'uniform vec4 uC; varying vec3 vW; varying float vZ; void main(){ vW = uC.xyz+vec3(position.x,0.0,position.y)*uC.w; vec4 p = viewMatrix*vec4(vW,1.0); vZ = -p.z; gl_Position = projectionMatrix*p; }',
    fragmentShader: /* glsl */`${PARS} uniform mat4 uB; uniform vec3 uD; varying vec3 vW; varying float vZ; void main(){ vec3 q = (uB*vec4(vW,1.0)).xyz; float R = mix(uD.x,uD.y,clamp(q.y/uD.z,0.0,1.0)); if(q.y < 0.0 || q.y > uD.z*1.01 || length(q.xz) > R || vZ > sceneZ()+0.05) discard; gl_FragColor = vec4(uRef-vZ, 0.10, 0.06, 8.0); }` });
  const disc = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', pg.attributes.position).setIndex([0, 1, 2, 0, 2, 3]), bm);
  for (const m of [particles, sheet, disc]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); }

  // ---- full screen passes ---------------------------------------------------
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), null), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: FS, uniforms: { tA: { value: null }, uDir: { value: new THREE.Vector2() }, uRef: shared.uRef, uSize: { value: 1 }, uRange: { value: 1 }, uMaxR: { value: 14 }, uSz: { value: new THREE.Vector2() } },
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uDir, uSz; uniform float uRef, uSize, uRange, uMaxR;
      void main(){ vec4 c = texture2D(tA,vUv); bool ok = c.r > -900.0; float z = ok ? uRef-c.r : uRef, rad = clamp(uSize/max(z,0.5), 1.2, uMaxR), step_ = rad/5.0;
        float sn = 0.0, wn = 0.0; vec3 s = vec3(0.0); float w0 = 0.0;
        for(int i=-5;i<=5;i++){ float f = float(i)/5.0, g = exp(-f*f*2.2); vec4 t = texture2D(tA, (floor((vUv+uDir*float(i)*step_)*uSz)+0.5)/uSz); s += t.gba*g; w0 += g; if(t.r > -900.0){ float d = ok ? (t.r-c.r)/uRange : 0.0, w = g*exp(-d*d); sn += t.r*w; wn += w; } }
        gl_FragColor = vec4(wn > (ok ? 0.0 : w0*0.35) ? sn/wn : -1000.0, s/w0); }` });

  const comp = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: FS, defines: { SSR: 0 }, uniforms: { ...pick('uSunDir', 'uNoise', 'uTime', 'uLoad', 'uCityShadow', 'uCityShadowM', 'uSunCol', 'uCrack', 'uFogCol'), tA: { value: null }, tW: { value: null }, tSh: { value: null }, uShM: { value: new THREE.Matrix4() }, uHasSh: { value: 0 }, uCW: { value: new THREE.Matrix4() }, uWpx: { value: new THREE.Vector2() }, uFlow: { value: new THREE.Vector2() }, uUnder: { value: 0 }, ...shared },
    fragmentShader: /* glsl */`varying vec2 vUv; ${SKY} ${CITY_SHADOW} uniform highp sampler2D tD; uniform sampler2D tA, tW, uCrack; uniform highp sampler2DShadow tSh; uniform mat4 uShM, uCW; uniform float uHasSh, uRef, uTime, uLoad, uUnder; uniform vec4 uP; uniform vec2 uWpx, uFlow; uniform vec3 uSunCol, uFogCol; ${LINZ}
      float Z(vec2 u){ return linZ(texture2D(tD,u).r); }
      vec3 V(vec2 u, float z){ return vec3((u*2.0-1.0)*uP.zw*z, -z); }
      const vec3 ABS = vec3(0.60,0.17,0.155);
      void main(){
        vec3 base = texture2D(tA,vUv).rgb; float sz = Z(vUv);
        // silhouette pixels were anti-aliased against the dry ground but carry the depth of the near object: count them as half covered by water
        vec2 px = 1.0/vec2(textureSize(tA,0)); float zf = max(max(Z(vUv+vec2(px.x,0.0)),Z(vUv-vec2(px.x,0.0))),max(Z(vUv+vec2(0.0,px.y)),Z(vUv-vec2(0.0,px.y)))), cover = 1.0; if(zf > sz*1.012+0.25){ sz = zf; cover = 0.5; }
        // upsampling: near the silhouette of something solid the coarse texel may be empty or belong to another surface; take the nearest valid one
        vec2 g = vUv/uWpx-0.5, f = fract(g), b0 = (floor(g)+0.5)*uWpx; float wn = 0.0, sn = 0.0; vec3 s3 = vec3(0.0); float sw = 0.0;
        for(int i=0;i<4;i++){ vec2 o = vec2(float(i&1),float(i>>1)); vec4 t = texture2D(tW,b0+o*uWpx); float k = mix(1.0-f.x,f.x,o.x)*mix(1.0-f.y,f.y,o.y)+0.002; if(t.r > -900.0 && uRef-t.r < sz+0.5+0.03*sz){ sn += t.r*k; s3 += t.gba*k; wn += k; } sw += k; }
        float water = 0.0; vec3 col = base; 
        if(wn > 0.02){
          float z = uRef-sn/wn; s3 /= sw; float foam = s3.x, turb = s3.y, th = s3.z;
          float path = clamp(sz-z, 0.0, 60.0); bool calm = th > 3.0; float opt = min(path, th*1.35); water = smoothstep(0.0,0.03,path)*smoothstep(0.05,0.42,th);
          if(water > 0.003){
            vec3 P = V(vUv,z), wp = (uCW*vec4(P,1.0)).xyz, I = normalize((uCW*vec4(P,0.0)).xyz);
            // normal from the smoothed depth for moving water, flat plus ripples for standing water
            vec2 e = uWpx*1.5; float a = texture2D(tW,vUv+vec2(e.x,0.)).r, b = texture2D(tW,vUv-vec2(e.x,0.)).r, c = texture2D(tW,vUv+vec2(0.,e.y)).r, d = texture2D(tW,vUv-vec2(0.,e.y)).r, m = sn/wn;
            // slope limit: an edge or a jump between two layers of spray must not turn into a mirror-bright rim
            float lx = 4.5*z*uP.z*e.x, ly = 4.5*z*uP.w*e.y; a = a < -900.0 ? m : m+clamp(a-m,-lx,lx); b = b < -900.0 ? m : m+clamp(b-m,-lx,lx); c = c < -900.0 ? m : m+clamp(c-m,-ly,ly); d = d < -900.0 ? m : m+clamp(d-m,-ly,ly);
            vec3 dx = V(vUv+vec2(e.x,0.),uRef-a)-V(vUv-vec2(e.x,0.),uRef-b), dy = V(vUv+vec2(0.,e.y),uRef-c)-V(vUv-vec2(0.,e.y),uRef-d); vec3 nD = normalize((uCW*vec4(normalize(cross(dx,dy)),0.0)).xyz);
            float k = smoothstep(0.10,0.55,turb); vec2 q = wp.xz-uFlow*0.35;
            vec2 rp = (texture2D(uNoise,q*0.050+vec2(uTime*0.012,uTime*0.007)).gb-0.5)*0.9+(texture2D(uNoise,q.yx*0.17-vec2(uTime*0.03,-uTime*0.021)).gb-0.5)*0.75+(texture2D(uNoise,q*0.61+vec2(-uTime*0.06,uTime*0.05)).gb-0.5)*0.45*smoothstep(130.0,20.0,z);
            vec3 nS = normalize(vec3(rp.x*(0.13+turb*0.7),1.0,rp.y*(0.13+turb*0.7))); vec3 n = normalize(mix(nS, nD+vec3(rp.x,0.0,rp.y)*0.40, k)); float nv = clamp(dot(n,-I),0.0,1.0);
            // refraction: bend with the normal, never pick up things in front of the water
            vec3 vn = (vec4(n,0.0)*uCW).xyz, vf = (vec4(0.0,1.0,0.0,0.0)*uCW).xyz; vec2 off = (k > 0.5 ? vn.xy : (vn-vf).xy)*min(opt,1.6)*0.16/(max(z,1.5)*uP.zw); off = clamp(off, -0.05, 0.05); vec2 ru = clamp(vUv+off,0.002,0.998);
            float rz = Z(ru); if(rz < z){ ru = vUv; rz = sz; } vec3 bg = texture2D(tA,ru).rgb*mix(1.0,0.70,smoothstep(0.0,0.05,path));   // wet ground is darker path = calm ? clamp(rz-z,0.0,60.0) : min(clamp(rz-z,0.0,60.0), th*1.35); opt = path;
            vec4 sc = uShM*vec4(wp+n*0.15,1.0); float sun = uHasSh > 0.5 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0 ? texture(tSh, vec3(sc.xy, sc.z-0.002)) : 1.0; sun *= dlCityShadow(wp, vec3(0.0,1.0,0.0));
            // caustics dance on what lies in shallow water
            vec3 fp = (uCW*vec4(V(ru,rz),1.0)).xyz; float ca = 1.0-abs(texture2D(uNoise,fp.xz*0.23+uTime*0.045).g-texture2D(uNoise,fp.zx*0.21-uTime*0.038).b)*3.2; bg *= 1.0+max(ca,0.0)*max(ca,0.0)*0.40*sun*smoothstep(0.03,0.4,opt)*exp(-opt*0.5)*(1.0-k);
            vec3 T = exp(-ABS*opt), amb = vec3(0.50,0.62,0.74); float wrap = 0.45+0.55*max(dot(n,uSunDir),0.0), fwd = pow(max(dot(I,uSunDir),0.0),4.0);
            vec3 scat = vec3(0.020,0.074,0.080)*(amb*1.25+uSunCol*sun*(0.24*wrap+0.35*fwd))+vec3(0.10,0.30,0.22)*uSunCol*sun*0.10*k*exp(-th*1.1);   // thin crests glow green
            vec3 body = bg*T+scat*(1.0-exp(-opt*1.15));
            // reflection
            vec3 R = reflect(I,n); R.y = abs(R.y)+0.01; R = normalize(R); vec3 rf = dlSky(R, 1.0); float hz = smoothstep(0.02,0.26, R.y+(texture2D(uNoise,vec2(atan(R.x,R.z)*0.8,0.31)).g-0.5)*0.26); rf = min(mix(vec3(0.21,0.17,0.145), rf, hz), vec3(0.95));
            #if SSR > 0
            if(k < 0.6){ vec3 rv = (vec4(R,0.0)*uCW).xyz, p = P; float stp = 0.35+z*0.004, hit = 0.0; vec2 hu = vUv; p += rv*stp*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
              for(int i=0;i<SSR;i++){ p += rv*stp; stp *= 1.32; if(p.z > -0.2) break; vec2 u = p.xy/(-p.z*uP.zw)*0.5+0.5; if(u.x<0.0||u.x>1.0||u.y<0.0||u.y>1.0) break; float dz = -p.z-Z(u); if(dz > 0.0 && dz < stp*1.6+0.3){ hit = 1.0; hu = u; break; } }
              if(hit > 0.5){ vec2 eg = smoothstep(vec2(0.0),vec2(0.08),hu)*smoothstep(vec2(0.0),vec2(0.08),1.0-hu); rf = mix(rf, min(texture2D(tA,hu).rgb,vec3(4.0)), eg.x*eg.y*(1.0-k)); } }
            #endif
            float F = 0.035+0.965*pow(1.0-nv,3.4);   // glossier than physics, reads better from above F = min(F, mix(0.70,0.45,k))*mix(1.0,smoothstep(0.08,0.7,th),k);
            vec3 H = normalize(uSunDir-I); float nh = max(dot(n,H),0.0), spec = (min(pow(nh,mix(1400.0,500.0,k))*9.0,4.0)*mix(1.0,0.45,k)+pow(nh,90.0)*mix(0.05,0.5,k))*sun;
            col = mix(body, rf, F)+uSunCol*spec*0.55;
            // foam: lace that opens into streaks where it thins, rim of bubbles along shores and where water breaks against things
            vec2 fq = wp.xz-uFlow*0.55+vec2(wp.y*0.45,-wp.y*0.3); float lace = texture2D(uCrack, fq*0.105+(texture2D(uNoise,fq*0.13).rg-0.5)*0.25).r, fine = texture2D(uNoise,fq*0.55).b*0.6+texture2D(uNoise,fq*1.7).g*0.4;
            float thin = k*(1.0-smoothstep(0.15,0.75,th)), shore = (1.0-smoothstep(0.02,0.30,path))*(calm ? smoothstep(0.02,0.16,turb) : 0.35);
            float fo = clamp(foam*1.02+thin*0.30+shore*0.55,0.0,1.25), fm = smoothstep(0.0,0.42, fo*1.12-0.34-lace*0.62-(fine-0.5)*0.75); fm = max(fm, smoothstep(0.80,1.25,fo)*0.80);
            vec3 fc = vec3(0.69,0.76,0.78)*(0.62+0.55*fine)*(amb*0.62+uSunCol*sun*(0.10+0.20*max(dot(n,uSunDir)*0.75+0.25,0.0))); col = mix(col, fc, fm*mix(0.62,0.95,k));
            water = max(water, fm*water);
            float far = smoothstep(90.0,330.0,length(wp.xz)); col = mix(col, uFogCol, far*0.6);
            // load view: quiet translucent print with a readable rim
            if(uLoad > 0.0){ vec3 lv = base*exp(-min(opt,2.5)*vec3(0.12,0.05,0.03))+vec3(0.010,0.050,0.080)*(1.0-exp(-opt*0.8))+vec3(0.04,0.13,0.18)*(0.6*pow(1.0-nv,3.0)+0.10*fm); col = mix(col, lv, uLoad); }
            water *= cover; col = mix(base, col, water);
          } else water = 0.0;
        }
        if(uUnder > 0.0){ float L = min(sz, wn > 0.02 ? uRef-sn/wn : sz); vec3 T = exp(-ABS*L*0.8); col = mix(col, col*T+vec3(0.02,0.095,0.110)*1.7*(1.0-exp(-L*0.45)), uUnder); water = max(water,uUnder); }
        gl_FragColor = vec4(col, water); }` });

  let targets = null, out = null, active = false, tier = WATER_TIERS.high, W = 0, H = 0, lastB = null, lastProbe = 0, lastSheet = null, lastN = 0, settle = 0, wet = false;
  const flow = comp.uniforms.uFlow.value, mean = new THREE.Vector2(), inv = new THREE.Matrix4(), v = new THREE.Vector3(), sums = { passes: 0, res: [0, 0] };
  const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
  const free = () => { targets?.forEach(t => t.dispose()); out?.dispose(); targets = out = null; W = H = 0; };
  function size(w, h) { if (w === W && h === H && targets) return; free(); W = w; H = h; const a = Math.max(2, Math.ceil(w / tier.div)), b = Math.max(2, Math.ceil(h / tier.div)); targets = [0, 1].map(() => target(a, b)); out = target(w, h); sums.res = [a, b]; }

  /** dry cells next to water take over their neighbours' level so the surface runs INTO walls and slopes; the depth test then draws the shoreline */
  function digest(s) {
    wet = false; for (let c = 0; c < N * N; c++) { const d = s[c * 4 + 1], o = c * 4; if (d > 0.02) { wet = true; goal[o] = s[o]; goal[o + 1] = Math.min(1, 0.62 + d * 2.2); goal[o + 2] = s[o + 2]; goal[o + 3] = s[o + 3]; } else goal[o + 1] = -1; }
    if (!wet) { goal.fill(0); return; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 4; if (goal[o + 1] >= 0) continue; let y = 0, f = 0, n = 0; for (let b = Math.max(0, j - 1); b <= Math.min(N - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(N - 1, i + 1); a++) { const p = (b * N + a) * 4; if (s[p + 1] > 0.02) { y += s[p]; f += s[p + 2]; n++; } } goal[o] = n ? y / n : s[o]; goal[o + 2] = n ? f / n : 0; goal[o + 3] = 0; goal[o + 1] = n ? -0.5 : -1; }
    // the sim stops at the house fronts; where a street runs on, so does the water, thinning out (houses hide the rest)
    const E = 28; for (let r = 1; r <= 12; r++) for (let j = 0; j < N; j++) for (const [to, from] of [[j * N + E - r, j * N + E], [(E - r) * N + j, E * N + j]]) { goal[to * 4] = goal[from * 4]; goal[to * 4 + 2] = goal[from * 4 + 2] * 0.6; goal[to * 4 + 3] = goal[from * 4 + 3]; goal[to * 4 + 1] = goal[from * 4 + 1] < 0 ? goal[from * 4 + 1] : Math.min(goal[from * 4 + 1], 0.85 - r * 0.035); }
    for (let o = 1; o < N * N * 4; o += 4) if (goal[o] < 0) goal[o] = goal[o] > -0.75 ? 0.45 : 0;
  }

  return {
    get active() { return active; }, stats: sums, scene, get out() { return out; },
    setTier(name) { tier = WATER_TIERS[name] || WATER_TIERS.high; comp.defines.SSR = tier.ssr; comp.needsUpdate = true; free(); },
    clear() { active = false; cur.fill(0); goal.fill(0); st.needsUpdate = true; lastSheet = lastB = null; wet = false; free(); },
    set(w, t) {
      if (!w) { if (active) this.clear(); return; }
      if (!active) { active = true; settle = 1; }
      const n = Math.min(MAXP, w.n | 0);
      if (n) { let pr = n; for (let i = 0; i < 12; i++) pr = pr * 1.7 + w.b[((i * n / 12) | 0) * 4 + (i % 3)]; if (w.b !== lastB || pr !== lastProbe || n !== lastN) { lastB = w.b; lastProbe = pr; for (const [q, s] of [[A, w.a], [B, w.b]]) { q.array.set(s.subarray(0, n * 4)); q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
        mean.set(0, 0); let k = 0; for (let i = 0; i < n; i += 37) { mean.x += w.b[i * 4] - w.a[i * 4]; mean.y += w.b[i * 4 + 2] - w.a[i * 4 + 2]; k++; } mean.multiplyScalar(1 / k); } }
      lastN = n; pg.instanceCount = n; particles.visible = n > 0; pm.uniforms.uT.value = t; pm.uniforms.uR.value = w.r || 0.4;
      if (w.sheet && w.sheetId !== lastSheet) { lastSheet = w.sheetId; digest(w.sheet); settle = 1; }
      const b = bucketState.water(w.bucket); disc.visible = !!b; if (b) { bm.uniforms.uB.value.copy(b.inv); bm.uniforms.uC.value.copy(b.plane); bm.uniforms.uD.value.copy(b.dims); }
    },
    update(dt) {
      if (!active) return; flow.addScaledVector(mean, Math.min(1, dt * 18)); if (lastN === 0) mean.multiplyScalar(Math.exp(-dt * 2));
      if (settle > 0) { // glide towards the newest sheet: hides its lower rate and the pop of cells getting wet
        const k = 1 - Math.exp(-dt * 11); let m = 0; for (let o = 0; o < cur.length; o += 4) { const g1 = goal[o + 1], c1 = cur[o + 1]; if (g1 === 0 && c1 === 0) continue; if (c1 < 0.02) cur[o] = goal[o]; for (let j = 0; j < 4; j++) { const d = goal[o + j] - cur[o + j]; cur[o + j] += d * k; if (d > m) m = d; else if (-d > m) m = -d; } if (g1 === 0 && cur[o + 1] < 0.01) cur[o + 1] = 0; } st.needsUpdate = true; settle = m > 0.002 ? 1 : 0; sheet.visible = wet || m > 0.01; }
    },
    /** rt: resolved scene (colour + depth texture). Returns the target the rest of the chain continues with. */
    render(rt, camera, sun, refDist) {
      size(rt.width, rt.height); const ty = Math.tan(camera.fov * Math.PI / 360); shared.uP.value.set(camera.near, camera.far, ty * camera.aspect, ty); shared.tD.value = rt.depthTexture; shared.uRef.value = refDist; shared.uRes.value.set(targets[0].width, targets[0].height);
      const auto = renderer.autoClear; renderer.autoClear = false; let passes = 1;
      renderer.setRenderTarget(targets[0]); gl.clearBufferfv(gl.COLOR, 0, [-1000, 0, 0, 0]); renderer.render(scene, camera);
      const u = blur.uniforms, r = pm.uniforms.uR.value; quad.material = blur; u.uSz.value.set(targets[0].width, targets[0].height); u.uMaxR.value = 34 / tier.div * (rt.height / 900 + 0.35); let a = targets[0], b = targets[1];
      for (let i = 0; i < tier.rounds; i++) for (const d of [0, 1]) { u.uRange.value = r * (i ? 4 : 7); u.tA.value = a.texture; u.uDir.value.set(d ? 0 : 1 / a.width, d ? 1 / a.height : 0); u.uSize.value = r * (i ? 2.0 : 3.6) * a.height / (2 * ty); renderer.setRenderTarget(b); renderer.render(qs, qc); [a, b] = [b, a]; passes++; }
      const c = comp.uniforms; c.tA.value = rt.texture; c.tW.value = a.texture; c.uWpx.value.set(1 / a.width, 1 / a.height); c.uCW.value.copy(camera.matrixWorld);
      const sh = sun.shadow.map; c.uHasSh.value = sh?.depthTexture ? 1 : 0; c.tSh.value = sh?.depthTexture || U.uCityShadow.value; c.uShM.value.copy(sun.shadow.matrix);
      const p = camera.position, i = Math.round(p.x + 63.5), j = Math.round(p.z + 63.5), o = (j * N + i) * 4; c.uUnder.value = i >= 0 && j >= 0 && i < N && j < N && cur[o + 1] > 0.5 ? Math.min(1, Math.max(0, (cur[o] - p.y) * 6)) : 0;
      quad.material = comp; renderer.setRenderTarget(out); renderer.render(qs, qc); passes++; renderer.autoClear = auto; sums.passes = passes; return out;
    },
    /** dust, spray and shards (meshes named fx-*) hang in front of the water, so while there is water they are drawn after it.
     *  Their depth test uses the scene's resolved depth, attached to our target just for this one pass (it must not be attached while render() samples it). */
    veil(on, world) { let n = 0; for (const o of world.children) if (o.name.startsWith('fx-') && o.name !== 'fx-crumbs') { o.layers.set(on ? 7 : 0); if (o.visible) n++; } return n; },
    front(rt, world, camera) {
      const d = renderer.properties.get(rt.depthTexture).__webglTexture; if (!d) return;
      const mask = camera.layers.mask, auto = renderer.autoClear, mw = world.matrixWorldAutoUpdate; renderer.autoClear = false; world.matrixWorldAutoUpdate = false; camera.layers.set(7);
      renderer.setRenderTarget(out); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); renderer.render(world, camera);
      renderer.setRenderTarget(out); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
      camera.layers.mask = mask; renderer.autoClear = auto; world.matrixWorldAutoUpdate = mw; sums.passes++;
    },
  };
}
