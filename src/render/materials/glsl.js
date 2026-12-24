// Shared GLSL snippets and shared uniforms. Every material in the scene references the same uniform objects.
import * as THREE from 'three';
import { getTextures } from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.56, 0.80).normalize();   // from scene towards the sun

const tex = getTextures();
const c = h => new THREE.Color(h);
/** single source of truth for shared uniforms */
export const U = {
  uTime: { value: 0 },
  uLoad: { value: 0 },                 // 0 beauty .. 1 structural x-ray
  uScan: { value: -10 },               // height of the x-ray scan plane (metres)
  uNoise: { value: tex.noise }, uAgg: { value: tex.agg }, uCrack: { value: tex.crack },
  uBodyTex: { value: null }, uChunkTex: { value: null }, uMetaTex: { value: null },
  uSunDir: { value: SUN_DIR }, uSunCol: { value: new THREE.Color(1.0, 0.765, 0.52).multiplyScalar(7.6) },
  uFogCol: { value: c(0xecd9c8) }, uFogSun: { value: c(0xffe0bb) },
  uFog: { value: new THREE.Vector2(115, 430) },
  uCityShadow: { value: null }, uCityShadowM: { value: new THREE.Matrix4() },
  uCamDir: { value: new THREE.Vector4(0.7, 0.7, 0.57, 1) },   // xz: horizontal dir origin->camera, z: tan(pitch), w: enable
  uViewH: { value: 900 }, uPxScale: { value: 0.001 },        // metres per pixel per metre of depth
  uExt: { value: c(0xcfc8ba) }, uAcc: { value: c(0xc4502c) }, uInt: { value: c(0xe9e1d2) }, uSteel: { value: c(0x8f3f2c) },
  uClose: { value: 0 }, uPivot: { value: new THREE.Vector3() }, uGroundAO: { value: null },
  uSink: { value: new Float32Array(16) },                    // how far each neighbour is lowered while it blocks the view
  uCell: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 1e3, 0, 1e3)) },   // panel grid of each neighbour: x origin, pitch, z origin, pitch
  uFoot: { value: new THREE.Vector2(8, 8) }, uTopY: { value: 20 }, uMass: { value: 1 },
};

export const pick = (...names) => Object.fromEntries(names.map(n => [n, U[n]]));

/** quaternion helpers + data texture fetch */
export const SLOT = /* glsl */`
uniform highp sampler2D uBodyTex; uniform highp sampler2D uChunkTex;
vec3 dlQ(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
vec4 dlB0(int s){ return texelFetch(uBodyTex, ivec2((s&63)*2, s>>6), 0); }
vec4 dlB1(int s){ return texelFetch(uBodyTex, ivec2((s&63)*2+1, s>>6), 0); }
vec4 dlC0(int c){ return texelFetch(uChunkTex, ivec2((c&127)*2, c>>7), 0); }
vec4 dlC1(int c){ return texelFetch(uChunkTex, ivec2((c&127)*2+1, c>>7), 0); }
`;

/** atmosphere: gradient sky with sun glow and soft streaky clouds, used by the dome, glass and the env map */
export const SKY = /* glsl */`
uniform vec3 uSunDir; uniform sampler2D uNoise;
vec3 dlSky(vec3 d, float clouds){
  float h = max(d.y, 0.0), s = max(dot(d, uSunDir), 0.0);
  float side = dot(normalize(d.xz+1e-4), normalize(uSunDir.xz))*0.5+0.5;
  vec3 hor = mix(vec3(0.86,0.70,0.62), vec3(1.18,0.86,0.56), side);
  vec3 mid = mix(vec3(0.42,0.58,0.74), vec3(0.72,0.70,0.66), side*0.6);
  vec3 zen = vec3(0.13,0.30,0.55);
  vec3 c = mix(hor, mid, smoothstep(0.0,0.22,h)); c = mix(c, zen, smoothstep(0.12,0.85,h));
  if(clouds>0.0 && d.y>0.015){
    vec2 p = d.xz/(d.y+0.16);
    float n = texture2D(uNoise, p*vec2(0.10,0.17)+0.13).r*0.62 + texture2D(uNoise, p*vec2(0.31,0.52)).g*0.38;
    float m = smoothstep(0.50,0.74,n)*smoothstep(0.02,0.20,d.y);
    float lit = texture2D(uNoise, (p+uSunDir.xz*0.35)*vec2(0.10,0.17)+0.13).r;
    vec3 cc = mix(vec3(1.25,1.0,0.80), vec3(0.62,0.58,0.64), smoothstep(0.35,0.8,lit)*0.75);
    c = mix(c, cc, m*0.8*clouds);
  }
  c += vec3(1.0,0.62,0.28)*(pow(s,6.0)*0.32 + pow(s,48.0)*0.7);
  return c;
}
`;

/** fog + x-ray dimming, applied to the final linear colour of all scenery */
export const FOG_PARS = /* glsl */`
uniform vec3 uFogCol, uFogSun; uniform vec2 uFog; uniform float uLoad;
vec3 dlFog(vec3 col, vec3 wp, vec3 toSunDir){
  float r = length(wp.xz);
  float f = smoothstep(uFog.x, uFog.y, r); f = 1.0-pow(1.0-f, 1.6);
  f *= mix(1.0, 0.62, smoothstep(10.0, 90.0, wp.y));
  vec3 vd = normalize(wp - cameraPosition);
  float s = max(dot(normalize(vd.xz+1e-5), normalize(toSunDir.xz)), 0.0);
  col = mix(col, mix(uFogCol, uFogSun, s*s), f);
  // x-ray: the world becomes a quiet slate-blue print
  float l = dot(col, vec3(0.25,0.6,0.15));
  vec3 slate = mix(vec3(0.010,0.020,0.036), vec3(0.075,0.125,0.180), smoothstep(0.0,1.3,l));
  slate = mix(slate, vec3(0.030,0.052,0.080), f*0.8);
  return mix(col, slate, uLoad*0.97);
}
`;

/** long-range static shadows: rendered exactly once from the scenery */
export const CITY_SHADOW = /* glsl */`
uniform highp sampler2DShadow uCityShadow; uniform mat4 uCityShadowM;
float dlCityShadow(vec3 wp, vec3 n){
  vec3 c = (uCityShadowM*vec4(wp + n*0.35, 1.0)).xyz;
  if(c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0||c.z>1.0) return 1.0;
  c.z -= 0.0009;
  const float t = 0.9/2048.0;
  return 0.25*(texture(uCityShadow, c+vec3(-t,-t*0.4,0.)) + texture(uCityShadow, c+vec3(t*0.4,-t,0.)) + texture(uCityShadow, c+vec3(t,t*0.4,0.)) + texture(uCityShadow, c+vec3(-t*0.4,t,0.)));
}
`;

export const UTIL = /* glsl */`
float dlHash(float n){ return fract(sin(n*12.9898)*43758.5453); }
float dlHash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
// anti-aliased repeating line: period p, half width w. fades out instead of aliasing when far away
float dlLine(float x, float p, float w){ float a = fwidth(x); float f = abs(fract(x/p+0.5)-0.5)*p; float e = max(w, a*0.6); return (1.0-smoothstep(e-a*0.5, e+a, f))*min(1.0, w/e); }
`;

/** close-up cutaway: everything between the lens and the pivot, inside a widening cone (wide = 1 for upright elements, 0 for floors and furniture; keep in step with hidden() in sim.js), dissolves in a fine dither */
export const CUT = /* glsl */`
uniform vec3 uPivot; uniform float uClose;
float dlCutK(vec3 wp, float wide){
  vec3 ax = uPivot - cameraPosition; float L = length(ax); ax /= L; vec3 v = wp - cameraPosition; float a = dot(v, ax), r = length((v - ax*a)*vec3(1.0,1.45,1.0));
  float R = 0.35 + a*mix(0.13, 0.36, wide), edge = 0.22 + 0.05*a;
  float side = 1.0 - smoothstep(R - edge, R, r), front = 1.0 - smoothstep(L - 1.05, L - 0.65, a);
  return side*front*smoothstep(0.15, 0.55, uClose);
}
float dlIGN(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
bool dlCut(vec3 wp, float wide){ float k = dlCutK(wp, wide); return k > 0.0 && dlIGN(floor(gl_FragCoord.xy)) < k*1.02; }
`;
/** glow colour for scorch channel 1..2 (thermal lance) */
export const HEAT = /* glsl */`
vec3 dlHeat(float h){ vec3 c = mix(vec3(0.0), vec3(0.75,0.035,0.004), smoothstep(0.02,0.22,h)); c = mix(c, vec3(3.4,0.62,0.05), smoothstep(0.25,0.60,h)); return mix(c, vec3(8.0,4.6,1.7), smoothstep(0.62,1.0,h)); }
`;

/** perceptual utilisation ramp, follows the HUD legend. A healthy frame (~.3-.45) stays calm blue-teal, .6 yellow, .75 orange, .9 red, 1+ white hot */
export const RAMP = /* glsl */`
vec3 dlRamp(float u){
  vec3 c = mix(vec3(0.010,0.050,0.34), vec3(0.008,0.40,0.42), smoothstep(0.0,0.30,u));
  c = mix(c, vec3(1.10,0.76,0.055), smoothstep(0.44,0.60,u));
  c = mix(c, vec3(1.30,0.30,0.012), smoothstep(0.61,0.76,u));
  c = mix(c, vec3(1.45,0.045,0.012), smoothstep(0.78,0.90,u));
  c = mix(c, vec3(2.7,1.45,1.05), smoothstep(0.94,1.04,u));
  return c;
}
`;

/** Common post-lighting hook used by patched standard materials: static shadow, fog and x-ray dimming. */
export const FOG_APPLY = /* glsl */`
#include <opaque_fragment>
gl_FragColor.rgb = dlFog(gl_FragColor.rgb, vDlW, uSunDir);
`;
/** multiplies the sun by the static city shadow. three calls getShadow for light 0: we wrap directLight colour. */
export function withCityShadow(frag) {
  return frag.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= dlCityShadow(vDlW, dlWN);'));
}
