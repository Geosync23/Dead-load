// Single material for the whole diorama: a material code per vertex selects a procedural surface.
import * as THREE from 'three';
import { pick, FOG_PARS, CITY_SHADOW, UTIL, SKY, SLOT, CUT, withCityShadow } from './glsl.js';

const FRAG = /* glsl */`
#ifdef DL_HOOD
#define DL_Y vDlS.y
#else
#define DL_Y vDlW.y
#endif
{
  int m = int(vCode + 0.5); vec2 uv = vUV; vec3 base = vCol.rgb*vCol.rgb*(0.75+0.25*vCol.rgb);   // ~sRGB -> linear
  float ao = vCol.a, ro = 0.88, me = 0.0; vec3 em = vec3(0.0); vec2 bump = vec2(0.0); vec3 col = base; float refl = 0.0; vec3 rN = vWN;
  vec2 q = m==8||m==9||m==10||m==14||m==15||m==20 ? vDlS.xz : uv;
  vec4 nL = texture2D(uNoise, q*0.043), nS = texture2D(uNoise, q*0.41+0.3);
  #ifdef DL_HOOD
  // a torn wall loses its facing brick by brick along the panel joints
  if((m==1 || m==6) && abs(vRN.y) < 0.4 && vCell.y > 0.5 && vBrk.x > 0.12){
    bool ax = abs(vRN.x) > abs(vRN.z); float t = ax ? (vDlS.z-vCell.z)/vCell.w : (vDlS.x-vCell.x)/vCell.y, pw = ax ? vCell.w : vCell.y; float dt = (0.5-abs(fract(t)-0.5))*pw;
    float dy = vDlS.y > 3.0 ? (0.5-abs(fract((vDlS.y-4.23)/3.3)-0.5))*3.3 : 9.0, w = (ax ? vDlS.z : vDlS.x);
    vec2 bk = vec2(w/0.36, uv.y/0.13); float rw = floor(bk.y); bk.x += 0.5*mod(rw,2.0); float hb = dlHash2(vec2(floor(bk.x),rw)), big = texture2D(uNoise, vec2(w,vDlS.y)*0.16).g;
    float bite = (smoothstep(0.38,0.75,big)*0.75 + hb*0.30)*smoothstep(0.12,0.8,vBrk.x);
    if(min(dt,dy) < bite) discard;
  }
  #endif
  if(m==1){                                        // brick
    vec2 b = vec2(uv.x/0.36, uv.y/0.13); float row = floor(b.y); b.x += 0.5*mod(row,2.0);
    float k = dlHash2(vec2(floor(b.x),row)+vB), aa = fwidth(b.y); vec2 f = abs(fract(b)-0.5);
    float fade = clamp(1.7-aa*1.8,0.0,1.0), mo = mix(0.18, max(smoothstep(0.44-aa*0.5,0.48,f.x), smoothstep(0.36-aa*0.5,0.45,f.y)), fade);
    col = base*(0.80+0.40*mix(0.5,k,fade))*(0.80+0.34*nS.g); col = mix(col, base*0.5+vec3(0.20,0.18,0.15), mo*0.6);
    col *= 0.86+0.26*nL.r; float st = smoothstep(0.52,0.8, texture2D(uNoise, vec2(uv.x*0.23, uv.y*0.02)+vB).g); col *= 1.0-0.28*st;
  } else if(m==2 || m==3 || m==7){                 // glazing: 2 punched window, 3 shopfront, 7 whole procedural facade
    vec2 g = uv, id; float wn = 1.0; vec2 cell = vec2(1.3,1.8);
    if(m==7){ vec2 pr = vec2(2.6+floor(dlHash(vB)*3.0)*0.45, 3.3); g = uv/pr; id = floor(g); g = fract(g); vec2 mr = vec2(mix(0.10,0.26,dlHash(vB+3.0)), 0.24);
      vec2 aa = fwidth(uv/pr); vec2 a = smoothstep(mr-aa,mr+aa,g)*(1.0-smoothstep(1.0-mr*vec2(1.0,0.7)-aa,1.0-mr*vec2(1.0,0.7)+aa,g)); wn = a.x*a.y;
      wn = mix(wn, (1.0-2.0*mr.x)*0.6, clamp(max(aa.x,aa.y)*1.5-0.4,0.0,1.0)); g = (g-mr)/(1.0-2.0*mr); }
    else { id = floor(g); g = fract(g); }
    float h = dlHash2(id+vB*1.7), h2 = dlHash(h*91.7);
    vec2 aw = fwidth(g); float fr = 0.0;
    if(m==2){ vec2 e = min(g, 1.0-g); fr = 1.0-smoothstep(0.045,0.045+aw.x,e.x)*smoothstep(0.035,0.035+aw.y,e.y);
      fr = max(fr, 1.0-smoothstep(0.02,0.02+aw.y,abs(g.y-0.52))); fr = max(fr, (1.0-smoothstep(0.018,0.018+aw.x,abs(g.x-0.5)))*step(0.5,h2)); }
    if(m==3){ vec2 e = min(g,1.0-g); fr = 1.0-smoothstep(0.02,0.02+aw.x,e.x)*smoothstep(0.02,0.02+aw.y,e.y); fr = max(fr, 1.0-smoothstep(0.012,0.012+aw.y,abs(g.y-0.80))); }
    float night = m==3 ? 1.0 : step(0.84,h);
    #ifdef DL_HOOD
    // glass goes when the wall is hit: a few shards stay in the frame, the light is out
    float brk = vBrk.x > 1.5 ? 1.0 : step(0.10+0.55*h2, vBrk.x); vec2 ed = min(g,1.0-g); float shard = 1.0-step(0.03+0.20*texture2D(uCrack, g*0.35+h*7.0).g*step(0.35,h), min(ed.x,ed.y)); night *= 1.0-brk; float hole = brk*(1.0-shard)*(1.0-fr);
    #endif
    vec3 room = mix(vec3(0.030,0.040,0.048), vec3(0.075,0.070,0.062), g.y);
    float bl = step(0.52,h2)*step(1.0-g.y, 0.18+0.6*dlHash(h2*33.0)); vec3 blind = mix(vec3(0.55,0.50,0.42), vec3(0.62,0.42,0.30), step(0.8,h2));
    if(m!=3) room = mix(room, blind*0.55, bl*0.8);
    if(m==3){ float sh = step(0.5,fract(g.x*7.0+h))*step(g.y,0.25+0.35*dlHash2(vec2(floor(g.x*7.0+h),h))); room = mix(vec3(0.55,0.36,0.18)*(0.35+0.9*g.y), vec3(0.10,0.07,0.06), sh*0.75); }
    em = room*(1.0-fr)*wn*(m==3 ? 0.75 : 0.0) + night*(m==3?0.0:1.0)*vec3(1.0,0.60,0.26)*0.95*(0.45+0.55*g.y)*(1.0-fr)*wn*(1.0-0.5*bl);
    #ifdef DL_HOOD
    if(vBrk.y > 0.5 && vBrk.y < 1.5){ room = mix(vec3(0.50,0.52,0.52), vec3(0.62,0.72,0.82), g.y)*(m==3 ? 0.9 : 1.0); em = room*(1.0-fr)*0.55; hole = 0.0; }
    else if(brk > 0.5){ room = mix(vec3(0.020,0.019,0.018), vec3(0.052,0.047,0.042), g.y*g.y); em = m==3 ? room*0.5*(1.0-fr) : vec3(0.0); }
    #endif
    vec3 frame = base;
    vec3 wallc = base*(0.86+0.24*nL.r)*(0.92+0.14*nS.g);
    col = mix(m==7?wallc:frame, room, wn*(1.0-fr)); refl = wn*(1.0-fr);
    #ifdef DL_HOOD
    refl *= 1.0-hole; if(vBrk.y > 0.5) refl = 0.0;
    #endif
    ro = mix(0.8,0.35,refl);
    rN = normalize(vWN + (vec3(h,h2,dlHash(h2*7.0))-0.5)*0.10);
  } else if(m==4){                                 // foliage
    vec3 w = abs(vWN); w = w*w*w; w /= w.x+w.y+w.z; vec3 lp = vDlS*0.36;      // triplanar leaf clusters, borrowed from the pebble texture
    vec4 l2 = texture2D(uAgg, lp.zy)*w.x+texture2D(uAgg, lp.xz)*w.y+texture2D(uAgg, lp.xy)*w.z; vec4 l1 = texture2D(uNoise, vDlS.xz*0.21+vDlS.y*0.13);
    float s = 0.20+0.62*l2.b*(0.55+0.65*l2.a)+0.30*l1.b; col = base*(0.42+1.05*s); col = mix(col, col*vec3(1.22,1.10,0.60), smoothstep(0.5,0.8,l1.g)*0.55);
    bump = (l2.rg*2.0-1.0)*2.2; vec3 vd = normalize(vDlW-cameraPosition); em = base*vec3(1.2,1.0,0.35)*pow(max(dot(vd,uSunDir),0.0),2.0)*0.35;
    ao *= 0.55+0.75*s; ro = 0.8;
  } else if(m==5){ ro = 0.42; me = 0.25; col *= 0.92+0.14*nS.g; }
  else if(m==6){                                   // stone / concrete trim
    float st = smoothstep(0.5,0.8, texture2D(uNoise, vec2(uv.x*0.3, uv.y*0.03)+vB).g); col = base*(0.84+0.24*nL.r)*(0.92+0.15*nS.b)*(1.0-0.24*st); }
  else if(m==8){                                   // asphalt with tar seams, wheel polish and patches
    vec4 f = texture2D(uAgg, q*0.33); col = base*(0.80+0.36*nL.g)*(0.86+0.26*nS.a)*(0.93+0.14*f.b);
    float cr = 1.0-smoothstep(0.012,0.035, texture2D(uCrack, q*0.036).r); col *= 1.0-0.38*cr*smoothstep(0.4,0.7,nL.b);
    float pt = smoothstep(0.66,0.665, texture2D(uNoise, floor(q/vec2(3.1,2.3))*0.137).b); col *= 1.0-0.16*pt; ro = 0.86-0.12*nL.r; }
  else if(m==9){                                   // sidewalk slabs
    vec2 t = floor(q/1.15); col = base*(0.88+0.17*dlHash2(t))*(0.86+0.2*nL.r)*(0.93+0.12*nS.g); col *= 1.0-0.36*max(dlLine(q.x,1.15,0.018),dlLine(q.y,1.15,0.018)); }
  else if(m==10){ float s = texture2D(uNoise,q*0.9).b; col = base*(0.62+0.75*s)*(0.80+0.42*nL.r); col = mix(col, col*vec3(1.35,1.12,0.6), smoothstep(0.5,0.8,nL.g)*0.55); bump=(nS.gb-0.5)*1.2; }
  else if(m==11){ vec4 a2 = texture2D(uAgg, uv*0.6); float p = smoothstep(0.40,0.60,nL.r); col = base*mix(0.62*(0.9+0.2*nS.g), 0.82+0.45*a2.b*a2.a, p); col *= 1.0-0.3*(1.0-p)*dlLine(uv.x,1.4,0.015); }
  else if(m==12){ float s = smoothstep(-0.03,0.03, abs(fract(uv.x/0.8)-0.5)-0.25); col = mix(base, vec3(0.80,0.75,0.66), s); ro = 0.75; }
  else if(m==13){ vec2 w = texture2D(uNoise, q*0.09+uTime*0.008).rg-texture2D(uNoise, q*0.13-uTime*0.011).gr; rN = normalize(vec3(w.x*0.16,1.0,w.y*0.16)); refl = 1.0; col = vec3(0.028,0.060,0.055); ro = 0.2; }
  else if(m==14){                                  // plot: compacted hardcore with tyre tracks and puddles of dust
    vec4 f = texture2D(uAgg, q*0.24), f2 = texture2D(uAgg, q*0.52); float d = smoothstep(0.34,0.66, nL.r*0.65+nS.r*0.35);
    vec3 grv = mix(vec3(0.33,0.30,0.265), vec3(0.50,0.45,0.385), f2.a)*(0.72+0.4*f2.b), drt = vec3(0.41,0.305,0.205)*(0.72+0.5*nS.g);
    col = mix(grv, drt, d);
    float rd = abs(length(q-vec2(6.0,9.0))-20.5), rd2 = abs(length(q-vec2(-34.0,14.0))-31.0);
    float tr = max(smoothstep(0.32,0.12,abs(rd-0.95)), smoothstep(0.32,0.12,abs(rd2-0.95))), lug = 0.6+0.4*step(0.5,fract((q.x+q.y*0.7)*2.6));
    col *= 1.0-0.30*tr*lug; col = mix(col, col*0.62, smoothstep(0.62,0.72,nL.b)*0.5);
    vec2 a = abs(q)-uFoot; float o = length(max(a,0.0))+min(max(a.x,a.y),0.0); ao *= mix(1.0, mix(0.42,1.0,smoothstep(-0.5,3.4,o)), uMass);
    bump = (f.rg*2.0-1.0)*0.7*(1.0-d*0.6); }
  else if(m==15){ float w = smoothstep(0.30,0.52, nS.a*0.45+nS.g*0.4+nL.b*0.35); col = mix(vec3(0.085,0.083,0.085), base, 0.30+0.62*w); }
  else if(m==16){ em = base*2.6;
    #ifdef DL_HOOD
    if(vBrk.x > 0.9 || vBrk.y > 1.5) em *= 0.03;
    #endif
  }
  else if(m==17){ float id = floor(uv.x/0.2); vec4 g = texture2D(uNoise, vec2(uv.x*2.0,uv.y*0.12)); col = base*(0.74+0.42*dlHash(id+vB))*(0.8+0.35*g.b); col *= 1.0-0.45*dlLine(uv.x,0.2,0.012); }
  else if(m==18){ float r = sin(uv.x*22.0), fa = clamp(1.0-fwidth(uv.x)*8.0,0.0,1.0); col = base*(0.93+0.10*r*fa)*(0.86+0.2*nL.r); bump = vec2(cos(uv.x*22.0)*0.55*fa,0.0); ro = 0.55; col = mix(col, vec3(0.28,0.13,0.06), smoothstep(0.66,0.8,nS.r)*0.5); }
  else if(m==19){ float r = fract(uv.y/0.32); col = base*(0.70+0.42*r)*(0.84+0.3*dlHash2(floor(vec2(uv.x/0.28,uv.y/0.32)))); }
  else if(m==20){ col = base*(0.88+0.2*nL.r)*(0.93+0.12*nS.b); ro = 0.7; }
  else { col = base*(0.92+0.13*nS.g); }
  if(m!=8&&m!=9&&m!=10&&m!=13&&m!=14&&m!=15&&m!=20&&m!=4&&m!=16) ao *= mix(0.55,1.0,smoothstep(0.0,1.8,DL_Y));
  vec3 vdir = normalize(vDlW-cameraPosition);
  if(refl>0.0){ vec3 r = reflect(vdir, rN); r.y = abs(r.y); float fz = 0.10+0.90*pow(1.0-max(dot(-vdir,rN),0.0),4.0);
    vec3 sk = dlSky(r, 1.0); float hz = smoothstep(0.02,0.22, r.y + (texture2D(uNoise, vec2(atan(r.x,r.z)*0.9,0.3)).g-0.5)*0.22); sk = mix(vec3(0.20,0.17,0.15), sk, hz);
    em += sk*fz*refl*(m==13?1.0:0.95)*mix(0.35,1.0,ao); }
  #ifdef DL_SUNK
  #endif
  dlAO = ao; dlRo = ro; dlMe = me; dlEm = em; dlBump = bump; diffuseColor.rgb = col;
}
`;

/** awake neighbourhood: aH = (chunk id | slot, 0 chunk 1 street thing 2 wreck, structure, 1 window seen from the room 2 wreck) */
const HOOD_PARS = /* glsl */`
attribute vec4 aH; uniform float uScan; uniform highp sampler2D uMetaTex; uniform vec4 uCell[16]; flat varying vec2 vBrk; flat varying vec4 vCell; flat varying vec3 vRN; vec2 dlhB = vec2(0.0);
float dlHood(inout vec3 p, inout vec3 n){                       // x: 0..1 damage, 2 torn off; y: -1 hidden. Returns 1 when it hangs on a moving body
  dlhB = vec2(0.0, aH.w); if(aH.y > 1.5) return 1.0;
  int s = int(aH.x+0.5); vec3 o = vec3(0.0);
  if(aH.y < 0.5){ vec4 c0 = dlC0(s); o = dlC1(s).xyz; dlhB.x = c0.x > 0.5 ? 2.0 : c0.z; if(c0.w < 0.5 || c0.w > 1.5 || texelFetch(uMetaTex, ivec2(s&127, s>>7), 0).w < uScan) dlhB.y = -1.0; s = int(c0.x+0.5); }
  vec4 a = dlB0(s), b = dlB1(s); if(aH.y > 0.5 && b.w < 0.5) dlhB.y = -1.0;
  p = dlQ(a, p+o)+b.xyz; n = dlQ(a, n); return s == 0 ? 0.0 : 1.0;
}
`;

const VPARS = /* glsl */`
attribute vec4 aN, aCol; attribute vec2 aUV; attribute vec4 aB; uniform float uTime; uniform vec4 uCamDir;
varying vec3 vDlW, vDlS; varying vec4 vCol; varying vec2 vUV; flat varying float vCode, vB; varying vec3 vWN; varying vec3 dlWN;
vec3 dlP, dlN;
void dlCity(){
  dlP = position; dlN = aN.xyz; float code = floor(aN.w*127.0+0.5);
#ifdef DL_MOVE
  // traffic: aB = (lane coordinate, axis 0..3, phase*1000, speed)   birds: axis 4
  float ph = aB.z*0.001, ax = aB.y, L = 520.0;
  if(ax < 3.5){
    float t = (fract(ph + uTime*aB.w*0.1/L)-0.5)*L;
    if(ax < 0.5){ dlP = vec3(position.z,position.y,-position.x)+vec3(t,0.0,aB.x*0.1); dlN = vec3(dlN.z,dlN.y,-dlN.x); }
    else if(ax < 1.5){ dlP = vec3(-position.z,position.y,position.x)+vec3(-t,0.0,aB.x*0.1); dlN = vec3(-dlN.z,dlN.y,dlN.x); }
    else if(ax < 2.5){ dlP = position+vec3(aB.x*0.1,0.0,t); }
    else { dlP = vec3(-position.x,position.y,-position.z)+vec3(aB.x*0.1,0.0,-t); dlN = vec3(-dlN.x,dlN.y,-dlN.z); }
  } else {
    float a = uTime*0.11+ph*6.283, R = 46.0+aB.x*0.12; vec3 c = vec3(cos(a)*R-10.0, 48.0+4.0*sin(uTime*0.4+ph*40.0), sin(a)*R-14.0);
    vec3 p = position; float fl = sin(uTime*9.0+ph*77.0)*step(0.2,fract(uTime*0.21+ph*3.0)); p.y += abs(p.x)*fl*0.75;
    float s = sin(-a), k = cos(-a); dlP = c+vec3(p.x*k+p.z*s, p.y, -p.x*s+p.z*k); dlN = vec3(0.0,1.0,0.0);
  }
#else
  if(code == 4.0){ float w = max(position.y-1.2,0.0)*0.018; dlP.xz += w*vec2(sin(uTime*1.3+position.x*0.4+position.z*0.3), cos(uTime*1.1+position.z*0.5)); }
  if(code == 12.0 && aCol.a < 0.5){ float k = aUV.y; dlP.z += sin(uTime*4.2 - k*3.2 + position.x)*0.16*k; dlP.y += sin(uTime*3.0-k*2.0)*0.05*k; }
#endif
  vDlS = dlP;
#ifdef DL_HOOD
  float mv = dlHood(dlP, dlN); if(dlhB.y < 0.0){ dlP = vec3(0.0,-60.0,0.0); }
  if(aB.z > 0.0 && mv < 0.5)
#elif !defined(DL_MOVE)
  if(aB.z > 0.0)
#endif
#ifndef DL_MOVE
  // buildings that stand between the camera and the plot quietly sink away
  { vec2 c = aB.xy*0.125; float H = aB.z*0.125, s = dot(c,uCamDir.xy), lat = length(c-uCamDir.xy*s);
    float lim = 3.2 + max(s-25.0,0.0)*uCamDir.z*0.72 + smoothstep(26.0,52.0,lat)*90.0 + (1.0-smoothstep(4.0,20.0,s))*120.0;
    dlP.y -= max(H-lim, 0.0)*uCamDir.w; }
#endif
  vCol = aCol; if(code == 12.0) vCol.a = 1.0; vUV = aUV; vCode = code; vB = aB.w; vWN = dlN; dlWN = dlN; vDlW = dlP;
#ifdef DL_HOOD
  vBrk = dlhB; vDlS = position; vRN = aN.xyz; vCell = aH.y < 0.5 ? uCell[int(aH.z+0.5)] : vec4(0.0);
#endif
}
`;

export function makeCityMaterial({ move = false, hood = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (move) mat.defines = { ...mat.defines, DL_MOVE: 1 }; if (hood) mat.defines = { ...mat.defines, DL_HOOD: 1 };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uNoise', 'uAgg', 'uCrack', 'uTime', 'uCamDir', 'uFogCol', 'uFogSun', 'uFog', 'uLoad', 'uSunDir', 'uCityShadow', 'uCityShadowM', 'uFoot', 'uMass'), hood ? pick('uBodyTex', 'uChunkTex', 'uMetaTex', 'uScan', 'uCell') : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${hood ? SLOT + HOOD_PARS : ''}${VPARS}`)
      .replace('#include <beginnormal_vertex>', 'dlCity(); vec3 objectNormal = dlN;').replace('#include <begin_vertex>', 'vec3 transformed = dlP;');
    s.fragmentShader = withCityShadow(s.fragmentShader).replace('dlCityShadow(vDlW, dlWN)', hood ? 'dlCityShadow(vDlW, dlWN)' : 'dlCityShadow(vDlS, dlWN)')
      .replace('#include <common>', `#include <common>
      uniform sampler2D uAgg, uCrack; uniform float uTime, uMass; uniform vec2 uFoot;
      varying vec3 vDlW, vDlS; varying vec4 vCol; varying vec2 vUV; flat varying float vCode, vB; varying vec3 vWN; varying vec3 dlWN;
      #ifdef DL_HOOD
      flat varying vec2 vBrk; flat varying vec4 vCell; flat varying vec3 vRN;
      #endif
      float dlAO, dlRo, dlMe; vec3 dlEm; vec2 dlBump;
      ${SKY}${UTIL}${FOG_PARS}${CITY_SHADOW}`)
      .replace('#include <color_fragment>', FRAG)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dlRo;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dlMe;')
      .replace('#include <normal_fragment_maps>', `if(dlBump.x != 0.0 || dlBump.y != 0.0){ vec3 a = abs(vWN); vec3 tW = a.y>0.7 ? vec3(1.0,0.0,0.0) : normalize(vec3(vWN.z,0.0,-vWN.x)); vec3 T = normalize((viewMatrix*vec4(tW,0.0)).xyz), B = cross(normal,T);
        float k = 1.0/(1.0+length(fwidth(vUV))*7.0); normal = normalize(normal-(T*dlBump.x+B*dlBump.y)*k*0.7); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += dlEm;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= dlAO; reflectedLight.indirectSpecular *= dlAO*dlAO;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.rgb = dlFog(gl_FragColor.rgb, vDlW, uSunDir);`);
  };
  mat.customProgramCacheKey = () => 'dlcity' + move + hood;
  return mat;
}

/** shadow caster of the awake neighbourhood */
export function makeHoodDepth() {
  const mat = new THREE.MeshDepthMaterial(); mat.customProgramCacheKey = () => 'dlhoodd';
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, pick('uBodyTex', 'uChunkTex', 'uMetaTex', 'uCell'), { uScan: { value: -1e3 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SLOT}${HOOD_PARS}`).replace('#include <begin_vertex>', 'vec3 transformed = position, hn = vec3(0.0,1.0,0.0); dlHood(transformed, hn); if(dlhB.y < 0.0) transformed = vec3(0.0,-60.0,0.0); vBrk = dlhB;'); };
  return mat;
}

/** Slot-attached, vertex coloured decoration (furniture, roof gear, balls, charges). variant injects its own transform. */
export function makeSlotMaterial(key, pars, body, frag = '', opts = {}) {
  const hook = (s, depth) => {
    Object.assign(s.uniforms, pick('uBodyTex', 'uChunkTex', 'uTime', 'uScan', 'uNoise', 'uFogCol', 'uFogSun', 'uFog', 'uLoad', 'uSunDir', 'uCityShadow', 'uCityShadowM', 'uClose', 'uPivot'));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime, uScan; ${SLOT} ${pars}
      varying vec3 vDlW; varying vec3 dlWN; varying vec4 vCol; varying vec2 vMt; varying vec3 vRest;
      vec3 dlP, dlN; void dlSlot(){ ${body} vDlW = dlP; dlWN = dlN; }`)
      .replace('#include <beginnormal_vertex>', 'dlSlot(); vec3 objectNormal = dlN;')
      .replace('#include <begin_vertex>', depth ? 'dlSlot(); vec3 transformed = dlP;' : 'vec3 transformed = dlP;');
    if (depth) return;
    s.fragmentShader = withCityShadow(s.fragmentShader).replace('#include <common>', `#include <common>
      uniform sampler2D uNoise; uniform vec3 uSunDir; uniform float uTime;
      varying vec3 vDlW; varying vec3 dlWN; varying vec4 vCol; varying vec2 vMt; varying vec3 vRest; float dlAO, dlRo, dlMe; vec3 dlEm;
      ${UTIL}${FOG_PARS}${CITY_SHADOW}${opts.cut === false ? '' : CUT}`)
      .replace('#include <color_fragment>', `{ ${opts.cut === false ? '' : 'if(uClose > 0.1 && dlCut(vDlW, 0.0)) discard;'} vec3 c = vCol.rgb*vCol.rgb*(0.75+0.25*vCol.rgb); vec4 n = texture2D(uNoise, vRest.xz*0.37+vRest.y*0.21); dlEm = vec3(0.0); dlRo = vMt.x; dlMe = vMt.y; dlAO = vCol.a;
        c *= 0.88+0.22*n.g; ${frag} diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dlRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dlMe;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += dlEm;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= dlAO; reflectedLight.indirectSpecular *= dlAO;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.rgb = dlFog(gl_FragColor.rgb, vDlW, uSunDir);`);
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...opts.mat });
  mat.onBeforeCompile = s => hook(s, false); mat.customProgramCacheKey = () => 'dlslot' + key;
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = s => hook(s, true); depth.customProgramCacheKey = () => 'dlslotd' + key;
  return { mat, depth };
}
