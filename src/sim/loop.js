// Fixed-step pacing around Sim. Shared by the worker and the main-thread fallback.
// If the device cannot keep up, time dilates: a heavy collapse simply plays in slow motion instead of stuttering.
// Also owns recording and playback: live -> 'live', watching a tape -> 'replay', rushing to a point in a tape -> ff.
import {Sim,ready} from './sim.js';
import {cleanPhysics} from '../shared/physics.js';
import {Recorder,checkTape,QUIET,SIM_BUILD} from './tape.js';
const KEEP=new Set(['glass','c4','c4off','c4g','ball','ballGone','rebar','rebarSnap','cut','propBreak','propWreck','thingBreak','winchOn','down']); // what the picture still needs after rushing past it
export class Loop{
  constructor(post){this.post=post;this.sim=null;this.scale=1;this.acc=0;this.last=0;this.q=[];this.err=0;this.mode='live';this.ff=0;}
  drop(){const s=this.sim;this.sim=null;s?.dispose();}
  build(m){
    this.drop();this.shift=0;const s=new Sim(m.building,m.seed||1,m.quality||'high',m.hood!==false,{mat:m.mat,phys:m.phys});for(let i=0;i<4;i++)s.step();s.events.length=0;
    const b=s.built();b.props=s.B.props;b.token=m.token;b.replay=!!m.tape;this.post(b,[b.geo.pos.buffer,b.geo.nrm.buffer,b.geo.mat.buffer,b.geo.cid.buffer,b.geo.idx.buffer]);const f=s.frame();f.token=m.token;this.sim=s;this.token=m.token;this.send(f);this.err=0;this.last=performance.now();this.acc=0;
    this.rec=new Recorder({building:m.building,seed:m.seed||1,quality:m.quality||'high',hood:m.hood!==false,mat:m.mat||'default',phys:cleanPhysics(m.phys)});}
  async msg(m){
    if(m.c==='init'){
      this.post({type:'ack',token:m.token},[]);this.drop();this.q=[];this.mode='live';this.ff=0;this.tape=null;try{await ready();
        if(m.tape){const t=checkTape(m.tape);m={...m,building:t.building,seed:t.seed,quality:t.quality,hood:t.hood,mat:t.mat,phys:t.phys};this.tape=t;this.i=0;this.drift=t.sim!==SIM_BUILD;this.mode='replay';}
        this.src=m;this.build(m);if(this.tape&&m.mode==='state'){this.ff=this.tape.n;this.goal='live';this.jump=true;}}
      catch(e){this.tape=null;this.mode='live';this.post({type:'error',message:String(e&&e.message||e),tape:!!m.tape,token:m.token},[]);}
      return;}
    if(m.c==='time'){this.scale=m.scale;return;}
    if(!this.sim)return;
    if(m.c==='tape'){this.post({type:'tape',id:m.id,token:this.token,tape:this.tape&&this.mode==='replay'?this.tape:this.rec.tape(this.sim)},[]);return;}
    if(m.c==='takeOver'){if(this.mode==='replay'){this.mode='live';this.ff=0;}return;} // carry on from here; what was played so far is already recorded
    if(m.c==='seek'&&this.tape){const n=Math.max(0,Math.min(this.tape.n,m.n|0));if(n<this.sim.n||this.mode!=='replay'){this.i=0;this.mode='replay';this.done=false;this.build(this.src);}this.ff=n;this.jump=n>this.sim.n;this.goal='replay';this.done=false;return;}
    if(this.mode==='replay'&&m.c!=='tips'&&m.c!=='pick')return; // hands off while watching
    this.q.push(m);
  }
  send(f){const t=[f.bodies.buffer];if(f.chunks)t.push(f.chunks.buffer);if(f.water?.b)t.push(f.water.a.buffer,f.water.b.buffer);if(f.water?.sheet)t.push(f.water.sheet.buffer);if(f.geo)for(const k of['pos','nrm','mat','cid','idx'])t.push(f.geo[k].buffer);
    if(this.tape&&(this.mode==='replay'||this.jump))f.stats.tape={n:this.sim.n,end:this.tape.n,ff:!!this.jump,done:!!this.done};f.stats.still=this.sim.still;this.post(f,t);}
  run(m){try{const q=this.rec.take(this.sim,m);if(q)this.sim.cmd(q);}catch(e){this.post({type:'warn',message:'cmd '+m.c+': '+(e&&e.stack||e)},[]);}}
  /** play the tape's commands that are due; rushing or not, they land on exactly the step they were recorded on */
  feed(fast){const L=this.tape.log,s=this.sim;
    if(s.still&&this.i<L.length&&(!this.jump||L[this.i][0]<=this.ff))this.shift=Math.max(this.shift,L[this.i][0]-s.n); // with other physics the building may settle sooner than it did: do not wait for a moment that never comes
    while(this.i<L.length&&L[this.i][0]-this.shift<=s.n){const m=L[this.i++][1];if(m.c==='note'){this.rec.log.push([s.n,m]);if(!fast)s.events.push({e:'note',k:m.k,v:m.v});continue;}
      this.run(m);if(!fast&&QUIET.has(m.c)&&m.c!=='view'){this.wait=performance.now()+Math.max(25,110-this.i*.5);return false;}}return true;} // planning steps appear one by one
  one(){this.sim.step();this.rec.after(this.sim);const s=this.sim;if(this.mode==='replay'&&!this.drift&&s.n%120===0){const h=this.tape.hash[s.n/120-1];if(h!==undefined&&h!==s.hash){this.drift=true;this.post({type:'drift',n:s.n,token:this.token},[]);}}}
  rush(){ // towards a point in the tape as fast as the device allows, a slice at a time
    const s=this.sim,t0=performance.now();let ev=[];const L=this.tape.log;
    const cut=()=>{const f=s.frame();f.token=this.token;f.ff=true;f.events=f.events.filter(e=>KEEP.has(e.e));this.send(f);};
    while(performance.now()-t0<120){this.feed(true);const over=s.n>=this.ff-this.shift&&(this.i>=L.length||L[this.i][0]>this.ff);if(over||s.still&&(this.i>=L.length||L[this.i][0]>this.ff)){this.jump=false;this.ff=0;if(this.goal==='live'){this.mode='live';}cut();this.post({type:'arrived',n:s.n,live:this.mode==='live',token:this.token},[]);this.last=performance.now();return 4;}
      this.one();if(s.n%30===0)cut();}
    cut();return 0;}
  tick(){
    const s=this.sim,now=performance.now();if(!s){this.last=now;return 8;}
    if(this.jump)try{return this.rush();}catch(e){this.jump=false;this.post({type:'error',message:'This file could not be played: '+(e&&e.message||e),tape:true,token:this.token},[]);this.sim=null;return 50;}
    const dt=Math.min(.1,(now-this.last)/1000);this.last=now;
    if(this.q.length){const q=this.q;this.q=[];for(const m of q)if(m.c==='c4preview'||m.c==='pick'||m.c==='peek'||m.c==='tips')try{s.cmd(m);}catch(e){this.post({type:'warn',message:String(e)},[]);}else this.run(m);
      if(this.scale===0||s.still){const f=s.frame();f.token=this.token;this.send(f);}}
    if(this.scale===0)return 12;
    if(this.mode==='replay'){if(this.wait&&now<this.wait)return 8;this.wait=0;if(!this.feed(false)){const f=s.frame();f.token=this.token;this.send(f);return 8;}
      if(!this.done&&this.i>=this.tape.log.length&&(s.n>=this.tape.n-this.shift||s.still)){this.done=true;this.post({type:'replayEnd',n:s.n,token:this.token},[]);}}
    if(s.still){this.acc=0;if(now-(this.idle||0)>120){this.idle=now;const f=s.frame();f.token=this.token;this.send(f);}return 12;}
    this.acc+=dt*this.scale*60;if(this.acc<1)return Math.max(1,(1-this.acc)/60/this.scale*1000-1);
    let n=0;while(this.acc>=1&&n<2){if(this.mode==='replay'&&n&&!this.feed(false))break;try{this.one();}catch(e){this.post({type:'warn',message:'step '+(e&&e.stack||e)},[]);if(++this.err>30){this.sim=null;this.post({type:'error',message:'The simulation stopped: '+e},[]);return 50;}}this.acc-=1;n++;}
    if(this.acc>1)this.acc=.5; // drop time we could not simulate
    const f=s.frame();f.token=this.token;f.steps=n;this.send(f);return 1;
  }
}
