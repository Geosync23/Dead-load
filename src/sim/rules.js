// What the game modes need from the simulation: look at a piece, pull it out in one go, a limit on charges, and a landing zone that weighs what lies in it.
import {D} from './struct.js';
const WHOLE=new Set(['col','scol','beam']);
const NAMES={col:'Column',scol:'Steel column',beam:'Beam',slab:'Floor plate',wall:'Wall',core:'Core wall',bridge:'Edge beam',girder:'Girder',shell:'Shell',plate:'Steel plate',balcony:'Balcony',parapet:'Parapet'};
export class Rules{
  constructor(m){this.m=m;this.z=null;this.zs=null;}
  /** the piece a finger means: a whole column or beam, or a bite of about 1.5 m out of a wall or floor */
  piece(i){const m=this.m,S=m.S,id=m.eid[i],whole=WHOLE.has(m.els[id].type),seen=new Set([i]),q=[i];
    for(let k=0;k<q.length;k++)for(const e of S.adj[q[k]]){const j=S.ba[e]===q[k]?S.bb[e]:S.ba[e];if(!j||seen.has(j)||m.eid[j]!==id||S.isl[j])continue;if(!whole&&Math.hypot(S.c[j*3]-S.c[i*3],S.c[j*3+1]-S.c[i*3+1],S.c[j*3+2]-S.c[i*3+2])>1.5)continue;seen.add(j);q.push(j);}
    return q;}
  /** weight resting on it and its own, in tonnes */
  weigh(set){const m=this.m,S=m.S,inn=new Set(set),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];let own=0,N=0,util=0;
    for(const i of set){own+=S.m[i];for(const f of m.poly[i].f)for(let k=0;k<f.v.length;k+=3)for(let a=0;a<3;a++){const v=f.v[k+a]+m.vis[i*3+a];if(v<lo[a])lo[a]=v;if(v>hi[a])hi[a]=v;}
      for(const e of S.adj[i]){const j=S.ba[e]===i?S.bb[e]:S.ba[e];util=Math.max(util,S.util[e]);if(inn.has(j)||Math.abs(S.g[e*27+1])<.7||S.c[j*3+1]<S.c[i*3+1])continue;S.stress(e);N-=D[3];}}
    return{lo,hi,own:own/1000,load:Math.max(0,N)/9810,util};}
  /** cladding, rails and light partitions carry nothing: the finger means what is right behind them */
  aim(o,d){const m=this.m;let from=0,first=null;for(let k=0;k<7;k++){const h=m.cast([o[0]+d[0]*from,o[1]+d[1]*from,o[2]+d[2]*from],d,400-from,true,true);if(!h)break;h.t+=from;if(!first)first=h;if(h.node<=0||h.slot||m.nbOf(h.node))break;if(h.t-first.t>3.2)break;const e=m.els[m.eid[h.node]];if(!e.infill&&e.type!=='parapet'&&e.type!=='balcony')return h;const w=m.S.vol[h.node]?.25:.1;from=h.t+w;}
    if(first&&first.node>0&&!first.slot&&!m.nbOf(first.node))first.clad=true;return first;}
  /** fingers are thick: when the tap lands beside a support, take the support */
  assist(o,d,h){const m=this.m,sup=k=>k&&k.node>0&&!k.slot&&!k.clad&&!m.nbOf(k.node)&&/^(col|scol|core|beam)$/.test(m.els[m.eid[k.node]].type);if(sup(h))return h;const l=Math.hypot(d[0],d[2])||1,r=[d[2]/l,0,-d[0]/l],u=[-d[0]*d[1]/l,l,-d[2]*d[1]/l];
    for(const s of[.007,.014])for(let k=0;k<8;k++){const a=k*Math.PI/4,x=Math.cos(a)*s,y=Math.sin(a)*s,q=this.aim(o,d.map((v,i)=>v+r[i]*x+u[i]*y));if(sup(q)&&(!h||h.node<=0||q.t<h.t+6))return q;}return h;}
  peek(c){const m=this.m,h=this.assist(c.o,c.d,this.aim(c.o,c.d));if(h?.clad){m.emit({e:'peek',list:[],cid:0,why:'cladding'});return;}if(!h||h.node<=0||h.slot||m.nbOf(h.node)){m.emit({e:'peek',list:[],cid:0,why:!h||h.node<=0?'air':h.slot?'loose':'neighbour'});return;}
    const t=m.els[m.eid[h.node]],w=this.weigh(this.piece(h.node));m.emit({e:'peek',list:[1],cid:h.node,kind:t.type,name:NAMES[t.type]||'Piece',floor:t.floor||0,...w});}
  take(c){const m=this.m,S=m.S,i=m.resolve(c.cid);if(!m.flag[i]||!S.alive[i]||S.isl[i]||!i)return;const set=this.piece(i),w=this.weigh(set),p=w.lo.map((v,k)=>(v+w.hi[k])/2);
    for(const j of set)for(const g of m.paneBy.get(j)||[])if(g.on)m.shatterPane(g,.3);for(const j of set)if(S.alive[j])m.removeNode(j,0);m.solverQuiet=0;m.emit({e:'take',list:[1],p,...w});m.emit({e:'powder',p,s:.35});}
  setZone(c){this.z=c.w?{x:c.x,z:c.z,w:c.w,d:c.d,yaw:c.yaw||0}:null;this.zs=null;}
  within(x,z){const q=this.z,c=Math.cos(q.yaw),s=Math.sin(q.yaw),X=x-q.x,Z=z-q.z;return Math.abs(X*c-Z*s)<=q.w/2&&Math.abs(X*s+Z*c)<=q.d/2;}
  /** share of the building's surviving mass that lies inside, outside, or still stands */
  step(){const m=this.m;if(!this.z||m.n%30&&this.zs)return;const S=m.S;let a=0,b=0,up=0;for(const i of m.sn)if(i&&!m.nbOf(i))up+=S.m[i];
    for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(r?.kind!=='isl')continue;for(const i of r.nodes){if(m.nbOf(i))continue;const p=m.nodePos(i,T);if(this.within(p[0],p[2]))a+=S.m[i];else b+=S.m[i];}}
    const t=a+b+up||1;this.zs={in:a/t,out:b/t,up:up/t};}
}
const T=[0,0,0];
