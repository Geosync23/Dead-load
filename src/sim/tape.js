// A replay is the list of what was done and when, plus which building it was done to. The simulation is exactly repeatable
// (see detmath.js, Sim.still), so a few kilobytes bring back the whole collapse and the camera stays free.
import {QUIET} from './sim.js';
import {cleanPhysics} from '../shared/physics.js';
export const TAPE_VERSION=1,SIM_BUILD=12; // raise SIM_BUILD whenever the simulation or the buildings change in a way that alters results
const SKIP=new Set(['c4preview','peek','pick','tips','time','view','note']),r4=v=>typeof v==='number'?Math.round(v*1e4)/1e4:Array.isArray(v)?v.map(r4):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,r4(x)])):v;
export class Recorder{
  constructor(meta){this.meta=meta;this.log=[];this.hash=[];this.view=null;this.viewed='';this.seen=0;}
  /** round a command to what the file will hold, remember it, and return the version to execute */
  take(sim,m){
    if(m.c==='c4preview'||m.c==='pick'||m.c==='peek'||m.c==='tips')return m;
    const q=r4(m);if(q.c==='view'){this.view=q;return q;}
    if(q.c==='note'){const l=this.log[this.log.length-1];if(l&&l[0]===sim.n&&l[1].c==='note')l[1]=q;else this.log.push([sim.n,q]);return null;}
    if(SKIP.has(q.c))return q;
    if((q.o||q.rays)&&this.view){const k=JSON.stringify(this.view);if(k!==this.viewed){this.viewed=k;this.log.push([sim.n,this.view]);}}
    const l=this.log[this.log.length-1];if((q.c==='wreckTo'||q.c==='winchTo')&&l&&l[0]===sim.n&&l[1].c===q.c)l[1]=q;else this.log.push([sim.n,q]);
    return q;}
  after(sim){if(sim.n%120===0&&sim.n!==this.seen){this.seen=sim.n;this.hash.push(sim.hash);}}
  tape(sim){return{app:'dead-load',v:TAPE_VERSION,sim:SIM_BUILD,...this.meta,n:sim.n,log:this.log,hash:this.hash};}
}
/** Checks an imported file before anything touches it. Returns a clean tape or throws a sentence for the player. */
export function checkTape(t){
  const bad=s=>{throw new Error(s);};if(!t||typeof t!=='object'||t.app!=='dead-load')bad('This is not a Dead Load file.');if(!(t.v<=TAPE_VERSION))bad('This file comes from a newer version of the game.');
  if(typeof t.building!=='string'||!Array.isArray(t.log)||!(t.n>=0&&t.n<4e5)||t.log.length>4e5)bad('This file is damaged.');
  const num=v=>typeof v==='number'?Number.isFinite(v)&&Math.abs(v)<1e6:Array.isArray(v)?v.length<=4000&&v.every(num):v&&typeof v==='object'?Object.keys(v).length<=90&&Object.values(v).every(num):v===null||typeof v==='boolean'||typeof v==='string'&&v.length<40;
  let last=0;for(const e of t.log){if(!Array.isArray(e)||e.length!==2||!(e[0]>=last)||typeof e[1]?.c!=='string'||!num(e[1]))bad('This file is damaged.');last=e[0];}
  return{app:t.app,v:t.v,sim:t.sim,building:t.building,seed:+t.seed||1,quality:['low','med','high'].includes(t.quality)?t.quality:'med',hood:t.sim>=6?t.hood!==false:false,mat:['concrete','steel'].includes(t.mat)?t.mat:'default',phys:cleanPhysics(t.sim<12?{topple:0,...(t.sim<11?{oldBrake:1,oldHinge:1}:{}),...t.phys}:t.phys),n:Math.floor(t.n),log:t.log,hash:Array.isArray(t.hash)?t.hash.map(x=>x|0):[]};}
export {QUIET};
