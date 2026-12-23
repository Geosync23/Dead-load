// Convex polyhedra: boxes, plane clipping, Voronoi fracture, contact patches between touching solids.
// Poly = { f:[ {v:Float64 flat xyz[], n:[x,y,z], d, m:material} ] }   (n.x = d on the face, n points outwards)
import {MAT} from './const.js';
const EPS=1e-5;

export function rng(seed){let s=seed>>>0||1;return()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

function face(v,m){ // plane from the first non-degenerate corner (Newell)
  let nx=0,ny=0,nz=0;const k=v.length;
  for(let i=0;i<k;i+=3){const j=(i+3)%k;nx+=(v[i+1]-v[j+1])*(v[i+2]+v[j+2]);ny+=(v[i+2]-v[j+2])*(v[i]+v[j]);nz+=(v[i]-v[j])*(v[i+1]+v[j+1]);}
  const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;return{v,n:[nx,ny,nz],d:nx*v[0]+ny*v[1]+nz*v[2],m};
}
/** Hexahedron from 8 corners: 0-3 bottom loop, 4-7 the same loop on top. mats: [bottom,top,side01,side12,side23,side30] */
export function hexa(c,mats){
  const q=(a,b,e,g,m)=>face([...c[a],...c[b],...c[e],...c[g]],m);
  const fs=[q(0,1,2,3,mats[0]),q(4,7,6,5,mats[1]),q(0,4,5,1,mats[2]),q(1,5,6,2,mats[3]),q(2,6,7,3,mats[4]),q(3,7,4,0,mats[5])];
  // make sure normals point outwards
  let x=0,y=0,z=0;for(const p of c){x+=p[0]/8;y+=p[1]/8;z+=p[2]/8;}
  for(let i=0;i<6;i++){const f=fs[i];if(f.n[0]*x+f.n[1]*y+f.n[2]*z>f.d){const r=[];for(let k=f.v.length-3;k>=0;k-=3)r.push(f.v[k],f.v[k+1],f.v[k+2]);fs[i]=face(r,f.m);}}
  return{f:fs};
}
/** Axis box. mats {b,t,x0,x1,z0,z1,all} */
export function box(x0,y0,z0,x1,y1,z1,m){
  const g=k=>m[k]??m.all??MAT.CORE;
  return hexa([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[g('b'),g('t'),g('z0'),g('x1'),g('z1'),g('x0')]);
}
/** Keep the side n.x <= d. Returns null if nothing is left, the same object if untouched. */
export function clip(poly,nx,ny,nz,d,mat=MAT.RAW){
  let any=false,all=true;
  for(const f of poly.f){const v=f.v;for(let i=0;i<v.length;i+=3){const s=nx*v[i]+ny*v[i+1]+nz*v[i+2]-d;if(s>EPS)any=true;if(s<-EPS)all=false;}}
  if(!any)return poly; if(all)return null;
  const out=[],cap=[];
  for(const f of poly.f){
    const v=f.v,k=v.length,r=[];
    for(let i=0;i<k;i+=3){
      const j=(i+3)%k,ax=v[i],ay=v[i+1],az=v[i+2],bx=v[j],by=v[j+1],bz=v[j+2];
      const sa=nx*ax+ny*ay+nz*az-d,sb=nx*bx+ny*by+nz*bz-d;
      if(sa<=EPS){r.push(ax,ay,az);if(sa>=-EPS)cap.push(ax,ay,az);}
      if((sa>EPS&&sb<-EPS)||(sa<-EPS&&sb>EPS)){const t=sa/(sa-sb),x=ax+(bx-ax)*t,y=ay+(by-ay)*t,z=az+(bz-az)*t;r.push(x,y,z);cap.push(x,y,z);}
    }
    if(r.length>=9)out.push({v:r,n:f.n,d:f.d,m:f.m});
  }
  // cap polygon: angular sort of unique points
  const u=[];for(let i=0;i<cap.length;i+=3){let dup=false;for(const q of u)if(Math.abs(q[0]-cap[i])+Math.abs(q[1]-cap[i+1])+Math.abs(q[2]-cap[i+2])<1e-4){dup=true;break;}if(!dup)u.push([cap[i],cap[i+1],cap[i+2]]);}
  if(u.length>=3){
    let cx=0,cy=0,cz=0;for(const q of u){cx+=q[0];cy+=q[1];cz+=q[2];}cx/=u.length;cy/=u.length;cz/=u.length;
    const [t1,t2]=basis(nx,ny,nz);
    for(const q of u){const x=q[0]-cx,y=q[1]-cy,z=q[2]-cz;q[3]=Math.atan2(x*t2[0]+y*t2[1]+z*t2[2],x*t1[0]+y*t1[1]+z*t1[2]);}
    u.sort((a,b)=>a[3]-b[3]);const v=[];for(const q of u)v.push(q[0],q[1],q[2]);
    out.push({v,n:[nx,ny,nz],d,m:mat});
  }
  return out.length>=4?{f:out}:null;
}
/** Two unit vectors with t1 x t2 = n */
export function basis(nx,ny,nz){
  let ax=0,ay=0,az=0;if(Math.abs(ny)<.9)ay=1;else ax=1;
  let x=ay*nz-az*ny,y=az*nx-ax*nz,z=ax*ny-ay*nx;const l=Math.hypot(x,y,z);x/=l;y/=l;z/=l;
  return[[x,y,z],[ny*z-nz*y,nz*x-nx*z,nx*y-ny*x]];
}
export function massProps(poly){
  const o=poly.f[0].v,ox=o[0],oy=o[1],oz=o[2];let V=0,x=0,y=0,z=0;
  let a=1e9,b=1e9,c=1e9,A=-1e9,B=-1e9,C=-1e9;
  for(const f of poly.f){const v=f.v;
    for(let i=0;i<v.length;i+=3){a=Math.min(a,v[i]);A=Math.max(A,v[i]);b=Math.min(b,v[i+1]);B=Math.max(B,v[i+1]);c=Math.min(c,v[i+2]);C=Math.max(C,v[i+2]);}
    const px=v[0]-ox,py=v[1]-oy,pz=v[2]-oz;
    for(let i=3;i+5<v.length;i+=3){
      const qx=v[i]-ox,qy=v[i+1]-oy,qz=v[i+2]-oz,rx=v[i+3]-ox,ry=v[i+4]-oy,rz=v[i+5]-oz;
      const t=(px*(qy*rz-qz*ry)+py*(qz*rx-qx*rz)+pz*(qx*ry-qy*rx))/6;V+=t;x+=t*(px+qx+rx)/4;y+=t*(py+qy+ry)/4;z+=t*(pz+qz+rz)/4;}
  }
  if(V<1e-9)return{V:0,c:[ox,oy,oz],lo:[a,b,c],hi:[A,B,C]};
  return{V,c:[ox+x/V,oy+y/V,oz+z/V],lo:[a,b,c],hi:[A,B,C]};
}
/** Voronoi cells of the sites inside poly. */
export function voronoi(poly,sites,mat=MAT.RAW){
  const n=sites.length;if(n<2)return[poly];const out=[],near=new Array(n);
  for(let i=0;i<n;i++){
    const s=sites[i];for(let j=0;j<n;j++){const q=sites[j];near[j]=[(q[0]-s[0])**2+(q[1]-s[1])**2+(q[2]-s[2])**2,j];}
    near.sort((a,b)=>a[0]-b[0]);let p=poly;
    for(let k=1;k<n&&p;k++){
      const D=Math.sqrt(near[k][0]);if(D<1e-4)continue;
      if(k>6&&(k&3)===0){let R=0;for(const f of p.f)for(let q=0;q<f.v.length;q+=3)R=Math.max(R,Math.hypot(f.v[q]-s[0],f.v[q+1]-s[1],f.v[q+2]-s[2]));if(D>2*R)break;}
      const q=sites[near[k][1]],nx=(q[0]-s[0])/D,ny=(q[1]-s[1])/D,nz=(q[2]-s[2])/D;
      p=clip(p,nx,ny,nz,nx*(s[0]+q[0])/2+ny*(s[1]+q[1])/2+nz*(s[2]+q[2])/2,mat);
    }
    if(p)out.push(p);
  }
  return out;
}
/** Contact patch between two solids sharing a face plane: {A,c,n(a->b),t1,t2,w,h} or null */
export function contact(a,b){
  let best=null;
  for(const f of a.f)for(const g of b.f){
    const n=f.n,m=g.n;if(n[0]*m[0]+n[1]*m[1]+n[2]*m[2]>-.9995||Math.abs(f.d+g.d)>4e-3)continue;
    const [t1,t2]=basis(n[0],n[1],n[2]);
    let P=[];const v=f.v;for(let i=0;i<v.length;i+=3)P.push(v[i]*t1[0]+v[i+1]*t1[1]+v[i+2]*t1[2],v[i]*t2[0]+v[i+1]*t2[1]+v[i+2]*t2[2]);
    const Q=[],w=g.v;for(let i=w.length-3;i>=0;i-=3)Q.push(w[i]*t1[0]+w[i+1]*t1[1]+w[i+2]*t1[2],w[i]*t2[0]+w[i+1]*t2[1]+w[i+2]*t2[2]);
    for(let i=0;i<Q.length&&P.length>=6;i+=2){ // clip P by each edge of Q (ccw)
      const j=(i+2)%Q.length,ex=Q[j]-Q[i],ey=Q[j+1]-Q[i+1],R=[];
      for(let k=0;k<P.length;k+=2){const l=(k+2)%P.length,sa=ex*(P[k+1]-Q[i+1])-ey*(P[k]-Q[i]),sb=ex*(P[l+1]-Q[i+1])-ey*(P[l]-Q[i]);
        if(sa>=0)R.push(P[k],P[k+1]);if((sa>0&&sb<0)||(sa<0&&sb>0)){const t=sa/(sa-sb);R.push(P[k]+(P[l]-P[k])*t,P[k+1]+(P[l+1]-P[k+1])*t);}}
      P=R;
    }
    if(P.length<6)continue;
    let A=0,cx=0,cy=0;const X=P[0],Y=P[1];
    for(let i=2;i+3<P.length;i+=2){const t=((P[i]-X)*(P[i+3]-Y)-(P[i+1]-Y)*(P[i+2]-X))/2;A+=t;cx+=t*(X+P[i]+P[i+2])/3;cy+=t*(Y+P[i+1]+P[i+3])/3;}
    if(A<2e-3||(best&&best.A>=A))continue;cx/=A;cy/=A;
    let xx=0,yy=0,xy=0; // second moments, for bending stiffness about the principal axes
    for(let i=2;i+3<P.length;i+=2){const t=((P[i]-X)*(P[i+3]-Y)-(P[i+1]-Y)*(P[i+2]-X))/2;
      const a0=X-cx,b0=Y-cy,a1=P[i]-cx,b1=P[i+1]-cy,a2=P[i+2]-cx,b2=P[i+3]-cy,sx=a0+a1+a2,sy=b0+b1+b2;
      xx+=t*(a0*a0+a1*a1+a2*a2+sx*sx)/12;yy+=t*(b0*b0+b1*b1+b2*b2+sy*sy)/12;xy+=t*(a0*b0+a1*b1+a2*b2+sx*sy)/12;}
    const th=.5*Math.atan2(2*xy,xx-yy),co=Math.cos(th),si=Math.sin(th);
    const I1=xx*co*co+2*xy*si*co+yy*si*si,I2=xx*si*si-2*xy*si*co+yy*co*co; // spread along e1 and e2
    const e1=[t1[0]*co+t2[0]*si,t1[1]*co+t2[1]*si,t1[2]*co+t2[2]*si],e2=[t2[0]*co-t1[0]*si,t2[1]*co-t1[1]*si,t2[2]*co-t1[2]*si];
    best={A,n:n.slice(),c:[t1[0]*cx+t2[0]*cy+n[0]*f.d,t1[1]*cx+t2[1]*cy+n[1]*f.d,t1[2]*cx+t2[2]*cy+n[2]*f.d],t1:e1,t2:e2,w:Math.sqrt(12*Math.max(I1,1e-9)/A),h:Math.sqrt(12*Math.max(I2,1e-9)/A)};
  }
  return best;
}
/** Growable render batch in the contract's Geo layout */
export class GeoWriter{
  constructor(){this.p=[];this.n=[];this.m=[];this.c=[];this.i=[];}
  poly(poly,cid,mat){for(const f of poly.f){const b=this.c.length,v=f.v,k=v.length/3;
    for(let i=0;i<v.length;i+=3){this.p.push(v[i],v[i+1],v[i+2]);this.n.push(f.n[0]*127,f.n[1]*127,f.n[2]*127);this.m.push(mat??f.m);this.c.push(cid);}
    for(let i=1;i+1<k;i++)this.i.push(b,b+i,b+i+1);}}
  get empty(){return !this.c.length;}
  done(){return{pos:new Float32Array(this.p),nrm:new Int8Array(this.n),mat:new Uint8Array(this.m),cid:new Uint16Array(this.c),idx:new Uint32Array(this.i)};}
}
