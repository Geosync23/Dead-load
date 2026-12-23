// Structural x-ray. Two cheap passes over the same batch, cross-faded per piece by `vS` (solidity) so nothing ever pops when a piece
// breaks off: it keeps ramp colour and treatment, turns solid as it travels, and only pales once its stress has drained away.
//   solid : columns, load bearing walls and anything heavily utilised, opaque, with load bands streaming to the ground
//   ghost : slabs / facade as additive glass without depth writes
import * as THREE from 'three';
import { pick, RAMP, CUT, HEAT } from './glsl.js';
import { CHUNK_VERT } from './chunkMaterial.js';

const vert = ghost => /* glsl */`
${CHUNK_VERT}
uniform float uWallSolid;
varying vec3 vRest, vWN, vWP; varying float vD, vS, vMoved; flat varying vec4 vK; flat varying float vKind, vWide;
void main(){
  vec3 p, n; dlChunk(p, n);
  float packed_ = floor(aC.y + 0.5), kind = floor(packed_/16384.0); vD = (packed_ - kind*16384.0)*0.01;
  bool decor = dlmat >= 7 && dlmat <= 10;
  float S0 = (kind == 1.0 || (kind == 2.0 && uWallSolid > 0.5)) ? 1.0 : smoothstep(0.52, 0.68, dlc0.y), S = max(S0, smoothstep(0.08, 1.4, dlMoved));   // S0 is per piece: only that may cull
  bool hide = dlHide() || decor || dlmeta.w >= uScan || ${ghost ? 'S0 >= 0.999 || dlmat == 0' : '(S0 <= 0.001 && dlc0.x < 0.5)'};
  vS = S; vMoved = dlMoved;
  vRest = position; vWN = n; vWP = p; vKind = kind; vWide = step(1.5, aC.w); vK = vec4(dlc0.y, dlc0.z, dlc1.w, dlmeta.w);
  gl_Position = hide ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*viewMatrix*vec4(p,1.0);
}`;

const common = /* glsl */`
uniform float uTime, uScan;
varying vec3 vRest, vWN, vWP; varying float vD, vS, vMoved; flat varying vec4 vK; flat varying float vKind, vWide;
${RAMP}${CUT}${HEAT}
// bright pulses travelling down verticals and towards the nearest column in slabs; denser and faster with utilisation
float flow(float u){
  float s = vKind == 0.0 ? vD : vRest.y;
  float sp = mix(1.1, 5.0, clamp(u,0.0,1.2)), len = mix(3.4, 1.9, clamp(u,0.0,1.0));
  float f = fract((s + uTime*sp)/len);
  return smoothstep(0.0,0.10,f)*(1.0-smoothstep(0.10,0.62,f));
}
float pulse(float u){ return u > 0.85 ? 0.5+0.5*sin(uTime*(u>1.0?11.0:6.5)) : 0.0; }
`;

export function makeXray(ghost) {
  return new THREE.ShaderMaterial({
    uniforms: { ...pick('uBodyTex', 'uChunkTex', 'uMetaTex', 'uTime', 'uScan', 'uClose', 'uPivot', 'uSink'), uWallSolid: { value: 0 } },
    vertexShader: vert(ghost),
    fragmentShader: ghost ? /* glsl */`
      ${common}
      void main(){
        float u = vK.x; vec3 V = normalize(cameraPosition - vWP); vec3 N = normalize(vWN);
        float rim = pow(1.0-abs(dot(N,V)), 2.0), up = step(0.5, N.y);
        vec3 c = dlRamp(u);
        float a = 0.050 + 0.10*rim + 0.12*flow(u)*(1.0-smoothstep(0.02,0.8,vMoved))*smoothstep(0.03,0.4,u) + 0.30*smoothstep(0.35,0.60,u);
        a *= vKind == 0.0 ? mix(0.55,1.0,up) : 0.55; a *= 1.0-vS; if(uClose > 0.1) a *= 1.0-dlCutK(vWP, vWide);
        float scan = exp(-max(uScan - vK.w, 0.0)*0.9)*step(uScan, 200.0);
        gl_FragColor = vec4((c + vec3(0.02,0.05,0.09))*a + vec3(0.25,0.6,0.8)*scan*0.25, 1.0);
      }` : /* glsl */`
      ${common}
      void main(){
        float cov = 1.0; if(vS < 0.999){ cov = vS + (dlIGN(floor(gl_FragCoord.xy))-0.5)*0.24; if(cov < 0.05) discard; }   // smooth through MSAA coverage
        if(uClose > 0.1 && dlCut(vWP, vWide)) discard;
        float u = vK.x; vec3 V = normalize(cameraPosition - vWP); vec3 N = normalize(vWN);
        float nl = 0.62 + 0.38*max(dot(N, normalize(vec3(-0.35,0.75,0.6))), 0.0), rim = pow(1.0-abs(dot(N,V)), 2.5);
        vec3 c = dlRamp(u), col = c*nl*0.62;
        col += (c*0.95+0.03)*flow(u)*(1.0-smoothstep(0.02,0.8,vMoved))*(0.25+0.75*smoothstep(0.05,0.7,u));
        col += (c+vec3(0.04,0.10,0.16))*rim*0.6;
        col += (c*0.7+vec3(0.20,0.10,0.06))*pulse(u)*0.7;
        // cracking sparkle for damaged members
        col += vec3(1.0,0.35,0.15)*vK.y*0.35*(0.6+0.4*sin(uTime*9.0+vRest.y*3.0))*smoothstep(0.35,0.65,u);   // only on members that carry load: over calm blue it would read as pink
        float gone = smoothstep(0.05, 1.2, vMoved)*(1.0-smoothstep(0.05, 0.16, u));      // travelled AND unloaded: muted pale blue
        col = mix(col, vec3(0.23,0.32,0.41)*(0.30+0.85*max(dot(N, normalize(vec3(-0.35,0.75,0.6))),0.0)) + vec3(0.10,0.16,0.20)*rim, gone);
        col += dlHeat(clamp(vK.z-1.0, 0.0, 1.0));
        float scan = exp(-max(uScan - vK.w, 0.0)*0.9)*step(uScan, 200.0);
        gl_FragColor = vec4(col + vec3(0.5,1.0,1.2)*scan, clamp(cov,0.0,1.0));
      }`,
    ...(ghost ? { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } : { alphaToCoverage: true }),
  });
}
