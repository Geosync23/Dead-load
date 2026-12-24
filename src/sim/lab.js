// The physics lab inside the simulation: applies the dials, the wild forces, long falls, the test bench and its measurements.
import {DEFAULTS,cleanPhysics} from '../shared/physics.js';
const DT=1/60,RAD=Math.PI/180;
export class Lab{
  constructor(m,phys){this.m=m;this.P={...DEFAULTS,...cleanPhysics(phys)};this.g=[0,-9.81,0];this.lean=0;this.shake=[0,0,0];this.reset();}
  reset(){this.top=null;this.hit=0;this.energy=0;this.maxTilt=0;this.maxV=0;this.drop=0;this.t0=-1;this.t1=-1;}
  set(o){const m=this.m,was=this.P;this.P={...was};const c=cleanPhysics(o);for(const k in o)if(k in DEFAULTS)this.P[k]=c[k]??DEFAULTS[k];m.P=this.P;this.apply();}
  /** push what lives outside the P table into the engine and the solver */
  apply(){const m=this.m,P=this.P,S=m.S,a=P.tilt*RAD,b=P.tiltDir*RAD;this.g=P.tilt?[Math.sin(a)*Math.cos(b)*P.gravity,-Math.cos(a)*P.gravity,Math.sin(a)*Math.sin(b)*P.gravity]:[0,-P.gravity,0];
    m.world.gravity={x:this.g[0],y:this.g[1],z:this.g[2]};
    S.kt=1/(P.strength*P.tension);S.kc=1/(P.strength*P.compression);S.kv=1/(P.strength*P.shear);S.ks=1/P.steelYield;
    const q=m.q0;m.q={...q,awake:q.awake*P.detail,shat:Math.max(1,Math.round(q.shat*P.pieces/5))};
    this.wild=!!(P.wind||P.magnet||P.float||P.spin);this.moving=this.wild||P.tilt>0||P.sink>0;m.solverQuiet=0;S.fresh=true;m.still=false;m.rested=0;
    for(const r of m.slots)if(r?.kind==='isl'&&r.rb&&!r.frozen){r.damped=false;r.rb.setLinearDamping(P.air);}}
  /** loads on the standing structure besides plain weight */
  load(){const m=this.m,S=m.S,P=this.P,s=this.shake;
    if(P.sink){const k=this.lean*Math.hypot(this.g[0],this.g[1],this.g[2])*1.4;for(const i of m.sn){S.f[i*6]+=S.m[i]*k*.8;S.f[i*6+2]+=S.m[i]*k*.6;}}
    if(P.wind){const v=P.wind*(1+P.gust*this.puff),p=1.6*v*v,c=Math.cos(P.windDir*RAD),d=Math.sin(P.windDir*RAD);for(const i of m.sn){const f=p*Math.cbrt(S.vol[i])**2*(.4+S.c[i*3+1]/30);S.f[i*6]+=f*c;S.f[i*6+2]+=f*d;}}
    if(s[2]>.01)for(const i of m.sn){const y=.5+S.c[i*3+1]/25;S.f[i*6]+=S.m[i]*s[0]*y;S.f[i*6+2]+=S.m[i]*s[1]*y;}}
  get busy(){return this.P.wind>0||this.P.sink>0&&this.lean<this.leanTo||this.shake[2]>.01;}
  step(){const m=this.m,P=this.P;this.puff=Math.sin(m.time*1.7)*.6+Math.sin(m.time*4.1+1)*.4;
    if(P.sink){this.leanTo=Math.atan(P.sink/12);if(m.touched||m.time>1)this.lean=Math.min(this.leanTo,this.lean+this.leanTo*DT/12);}else this.lean=0;
    const s=this.shake;if(s[2]>.01){s[3]+=DT;s[2]*=Math.exp(-DT/.45);const w=Math.sin(s[3]*19)*s[2];s[0]=w*s[4];s[1]=w*s[5];}
    if(this.busy&&m.n%6===0)m.S.fresh=true;
    if(this.wild)for(let i=1;i<m.slotHi;i++){const r=m.slots[i];if(!r?.rb||r.kind==='ball'&&r.ball?.wreck)continue;if(r.frozen){if(r.thing||(i+m.n)%30)continue;m.thaw(i);}
        const M=r.mass||r.pmass||0,c=r.cw;if(!M||!c)continue;let x=0,y=0,z=0;
        if(P.wind){const v=P.wind*(1+P.gust*this.puff),A=.9*v*v*Math.cbrt(r.V||.2)**2*(.4+Math.max(0,c[1])/30);x+=A*Math.cos(P.windDir*RAD);z+=A*Math.sin(P.windDir*RAD);}
        if(P.magnet){const d=[-c[0],14-c[1],-c[2]],l=Math.hypot(...d)||1,a=P.magnet*32*Math.min(1,l/6)*M;x+=d[0]/l*a;y+=d[1]/l*a;z+=d[2]/l*a;}
        if(P.float)y+=P.float*P.gravity*M;
        if(P.spin){const l=Math.hypot(c[0],c[2])||1,a=P.spin*26*M;x+=(-c[2]/l*.9-c[0]/l*.55)*a;z+=(c[0]/l*.9-c[2]/l*.55)*a;y+=P.spin*9*M*(c[1]<35?1:0);}
        r.kick=m.n;r.rb.applyImpulse({x:x*DT,y:y*DT,z:z*DT},true);}
    if(P.topple)this.swing();this.measure();}
  /** turn a leaning tower over faster, about its foot */
  swing(){const m=this.m,P=this.P;for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(r?.kind!=='isl'||r.nodes.length<40||r.frozen||!r.cw||r.cw[1]<m.info.height*.2)continue;const q=r.q,ux=2*(q[0]*q[1]-q[3]*q[2]),uy=1-2*(q[0]*q[0]+q[2]*q[2]),uz=2*(q[1]*q[2]+q[3]*q[0]);if(uy<.12||uy>.9996)continue;
      const L=Math.max(6,r.cw[1]/uy),a=P.topple*.75*P.gravity/L*DT,wx=uz*a,wz=-ux*a,fx=ux*L,fy=uy*L,fz=uz*L; // axis = up x lean; the centre moves with the turn around the foot
      r.kick=m.n;r.v=[r.v[0]-wz*fy,r.v[1]+wz*fx-wx*fz,r.v[2]+wx*fy];r.w=[r.w[0]+wx,r.w[1],r.w[2]+wz];r.rb.setLinvel({x:r.v[0],y:r.v[1],z:r.v[2]},true);r.rb.setAngvel({x:r.w[0],y:r.w[1],z:r.w[2]},true);}}
  /** how much harder a blow lands because of the height it came from. Only for large parts */
  fall(node,r){const P=this.P;if(!P.slam||!(r.nodes?.length>12)||!(node>0))return 1;const m=this.m,d=m.S.c[node*3+1]-m.nodePos(node,W)[1];if(d<P.slamAt)return 1;return 1+P.slam*Math.min(3,(d-P.slamAt)/20+.25);}
  /** a large part has landed: the ground jumps */
  thump(p,F,r,o){const m=this.m,P=this.P;if(F>this.hit)this.hit=F;if(!P.quakeOnHit||!(r.nodes?.length>20))return;
    // only a real landing counts: it has to be clearly harder than what has been going on just before
    if(!r.cw)return;const c=r.cw,w=r.w,x=p[0]-c[0],y=p[1]-c[1],z=p[2]-c[2],sp=Math.hypot(r.v[0]+w[1]*z-w[2]*y,r.v[1]+w[2]*x-w[0]*z,r.v[2]+w[0]*y-w[1]*x),raw=Math.min(1,r.mass/2.5e6)*Math.max(0,sp-7)/14,old=(this.lastK||0)*Math.exp(-(m.n-(this.lastT||0))/170);if(raw<.16||raw<old*1.4+.02)return;this.lastT=m.n;this.lastK=raw;const k=Math.min(1,raw)*P.quakeOnHit;
    if(k<.05)return;const a=m.rnd()*6.28,s=this.shake;this.shake=[0,0,Math.min(14,s[2]+k*7),0,Math.cos(a),Math.sin(a)];m.emit({e:'slam',p,k:Math.min(1,k)});
    for(let i=1;i<m.slotHi;i++){const b=m.slots[i];if(!b?.rb||b.kind==='ball'||b===r||!b.cw)continue;const d=Math.hypot(b.cw[0]-p[0],b.cw[2]-p[2]),q=k*(1-d/28);if(q<.12||m.awake>m.q.awake)continue;const M=b.mass||b.pmass||0;m.thaw(i);b.kick=m.n;b.rb.applyImpulse({x:0,y:M*q*3,z:0},true);}}
  measure(){const m=this.m;let best=null;for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(r?.kind==='isl'&&r.nodes.length>12&&(!best||r.mass>best.mass))best=r;}
    if(!best){this.now=null;if(this.t0>=0&&this.t1<0&&m.calmT>60&&m.moving<12)this.t1=m.time;return;}
    const v=Math.hypot(...best.v),q=best.q,up=1-2*(q[0]*q[0]+q[2]*q[2]),tilt=Math.acos(Math.max(-1,Math.min(1,up)))/RAD;if(this.t0<0&&v>.4)this.t0=m.time;if(this.t1<0&&this.t0>=0&&v<.3&&m.calmT>60&&m.moving<12)this.t1=m.time;
    this.maxTilt=Math.max(this.maxTilt,tilt);this.maxV=Math.max(this.maxV,v);this.energy=Math.max(this.energy,.5*best.mass*v*v);if(best.cw){best.y0=Math.max(best.y0??-9,best.cw[1]);this.drop=Math.max(this.drop,best.y0-best.cw[1]);}this.now=[tilt,v];}
  stat(){if(this.t0<0)return null;const r=(v,k=10)=>Math.round(v*k)/k;return{v:r(this.now?this.now[1]:0),tilt:r(this.maxTilt),speed:r(this.maxV),hit:r(this.hit/1e6),drop:r(this.drop),fallTime:r((this.t1<0?this.m.time:this.t1)-this.t0),energy:r(this.energy/1e6),done:this.t1>=0};}
  /** the same demolition every time, to compare settings */
  bench(c){const m=this.m,S=m.S,a=(c.dir??45)*RAD,ux=Math.cos(a),uz=Math.sin(a),H=m.info.height;this.reset();m.solverQuiet=0;const own=i=>i&&!m.nbOf(i)&&S.alive[i];
    const t=i=>m.els[m.eid[i]]?.type,sup=['col','scol','core','wall','shell','plate'];let R=1;for(const i of m.sn)if(own(i)&&S.c[i*3+1]<4&&sup.includes(t(i)))R=Math.max(R,Math.abs(S.c[i*3]*ux+S.c[i*3+2]*uz));
    const take=[];for(const i of m.sn){if(!own(i))continue;const x=S.c[i*3],y=S.c[i*3+1],z=S.c[i*3+2],d=x*ux+z*uz;
      if(c.kind==='low'){if(y<3.2&&sup.includes(t(i)))take.push(i);}
      else if(c.kind==='fell'){if(y<3.4&&sup.includes(t(i))&&d>-R*.25)take.push(i);}
      else if(c.kind==='top'){if(Math.abs(y-H*.66)<1.7&&t(i)!=='parapet')take.push(i);}
      else if(Math.abs(y-(H*.5+d*.35))<.9)take.push(i);}
    for(const i of take){if(!S.alive[i])continue;const p=m.nodePos(i,[0,0,0]);if(m.rnd()<.12)m.emit({e:'powder',p,s:.3});m.removeNode(i,0);}for(const i of take)for(const g of m.paneBy.get(i)||[])if(g.on)m.shatterPane(g,.4);m.chunkDirty=true;}
}
const W=[0,0,0];
