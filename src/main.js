// Glue: simulation host <-> renderer, FX, audio, UI. Interpolates simulation snapshots to display rate.
import {createHost} from './sim/host.js';
import {BUILDINGS} from './sim/buildings.js';
import {createWorld} from './render/world.js';
import {createFX} from './fx/fx.js';
import {createAudio} from './audio/audio.js';
import {createUI} from './ui/ui.js';
import {MAX_SLOTS} from './sim/const.js';
import {createSession} from './session.js';
import {platform} from './platform.js';
import {U} from './render/materials/glsl.js';

const store={get(k,d){try{return localStorage.getItem(k)??d;}catch{return d;}},set(k,v){try{localStorage.setItem(k,v);}catch{}}};
const canvas=document.getElementById('view'),coarse=matchMedia('(pointer:coarse)').matches;
let quality=store.get('deadload.quality',null);if(!['low','med','high'].includes(quality))quality=coarse&&(navigator.hardwareConcurrency||4)<6?'med':'high';
let session=null,ui,fx,audio,world,token=0,ready=false,building=store.get('deadload.building','stilts');if(!BUILDINGS.some(b=>b.id===building))building='stilts';

// two snapshots, blended
const A=new Float32Array(MAX_SLOTS*8),B=new Float32Array(MAX_SLOTS*8),out=new Float32Array(MAX_SLOTS*8);
let slotsA=1,slotsB=1,tB=0,gap=28,stats={standing:1,strain:.4,wreck:null},pend=[],wa=null,wb=null,ca=null,cb=null,W=null,Wb=null,qa=[0,0],qb=[0,0];
for(const a of[A,B,out])for(let s=0;s<MAX_SLOTS;s++)a[s*8+3]=1;

const host=createHost(onSim);
function onSim(m){
  if(m.type==='tape'||m.type==='arrived'||m.type==='replayEnd'||m.type==='drift'||m.type==='error'&&m.tape){if(m.token===undefined||m.token===token)session.message(m);if(m.type==='error')start(building);return;}
  if(m.type==='error'){console.error(m.message);ui?.loading(null,'');ui?.event({e:'error',message:'The simulation could not start on this device.'});return;}
  if(m.type==='warn'){console.warn(m.message);return;}
  if(m.token!==undefined&&m.token!==token)return;
  if(m.type==='built'){ready=false;fx.clear();world.load(m);world.setQuality(quality);world.focus(m.info);ui.info?.(m.info);slotsA=slotsB=1;pend=[];wa=wb=ca=cb=W=Wb=null;qa=qb=[0,0];
    for(const a of[A,B,out]){a.fill(0);for(let s=0;s<MAX_SLOTS;s++)a[s*8+3]=1;}ready=true;ui.loading(null,'');return;}
  if(m.type!=='frame'||!ready)return;
  const now=performance.now(),d=now-tB;if(d<400)gap+=(Math.min(140,Math.max(8,d))-gap)*.15;tB=now;
  // the pose on screen now becomes the start of the next blend, so there is never a pop
  A.set(out);slotsA=slotsB;B.set(m.bodies);slotsB=m.slots;
  // a piece that just broke off starts from where its parent is on screen
  const bi=m.births||[];for(let i=0;i<bi.length;i+=2){const o=bi[i]*8,p=bi[i+1]*8;for(let k=0;k<8;k++)A[o+k]=A[p+k];A[o+7]=1;}
  for(let s=1;s<slotsB;s++){const o=s*8;if(!A[o+7]){for(let k=0;k<8;k++)A[o+k]=B[o+k];}}
  if(m.geo)world.appendGeo(m.geo);
  if(m.chunks)world.setChunks(m.chunks);
  stats=m.stats;wa=wb;wb=stats.wreck;ca=cb;cb=stats.winch;{const w=m.water;if(!w||w.clear)W=Wb=null;else{Wb=W?.bucket||w.bucket;if(!w.sheet)w.sheet=W?.sheet||null;W=w;}}qa=qb;qb=stats.quake?.a||[0,0];
  session.stats(stats);
  if(m.ff){for(const e of m.events){world.event(e);if(e.e.startsWith('c4'))ui.event(e);}} // rushing through a tape: results without the noise
  else if(m.events.length)for(const e of m.events){if(e.e==='note'){session.note(e);continue;}world.event(e);fx.event(e);audio.event(e);ui.event(e);}
}
function blend(){
  const t=Math.min(1,(performance.now()-tB)/gap),n=Math.max(slotsA,slotsB);
  for(let s=1;s<n;s++){const o=s*8;if(!B[o+7]){out[o+7]=0;continue;}
    let k=1-t,dot=A[o]*B[o]+A[o+1]*B[o+1]+A[o+2]*B[o+2]+A[o+3]*B[o+3],kb=dot<0?-t:t;
    const x=A[o]*k+B[o]*kb,y=A[o+1]*k+B[o+1]*kb,z=A[o+2]*k+B[o+2]*kb,w=A[o+3]*k+B[o+3]*kb,l=1/(Math.hypot(x,y,z,w)||1);
    out[o]=x*l;out[o+1]=y*l;out[o+2]=z*l;out[o+3]=w*l;out[o+4]=A[o+4]*k+B[o+4]*t;out[o+5]=A[o+5]*k+B[o+5]*t;out[o+6]=A[o+6]*k+B[o+6]*t;out[o+7]=1;}
  world.setBodies(out,n);
  if(wb){const p=wa||wb,m=(a,b)=>a.map((v,i)=>v+(b[i]-v)*t);world.setWreck({hook:m(p.hook,wb.hook),ball:m(p.ball,wb.ball),r:wb.r});}else world.setWreck(null);
  if(cb){const p=ca||cb,m=(a,b)=>a.map((v,i)=>v+(b[i]-v)*t);world.setWinch?.({a:m(p.a,cb.a),b:m(p.b,cb.b),t:p.t+(cb.t-p.t)*t,held:cb.held});}else world.setWinch?.(null);
  if(W){const b=W.bucket,p=b&&(Wb||b);world.setWater?.(b?{...W,bucket:{...b,p:b.p.map((v,i)=>p.p[i]+(v-p.p[i])*t),tilt:p.tilt+(b.tilt-p.tilt)*t,fill:p.fill+(b.fill-p.fill)*t,k:p.k+(b.k-p.k)*t}}:W,t);}else world.setWater?.(null,1);
  world.setQuake?.([qa[0]+(qb[0]-qa[0])*t,qa[1]+(qb[1]-qa[1])*t]);
}
// tell the simulation what the close-up cutaway hides, so a tap lands on what is visible
let lookKey='';
function look(){const k=U.uClose.value,c=world.three.camera.position,p=U.uPivot.value;const sunk=[];(U.uSink?.value||[]).forEach((v,i)=>{if(v>1.5)sunk.push(i);});const key=(k<.1?'':[k,c.x,c.y,c.z,p.x,p.y,p.z].map(v=>v.toFixed(2)).join())+'|'+sunk;if(key===lookKey)return;lookKey=key;host.send({c:'view',sunk,k,o:[c.x,c.y,c.z],p:[p.x,p.y,p.z]});}
function start(id,extra){lookKey='';if(!extra)session?.reset();building=id;store.set('deadload.building',id);token++;ready=false;ui.loading(.6,'Pouring concrete');host.send({c:'init',building:id,seed:1,quality,hood:ui.state?.hood!==false,...ui.init?.(id),token,...extra});}

async function boot(){
  const pre=document.getElementById('boot');
  world=await createWorld(canvas,{quality});fx=createFX(world);audio=createAudio();
  session=createSession({host,start,world});
  ui=createUI({session,platform,world,audio,fx,buildings:BUILDINGS,current:building,quality,
    send(c){if(c.c==='quality')setQuality(c.quality);host.send(c);},onBuilding:start,onReset:()=>start(building)});
  const size=()=>{const r=canvas.parentElement.getBoundingClientRect();world.resize(Math.max(1,r.width),Math.max(1,r.height),Math.min(devicePixelRatio||1,3));};
  addEventListener('resize',size);new ResizeObserver(size).observe(canvas.parentElement);size();
  start(building);let last=performance.now();
  const frame=now=>{requestAnimationFrame(frame);const dt=Math.min(.05,(now-last)/1000);last=now;host.tick();if(ready){blend();fx.update(dt);}audio.update(dt,stats);ui.update(stats,dt);world.render(dt);if(ready){look();session.camera(now);}};
  requestAnimationFrame(frame);
  window.__game={session,platform,world,host,fx,audio,ui,get stats(){return stats;},start};
}
function setQuality(q){quality=q;store.set('deadload.quality',q);world.setQuality(q);fx.setQuality(q);}
boot().catch(e=>{console.error(e);ui?.loading?.(null,'');const m=document.createElement('p');m.style.cssText='position:fixed;inset:auto 16px 16px;background:#f4f1ea;color:#16181a;padding:14px;z-index:99;font:16px sans-serif';m.textContent='Dead Load needs WebGL 2 and WebAssembly. '+e.message;document.body.append(m);});
