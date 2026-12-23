// The neighbourhood as physics: every house next to the site becomes wall panels, floor plates and inner walls, coarser than the target but the
// same kind of thing. A structure sleeps (no solving at all) until something hits it, then it is sized like the target was and joins the solver.
import {HOOD} from '../shared/hood.js';
import {MAT} from './const.js';
import {box,massProps} from './geom.js';
const {INT,FLOOR,ROOF,CORE,BRICK}=MAT,INSET=.30,T=.30,PLATE=.28;
const split=(a,b,s)=>{const n=Math.max(1,Math.round((b-a)/s)),o=[];for(let i=0;i<=n;i++)o.push(a+(b-a)*i/n);return o;};
/** appends to els/chunks, returns what the renderer needs to hang the facades on */
export function buildHood(els,chunks){
  const out={structures:[],cuts:[],things:[]};
  HOOD.structures.forEach((h,k)=>{
    const first=chunks.length,[x0,y0,z0,x1,,z1]=h.box,F=h.floors,m=h.brick?BRICK:CORE,rho=h.brick?1900:2100;
    const X=split(x0+INSET,x1-INSET,3.7),Z=split(z0+INSET,z1-INSET,3.7),add=(type,b,mats,floor)=>{if(b[3]-b[0]<.03||b[4]-b[1]<.03||b[5]-b[2]<.03)return;const poly=box(...b,mats);els.push({type,poly,sites:[],rho,stiff:1,rebar:type!=='wall'||!h.brick,floor:120+floor,nb:k+1});chunks.push({poly,eid:els.length-1,...massProps(poly)});};
    out.cuts.push({x:X,z:Z});
    if(h.kind==='canopy'){const top=F[F.length-1],t=h.t||.5;for(const[x,z,w]of h.posts)add('col',[x-w/2,y0,z-w/2,x+w/2,top-t,z+w/2],{all:CORE},0);
      for(let i=0;i+1<X.length;i++)for(let j=0;j+1<Z.length;j++)add('slab',[X[i],top-t,Z[j],X[i+1],top,Z[j+1]],{all:CORE,t:ROOF},0);
      out.structures.push({id:h.id,first,last:chunks.length-1});return;}
    const xa=X[0],xb=X[X.length-1],za=Z[0],zb=Z[Z.length-1],alongX=xb-xa>=zb-za,mid=alongX?Z[Math.floor(Z.length/2)]:X[Math.floor(X.length/2)];
    for(let f=0;f+1<F.length;f++){const a=F[f],b=F[f+1]-PLATE;
      for(let i=0;i+1<X.length;i++){add('wall',[X[i],a,za,X[i+1],b,za+T],{all:m,z1:INT},f);add('wall',[X[i],a,zb-T,X[i+1],b,zb],{all:m,z0:INT},f);if(alongX&&F.length>2)add('wall',[X[i],a,mid-.12,X[i+1],b,mid+.12],{all:INT},f);}
      for(let j=0;j+1<Z.length;j++){const p=j?Z[j]:za+T,q=j+2<Z.length?Z[j+1]:zb-T;add('wall',[xa,a,p,xa+T,b,q],{all:m,x1:INT},f);add('wall',[xb-T,a,p,xb,b,q],{all:m,x0:INT},f);if(!alongX&&F.length>2)add('wall',[mid-.12,a,p,mid+.12,b,q],{all:INT},f);}
      for(let i=0;i+1<X.length;i++)for(let j=0;j+1<Z.length;j++)add('slab',[X[i],b,Z[j],X[i+1],b+PLATE,Z[j+1]],{all:CORE,b:INT,t:f+2<F.length?FLOOR:ROOF},f);}
    out.structures.push({id:h.id,first,last:chunks.length-1});});
  return out;}
export const THINGS=HOOD.things;
/** how much force it takes to wreck a thing, newtons */
export const TOUGH={car:7e5,van:8e5,digger:3e6,hut:2.2e5,fence:5e4,lamp:1.6e5,sign:1.6e5,tree:4e5,stall:4e4,bench:4e4,pump:7e4,box:2e5};
export {HOOD};
