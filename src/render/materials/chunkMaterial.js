// The one material that draws every piece of the target building. Patterns live in REST space so they stay continuous
// across cracks and travel with the rubble. No `discard` here on purpose: keeps early-z / LRZ working on mobile GPUs.
import * as THREE from 'three';
import { U, pick, SLOT, FOG_PARS, FOG_APPLY, CITY_SHADOW, UTIL, CUT, HEAT, withCityShadow } from './glsl.js';

/** vertex side: fetch transform, output world position/normal. `hide` lets each pass reject vertices. */
export const CHUNK_VERT = /* glsl */`
attribute vec4 aN; attribute vec4 aC;     // xyz normal, w = mat/127   |  cid, packed(kind, distance to column), covered depth*1000, bit 0: face inside a joint, bit 1: wide cutaway
uniform highp sampler2D uMetaTex; uniform float uScan; uniform float uSink[16];
${SLOT}
vec4 dlc0, dlc1, dlmeta; int dlmat; vec3 dlrest; float dlMoved;   // metres this vertex has travelled from its (sagged) rest place: 0 at the instant of detaching
bool dlHide(){ return dlc0.w < 0.5 || (dlc0.w > 1.5 && (dlmat < 7 || dlmat > 10)); }
void dlChunk(out vec3 p, out vec3 n){
  int cid = int(aC.x + 0.5); dlmat = int(aN.w*127.0 + 0.5);
  dlc0 = dlC0(cid); dlc1 = dlC1(cid);
  dlmeta = texelFetch(uMetaTex, ivec2(cid&127, cid>>7), 0);
  int s = int(dlc0.x + 0.5); vec4 q = dlB0(s);
  dlrest = position; vec3 r = position + dlc1.xyz;
  p = dlQ(q, r) + dlB1(s).xyz; dlMoved = distance(p, r); n = dlQ(q, normalize(aN.xyz));
  if(dlmeta.z > 99.5 && s == 0) p.y -= uSink[int(dlmeta.z+0.5)-100];     // neighbours duck out of the view together with their facade
}
`;

const fragSurface = /* glsl */`
{
  #ifdef DL_CUT
  if(dlCut(vDlW, vSt.z)) discard;
  #endif
  int m = int(vK.x + 0.5);
  vec2 uv = vUV; vec3 rn = vRN; float y = vRest.y;
  vec4 nL = texture2D(uNoise, uv*0.061), nS = texture2D(uNoise, uv*0.47+0.37), ag = texture2D(uAgg, uv*0.42);
  vec3 col; float ro = 0.9, me = 0.0; vec2 bump = vec2(0.0);
  float storeyY = y - vSt.x, hs = max(vSt.y, 1.0);
  bool wall = abs(rn.y) < 0.5;
  if(m == 0){                                     // RAW: fresh fracture, pebble aggregate in pale mortar
    vec3 mortar = vec3(0.60,0.575,0.535)*(0.80+0.34*nS.g);
    vec3 st = mix(vec3(0.30,0.31,0.33), vec3(0.56,0.46,0.36), ag.a); st = mix(st, vec3(0.70,0.68,0.64), step(0.82, ag.a));
    col = mix(mortar, st, ag.b*0.85); col *= 0.78+0.36*nS.b; col *= 0.80;   // constant on purpose: fracture faces must not brighten when a piece is damaged or comes loose
    bump = (ag.rg*2.0-1.0)*1.25 + (nS.gb-0.5)*0.7; ro = 0.95;
  } else if(m == 1){                              // EXT: tinted cast facade with panel joints, tie holes and rain streaks
    col = uExt*(0.86+0.22*nL.r)*(0.93+0.13*nS.g);
    bump = (nS.gb-0.5)*0.35;
    if(wall){
      float j = max(dlLine(uv.y - vSt.x, hs, 0.022), dlLine(uv.x + 1.5, 3.0, 0.016));
      float hiJ = dlLine(uv.y - vSt.x + 0.045, hs, 0.02);
      vec2 tp = vec2(abs(fract(uv.x/1.5+0.25)-0.5)*1.5, abs(fract((uv.y-vSt.x)/(hs*0.5)+0.0)-0.5)*hs*0.5);
      float aa = fwidth(uv.x)+fwidth(uv.y), td = length(tp), tie = (1.0-smoothstep(0.045-aa*0.3, 0.045+aa, td))*min(1.0,0.05/aa);
      vec4 sk = texture2D(uNoise, vec2(uv.x*0.42, uv.y*0.021)), sk2 = texture2D(uNoise, vec2(uv.x*1.7+0.2, uv.y*0.05));
      float under = 1.0-smoothstep(0.0, hs*0.85, hs-storeyY);
      float streak = smoothstep(0.50,0.80, sk.g*0.6+sk2.r*0.4)*(0.35+0.65*under);
      col *= 1.0-0.30*streak; col = mix(col, col*vec3(0.86,0.80,0.70), smoothstep(0.55,0.85,nL.g)*0.5);
      col *= 1.0-0.45*j; col *= 1.0+0.10*hiJ; col *= 1.0-0.55*tie;
      col = mix(col, uExt*0.45*vec3(0.95,0.95,0.86), (1.0-smoothstep(0.1,1.7+nL.b, y))*0.55);
      ro = 0.88-0.15*streak;
    } else col *= rn.y > 0.0 ? 0.90 : 0.96;
  } else if(m == 5){                              // CORE: board-marked structural concrete
    vec2 b = wall ? uv.yx : uv; float id = floor(b.x/0.17), w = dlHash(id + floor(b.y/2.4 + dlHash(id))*17.0);
    float far = clamp(1.0-fwidth(b.x)*5.0, 0.0, 1.0);
    vec4 grain = texture2D(uNoise, vec2(b.x*2.3, b.y*0.10));
    col = vec3(0.53,0.515,0.48)*(0.86+0.20*nL.r)*(0.94+0.12*nS.b);
    col *= 1.0+far*(w-0.5)*0.20; col *= 1.0-far*0.13*grain.b;
    col *= 1.0-0.34*dlLine(b.x, 0.17, 0.008);
    float r0 = smoothstep(0.62,0.80, texture2D(uNoise, vec2(uv.x*0.5, uv.y*0.03)+0.6).g); col = mix(col, vec3(0.42,0.27,0.17), r0*0.16);
    bump = vec2((grain.b-0.5)*0.7*far, (nS.g-0.5)*0.3); if(!wall) bump = bump.yx; ro = 0.86;
  } else if(m == 2){                              // INT: plaster, pastel per storey/room so torn-open floors tell stories
    float id = floor(vSt.x*1.37+0.5)*7.0 + (abs(rn.x)>abs(rn.z)?3.0:0.0) + step(0.0, vRest.x)*11.0 + step(0.0, vRest.z)*5.0 + vNb*17.0;
    float h = dlHash(id+2.0); vec3 t = h<0.22 ? vec3(0.62,0.76,0.72) : h<0.42 ? vec3(0.86,0.66,0.52) : h<0.58 ? vec3(0.86,0.77,0.50) : h<0.70 ? vec3(0.58,0.66,0.78) : vec3(0.90,0.86,0.79);
    if(vNb > 0.5) t *= mix(vec3(1.0), vec3(0.94,0.80,0.66), dlHash(id+9.0)*0.8);                    // the neighbours have older wallpaper
    col = (vNb > 0.5 ? vec3(0.80,0.76,0.68) : uInt)*mix(vec3(1.0), t, wall?(vNb > 0.5 ? 1.0 : 0.85):0.0)*(0.92+0.12*nL.r);
    if(wall){
      float dh = fract(h*7.7); if(dh>0.45 && h<0.70) col *= 1.0+0.10*(dlLine(uv.x, 0.30, 0.075)-0.4);
      float sk = 1.0-smoothstep(0.13,0.15, storeyY-0.02); col = mix(col, vec3(0.80,0.77,0.70), sk*step(0.0,storeyY));
      col *= 1.0-0.35*(smoothstep(0.13,0.145,storeyY)-smoothstep(0.16,0.19,storeyY));
    }
    bump = (nS.gb-0.5)*0.18; ro = 0.93;
  } else if(m == 3){                              // FLOOR: oak planks, terrazzo or checker tile by storey
    float h = dlHash(floor(vSt.x*1.37+0.5)+4.0+vNb*5.0); if(vNb > 0.5) h *= 0.8;
    if(h < 0.5){
      float id = floor(uv.y/0.19), k = dlHash2(vec2(id, floor(uv.x/2.1 + dlHash(id)*3.0)));
      vec4 g = texture2D(uNoise, vec2(uv.x*0.16, uv.y*2.1));
      col = mix(vec3(0.40,0.235,0.125), vec3(0.62,0.41,0.235), k)*(0.82+0.30*g.b);
      col *= 1.0-0.5*max(dlLine(uv.y,0.19,0.006), 0.0); ro = 0.52;
    } else if(h < 0.78){
      vec4 a2 = texture2D(uAgg, uv*0.95);
      col = mix(vec3(0.72,0.69,0.63), mix(vec3(0.42,0.36,0.33), vec3(0.80,0.56,0.42), a2.a), a2.b*0.75);
      col *= 1.0-0.35*max(dlLine(uv.x,1.2,0.008), dlLine(uv.y,1.2,0.008)); ro = 0.38;
    } else {
      vec2 q = floor(uv/0.6); float ck = mod(q.x+q.y,2.0); ck = mix(ck, 0.5, clamp(fwidth(uv.x)*1.6-0.3,0.0,1.0));
      col = mix(vec3(0.27,0.36,0.36), vec3(0.80,0.77,0.69), ck)*(0.9+0.15*nS.g);
      col *= 1.0-0.3*max(dlLine(uv.x,0.6,0.006), dlLine(uv.y,0.6,0.006)); ro = 0.35;
    }
    col *= 0.86+0.2*nL.g;
  } else if(m == 4){                              // ROOF: ballast gravel over bitumen sheets, puddle stains
    if(wall) { col = uExt*0.9*(0.9+0.2*nS.g); }
    else {
      vec4 a2 = texture2D(uAgg, uv*0.8+0.3);
      vec3 grv = mix(vec3(0.42,0.40,0.37), vec3(0.62,0.58,0.52), a2.a)*(0.70+0.42*a2.b);
      vec3 bit = vec3(0.20,0.205,0.215)*(0.85+0.3*nS.g);
      float p = smoothstep(0.42,0.60, nL.r*0.7+nS.r*0.3);
      col = mix(bit, grv, p); col *= 1.0-0.35*(1.0-p)*dlLine(uv.x,1.6,0.015);
      bump = (a2.rg*2.0-1.0)*0.9*p; ro = mix(0.55,0.95,p);
    }
  } else if(m == 11){                             // BRICK: running bond, per brick tint, raked mortar
    vec2 b = vec2(uv.x/0.32, uv.y/0.115); float row = floor(b.y); b.x += 0.5*mod(row,2.0);
    float k = dlHash2(vec2(floor(b.x), row)), aa = fwidth(b.y);
    vec2 f = abs(fract(b)-0.5); float mo = max(smoothstep(0.5-0.05-aa*0.5, 0.5-0.02, f.x), smoothstep(0.5-0.13-aa*0.5, 0.5-0.05, f.y));
    float fade = clamp(1.6-aa*1.8, 0.0, 1.0); mo = mix(0.22, mo, fade); k = mix(0.5, k, fade*0.85+0.15*0.0);
    vec3 br = mix(vec3(0.36,0.125,0.075), vec3(0.62,0.27,0.155), k); br = mix(br, vec3(0.24,0.12,0.10), step(0.88,k)*fade);
    col = mix(br*(0.78+0.4*nS.g), vec3(0.62,0.56,0.48), mo*0.75)*(0.84+0.28*nL.r);
    float st = smoothstep(0.55,0.8, texture2D(uNoise, vec2(uv.x*0.4, uv.y*0.03)).g); col *= 1.0-0.25*st;
    bump = (nS.gb-0.5)*0.6 + vec2(0.0, (fract(b.y)-0.5)*mo*fade*1.2); ro = 0.92;
  } else if(m == 6){                              // ACC: accent paint, slightly sun bleached
    col = uAcc*(0.86+0.24*nL.r)*(0.94+0.12*nS.g); col = mix(col, vec3(dot(col,vec3(0.4))), 0.10+0.25*smoothstep(0.6,0.9,nL.b));
    if(wall) col *= 1.0-0.35*dlLine(uv.x, 1.5, 0.012); ro = 0.62;
  } else if(m == 7){ col = vec3(0.055,0.062,0.068)*(0.9+0.3*nS.g); ro = 0.42; me = 0.55; }
  else if(m == 8){ col = mix(vec3(0.115,0.135,0.14), vec3(0.36,0.19,0.10), smoothstep(0.62,0.80,nS.r)*0.5); ro = 0.5; me = 0.4; }
  else if(m == 9){ vec4 g = texture2D(uNoise, vec2(uv.x*2.4, uv.y*0.16)); col = mix(vec3(0.30,0.155,0.075), vec3(0.50,0.29,0.15), g.g)*(0.8+0.3*g.b); ro = 0.55; }
  else if(m == 12){                               // STEEL: cut pieces, plates and shells, same paint as the profiles in steelMaterial.js
    col = uSteel*(0.84+0.26*nL.r)*(0.93+0.14*nS.g); float ru = smoothstep(0.66,0.80, nL.b*0.55+nS.r*0.45); col = mix(col, vec3(0.20,0.075,0.030)*(0.7+0.6*nS.g), ru*0.5);
    vec2 e = vec2(abs(fract(uv.x/1.5)-0.5)*1.5, abs(fract(uv.y/1.5)-0.5)*1.5); float px = fwidth(uv.x)+fwidth(uv.y), fr = 1.0-smoothstep(0.012,0.035,px);
    col *= 1.0-0.4*(1.0-smoothstep(0.006,0.012+px,0.75-max(e.x,e.y)))*fr; vec2 rv = (fract(uv/0.15)-0.5)*0.15; float r = length(rv), on = step(0.60,max(e.x,e.y))*step(max(e.x,e.y),0.735)*(1.0-smoothstep(0.018,0.021+px,r))*fr;
    col = mix(col, uSteel*0.8+0.07, on); bump = rv/0.018*on*0.8; ro = 0.55+0.2*ru; me = 0.15;
  } else {                                          // SIGN / awning canvas
    float s = abs(rn.y) > 0.15 && abs(rn.y) < 0.97 ? smoothstep(-0.02,0.02, abs(fract(uv.x/0.9)-0.5)-0.25) : 0.0;
    col = mix(uAcc*1.15, vec3(0.88,0.84,0.76), s)*(0.9+0.15*nS.g); ro = 0.7;
  }

  #ifdef DL_CUT
  { // pores, sand grains and hairline scuffs that only exist for a lens this close (mip-mapped away beyond ~10 m)
    vec4 d1 = texture2D(uAgg, uv*2.9+0.17), d2 = texture2D(uNoise, uv*5.3); float near = uClose*(1.0-clamp(fwidth(uv.x)*70.0+fwidth(uv.y)*70.0-0.35,0.0,1.0));
    bool rough = m == 0 || m == 1 || m == 5 || m == 4 || m == 11; float g = rough ? 1.0 : 0.45;
    col *= 1.0 + near*g*((d2.b-0.5)*0.34 + (d2.a-0.5)*0.22);
    if(m == 1 || m == 5){ float pore = smoothstep(0.80,0.97, d1.a)*smoothstep(0.35,0.9,d1.b); col *= 1.0-near*0.50*pore; bump += near*(d1.rg*2.0-1.0)*(0.16+0.9*pore); }
    else if(m == 0) { col *= 1.0+near*(d1.b-0.45)*0.30*(0.6+d1.a); bump += near*(d1.rg*2.0-1.0)*0.85; }
    else bump += near*g*((d2.gb-0.5)*0.7);
  }
  #endif

  // ---- damage: a network of real, connected cracks that opens region by region. Only damage drives it (never momentary stress), so cracks
  // only ever grow, and they are thin lines in a darker shade of the same finish: from afar the surface keeps its colour.
  float dmg = clamp(vK.z, 0.0, 1.0);
  if((m < 7 || m == 11) && dmg > 0.02){
    vec2 cu = uv*0.115 + (nL.rg-0.5)*0.16 + (nS.gb-0.5)*0.022; float rg = texture2D(uNoise, uv*0.083+vec2(0.31,0.77)).g*0.55 + nL.b*0.45;
    vec4 cr = texture2D(uCrack, cu, -1.0), cf = texture2D(uCrack, cu*2.6+0.37, -1.0);
    float a = smoothstep(0.0, 0.22, dmg*1.05 - 0.10 - (rg-0.30)*1.35), b2 = smoothstep(0.0, 0.25, dmg*1.05 - 0.52 - (rg-0.30)*1.2);   // main cracks first, a finer net only where it is really broken
    float w1 = 0.034*a*(0.35+1.1*nS.r), w2 = 0.026*b2, f1 = max(fwidth(cr.r), 0.006), f2 = max(fwidth(cf.r), 0.008);
    float l1 = (1.0-smoothstep(w1, w1+f1*1.2, cr.r))*min(1.0, w1*4.0/f1)*step(0.001,a), l2 = (1.0-smoothstep(w2, w2+f2*1.2, cf.r))*min(1.0, w2*2.8/f2)*step(0.001,b2);
    float ln = max(l1, l2*0.7); col *= 1.0-0.72*ln; bump += (cr.rg-0.5)*ln*0.8;
  }
  // finish stays even: no soot, no dust coat, nothing that gives away what is about to fall
  float heat = max(vK.w-1.0, 0.0);

  // ---- cheap ambient occlusion: storey junctions, interior depth, ground contact ----
  float ao = 1.0;
  {
    float inside = vIn*mix(1.0, 0.72, uClose);
    if(m == 2 || m == 5 || m == 3 || m == 6){
      ao *= mix(1.0, 0.52, inside);
      if(wall) ao *= mix(0.62,1.0, smoothstep(0.0,0.75,storeyY))*mix(0.55,1.0, smoothstep(0.0,0.8,hs-storeyY));
      else if(rn.y < 0.0) ao *= 0.80;
    } else if(m == 0) ao *= mix(1.0,0.72,inside);
    if(m == 1 || m == 11) ao *= wall ? 1.0 : (rn.y<0.0 ? 0.55 : 1.0);
  }
  // all of this is tied to where a piece was BUILT: it keeps exactly the same tone while it breaks, falls and lies in the heap
  ao *= mix(0.70, 1.0, smoothstep(0.0, 1.6, vRest.y));
  dlEm = heat > 0.0 ? dlHeat(clamp(heat*(1.12 - 0.9*(1.0-heat)*nL.g - 0.25*nS.b*(1.0-heat)), 0.0, 1.0)) : vec3(0.0);
  dlAO = ao; dlBump = bump; dlRo = ro; dlMe = me;
  diffuseColor.rgb = col;
}
`;

/** cut=true adds the close-up cutaway (needs discard) and the fine 2 m detail layer; the far variant stays discard-free */
export function makeChunkMaterial(cut = false) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); if (cut) mat.defines = { ...mat.defines, DL_CUT: 1 };
  mat.customProgramCacheKey = () => 'dlchunk' + cut;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uBodyTex', 'uChunkTex', 'uMetaTex', 'uNoise', 'uAgg', 'uCrack', 'uExt', 'uAcc', 'uInt', 'uSteel', 'uClose', 'uPivot',
      'uFogCol', 'uFogSun', 'uFog', 'uLoad', 'uSunDir', 'uCityShadow', 'uCityShadowM', 'uScan', 'uPxScale', 'uSink'));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${CHUNK_VERT} uniform float uPxScale;
      varying vec3 vRest; varying vec2 vUV; varying vec3 vDlW; flat varying vec4 vK; flat varying vec3 vSt; flat varying vec3 vRN; flat varying vec3 dlWN; flat varying vec3 vT; varying float vIn, vLoose; flat varying float vNb;`)
      .replace('#include <beginnormal_vertex>', `
      vec3 dlP, dlN; dlChunk(dlP, dlN); vec3 objectNormal = dlN;
      if(dlHide() || dlmeta.w < uScan) dlP = vec3(0.0, -50.0, 0.0);
      vec3 rn = normalize(aN.xyz);
      vec3 tU = abs(rn.y) > 0.92 ? vec3(1.0,0.0,0.0) : normalize(cross(vec3(0.0,1.0,0.0), rn)); vec3 tV = cross(rn, tU);
      if(rn.y > 0.92) tV = -tV;
      vUV = vec2(dot(position,tU), dot(position,tV)); vRest = position; vDlW = dlP; dlWN = dlN; vRN = rn;
      vK = vec4(float(dlmat), dlc0.y, dlc0.z, dlc1.w); vSt = vec3(dlmeta.xy, step(1.5, aC.w)); vIn = aC.z*0.001; vNb = max(dlmeta.z-99.0, 0.0); vLoose = smoothstep(1.5, 9.0, dlMoved);
      vT = (viewMatrix*vec4(dlQ(dlB0(int(dlc0.x+0.5)), tU),0.0)).xyz;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = dlP;')
      // Faces inside intact joints (aC.w, see chunks.js) are often seen edge-on: their depth slope is so steep that the sample position error
      // within one pixel lets them win against the surface above the joint (bright dashes). Push them back by about one pixel's worth of slope.
      .replace('#include <project_vertex>', `#include <project_vertex>
      if(mod(aC.w, 2.0) > 0.5){ float nv = abs(dot(dlN, normalize(cameraPosition-dlP))), bkd = 0.04 + min(1.6*uPxScale*-mvPosition.z/max(nv,0.004), 4.0);
        vec4 bk = projectionMatrix*(mvPosition - vec4(0.0,0.0,bkd,0.0)); gl_Position.z = bk.z/bk.w*gl_Position.w; }`);
    s.fragmentShader = withCityShadow(s.fragmentShader).replace('#include <common>', `#include <common>
      uniform sampler2D uNoise, uAgg, uCrack; uniform vec3 uExt, uAcc, uInt, uSteel, uSunDir; 
      varying vec3 vRest; varying vec2 vUV; varying vec3 vDlW; flat varying vec4 vK; flat varying vec3 vSt; flat varying vec3 vRN; flat varying vec3 dlWN; flat varying vec3 vT; varying float vIn, vLoose; flat varying float vNb;
      float dlAO, dlRo, dlMe; vec2 dlBump; vec3 dlEm;
      ${UTIL}${FOG_PARS}${CITY_SHADOW}${CUT}${HEAT}`)
      .replace('#include <color_fragment>', fragSurface)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += dlEm;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dlRo;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dlMe;')
      .replace('#include <normal_fragment_maps>', `{ vec3 T = normalize(vT), B = cross(normal, T); float k = 1.0/(1.0+length(fwidth(vUV))*9.0); normal = normalize(normal - (T*dlBump.x + B*dlBump.y)*k*0.75); }`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= dlAO*mix(vec3(1.0,0.93,0.86),vec3(1.0),dlAO); reflectedLight.indirectSpecular *= dlAO*dlAO;`)
      .replace('#include <opaque_fragment>', FOG_APPLY);
  };
  return mat;
}

/** shadow caster with the same transform */
export function makeChunkDepth() {
  const mat = new THREE.MeshDepthMaterial();
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uBodyTex', 'uChunkTex', 'uMetaTex', 'uScan'), { uSink: { value: new Float32Array(16) } });   // shadows stay where they are
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${CHUNK_VERT}`).replace('#include <begin_vertex>', 'vec3 dlN, transformed; dlChunk(transformed, dlN); if(dlHide()) transformed = vec3(0.0,-50.0,0.0);');
  };
  return mat;
}
