// Heavier plant: earthquake shaker, steel cable winch, thermal lance, drop weight.
const norm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
export class Gear{
  constructor(m){this.m=m;this.q=null;this.w=null;this.ph=0;}
  get shaking(){return !!this.q||this.tail>0;}
  cmd(c){const m=this.m;
    if(c.c==='quake'){if(!c.on){if(this.q)this.tail=.6;this.q=null;}else{this.q={amp:c.amp??.4,f:Math.max(.2,c.freq??1),dir:c.dir??.6};}m.solverQuiet=0;}
    if(c.c==='winch'){const h=m.cast(c.o,norm(c.d));if(!h||h.node<=0){m.emit({e:'miss'});return;}m.rouse(h.node);this.w={cid:h.node,p:m.toChunk(h.node,h.p),pw:c.power??.5,to:null,t:0,b:h.p.map((v,k)=>v+h.n[k]*6)};m.emit({e:'winchOn',p:h.p});}
    if(c.c==='winchTo'&&this.w){this.w.to=c.p.slice();if(c.power!==undefined)this.w.pw=c.power;}
    if(c.c==='winchFree'&&this.w)this.w.to=null;
    if(c.c==='winchOff')this.w=null;
    if(c.c==='lance')this.lance(c);
    if(c.c==='drop'){const h=m.cast(c.o,norm(c.d));if(!h){m.emit({e:'miss'});return;}const a=c.mass??.5,r=.7+a*1.3,old=m.balls.filter(b=>b.weight);if(old.length>4)m.dropBall(old[0]);const b=m.addBall([h.p[0],h.p[1]+r+(c.height??20),h.p[2]],r,7800,'weight',[0,-2,0]);if(b)b.weight=true;}
  }
  /** rough first sway frequency; softens as the structure loses members */
  nat(){const m=this.m,H=Math.max(6,m.staticTop||m.info.height);return Math.max(.3,Math.min(3.6,(28/H+.25)*Math.sqrt(Math.max(.15,m.standing))*(1-.25*Math.max(0,m.strain-.45))));}
  step(dt){const m=this.m;
    if(this.tail>0&&!this.q)this.tail-=dt;
    if(this.q){const q=this.q;q.on=Math.min(1,(q.on||0)+dt*1.5);this.ph+=dt*q.f*6.283;const n=this.nat(),r=q.f/n;q.res=1/Math.sqrt((1-r*r)**2+(.24*r)**2)/4.2;
      const s=Math.sin(this.ph)*q.on,A=q.amp*6.5+20*q.amp**4;this.ax=Math.cos(q.dir)*A*s;this.az=Math.sin(q.dir)*A*s;const k=Math.min(.16+.16*q.amp**3,A/(q.f*6.283)**2);this.off=[-Math.cos(q.dir)*k*s,-Math.sin(q.dir)*k*s];
      // loose things feel the ground through friction
      const g=Math.min(1,13/A),vx=this.ax*dt*.8*g,vz=this.az*dt*.8*g;if(q.amp>.55&&m.n%14===0){const h=m.hood?.find(h=>!h.sized&&m.rnd()<(q.amp-.45));if(h)m.rouse(h.first);} // a real one does not stop at the property line
      if(m.n%2===0)for(let i=1;i<m.slotHi;i++){const b=m.slots[i];if(!b?.rb||b.kind==='ball')continue;if(b.asleep&&(q.amp<.25||m.awake>m.q.awake||i%4!==m.n%4))continue;m.thaw(i);b.rb.applyImpulse({x:vx*2*(b.mass||b.pmass||0),y:0,z:vz*2*(b.mass||b.pmass||0)},true);b.slow=0;}
    }else this.off=null;
    this.pull();}
  /** inertia of the shaken building, larger towards the top and near resonance */
  sway(){const m=this.m,S=m.S,q=this.q;if(!q)return;const H=Math.max(4,m.staticTop||m.info.height),amp=.35+q.res*3.2;for(const i of m.sn){const y=Math.min(1.2,S.c[i*3+1]/(m.nbOf(i)?17:H)),k=S.m[i]*(.4+y*amp)*1.05;S.f[i*6]-=this.ax*k;S.f[i*6+2]-=this.az*k;}}
  pull(){const w=this.w,m=this.m;if(!w)return;const i=w.cid=m.resolve(w.cid);if(!m.flag[i]||!m.S.alive[i]){this.w=null;return;}const a=w.a=m.fromChunk(i,w.p);if(!w.to){w.t*=.85;return;}
    w.b=w.to;const d=w.to.map((v,k)=>v-a[k]),l=Math.hypot(...d);if(l<.8){w.t*=.8;return;}const n=d.map(v=>v/l);w.t=Math.min(1,w.t+.009);const F=(8e4+w.pw*w.pw*7e6)*w.t,s=m.S.isl[i];
    if(!s){ // share the pull with the member it is hooked to
      const S=m.S,list=[i];for(const e of S.adj[i]){const j=S.ba[e]===i?S.bb[e]:S.ba[e];if(j&&m.eid[j]===m.eid[i])list.push(j);}const f=F/list.length*(1/60)/.14;for(const j of list){m.ext[j*3]+=n[0]*f;m.ext[j*3+1]+=n[1]*f;m.ext[j*3+2]+=n[2]*f;}m.extHot=1;}
    else{const r=m.slots[s];if(!r?.rb)return;const v=r.v[0]*n[0]+r.v[1]*n[1]+r.v[2]*n[2],J=Math.min(F/60,Math.max(0,(9-v))*r.mass*.25);m.thaw(s);r.kick=m.n;r.damped=false;r.touch=0;r.rb.applyImpulseAtPoint({x:n[0]*J,y:n[1]*J+r.mass*.03,z:n[2]*J},{x:a[0],y:a[1],z:a[2]},true);
      if(m.S.adj[i].length){const kk=1/60/.05*Math.min(1,2e6/F);m.ext[i*3]+=n[0]*F*kk*.3;m.ext[i*3+1]+=n[1]*F*kk*.3;m.ext[i*3+2]+=n[2]*F*kk*.3;r.hot=.2;}}
  }
  lance(c){const m=this.m,S=m.S,h=m.cast(c.o,norm(c.d));if(!h)return;m.raypanes(c.o,norm(c.d),h.t+.05,.3);m.emit({e:'lance',p:h.p,n:h.n});if(h.prop){if(m.rnd()<.08)m.breakProp(h.slot);return;}if(h.node<=0)return;
    m.rouse(h.node);const pw=.4+(c.power??.5)*1.6,R=.45+(c.power??.5)*.5,i=h.node,near=new Set([i]);for(const e of S.adj[i])near.add(S.ba[e]===i?S.bb[e]:S.ba[e]);m.solverQuiet=0;m.chunkDirty=true;
    for(const j of near){if(!j||!S.alive[j])continue;const g=S.g;
      for(const e of S.adj[j].slice()){if(!S.on[e])continue;const o=e*27,p=m.fromChunk(j,[g[o+24],g[o+25],g[o+26]]),d=Math.hypot(p[0]-h.p[0],p[1]-h.p[1],p[2]-h.p[2]);if(d>R*1.7)continue;S.dmg[e]+=(S.kind[e]>1?.02:.013)*pw*(1-d/(R*1.7));S.soften(e,1-.8*Math.min(1,S.dmg[e]));if(S.dmg[e]>=1)m.breakBond(e,'cut');}}
    const heat=m.heat||(m.heat=new Map());m.scorch[i]=Math.min(2,Math.max(1.15,m.scorch[i])+.075*pw);const q=(heat.get(i)||0)+.02*pw/Math.max(.25,Math.cbrt(S.vol[i]));heat.set(i,q);m.ndmg[i]=Math.min(1,m.ndmg[i]+.03);
    if(q>1){heat.delete(i);const pt=m.toChunk(i,h.p),sc=m.scorch[i]; // the spot under the flame drips away, the rest of the chunk stays
      const V=S.vol[i];if(m.isSteel(i)){m.scorch[i]=2;m.knock(i,'cut');}else if(V<.03){m.removeNode(i,0);m.emit({e:'powder',p:h.p,s:.1});}
      else{const res=m.shatter(i,5,pt,{free:(k,mp)=>Math.hypot(mp.c[0]-pt[0],mp.c[1]-pt[1],mp.c[2]-pt[2])<R*.75,lose:.8,dmg:.25,min:.004});if(res)for(const r of res)m.scorch[r.id]=sc;}}
  }
  quakeStat(){return{nat:this.nat(),res:this.q?this.q.res:0,a:this.off||[0,0],on:!!this.q};}
  winchStat(){const w=this.w;return w&&w.a?{a:w.a,b:w.b,t:w.t,held:!!w.to}:null;}
}
