// Structural model: every chunk is a rigid 6-DOF node, every shared face is an elastic beam-like bond.
// Solves K u = f with a warm-started preconditioned conjugate gradient, a few iterations per step, so that load visibly
// *migrates* through the frame after something is removed instead of snapping to a new equilibrium.
export const E0=3e9;               // model stiffness (soft on purpose: deflections become visible)
const MB=60000;
export class Struct{
  constructor(maxN){
    const N=this.maxN=maxN,F=n=>new Float64Array(n);
    this.n=0;this.c=F(N*3);this.m=F(N);this.vol=F(N);this.alive=new Uint8Array(N);this.fixed=new Uint8Array(N);
    this.isl=new Int32Array(N);this.adj=new Array(N);
    this.f=F(N*6);this.u=F(N*6);this.r=F(N*6);this.z=F(N*6);this.p=F(N*6);this.q=F(N*6);this.pre=F(N*36);this.preDirty=new Uint8Array(N);
    // bonds
    this.b=0;this.ba=new Int32Array(MB);this.bb=new Int32Array(MB);this.on=new Uint8Array(MB);this.A=F(MB);this.dmg=F(MB);this.sf=F(MB);this.util=new Float32Array(MB);
    this.g=F(MB*27);               // [n3,t1 3,t2 3, ra3, rb3, kn,kt,kb1,kb2,ktor, w,h,Z1,Z2, cx,cy,cz]
    this.ft=F(MB);this.fc=F(MB);this.fv=F(MB);this.kind=new Uint8Array(MB);
    this.freeB=[];
    this.rz=0;this.fresh=true;
  }
  node(i,c,m,V,fixed){if(i>=this.n)this.n=i+1;this.c.set(c,i*3);this.m[i]=m;this.vol[i]=V;this.alive[i]=1;this.fixed[i]=fixed?1:0;this.isl[i]=0;this.adj[i]=[];this.preDirty[i]=1;for(let k=0;k<6;k++)this.u[i*6+k]=this.f[i*6+k]=0;}
  /** ct = contact patch from geom.contact, st = stiffness factor, S = {ft,fc,fv} */
  bond(a,b,ct,st,S,dmg=0){
    const i=this.freeB.length?this.freeB.pop():this.b<MB?this.b++:-1;if(i<0)return -1;
    const g=this.g,o=i*27,c=this.c,A=ct.A;this.ba[i]=a;this.bb[i]=b;this.on[i]=1;this.A[i]=A;this.dmg[i]=dmg;this.util[i]=0;
    for(let k=0;k<3;k++){g[o+k]=ct.n[k];g[o+3+k]=ct.t1[k];g[o+6+k]=ct.t2[k];g[o+9+k]=ct.c[k]-c[a*3+k];g[o+12+k]=ct.c[k]-c[b*3+k];g[o+24+k]=ct.c[k];}
    const L=Math.max(.35,Math.abs((c[b*3]-c[a*3])*ct.n[0]+(c[b*3+1]-c[a*3+1])*ct.n[1]+(c[b*3+2]-c[a*3+2])*ct.n[2]));
    const kn=E0*st*A/L,w=ct.w,h=ct.h;
    g[o+15]=kn;g[o+16]=kn*.42;
    // moment about t2 bends across w, moment about t1 bends across h
    g[o+17]=kn*h*h/12;g[o+18]=kn*w*w/12;g[o+19]=kn*.42*(w*w+h*h)/12;
    g[o+20]=w;g[o+21]=h;g[o+22]=A*h/6;g[o+23]=A*w/6;
    this.ft[i]=S.ft;this.fc[i]=S.fc;this.fv[i]=S.fv;this.kind[i]=S.kind||0;this.sf[i]=1-.8*dmg;
    this.adj[a].push(i);this.adj[b].push(i);this.preDirty[a]=this.preDirty[b]=1;this.fresh=true;return i;
  }
  cut(i){if(!this.on[i])return;this.on[i]=0;const a=this.ba[i],b=this.bb[i];rm(this.adj[a],i);rm(this.adj[b],i);this.preDirty[a]=this.preDirty[b]=1;this.fresh=true;this.dead=(this.dead||[]);this.dead.push(i);}
  /** ids become reusable only after the step, so event code may still read them */
  recycle(){if(this.dead){for(const i of this.dead)this.freeB.push(i);this.dead=null;}}
  soften(i,s){if(Math.abs(this.sf[i]-s)<.12)return;this.sf[i]=s;this.preDirty[this.ba[i]]=this.preDirty[this.bb[i]]=1;this.fresh=true;}

  /** y = K x over a bond list; x,y are 6/node arrays; caller zeroes y for its nodes */
  mul(list,nb,x,y){
    const g=this.g,ba=this.ba,bb=this.bb,sf=this.sf;
    for(let k=0;k<nb;k++){
      const i=list[k],o=i*27,a=ba[i]*6,b=bb[i]*6,s=sf[i];
      const n0=g[o],n1=g[o+1],n2=g[o+2],a0=g[o+9],a1=g[o+10],a2=g[o+11],b0=g[o+12],b1=g[o+13],b2=g[o+14];
      const A3=x[a+3],A4=x[a+4],A5=x[a+5],B3=x[b+3],B4=x[b+4],B5=x[b+5];
      const dx=x[b]+(B4*b2-B5*b1)-x[a]-(A4*a2-A5*a1),dy=x[b+1]+(B5*b0-B3*b2)-x[a+1]-(A5*a0-A3*a2),dz=x[b+2]+(B3*b1-B4*b0)-x[a+2]-(A3*a1-A4*a0);
      const r0=B3-A3,r1=B4-A4,r2=B5-A5,kt=g[o+16]*s,dn=(g[o+15]*s-kt)*(dx*n0+dy*n1+dz*n2);
      const F0=kt*dx+dn*n0,F1=kt*dy+dn*n1,F2=kt*dz+dn*n2;
      const t3=g[o+3],t4=g[o+4],t5=g[o+5],t6=g[o+6],t7=g[o+7],t8=g[o+8];
      const m1=g[o+17]*s*(r0*t3+r1*t4+r2*t5),m2=g[o+18]*s*(r0*t6+r1*t7+r2*t8),m3=g[o+19]*s*(r0*n0+r1*n1+r2*n2);
      const M0=m1*t3+m2*t6+m3*n0,M1=m1*t4+m2*t7+m3*n1,M2=m1*t5+m2*t8+m3*n2;
      y[a]-=F0;y[a+1]-=F1;y[a+2]-=F2;y[a+3]-=a1*F2-a2*F1+M0;y[a+4]-=a2*F0-a0*F2+M1;y[a+5]-=a0*F1-a1*F0+M2;
      y[b]+=F0;y[b+1]+=F1;y[b+2]+=F2;y[b+3]+=b1*F2-b2*F1+M0;y[b+4]+=b2*F0-b0*F2+M1;y[b+5]+=b0*F1-b1*F0+M2;
    }
  }
  /** exact 6x6 diagonal block, inverted */
  precond(i){
    const K=T36.fill(0),g=this.g;
    for(const e of this.adj[i]){const o=e*27,s=this.sf[e],q=this.ba[e]===i?o+9:o+12,r0=g[q],r1=g[q+1],r2=g[q+2],kn=g[o+15]*s,kt=g[o+16]*s;
      const n=[g[o],g[o+1],g[o+2]],kb=[g[o+17]*s,g[o+18]*s,g[o+19]*s],R=[0,r2,-r1,-r2,0,r0,r1,-r0,0]; // du = u + R*th
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){const k=(a===b?kt:0)+(kn-kt)*n[a]*n[b];K[a*6+b]+=k;T9[a*3+b]=k;}
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){let v=0;for(let c=0;c<3;c++)v+=T9[a*3+c]*R[c*3+b];T9b[a*3+b]=v;K[a*6+3+b]+=v;K[(3+b)*6+a]+=v;}
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){let v=0;for(let c=0;c<3;c++)v+=R[c*3+a]*T9b[c*3+b];
        v+=kb[0]*g[o+3+a]*g[o+3+b]+kb[1]*g[o+6+a]*g[o+6+b]+kb[2]*n[a]*n[b];K[(3+a)*6+3+b]+=v;}
    }
    for(let a=0;a<6;a++)K[a*7]+=1e3;inv6(K,this.pre,i*36);this.preDirty[i]=0;
  }
  /** iterate on nodes/bonds; restart=true rebuilds the residual. Returns relative residual. */
  solve(nodes,nn,bonds,nb,iters,restart,st=this){
    const{u,f,r,z,p,q,pre,fixed}=this;let rz=st.rz||0;
    if(restart){
      for(let k=0;k<nn;k++){const i=nodes[k];if(this.preDirty[i])this.precond(i);const o=i*6;q[o]=q[o+1]=q[o+2]=q[o+3]=q[o+4]=q[o+5]=0;}
      this.mul(bonds,nb,u,q);rz=0;let ff=0;
      for(let k=0;k<nn;k++){const i=nodes[k],o=i*6;for(let d=0;d<6;d++){r[o+d]=fixed[i]?0:f[o+d]-q[o+d];}
        this.apply(i);for(let d=0;d<6;d++){p[o+d]=z[o+d];rz+=r[o+d]*z[o+d];}}
      for(let k=0;k<nn;k++){const i=nodes[k];if(fixed[i])continue;const o=i*6,P=i*36;for(let a=0;a<6;a++){let v=0;for(let b=0;b<6;b++)v+=pre[P+a*6+b]*f[o+b];ff+=v*f[o+a];}}
      st.ff=ff||1e-30;
    }
    for(let it=0;it<iters;it++){
      if(rz<=1e-9*st.ff)break;
      for(let k=0;k<nn;k++){const o=nodes[k]*6;q[o]=q[o+1]=q[o+2]=q[o+3]=q[o+4]=q[o+5]=0;}
      this.mul(bonds,nb,p,q);let pq=0;
      for(let k=0;k<nn;k++){const i=nodes[k],o=i*6;if(fixed[i])continue;pq+=p[o]*q[o]+p[o+1]*q[o+1]+p[o+2]*q[o+2]+p[o+3]*q[o+3]+p[o+4]*q[o+4]+p[o+5]*q[o+5];}
      if(!(pq>0))break;const al=rz/pq;let rn=0;
      for(let k=0;k<nn;k++){const i=nodes[k],o=i*6;if(fixed[i])continue;for(let d=o;d<o+6;d++){u[d]+=al*p[d];r[d]-=al*q[d];}
        const P=i*36,r0=r[o],r1=r[o+1],r2=r[o+2],r3=r[o+3],r4=r[o+4],r5=r[o+5];
        for(let a=0;a<6;a++){const w=P+a*6,v=pre[w]*r0+pre[w+1]*r1+pre[w+2]*r2+pre[w+3]*r3+pre[w+4]*r4+pre[w+5]*r5;z[o+a]=v;rn+=v*r[o+a];}}
      const be=rn/rz;rz=rn;for(let k=0;k<nn;k++){const o=nodes[k]*6;for(let d=o;d<o+6;d++)p[d]=z[d]+be*p[d];}
    }
    st.rz=rz;return Math.sqrt(rz/st.ff);
  }
  apply(i){const o=i*6,{r,z,pre}=this;if(this.fixed[i]){for(let d=0;d<6;d++)z[o+d]=0;return;}for(let a=0;a<6;a++){let v=0;for(let b=0;b<6;b++)v+=pre[i*36+a*6+b]*r[o+b];z[o+a]=v;}}

  /** demand of one bond: fills D = [tension, compression, shear] stresses in Pa */
  stress(i){
    const g=this.g,o=i*27,a=this.ba[i]*6,b=this.bb[i]*6,x=this.u,s=this.sf[i];
    const a0=g[o+9],a1=g[o+10],a2=g[o+11],b0=g[o+12],b1=g[o+13],b2=g[o+14],A3=x[a+3],A4=x[a+4],A5=x[a+5],B3=x[b+3],B4=x[b+4],B5=x[b+5];
    const dx=x[b]+(B4*b2-B5*b1)-x[a]-(A4*a2-A5*a1),dy=x[b+1]+(B5*b0-B3*b2)-x[a+1]-(A5*a0-A3*a2),dz=x[b+2]+(B3*b1-B4*b0)-x[a+2]-(A3*a1-A4*a0);
    const r0=B3-A3,r1=B4-A4,r2=B5-A5,n0=g[o],n1=g[o+1],n2=g[o+2],dn=dx*n0+dy*n1+dz*n2,sx=dx-dn*n0,sy=dy-dn*n1,sz=dz-dn*n2;
    const A=this.A[i],ax=g[o+15]*s*dn/A,sh=g[o+16]*s*Math.sqrt(sx*sx+sy*sy+sz*sz)/A;
    const be=Math.abs(g[o+17]*s*(r0*g[o+3]+r1*g[o+4]+r2*g[o+5]))/g[o+22]+Math.abs(g[o+18]*s*(r0*g[o+6]+r1*g[o+7]+r2*g[o+8]))/g[o+23];
    const to=Math.abs(g[o+19]*s*(r0*n0+r1*n1+r2*n2))/(A*Math.max(g[o+20],g[o+21])*.3);
    D[0]=ax+be;D[1]=be-ax;D[2]=sh+to*.5;D[3]=ax*A;return D;
  }
  utilOf(i){const d=this.stress(i);const t=d[0]/this.ft[i],c=d[1]/this.fc[i],v=d[2]/this.fv[i];return Math.max(t,c,v,Math.max(t,0)*.7+v*.7);}
}
export const D=new Float64Array(4);
const T36=new Float64Array(36),T9=new Float64Array(9),T9b=new Float64Array(9),W=new Float64Array(72);
function rm(a,v){const k=a.indexOf(v);if(k>=0){a[k]=a[a.length-1];a.pop();}}
function inv6(K,out,o){ // Gauss-Jordan, SPD so no pivoting
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){W[i*12+j]=K[i*6+j];W[i*12+6+j]=i===j?1:0;}
  for(let i=0;i<6;i++){const p=1/W[i*13];for(let j=i;j<12;j++)W[i*12+j]*=p;for(let k=0;k<6;k++)if(k!==i){const m=W[k*12+i];if(m)for(let j=i;j<12;j++)W[k*12+j]-=m*W[i*12+j];}}
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)out[o+i*6+j]=W[i*12+6+j];
}
