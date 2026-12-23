// Fixed-step pacing around Sim. Shared by the worker and the main-thread fallback.
// If the device cannot keep up, time dilates: a heavy collapse simply plays in slow motion instead of stuttering.
import {Sim,ready} from './sim.js';
export class Loop{
  constructor(post){this.post=post;this.sim=null;this.scale=.6;this.acc=0;this.last=0;this.q=[];this.run=false;}
  async msg(m){
    if(m.c==='init'){
      this.sim=null;try{await ready();const s=new Sim(m.building,m.seed||1,m.quality||'high');for(let i=0;i<4;i++)s.step();s.events.length=0;
        const b=s.built();b.props=s.B.props;b.token=m.token;this.post(b,[b.geo.pos.buffer,b.geo.nrm.buffer,b.geo.mat.buffer,b.geo.cid.buffer,b.geo.idx.buffer]);const f=s.frame();f.token=m.token;this.send(f);this.sim=s;this.token=m.token;this.last=performance.now();this.acc=0;}
      catch(e){this.post({type:'error',message:String(e&&e.stack||e),token:m.token},[]);}
      return;}
    if(m.c==='time'){this.scale=m.scale;return;}
    if(m.c==='quality'&&!this.sim)return;
    if(this.sim)this.q.push(m);
  }
  send(f){const t=[f.bodies.buffer];if(f.chunks)t.push(f.chunks.buffer);if(f.water?.b)t.push(f.water.a.buffer,f.water.b.buffer);if(f.water?.sheet)t.push(f.water.sheet.buffer);if(f.geo)for(const k of['pos','nrm','mat','cid','idx'])t.push(f.geo[k].buffer);this.post(f,t);}
  tick(){
    const s=this.sim,now=performance.now();if(!s){this.last=now;return 8;}
    const dt=Math.min(.1,(now-this.last)/1000);this.last=now;
    if(this.q.length){const q=this.q;this.q=[];for(const m of q)try{s.cmd(m);}catch(e){this.post({type:'warn',message:'cmd '+m.c+': '+(e&&e.stack||e)},[]);}
      if(this.scale===0){const f=s.frame();f.token=this.token;this.send(f);}}
    if(this.scale===0)return 12;
    this.acc+=dt*this.scale*60;if(this.acc<1)return Math.max(1,(1-this.acc)/60/this.scale*1000-1);
    let n=0;while(this.acc>=1&&n<2){try{s.step();}catch(e){this.post({type:'warn',message:'step '+(e&&e.stack||e)},[]);if(++this.err>30){this.sim=null;this.post({type:'error',message:'The simulation stopped: '+e},[]);return 50;}}this.acc-=1;n++;}
    if(this.acc>1)this.acc=.5; // drop time we could not simulate
    const f=s.frame();f.token=this.token;f.steps=n;this.send(f);return 1;
  }
  err=0;
}
