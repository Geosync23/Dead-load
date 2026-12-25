// C4 planning: where a tap spreads to (symmetry, supports, floors), grouping, and the firing sequence.
import {massProps} from './geom.js';
const MAXC=400,norm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
// of a stacked shell keep one ring per level
const kindOf=e=>e.type==='scol'?'col':e.type==='plate'?'shell':e.type; // steel supports are planned for like concrete ones
const ring=l=>{const s=l.filter(e=>kindOf(e)==='shell');if(!s.length)return l;const y=Math.min(...s.map(e=>e.lo[1]));return l.filter(e=>kindOf(e)!=='shell'||e.lo[1]<y+.4);};
export class Planner{
  constructor(sim){this.m=sim;this.q=[];this.batch=0;
    // working levels: real floors, with tall storeys and shells subdivided every ~5 m
    const fy=sim.B.floorsY.slice(),top=sim.info.height;this.lv=[];if(sim.els.some(e=>kindOf(e)==='shell'))for(let y=fy[0];y<top-3;y+=5)this.lv.push(y);else this.lv=fy;
    // supports by floor: columns, core walls, bearing walls, shell pieces, reduced to a centre and a size
    this.el=[];sim.els.forEach((e,id)=>{if(e.infill||!['col','core','wall','shell'].includes(kindOf(e))||e.floor>90)return;const m=massProps(e.poly);if(m.hi[1]-m.lo[1]<1.6&&kindOf(e)!=='shell')return;if(kindOf(e)!=='col'&&kindOf(e)!=='shell'&&Math.max(m.hi[0]-m.lo[0],m.hi[2]-m.lo[2])<.5)return;this.el.push({id,core:kindOf(e)==='core'||!!e.lift,type:kindOf(e),lo:m.lo,hi:m.hi,c:m.c,floor:this.lv.findLastIndex(y=>y<=m.c[1])});});
    let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const e of this.el){a=Math.min(a,e.c[0]);b=Math.max(b,e.c[0]);c=Math.min(c,e.c[2]);d=Math.max(d,e.c[2]);}this.box=[a,b,c,d];
    this.nf=Math.max(1,this.lv.length);}
  floorOf(y){return Math.max(0,this.lv.findLastIndex(v=>v<=y+.05));}
  /** the live chunk whose surface is nearest to a rest point; rest space of the standing structure or of loose chunk */
  chunkAt(p,max=.7,eid=-1){const m=this.m,S=m.S,c=S.c;let b=-1,bd=max;
    for(const i of m.sn){if(!i||(eid>=0&&m.eid[i]!==eid))continue;const r=Math.cbrt(S.vol[i])*2.2+max;if(Math.abs(c[i*3]-p[0])>r||Math.abs(c[i*3+1]-p[1])>r||Math.abs(c[i*3+2]-p[2])>r)continue;
      let d=-1e9;for(const f of m.poly[i].f)d=Math.max(d,f.n[0]*p[0]+f.n[1]*p[1]+f.n[2]*p[2]-f.d);d=Math.abs(d)+(m.els[m.eid[i]].infill?.12:0);if(d<bd){bd=d;b=i;}}
    return b;}
  /** face point of a support, on the side facing `n`, at height y (or its own middle) */
  onEl(e,n,y){const h=e.hi[1]-e.lo[1],py=y===undefined?e.lo[1]+Math.min(1.25,h*.45):Math.min(e.hi[1]-.25,Math.max(e.lo[1]+.25,y));
    if(kindOf(e)==='shell'){const o=this.shell||(this.shell=this.shellC()),d=norm([e.c[0]-o[0],0,e.c[2]-o[1]]);return this.surface([e.c[0]+d[0]*1.5,py,e.c[2]+d[2]*1.5],[-d[0],0,-d[2]],e.id);}
    const wx=e.hi[0]-e.lo[0],wz=e.hi[2]-e.lo[2],s=[e.c[0]>=0?1:-1,e.c[2]>=0?1:-1];let N=n||(wx<wz*.6?[s[0],0,0]:wz<wx*.6?[0,0,s[1]]:Math.abs(e.c[0])/(Math.abs(this.box[1])||1)>Math.abs(e.c[2])/(Math.abs(this.box[3])||1)?[s[0],0,0]:[0,0,s[1]]);
    if(wx<wz*.6&&Math.abs(N[0])<.7)N=[s[0],0,0];if(wz<wx*.6&&Math.abs(N[2])<.7)N=[0,0,s[1]];
    N=Math.abs(N[0])>Math.abs(N[2])?[Math.sign(N[0]),0,0]:[0,0,Math.sign(N[2])||1];
    return this.surface([e.c[0]+N[0]*(wx/2+.6),py,e.c[2]+N[2]*(wz/2+.6)],[-N[0],0,-N[2]],e.id);}
  shellC(){let x=0,z=0,n=0;for(const e of this.el)if(kindOf(e)==='shell'){x+=e.c[0];z+=e.c[2];n++;}return[x/n,z/n];}
  /** exact ray against the live polys of one element (or any chunk near): first surface hit in rest space */
  surface(o,d,eid){const m=this.m;let bt=1e9,b=null;for(const i of m.sn){if(!i||(eid>=0&&m.eid[i]!==eid))continue;const c=m.S.c,k=i*3,x=c[k]-o[0],y=c[k+1]-o[1],z=c[k+2]-o[2],t=x*d[0]+y*d[1]+z*d[2],r=Math.cbrt(m.S.vol[i])*2.5+.2;if(x*x+y*y+z*z-t*t>r*r)continue;
      let t0=-1e9,t1=1e9,n=null;for(const f of m.poly[i].f){const q=f.n[0]*d[0]+f.n[1]*d[1]+f.n[2]*d[2],w=f.d-(f.n[0]*o[0]+f.n[1]*o[1]+f.n[2]*o[2]);if(Math.abs(q)<1e-9){if(w<0){t0=1e9;break;}continue;}const v=w/q;if(q<0){if(v>t0){t0=v;n=f.n;}}else if(v<t1)t1=v;}
      if(t0<t1&&t0>-.01&&t0<bt){bt=t0;b={cid:i,n:n.slice()};}}
    if(b)b.p=o.map((v,k)=>v+d[k]*bt);return b;}
  /** resolve a tap to a list of {cid,p,n} */
  targets(m){
    const M=this.m,h=M.cast(m.o,norm(m.d),400,true,true);if(!h||h.node<=0)return null;const rp=M.toChunk(h.node,h.p),q=M.slots[h.slot].q,rn=norm(irot(q,h.n)),hit={cid:h.node,p:rp,n:rn};
    if(h.slot||M.els[M.eid[h.node]].nb)return[hit]; // on rubble a charge is just a charge
    const spread=m.spread||'one',E=M.els[M.eid[h.node]],f0=this.floorOf(rp[1]),rel=rp[1]-(this.lv[f0]||0);let base=[];
    const side=Math.abs(rn[1])>.7?null:rn;let[a,b,c,d]=this.box,cx=(a+b)/2,cz=(c+d)/2;if(kindOf(E)==='shell'){const o=this.shell||(this.shell=this.shellC());[cx,cz]=o;a=c=-1;b=d=1;}
    const sym=list=>{for(const[t,fx,fz]of list){let p=[rp[0]-cx,rp[1],rp[2]-cz],n=rn.slice();if(t){const k=(d-c)/Math.max(b-a,.1);p=[p[2]/k,p[1],p[0]*k];n=norm([n[2],n[1],n[0]]);}p[0]*=fx;p[2]*=fz;n[0]*=fx;n[2]*=fz;p[0]+=cx;p[2]+=cz;base.push({p,n});}};
    if(spread==='one')base=[hit];
    else if(spread==='mirror')sym(Math.abs(rn[0])>Math.abs(rn[2])?[[0,1,1],[0,-1,1]]:[[0,1,1],[0,1,-1]]);
    else if(spread==='quad')sym([[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]]);
    else if(spread==='oct')sym([[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1],[1,1,1],[1,-1,1],[1,1,-1],[1,-1,-1]]);
    const fl=this.floors(m.floors||'this',f0,m.every),out=[];
    if(base.length){for(const f of fl)for(const t of base){const dy=(this.lv[f]||0)-(this.lv[f0]||0);if(t===hit&&f===f0){out.push(hit);continue;}
        const p=[t.p[0],t.p[1]+dy,t.p[2]];const sh=kindOf(E)==='shell'?4.5:1.1;let s=this.surface(p.map((v,k)=>v+t.n[k]*sh),t.n.map(v=>-v),-1);if(s&&Math.hypot(...s.p.map((v,k)=>v-p[k]))>sh+.5)s=null;
        if(!s){const i=this.chunkAt(p,.8);if(i>0)s={cid:i,p,n:t.n};}if(s)out.push(s);}}
    else for(const f of fl){const y=(this.lv[f]||0)+rel;for(const e of this.pattern(spread,f,rp,side))out.push(this.onEl(e,spread==='row'?side:null,Math.abs(rn[1])>.7?undefined:y));}
    return this.uniq(out);
  }
  uniq(l){const o=[];for(const t of l){if(!t)continue;let ok=true;for(const q of o)if(Math.abs(q.p[0]-t.p[0])+Math.abs(q.p[1]-t.p[1])+Math.abs(q.p[2]-t.p[2])<.35){ok=false;break;}if(ok)o.push(t);if(o.length>=MAXC)break;}return o;}
  floors(mode,f0,every){const n=this.nf;let l=[];if(mode==='this')l=[f0];else if(mode==='up')for(let f=f0;f<n;f++)l.push(f);else if(mode==='low3')l=[0,1,2].filter(f=>f<n);else if(mode==='alt')for(let f=f0%2;f<n;f+=2)l.push(f);else for(let f=0;f<n;f++)l.push(f);
    if(every>1)l=l.filter((_,i)=>i%every===0);return l;}
  pattern(kind,f,rp,side){
    let S=this.el.filter(e=>e.floor===f);if(!S.length)return[];const core=S.filter(e=>e.core),sup=ring(S.filter(e=>!e.core)); // around the lift: concrete walls, or the four steel columns of a full frame
    if(kind==='corners'){const src=sup.length?sup:S;let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const e of src){a=Math.min(a,e.c[0]);b=Math.max(b,e.c[0]);c=Math.min(c,e.c[2]);d=Math.max(d,e.c[2]);}
      const o=[];for(const[x,z]of[[a,c],[b,c],[a,d],[b,d]]){let q=null,bd=1e9;for(const e of src){const v=Math.hypot(e.c[0]-x,e.c[2]-z);if(v<bd){bd=v;q=e;}}if(q&&!o.includes(q))o.push(q);}return o;}
    if(kind==='columns')return sup.length?sup:S;
    if(kind==='core'){const src=core.length?core:sup;if(!rp)return core.length?core:this.pattern('corners',f);if(!core.length){let q=null,bd=1e9;for(const e of src){const v=Math.hypot(e.c[0]-rp[0],e.c[2]-rp[2]);if(v<bd){bd=v;q=e;}}return q?[q]:[];}
      let q=null,bd=1e9;for(const e of core){const v=Math.hypot(e.c[0]-rp[0],e.c[2]-rp[2]);if(v<bd){bd=v;q=e;}}return core.filter(e=>Math.hypot(e.c[0]-q.c[0],e.c[2]-q.c[2])<6.2);}
    if(kind==='row'){const x=side&&Math.abs(side[0])>Math.abs(side[2]),v=x?rp[0]:rp[2],k=x?0:2;let bd=1e9;for(const e of sup)bd=Math.min(bd,Math.abs(e.c[k]-v));return sup.filter(e=>Math.abs(e.c[k]-v)<bd+.7);}
    return[...sup,...core];
  }
  put(list,size,g){const m=this.m;this.batch++;let n=0;for(const t of list){if(!t||m.c4.length>=Math.min(MAXC,this.max??MAXC))break;if(m.c4.some(c=>c.cid===t.cid&&Math.hypot(...c.p.map((v,k)=>v-t.p[k]))<.3))continue;const id=m.c4Id++;m.c4.push({id,cid:t.cid,p:t.p,n:t.n,size,g,b:this.batch});m.emit({e:'c4',id,cid:t.cid,p:t.p,n:t.n,g,size});n++;}return n;}
  place(m){this.preview({});const l=this.targets(m);if(!l||!l.length){this.m.emit({e:'miss'});return;}this.put(l,m.size??.5,m.g||1);const t=l[0];this.m.emit({e:'hit',tool:'c4',p:this.m.fromChunk(t.cid,t.p),n:t.n,k:.2});}
  preview(m){const l=m.o?this.targets(m)?.slice(0,MAXC-this.m.c4.length):null;this.m.emit({e:'c4ghost',g:m.g||1,list:(l||[]).map(t=>({p:t.p,n:t.n}))});}
  fill(m){const out=[],mode=m.mode||'columns',max=mode==='max',fl=this.floors(m.floors||'all',0,0);
    for(const f of fl)for(const e of this.pattern(max?'all':mode,f,null,null))out.push(this.onEl(e));
    if(max)for(const f of fl)for(const e of this.pattern('all',f,null,null)){if(out.length>MAXC*1.3)break;const n=e.hi[0]-e.lo[0]<e.hi[2]-e.lo[2]*1.01?[1,0,0]:[0,0,1];out.push(this.onEl(e,n,e.hi[1]-.6));out.push(this.onEl(e,n.map(v=>-v),e.lo[1]+.5));}
    if(!this.put(this.uniq(out),m.size??.5,m.g||1))this.m.emit({e:'miss'});}
  drop(f){const m=this.m;m.c4=m.c4.filter(c=>{if(!f(c))return true;m.emit({e:'c4off',id:c.id});return false;});}
  undo(){const l=this.m.c4;if(!l.length)return;const b=Math.max(...l.map(c=>c.b));this.drop(c=>c.b===b);}
  clear(g){this.drop(c=>!g||c.g===g);}
  pick(m){const M=this.m,d=norm(m.d);let b=null,bd=1e9;for(const c of M.c4){const i=M.resolve(c.cid);if(!M.flag[i])continue;const p=M.fromChunk(i,c.p),x=p.map((v,k)=>v-m.o[k]),t=x[0]*d[0]+x[1]*d[1]+x[2]*d[2];if(t<0)continue;const e=Math.sqrt(Math.max(0,x[0]**2+x[1]**2+x[2]**2-t*t)),lim=Math.min(.8,Math.max(.3,t*.05));if(e<lim&&e+t*.02<bd){bd=e+t*.02;b=c;}}
    if(!b){M.emit({e:'miss'});return;}if(m.action==='remove')this.drop(c=>c===b);else{b.g=m.g||1;M.emit({e:'c4g',id:b.id,g:b.g});}}
  group(m){const M=this.m,l=M.c4,n=Math.max(1,Math.min(8,m.n||4));if(!l.length)return;const K={floorsUp:c=>this.floorOf(c.p[1]),floorsDown:c=>-this.floorOf(c.p[1]),left:c=>c.p[0],front:c=>-c.p[2],inout:c=>Math.hypot(c.p[0],c.p[2]),outin:c=>-Math.hypot(c.p[0],c.p[2]),one:()=>0}[m.by]||(()=>0);
    const v=l.map(K),lo=Math.min(...v),hi=Math.max(...v),dis=[...new Set(v.map(x=>+x.toFixed(2)))].sort((a,b)=>a-b);
    l.forEach((c,i)=>{const g=hi-lo<1e-6?1:dis.length<=n?dis.indexOf(+v[i].toFixed(2))+1:Math.min(n,1+Math.floor((v[i]-lo)/(hi-lo+1e-6)*n));if(g!==c.g){c.g=g;M.emit({e:'c4g',id:c.id,g});}});}
  boom(m){const M=this.m,D=m.delays,by=new Map();const stay=[];for(const c of M.c4){const t=D?D[c.g]:0;if(t===undefined||t===null){stay.push(c);continue;}let a=by.get(c.g);if(!a)by.set(c.g,a=[]);a.push(c);}M.c4=stay;
    for(const[g,a]of by){const t0=M.time+(D?+D[g]:0);let gap=m.stagger||0;if(gap*a.length>6)gap=6/a.length;a.forEach((c,i)=>this.q.push({t:t0+i*gap,c,g,first:i===0}));}
    this.q.sort((a,b)=>a.t-b.t);}
  /** fire what is due; many simultaneous charges are spread over a few steps so the frame never stalls */
  step(){let k=0;const max=6;while(this.q.length&&this.q[0].t<=this.m.time&&k<max){const x=this.q.shift();if(x.first)this.m.emit({e:'boomGroup',g:x.g});this.m.detonate(x.c,this.q.length);k++;}}
  count(){const by=[0,0,0,0,0,0,0,0,0];for(const c of this.m.c4)by[c.g]++;return{total:this.m.c4.length,by,firing:this.q.length};}
}
const irot=(q,n)=>{const a=-q[0],b=-q[1],c=-q[2],w=q[3],[x,y,z]=n,tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);return[x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];};
