// Structural steel: skinning in the vertex shader, paint / bolts / flaking / torn edges / load view in the fragment shader.
//
// Every vertex knows the piece it belongs to (own), the piece across the nearest joint (other) and how far it sits from that joint. Close to a
// joint the axis follows a quadratic curve through both pieces, and the cross-section turns gradually, so a hinge looks like bent steel.
// No triangle ever spans a joint: both sides own a ring there. Intact they coincide, torn each stays with its own piece.
import * as THREE from 'three';
import { pick, U, SLOT, FOG_PARS, CITY_SHADOW, UTIL, CUT, HEAT, RAMP, withCityShadow } from './glsl.js';

export const STEEL_TEX = 128;                                   // width of the joint state texture

const VERT = /* glsl */`
attribute vec4 aO;      // cross-section offset from the axis /2 m, coordinate across the face /2 m
attribute vec4 aN;      // normal, face code
attribute vec4 aD;      // unit direction: member = from the joint into the own piece, brace = first to second end;  w: ambient cover
attribute vec4 aI;      // own chunk, other chunk, joint, 0 member / 1 brace
attribute vec3 aT;      // member: distance to joint, half length of the bending zone (0: none), distance to the member end | brace: 0..1 along, rest length, 0/1 which half
uniform highp sampler2D uJoint; uniform float uScan;
${SLOT}
varying vec3 vRest, vDlW, dlWN; varying vec4 vS; varying vec4 vF; flat varying vec4 vK; varying float vUtil;
vec3 dlP, dlN; bool dlGone;
struct Pose { vec4 q; vec3 t, o; float alive, util, heat, slot; };
Pose poseOf(float c){ int i = int(c+0.5); vec4 a = dlC0(i), b = dlC1(i); int s = int(a.x+0.5); vec4 q = dlB0(s), t = dlB1(s); return Pose(q, t.xyz, b.xyz, a.w > 0.5 && a.w < 1.5 ? 1.0 : 0.0, a.y, max(b.w-1.0,0.0), a.x); }
vec3 at(Pose p, vec3 r){ return dlQ(p.q, r+p.o)+p.t; }
vec4 arc(vec3 a, vec3 b){ float d = dot(a,b); if(d < -0.999) return vec4(0.0,0.0,0.0,1.0); return normalize(vec4(cross(a,b), 1.0+d)); }
vec4 qm(vec4 a, vec4 b){ return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz), a.w*b.w-dot(a.xyz,b.xyz)); }
float h1(float n){ return fract(sin(n*91.345)*47453.5453); }
void dlSteel(){
  vec3 off = aO.xyz*2.0, ax = position, n = normalize(aN.xyz), D = aD.xyz; vec4 st = texelFetch(uJoint, ivec2(int(aI.z+0.5)&${STEEL_TEX - 1}, int(aI.z+0.5)>>${Math.log2(STEEL_TEX)}), 0);
  Pose A = poseOf(aI.x), B = A; vRest = ax+off; dlGone = A.alive < 0.5; float bend = st.g*0.35, torn = 0.0, near = 1.0, edge = 9.0; vUtil = A.util;
  bool two = aI.w > 0.5 || aT.y > 0.0; if(two) B = poseOf(aI.y);
  if(!two || (A.slot == B.slot && aI.w < 0.5 && st.r < 0.5 && B.alive > 0.5)){                     // both pieces on one body: plain rigid member
    dlP = at(A, ax+off); dlN = dlQ(A.q, n); if(aT.y > 0.0){ near = clamp(aT.x/aT.y,0.0,1.0); vUtil = mix((A.util+B.util)*0.5, A.util, near); }
  } else if(aI.w < 0.5){                                                                            // column / beam
    vec3 J = ax-D*aT.x, ja = at(A,J), jb = at(B,J); float gap = distance(ja,jb); near = clamp(aT.x/aT.y,0.0,1.0); float e = 1.0-near;
    vec4 qb = dot(A.q,B.q) < 0.0 ? -B.q : B.q; float ang = 2.0*acos(clamp(dot(A.q,qb),0.0,1.0));
    torn = max(st.r, max(step(1.1,gap), step(B.alive,0.5))); vUtil = mix((A.util+B.util)*0.5, A.util, near);
    if(torn < 0.5){
      float x = 0.5+0.5*near; vec3 P0 = at(B, J-D*aT.y), P1 = (ja+jb)*0.5, P2 = at(A, J+D*aT.y), c = (1.0-x)*(1.0-x)*P0+2.0*x*(1.0-x)*P1+x*x*P2;
      vec4 q = normalize(mix(qb, A.q, x)); bend = max(bend*e, clamp(ang*2.6,0.0,1.0)*e);
      off *= 1.0+0.14*clamp(ang*1.4,0.0,1.0)*e*e*sin(aO.w*40.0+aI.z);                               // flanges ripple over the hinge
      float pull = smoothstep(0.05,0.7,gap)*e; off *= 1.0-0.45*pull*e; bend = max(bend, pull);            // a hinge that is being drawn out gets thinner before it goes
      dlP = c+dlQ(q,off); dlN = dlQ(q,n);
    } else {                                                                                        // stretched, necked and curled towards the tear
      float r = h1(aI.z+floor(aO.w*37.0)*3.1+aI.x*0.37), e2 = e*e; bend = e; edge = aT.x+e2*(0.05+0.10*r);
      off *= 1.0-0.20*e2; vec3 side = normalize(cross(D, abs(D.y) > 0.9 ? vec3(1.0,0.0,0.0) : vec3(0.0,1.0,0.0)));
      vec3 curl = side*(h1(aI.z+aI.x)-0.5)*0.34+cross(D,side)*(h1(aI.z*1.7+aI.x)-0.5)*0.34; off += (curl*aT.y*0.8+normalize(off+1e-4)*(r-0.5)*0.10)*e2;
      dlP = at(A, ax-D*e2*(0.05+0.10*r)+off); dlN = dlQ(A.q, normalize(n+D*0.25*e2*(r-0.5)));
    }
  } else {                                                                                          // brace: bar between two pieces
    float f = aT.x, L = aT.y; vec3 pa = at(A, ax-D*f*L), pb = at(B, ax+D*(1.0-f)*L); vec3 v = pb-pa; float d = length(v), k = d/max(L,0.01);
    torn = max(st.r, max(step(1.30,k)+step(k,0.35), max(step(A.alive,0.5), step(B.alive,0.5))));
    vec3 side = abs(D.y) > 0.9 ? vec3(1.0,0.0,0.0) : normalize(cross(D, vec3(0.0,1.0,0.0))); vUtil = mix(A.util,B.util,f);
    vec4 qb = dot(A.q,B.q) < 0.0 ? -B.q : B.q;
    if(torn < 0.5){
      vec4 q = normalize(mix(A.q, qb, f)); vec3 dir = v/max(d,1e-3), dr = dlQ(q, D), bow = dlQ(q, side); float am = L*0.55*sqrt(max(0.0,1.0-k-0.002)); bend = max(bend, clamp((1.0-k)*14.0,0.0,1.0)*sin(3.14159*f)); if(h1(aI.z) < 0.5) am = -am;
      q = qm(arc(normalize(dr), dir), q); dlP = pa+v*f+bow*am*sin(3.14159*f)+dlQ(q,off); dlN = dlQ(q,n); dlGone = false;
    }
  }
  if(aI.w > 0.5 && torn > 0.5){                                                                     // two stubs, each drooping from its own gusset; aT.z tells the half
    float f = aT.x, L = aT.y; bool half2 = aT.z > 0.5; Pose H = A; if(half2) H = B; float g = half2 ? (1.0-f)*2.0 : f*2.0, e2 = g*g; dlGone = H.alive < 0.5; bend = g; edge = (1.0-g)*L*0.5;
    vec3 side = abs(D.y) > 0.9 ? vec3(1.0,0.0,0.0) : normalize(cross(D, vec3(0.0,1.0,0.0))); dlP = at(H, ax+off*(1.0-0.2*e2)+side*(h1(aI.z+float(half2)*3.0)-0.5)*0.45*e2*L*0.5); dlP.y -= 0.16*e2*L*0.5; dlN = dlQ(H.q,n);
  }
  vDlW = dlP; dlWN = dlN; vS = vec4(aO.w*2.0, aI.w > 0.5 ? min(aT.x,1.0-aT.x)*aT.y : aT.z, edge, torn); vF = vec4(bend, abs(aD.w), A.heat*(aI.w > 0.5 ? 0.0 : 1.0)*(torn > 0.5 ? 1.0-smoothstep(0.05,0.60,aT.x) : 1.0), distance(dlP, vRest)); vK = vec4(floor(aN.w*127.0+0.5), aI.z, aI.w, 0.0);
}
`;

const FRAG = /* glsl */`
{
  if(uClose > 0.1 && dlCut(vDlW, 1.0)) discard;
  float code = vK.x; vec2 uv = vec2(vS.x, abs(dlWN.y) > 2.0 ? 0.0 : vRest.y+vRest.x*0.73+vRest.z*0.91);
  if(vS.w > 0.5){                                       // ragged tear: long and short teeth, thin fibres
    float t1 = texture2D(uNoise, vec2(vS.x*1.9+vK.y*0.137, vK.y*0.31)).g, t2 = texture2D(uNoise, vec2(vS.x*9.0+vK.y*0.07, 0.4)).b; if(vS.z < smoothstep(0.30,0.72,t1)*0.20+t2*0.05-0.03) discard;
  }
  vec4 nL = texture2D(uNoise, uv*0.09+vK.y*0.011), nS = texture2D(uNoise, uv*0.83), nF = texture2D(uNoise, uv*2.7+0.31);
  vec3 col = uPaint*(0.84+0.26*nL.r)*(0.93+0.14*nS.g); float ro = 0.52+0.16*nS.g, me = 0.12; vec2 bump = (nF.gb-0.5)*0.10;
  float px = fwidth(vS.x)+fwidth(vS.y), far = 1.0-smoothstep(0.010,0.030,px);
  // bolted connection: a cover plate over the last hand's breadth of the member with two rows of bolts
  if(code < 1.5 && vK.z < 0.5){
    float d = vS.y, in_ = 1.0-smoothstep(0.335,0.335+max(px,0.004),d); col *= 1.0+0.07*in_; col *= 1.0-0.45*(1.0-smoothstep(0.004,0.010+px,abs(d-0.337)))*far;
    vec2 b = vec2(abs(vS.x)-uRow, (fract(d/0.095)-0.5)*0.095); float r = length(b), bolt = in_*step(d,0.332)*(1.0-smoothstep(0.017,0.019+px,r)), sh = in_*(1.0-smoothstep(0.017,0.030+px,length(b+vec2(0.004,0.005))));
    col *= 1.0-0.45*sh*(1.0-bolt)*far; col = mix(col, uPaint*0.72+vec3(0.10), bolt*far); bump += b/0.018*bolt*far*0.8; ro = mix(ro,0.40,bolt*far); me = mix(me,0.5,bolt*far); }
  if(code > 1.5){ vec2 b = (fract(vS.xy/0.13+0.5)-0.5)*0.13; float r = length(b), bolt = (1.0-smoothstep(0.018,0.020+px,r))*far; col *= 0.96-0.4*(1.0-smoothstep(0.018,0.032+px,r))*(1.0-bolt)*far; col = mix(col, uPaint*0.72+vec3(0.10), bolt); bump += b/0.018*bolt*0.8; }   // gusset and end plates
  // weathering: light rust in the mottles, always there, never driven by load
  float rust = smoothstep(0.66,0.80, nL.b*0.55+nS.r*0.45); col = mix(col, vec3(0.20,0.075,0.030)*(0.7+0.6*nF.g), rust*0.55); ro += rust*0.25;
  // paint cannot follow the strain: it flakes where the steel really bends and leaves mill scale and bright metal
  float bd = vF.x; if(bd > 0.03){ float k = nS.b*0.55+nF.g*0.45, fl = smoothstep(0.76-0.52*bd, 0.80-0.50*bd, k), rim = fl*(1.0-smoothstep(0.80-0.50*bd,0.86-0.50*bd,k)), ly = smoothstep(0.30,0.75,texture2D(uNoise, vec2((vS.x+uv.y)*3.1,(vS.x-uv.y)*0.35)+0.17).g);   // slip lines run at 45 degrees
    vec3 bare = mix(vec3(0.115,0.120,0.130), vec3(0.42,0.41,0.40), smoothstep(0.45,0.9,bd)*ly*0.75+0.15*nF.b); col = mix(col, bare, fl); col *= 1.0+0.35*rim; ro = mix(ro,0.38,fl); me = mix(me,0.70,fl); bump += (nF.rg-0.5)*0.6*bd; }
  float lip = vS.w*(1.0-smoothstep(0.02,0.16,vS.z)); col = mix(col, vec3(0.50,0.49,0.47)*(0.7+0.5*nF.g), lip*0.9); me = mix(me,0.85,lip); ro = mix(ro,0.34,lip);
  if(!gl_FrontFacing) col *= 0.35;
  dlEm = vF.z > 0.01 ? dlHeat(clamp(vF.z*(1.12-0.5*(1.0-vF.z)*nL.g),0.0,1.0)) : vec3(0.0); dlAO = vF.y*mix(0.75,1.0,smoothstep(0.0,1.5,vRest.y)); dlRo = ro; dlMe = me; dlBump = bump; diffuseColor.rgb = col;
}
`;

const XRAY = /* glsl */`
#include <opaque_fragment>
if(vRest.y < uScan){                                     // same language as xrayMaterial.js: ramp colour, load running to the ground, pulse when critical
  float u = vUtil; vec3 V = normalize(cameraPosition-vDlW), N = normalize(dlWN); float nl = 0.62+0.38*max(dot(N,normalize(vec3(-0.35,0.75,0.6))),0.0), rim = pow(1.0-abs(dot(N,V)),2.5);
  float sp = mix(1.1,5.0,clamp(u,0.0,1.2)), len = mix(3.4,1.9,clamp(u,0.0,1.0)), f = fract((vRest.y+uTime*sp)/len), fl = smoothstep(0.0,0.10,f)*(1.0-smoothstep(0.10,0.62,f));
  vec3 c = dlRamp(u), col = c*nl*0.62+(c*0.95+0.03)*fl*(1.0-smoothstep(0.02,0.8,vF.w))*(0.25+0.75*smoothstep(0.05,0.7,u))+(c+vec3(0.04,0.10,0.16))*rim*0.6; if(u > 0.85) col += (c*0.7+vec3(0.20,0.10,0.06))*(0.5+0.5*sin(uTime*(u>1.0?11.0:6.5)))*0.7;
  float gone = smoothstep(0.05,1.2,vF.w)*(1.0-smoothstep(0.05,0.16,u)); col = mix(col, vec3(0.23,0.32,0.41)*(0.30+0.85*max(dot(N,normalize(vec3(-0.35,0.75,0.6))),0.0))+vec3(0.10,0.16,0.20)*rim, gone);   // travelled and unloaded: muted, like fallen concrete
  gl_FragColor.rgb = col+dlHeat(clamp(vF.z,0.0,1.0))+vec3(0.5,1.0,1.2)*exp(-max(uScan-vRest.y,0.0)*0.9)*step(uScan,200.0);
} else gl_FragColor.rgb = dlFog(gl_FragColor.rgb, vDlW, uSunDir);
`;

export function makeSteelMaterial() {
  const own = { uJoint: { value: null }, uPaint: { value: new THREE.Color(0.300, 0.072, 0.040) }, uRow: { value: 0.075 } };
  const hook = (s, depth) => {
    Object.assign(s.uniforms, pick('uBodyTex', 'uChunkTex', 'uScan', 'uTime', 'uNoise', 'uFogCol', 'uFogSun', 'uFog', 'uLoad', 'uSunDir', 'uCityShadow', 'uCityShadowM', 'uClose', 'uPivot'), own);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <beginnormal_vertex>', 'dlSteel(); vec3 objectNormal = dlN;')
      .replace('#include <begin_vertex>', (depth ? 'dlSteel(); ' : '') + 'vec3 transformed = dlGone ? vec3(0.0,-60.0,0.0) : dlP;');
    if (depth) return;
    s.fragmentShader = withCityShadow(s.fragmentShader).replace('#include <common>', `#include <common>
      uniform sampler2D uNoise; uniform vec3 uSunDir, uPaint; uniform float uTime, uScan, uRow;
      varying vec3 vRest, vDlW, dlWN; varying vec4 vS; varying vec4 vF; flat varying vec4 vK; varying float vUtil; float dlAO, dlRo, dlMe; vec3 dlEm; vec2 dlBump;
      ${UTIL}${FOG_PARS}${CITY_SHADOW}${CUT}${HEAT}${RAMP}`)
      .replace('#include <color_fragment>', FRAG).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dlRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dlMe;')
      .replace('#include <normal_fragment_maps>', '{ vec3 T = normalize(cross(normal, vec3(0.31,0.87,0.38))), Bt = cross(normal,T); normal = normalize(normal+(T*dlBump.x+Bt*dlBump.y)/(1.0+length(fwidth(vRest))*40.0)); }')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += dlEm;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= dlAO; reflectedLight.indirectSpecular *= dlAO;').replace('#include <opaque_fragment>', XRAY);
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = s => hook(s, false); mat.customProgramCacheKey = () => 'dlsteel'; depth.onBeforeCompile = s => hook(s, true); depth.customProgramCacheKey = () => 'dlsteeld'; void U;
  return { mat, depth, own };
}
