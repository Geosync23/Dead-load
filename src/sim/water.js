// The wave. Two coupled representations of one body of water, volume conserving between them:
//   moving water  : position based fluid (incompressible particles) that collides with every chunk, pane and car and pushes back
//   standing water: a shallow water sheet on a 1 m grid; rubble takes up room in it, so the level rises around and inside the pile
import {BASE} from './buildings.js';
const DT=1/60,G=9.81,N=128,HALF=64,WALL=-50,CS=1.5,CX=90,CY=44,CAP={low:2400,med:4200,high:6500};
const norm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
export class Water{
  constructor(m){this.m=m;this.on=false;this.bk=null;}
  start(){
    const M=this.M=CAP[this.m.info&&Object.keys(CAP).find(k=>this.m.qname===k)]||CAP.med;this.cap=M+400;const C=this.cap,f=k=>new Float32Array(C*k);
    this.p=f(3);this.q=f(3);this.v=f(3);this.sent=f(4);this.foam=f(1);this.rho=f(1);this.lam=f(1);this.g=f(3);this.n=0;this.nn=new Uint8Array(C);
    this.pairs=new Int32Array(C*60);this.pr=new Float32Array(C*30);this.cell=new Int32Array(C);this.srt=new Int32Array(C);
    this.pl=new Float32Array(C*16);this.pc=new Int32Array(C*4);this.pn=new Uint8Array(C); // contact planes and their owners
    this.head=new Int32Array(CX*CY*CX);this.nx=new Int32Array(60000);this.id=new Int32Array(60000);
    this.d=new Float32Array(N*N);this.fx=new Float32Array(N*N);this.fz=new Float32Array(N*N);this.bed=new Float32Array(N*N);this.por=new Float32Array(N*N).fill(1);this.sf=new Float32Array(N*N);this.spd=new Float32Array(N*N);this.eta=new Float32Array(N*N);
    const pl=this.m.poly[0];let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const f of pl.f)for(let i=0;i<f.v.length;i+=3){a=Math.min(a,f.v[i]);b=Math.max(b,f.v[i]);c=Math.min(c,f.v[i+2]);d=Math.max(d,f.v[i+2]);}
    this.foot=[a,b,c,d];for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=i+.5-HALF,z=j+.5-HALF;this.bed[j*N+i]=x<WALL||z<WALL?99:x>a&&x<b&&z>c&&z<d?BASE:0;}
    this.walls();this.on=true;this.total=0;this.drained=0;this.rate=0;this.k=0;this.rad=new Float32Array(this.m.poly.length+20000);this.radOf=[];this.sheetId=0;this.sheetSent=-1;this.load=new Map();this.pushed=0;}
  /** houses that still stand keep the flood out; torn open ones let it in */
  walls(){const m=this.m;for(const h of m.hood||[]){const k=h.k,B=m.B.hood.cuts[k],shut=!h.sized||h.left>.45;if(h.id==='canopy'||h.shut===shut&&h.wb===this)continue;h.shut=shut;h.wb=this;const x0=B.x[0]-.3,x1=B.x[B.x.length-1]+.3,z0=B.z[0]-.3,z1=B.z[B.z.length-1]+.3;
      for(let j=Math.max(0,Math.floor(z0+HALF));j<Math.min(N,z1+HALF);j++)for(let i=Math.max(0,Math.floor(x0+HALF));i<Math.min(N,x1+HALF);i++){const c=j*N+i;if(i+.5-HALF<WALL||j+.5-HALF<WALL)continue;this.bed[c]=shut?99:.13;}}}
  /** size 0..1, power 0..1 (1 is far beyond anything real). A tap on something pours at it; a tap on open ground puts the bucket there, facing the
   *  building. With from/to the player has placed and aimed it by hand. */
  cmd(c){const m=this.m;
    if(c.c==='waterClear'){this.draining=1;if(this.bk){this.drained+=this.bk.left;this.bk.left=0;}return;}
    if(this.bk){m.emit({e:'miss'});return;}
    if(!this.on)this.start();this.draining=0;
    const d=norm(c.d),h=m.cast(c.o,d),t=h?h.p:[0,0,0],[a,b,e,f]=this.foot;const mid=[(a+b)/2,0,(e+f)/2],open=!h||h.node<=0&&!h.prop||h.p[1]<.6;let dir=[t[0]-c.o[0],0,t[2]-c.o[2]];dir=Math.hypot(...dir)<1?[-.7,0,-.7]:norm(dir);
    const V=400+2200*Math.pow(Math.max(0,Math.min(1,c.size??.5)),1.3),R=Math.cbrt(V/(Math.PI*1.6*.9)),H=1.6*R;const pow=Math.max(0,Math.min(1,c.power??.45));let D=6;const at=()=>[t[0]-dir[0]*D,0,t[2]-dir[2]*D];
    for(;D<60;D+=.5){const p=at();if(p[0]<a-R-4||p[0]>b+R+4||p[2]<e-R-4||p[2]>f+R+4)break;}
    let p=at(),aim=t;if(c.from){p=[c.from[0],0,c.from[1]];aim=[c.to[0],0,c.to[1]];}else if(open){p=[t[0],0,t[2]];aim=mid;}
    // never inside the building: slide out along the line from its middle
    {let q=norm([p[0]-mid[0]||.01,0,p[2]-mid[2]||.01]);for(let i=0;i<80&&p[0]>a-R-1.5&&p[0]<b+R+1.5&&p[2]>e-R-1.5&&p[2]<f+R+1.5;i++){p[0]+=q[0]*.6;p[2]+=q[2]*.6;}}
    p[0]=Math.max(-34+R,Math.min(52,p[0]));p[2]=Math.max(-34+R,Math.min(52,p[2]));{const v=[aim[0]-p[0],0,aim[2]-p[2]];dir=Math.hypot(...v)<.5?norm([mid[0]-p[0]||.01,0,mid[2]-p[2]]):norm(v);}
    const vp=Math.max(.1,V/this.M);if(!this.vp||this.n<50){this.setSize(vp);}
    this.pow=pow;this.punch=(.7+1.5*Math.pow(c.size??.5,1.3))*(.5+15*Math.pow(pow,1.9));this.total+=V;this.bk={p,dir,yaw:Math.atan2(dir[0],dir[2]),R,H,V,left:V,t:c.from?.44:0,tilt:0,carry:0};}
  setSize(vp){ // particles still around keep their count; volume is carried per particle size, so pool the stragglers first
    for(let i=this.n-1;i>=0;i--)this.merge(i);const s=Math.cbrt(vp),h=this.h=1.95*s;this.vp=vp;this.s=s;this.r=s*.5;this.mp=1000*vp;
    this.P6=315/(64*Math.PI*h**9);this.SP=-45/(Math.PI*h**6);let r0=0,g2=0;for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++){const q=(x*x+y*y+z*z)*s*s;if(q<h*h){r0+=this.P6*(h*h-q)**3;const l=Math.sqrt(q);if(l>0)g2+=(this.SP*(h-l)**2)**2;}}
    this.r0=r0;this.eps=g2/(r0*r0)*.12;}
  addP(x,y,z,vx,vy,vz){if(this.n>=this.cap)return false;const i=this.n++,k=i*3;this.p[k]=x;this.p[k+1]=y;this.p[k+2]=z;this.v[k]=vx;this.v[k+1]=vy;this.v[k+2]=vz;const s=i*4;this.sent[s]=x;this.sent[s+1]=y;this.sent[s+2]=z;this.sent[s+3]=this.foam[i]=.5;return true;}
  kill(i){const l=--this.n;if(i===l)return;for(const a of[this.p,this.v,this.q]){a[i*3]=a[l*3];a[i*3+1]=a[l*3+1];a[i*3+2]=a[l*3+2];}for(let k=0;k<4;k++)this.sent[i*4+k]=this.sent[l*4+k];this.foam[i]=this.foam[l];}
  cellOf(x,z){const i=Math.floor(x+HALF),j=Math.floor(z+HALF);return i<0||j<0||i>=N||j>=N?-1:j*N+i;}
  wet(p){const c=this.cellOf(p[0],p[2]);return c>=0&&this.d[c]>.05&&p[1]<this.eta[c]+3.5;}
  /** particle joins the standing water, bringing its momentum along */
  merge(i){const k=i*3,x=this.p[k],z=this.p[k+2],c=this.cellOf(x,z);if(c<0||this.bed[c]>50){this.drained+=this.vp;this.kill(i);return;}
    let w=0;const W=[];for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const q=c+b*N+a,ii=c%N+a;if(q<0||q>=N*N||ii<0||ii>=N||this.bed[q]>50)continue;const u=(a?.5:1)*(b?.5:1);W.push([q,u]);w+=u;}
    for(const[q,u]of W){this.d[q]+=this.vp*u/w;this.sf[q]=Math.min(1,this.sf[q]+.10*u*Math.min(1,.3+Math.hypot(this.v[k],this.v[k+2])*.25));}
    this.fx[c]+=this.vp*this.v[k]*.5;this.fz[c]+=this.vp*this.v[k+2]*.5;this.kill(i);}
  // ------------------------------------------------------------------ bucket
  pour(){const b=this.bk;if(!b)return;const m=this.m;b.t+=DT;const t=b.t,T0=1.25,T1=2.9;if(t>=.45&&!b.in){b.in=1;m.emit({e:'bucketIn',p:b.p,r:b.R,h:b.H});}
    if(t>T0&&!b.tip){b.tip=1;m.emit({e:'bucketTip',p:b.p});}
    b.k=Math.min(1,t/.3);const u=Math.max(0,Math.min(1,(t-T0)/T1));b.tilt=1.78*u*u*(3-2*u);
    const want=b.V*Math.pow(1-Math.max(0,Math.min(1,(b.tilt-.42)/1.2)),1.15);
    if(b.left>want+1e-6&&b.left>0){let Q=Math.min(b.left,b.left-want);b.left-=Q;b.carry+=Q;const cs=Math.cos(b.tilt),sn=Math.sin(b.tilt),[dx,,dz]=b.dir,lip=[b.p[0]+dx*(b.R+b.H*sn),b.H*cs,b.p[2]+dz*(b.R+b.H*sn)],n=Math.floor(b.carry/this.vp);b.carry-=n*this.vp;
      const sp=(8+7*u)*(.8+.75*this.pow),w=b.R*1.75,th=Math.max(this.s,Math.min(b.R*1.5,n*this.vp/(w*sp*DT))),vx=dx*sp,vz=dz*sp,vy=-2.2*u;
      for(let i=0;i<n;i++){const a=((i+m.rnd())/n-.5)*w,e=m.rnd()*th,s=m.rnd()*sp*DT;if(!this.addP(lip[0]-dz*a+dx*s-dx*e*cs*.3,Math.max(this.r,lip[1]+e*Math.max(.35,sn)+this.r),lip[2]+dx*a+dz*s-dz*e*cs*.3,vx+m.rand(-.6,.6),vy+m.rand(-.5,.5),vz+m.rand(-.6,.6))){b.left+=this.vp;}}}
    if(b.left<this.vp&&u>=1){this.drained+=b.left+b.carry;b.left=b.carry=0;if(!b.out)b.out=t+1.6;}
    if(b.out&&t>b.out-.35)b.k=Math.max(0,(b.out-t)/.35);if(b.out&&t>b.out){m.emit({e:'bucketOut',p:b.p});this.bk=null;}}
  // ------------------------------------------------------------------ obstacles
  insert(id,ax,ay,az,bx,by,bz){const I=v=>Math.floor((v+67)/CS),x0=Math.max(0,I(ax)),x1=Math.min(CX-1,I(bx)),z0=Math.max(0,I(az)),z1=Math.min(CX-1,I(bz)),y0=Math.max(0,Math.floor(ay/CS)),y1=Math.min(CY-1,Math.floor(by/CS));
    for(let z=z0;z<=z1;z++)for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){if(this.ne>=this.nx.length)return;const c=(z*CY+y)*CX+x,e=this.ne++;this.id[e]=id;this.nx[e]=this.head[c];this.head[c]=e;}}
  radius(i){let r=this.rad[i];const P=this.m.poly[i];if(r&&this.radOf[i]===P)return r;r=0;const c=this.m.S.c,k=i*3;for(const f of P.f)for(let a=0;a<f.v.length;a+=3)r=Math.max(r,Math.hypot(f.v[a]-c[k],f.v[a+1]-c[k+1],f.v[a+2]-c[k+2]));this.rad[i]=r;this.radOf[i]=P;return r;}
  obstacles(){const m=this.m,S=m.S,o=[0,0,0],r0=this.r+.35;let top=0;for(let i=0;i<this.n;i++)top=Math.max(top,this.p[i*3+1]);this.head.fill(-1);this.ne=1;
    for(let i=1;i<S.n;i++){if(!S.alive[i]||!m.flag[i])continue;const s=S.isl[i];if(!m.slots[s])continue;m.nodePos(i,o);const r=this.radius(i)+r0;if(o[1]-r>top)continue;
      if(s)this.insert(i,o[0]-r,o[1]-r,o[2]-r,o[0]+r,o[1]+r,o[2]+r);
      else{let bb=this.bb?.get(i);if(!bb){bb=[1e9,1e9,1e9,-1e9,-1e9,-1e9];for(const f of m.poly[i].f)for(let a=0;a<f.v.length;a++){const k=a%3,v=f.v[a];if(v<bb[k])bb[k]=v;if(v>bb[k+3])bb[k+3]=v;}(this.bb||(this.bb=new Map())).set(i,bb);}this.insert(i,bb[0]-r0,bb[1]-r0,bb[2]-r0,bb[3]+r0,bb[4]+r0,bb[5]+r0);}}
    for(let s=1;s<m.slotHi;s++){const b=m.slots[s];if(b?.kind!=='prop'||!b.rb)continue;const P=b.prop,q=m.toWorld(s,...P.p),r=Math.hypot(...P.s)/2+this.r;if(q[1]-r>top)continue;b.wc=q;this.insert(-s,q[0]-r,q[1]-r,q[2]-r,q[0]+r,q[1]+r,q[2]+r);}
    m.panes.forEach((g,k)=>{if(!g.on)return;const s=S.isl[m.resolve(g.cid)];if(s||g.m[1]>top+3)return;let a=[1e9,1e9,1e9],b=[-1e9,-1e9,-1e9];for(let i=0;i<12;i++){a[i%3]=Math.min(a[i%3],g.c[i]);b[i%3]=Math.max(b[i%3],g.c[i]);}this.insert(100000+k,a[0]-r0,a[1]-r0,a[2]-r0,b[0]+r0,b[1]+r0,b[2]+r0);});}
  plane(i,nx,ny,nz,d,own){let k=this.pn[i];if(k>=4)return;this.pn[i]=k+1;k+=i*4;this.pl[k*4]=nx;this.pl[k*4+1]=ny;this.pl[k*4+2]=nz;this.pl[k*4+3]=d;this.pc[k]=own;}
  /** find the surfaces every particle may run into this step */
  collide(){const m=this.m,S=m.S,p=this.p,q=this.q,rp=this.r*.55,L=this.load;
    for(let i=0;i<this.n;i++){this.pn[i]=0;const k=i*3,x=p[k],y=p[k+1],z=p[k+2],X=q[k],Y=q[k+1],Z=q[k+2],cx=Math.floor((x+67)/CS),cy=Math.floor(y/CS),cz=Math.floor((z+67)/CS);if(cx<0||cz<0||cx>=CX||cz>=CX||cy<0||cy>=CY)continue;
      for(let e=this.head[(cz*CY+cy)*CX+cx];e>0;e=this.nx[e]){const id=this.id[e];
        if(id>=100000){const g=m.panes[id-100000];if(!g.on)continue;const a=(X-g.m[0])*g.n[0]+(Y-g.m[1])*g.n[1]+(Z-g.m[2])*g.n[2],b=(x-g.m[0])*g.n[0]+(y-g.m[1])*g.n[1]+(z-g.m[2])*g.n[2],sg=a>=0?1:-1;if(b*sg>rp||Math.abs(a)>1.2||!m.inPane(g,[x-g.n[0]*b,y-g.n[1]*b,z-g.n[2]*b],.05))continue;
          const vn=-sg*(this.v[k]*g.n[0]+this.v[k+1]*g.n[1]+this.v[k+2]*g.n[2]);g.wet=(g.wet||0)+Math.max(.08,vn);if(g.wet>9){m.shatterPane(g,.6,[this.v[k]*.6,this.v[k+1]*.4,this.v[k+2]*.6]);continue;}
          const w=(g.m[0]*g.n[0]+g.m[1]*g.n[1]+g.m[2]*g.n[2])*sg;this.plane(i,g.n[0]*sg,g.n[1]*sg,g.n[2]*sg,w+rp,-1);continue;}
        if(id<0){const s=-id,b=m.slots[s];if(b?.kind!=='prop'||!b.wc)continue;const P=b.prop,w=b.wc,dx=x-w[0],dy=y-w[1],dz=z-w[2],rr=Math.hypot(...P.s)/2+this.r;if(dx*dx+dy*dy+dz*dz>rr*rr)continue;const V=P.s[0]*P.s[1]*P.s[2];let l=L.get(id);if(!l)L.set(id,l=[0,0,0,0,0,0,0,0]);l[0]+=this.v[k];l[1]+=this.v[k+1];l[2]+=this.v[k+2];l[3]++;
          if(V>1.2){ // cars and other bulky things also displace water
            const t=irot(b.q,x-b.t[0],y-b.t[1],z-b.t[2]),c=Math.cos(P.yaw),sn=Math.sin(P.yaw),lx=t[0]-P.p[0],ly=t[1]-P.p[1],lz=t[2]-P.p[2],a=[lx*c-lz*sn,ly,lx*sn+lz*c];let bi=0,bd=-1e9;for(let u=0;u<3;u++){const v=Math.abs(a[u])-P.s[u]/2;if(v>bd){bd=v;bi=u;}}
            if(bd<rp){const n=[0,0,0];n[bi]=a[bi]<0?-1:1;const wn=rot(b.q,n[0]*c+n[2]*sn,n[1],-n[0]*sn+n[2]*c);this.plane(i,wn[0],wn[1],wn[2],wn[0]*x+wn[1]*y+wn[2]*z-bd+rp,id);}}
          continue;}
        if(!S.alive[id]||!m.flag[id]||!m.slots[S.isl[id]])continue;const s=S.isl[id];let ax=x,ay=y,az=z,bx=X,by=Y,bz=Z,B=null;if(s){B=m.slots[s];const v=m.vis,j=id*3;let t=irot(B.q,x-B.t[0],y-B.t[1],z-B.t[2]);ax=t[0]-v[j];ay=t[1]-v[j+1];az=t[2]-v[j+2];t=irot(B.q,X-B.t[0],Y-B.t[1],Z-B.t[2]);bx=t[0]-v[j];by=t[1]-v[j+1];bz=t[2]-v[j+2];}
        const c=S.c,j=id*3,R=this.radius(id)+rp;if((ax-c[j])**2+(ay-c[j+1])**2+(az-c[j+2])**2>R*R)continue;
        let out=false,best=-1e9,bf=null,near=-1e9,nf=null;for(const f of m.poly[id].f){const n=f.n,sd=n[0]*ax+n[1]*ay+n[2]*az-f.d;if(sd>rp){out=true;break;}const s0=n[0]*bx+n[1]*by+n[2]*bz-f.d;if(s0>best){best=s0;bf=f;}if(sd>near){near=sd;nf=f;}}
        if(out)continue;const f=best>-.02?bf:nf,n=f.n;let nx=n[0],ny=n[1],nz=n[2];if(B){const w=rot(B.q,nx,ny,nz);nx=w[0];ny=w[1];nz=w[2];}const sd=n[0]*ax+n[1]*ay+n[2]*az-f.d;this.plane(i,nx,ny,nz,nx*x+ny*y+nz*z-sd+rp,id);}
    }}
  // ------------------------------------------------------------------ fluid
  neighbours(){const n=this.n,p=this.p,h=this.h,H2=h*h;let ax=1e9,ay=1e9,az=1e9,bx=-1e9,by=-1e9,bz=-1e9;for(let k=0;k<n*3;k+=3){if(p[k]<ax)ax=p[k];if(p[k]>bx)bx=p[k];if(p[k+1]<ay)ay=p[k+1];if(p[k+1]>by)by=p[k+1];if(p[k+2]<az)az=p[k+2];if(p[k+2]>bz)bz=p[k+2];}
    const X=Math.floor((bx-ax)/h)+3,Y=Math.floor((by-ay)/h)+3,Z=Math.floor((bz-az)/h)+3,T=X*Y*Z;if(!this.cs||this.cs.length<T+1)this.cs=new Int32Array(T*1.3+1|0);const cs=this.cs;cs.fill(0,0,T+1);
    for(let i=0;i<n;i++){const k=i*3,c=((Math.floor((p[k+2]-az)/h)+1)*Y+Math.floor((p[k+1]-ay)/h)+1)*X+Math.floor((p[k]-ax)/h)+1;this.cell[i]=c;cs[c+1]++;}
    for(let c=0;c<T;c++)cs[c+1]+=cs[c];const fill=this.tmp&&this.tmp.length>=T?this.tmp:(this.tmp=new Int32Array(T*1.3|0));fill.set(cs.subarray(0,T));for(let i=0;i<n;i++)this.srt[fill[this.cell[i]]++]=i;
    const off=[1,X-1,X,X+1];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)off.push(X*Y+y*X+x);const pr=this.pairs,mx=pr.length-2,srt=this.srt;let np=0;
    for(let i=0;i<n;i++){const c=this.cell[i],k=i*3,x=p[k],y=p[k+1],z=p[k+2];
      for(let a=cs[c];a<cs[c+1];a++){const j=srt[a];if(j<=i)continue;const l=j*3,dx=p[l]-x,dy=p[l+1]-y,dz=p[l+2]-z;if(dx*dx+dy*dy+dz*dz<H2&&np<mx){pr[np++]=i;pr[np++]=j;}}
      for(let o=0;o<13;o++){const e=c+off[o];for(let a=cs[e],b=cs[e+1];a<b;a++){const j=srt[a],l=j*3,dx=p[l]-x,dy=p[l+1]-y,dz=p[l+2]-z;if(dx*dx+dy*dy+dz*dz<H2&&np<mx){pr[np++]=i;pr[np++]=j;}}}}
    this.np=np>>1;}
  solve(){const n=this.n,p=this.p,pr=this.pairs,np=this.np,rho=this.rho,lam=this.lam,g=this.g,h=this.h,H2=h*h,P6=this.P6/this.r0,SP=this.SP/this.r0,w0=P6*H2*H2*H2,W=this.pr;
    rho.fill(w0,0,n);lam.fill(0,0,n);g.fill(0,0,n*3);
    for(let e=0;e<np;e++){const i=pr[e*2],j=pr[e*2+1],a=i*3,b=j*3,dx=p[a]-p[b],dy=p[a+1]-p[b+1],dz=p[a+2]-p[b+2],q=dx*dx+dy*dy+dz*dz;if(q>=H2){W[e]=0;continue;}const u=H2-q,w=P6*u*u*u;rho[i]+=w;rho[j]+=w;const l=Math.sqrt(q)+1e-5,t=h-l,s=SP*t*t/l;W[e]=s;const gx=s*dx,gy=s*dy,gz=s*dz;g[a]+=gx;g[a+1]+=gy;g[a+2]+=gz;g[b]-=gx;g[b+1]-=gy;g[b+2]-=gz;const s2=s*s*l*l;lam[i]+=s2;lam[j]+=s2;}
    for(let i=0;i<n;i++){const k=i*3,C=rho[i]-1;lam[i]=C<=0?0:-C/(lam[i]+g[k]*g[k]+g[k+1]*g[k+1]+g[k+2]*g[k+2]+this.eps);}g.fill(0,0,n*3);
    for(let e=0;e<np;e++){const s=W[e];if(s===0)continue;const i=pr[e*2],j=pr[e*2+1],L=lam[i]+lam[j];if(L===0)continue;const a=i*3,b=j*3,f=s*L,dx=(p[a]-p[b])*f,dy=(p[a+1]-p[b+1])*f,dz=(p[a+2]-p[b+2])*f;g[a]+=dx;g[a+1]+=dy;g[a+2]+=dz;g[b]-=dx;g[b+1]-=dy;g[b+2]-=dz;}
    const mx=this.s*.45;for(let i=0;i<n;i++){const k=i*3;let x=g[k],y=g[k+1],z=g[k+2];const l=Math.sqrt(x*x+y*y+z*z);if(l>mx){const f=mx/l;x*=f;y*=f;z*=f;}p[k]+=x;p[k+1]+=y;p[k+2]+=z;}
    this.clamp();}
  clamp(){const p=this.p,pl=this.pl,r=this.r*.6,lo=WALL+r;for(let i=0;i<this.n;i++){const k=i*3;for(let a=i*4,b=a+this.pn[i];a<b;a++){const o=a*4,d=pl[o]*p[k]+pl[o+1]*p[k+1]+pl[o+2]*p[k+2]-pl[o+3];if(d<0){p[k]-=pl[o]*d;p[k+1]-=pl[o+1]*d;p[k+2]-=pl[o+2]*d;}}
      const x=p[k],z=p[k+2],f=this.foot,gy=(x>f[0]&&x<f[1]&&z>f[2]&&z<f[3]?BASE:0)+r;if(p[k+1]<gy)p[k+1]=gy;if(x<lo)p[k]=lo;if(z<lo)p[k+2]=lo;}}
  step(){
    if(!this.on)return;const m=this.m,now0=performance.now();this.pour();const p=this.p,v=this.v,q=this.q;this.k++;
    if(this.draining){for(let c=0;c<N*N;c++){const l=this.d[c]*.06+.0006,x=Math.min(this.d[c],l);this.d[c]-=x;this.drained+=x;}for(let i=this.n-1;i>=0;i--)if(m.rnd()<.06){this.drained+=this.vp;this.kill(i);}}
    let act=0;
    const lazy=this.n&&!this.bk&&this.rate<.02&&m.moving<4&&this.k%4; // ponds on the floors barely move: tick them now and then
    if(lazy)act=this.act||0;else if(this.n){
      for(let i=0;i<this.n;i++){const k=i*3;v[k+1]-=G*DT;const s=Math.hypot(v[k],v[k+1],v[k+2]);if(s>34){const f=34/s;v[k]*=f;v[k+1]*=f;v[k+2]*=f;}q[k]=p[k];q[k+1]=p[k+1];q[k+2]=p[k+2];p[k]+=v[k]*DT;p[k+1]+=v[k+1]*DT;p[k+2]+=v[k+2]*DT;}
      if(m.chunkDirty||this.k%30===0)this.bb=null;this.load.clear();if(this.k&1||!this.ne)this.obstacles();this.collide();this.clamp();this.neighbours();this.solve();this.solve();if(this.n<5200)this.solve();act=this.act=this.finish();this.push();}
    if(this.k%12===1){this.porosity();this.walls();}if(this.k&1)this.flood(DT*2);this.float();
    this.rate+=(Math.min(1,act)-this.rate)*.08;this.ms=(this.ms||0)*.95+(performance.now()-now0)*.05;
    let pool=0;for(let c=0;c<N*N;c++)pool+=this.d[c];this.pooled=pool;if(this.draining&&!this.n&&pool<.5&&!this.bk){this.drained+=pool;this.d.fill(0);this.on=false;this.gone=true;this.vp=0;}}
  finish(){const m=this.m,p=this.p,v=this.v,q=this.q,L=this.load,mp=this.mp,pl=this.pl,x2=[];let e=0,sp=0;
    // xsph: neighbours drag each other along, which holds the wave together
    const g=this.g,W=this.pr,pr=this.pairs,n0=this.n;g.fill(0,0,n0*3);for(let i=0;i<n0*3;i++)q[i]=(p[i]-q[i])/DT; // q is now the new velocity
    const kx=.02*this.s*this.s;for(let a=0;a<this.np;a++){if(W[a]===0)continue;const i=pr[a*2]*3,j=pr[a*2+1]*3,w=.035;for(let k=0;k<3;k++){const d=(q[j+k]-q[i+k])*w;g[i+k]+=d;g[j+k]-=d;}}
    for(let i=n0-1;i>=0;i--){const k=i*3;let s=0;for(let a=0;a<3;a++){const c=g[k+a],l=Math.max(-3,Math.min(3,c));q[k+a]+=l;s+=c*c;}
      for(let a=i*4,b=a+this.pn[i];a<b;a++){const o=a*4,own=this.pc[a],nx=pl[o],ny=pl[o+1],nz=pl[o+2],dv=(q[k]-v[k])*nx+(q[k+1]-v[k+1])*ny+(q[k+2]-v[k+2])*nz;if(dv<=.02)continue;if(own===-1&&true)continue;const J=mp*Math.min(dv,20);if(own>0||own<-1){let l=L.get(own);if(!l)L.set(own,l=[0,0,0,0,0,0,0,0]);l[4]-=nx*J;l[5]-=ny*J;l[6]-=nz*J;l[7]=Math.max(l[7],Math.hypot(v[k],v[k+1],v[k+2]));}
        if(dv>5&&x2.length<6&&m.rnd()<.25)x2.push([p[k],p[k+1],p[k+2],nx*3+q[k]*.4,Math.max(1,ny*3+q[k+1]*.3+2),nz*3+q[k+2]*.4,Math.min(1,dv/14)]);q[k]*=.99;q[k+1]*=.995;q[k+2]*=.99;}
      v[k]=q[k];v[k+1]=q[k+1];v[k+2]=q[k+2];const sv=Math.hypot(v[k],v[k+1],v[k+2]);sp+=sv;const ft=Math.min(1,s*.5+Math.max(0,1-this.rho[i])*.9*Math.min(1,sv/5)+Math.max(0,sv-9)*.06);this.foam[i]+=(ft-this.foam[i])*(ft>this.foam[i]?.25:.02);
      const x=p[k],y=p[k+1],z=p[k+2];if(x>HALF-1||z>HALF-1||!(y<200)){this.drained+=this.vp;this.kill(i);continue;}
      const c=this.cellOf(x,z),S=this.eta[c]||this.bed[c];const low=y<S+this.s*.95;if(y<this.bed[c]+this.r){v[k]*=.988;v[k+2]*=.988;} // street friction
      if(low&&(sv<2.4||(this.rho[i]<.45&&sv<6&&m.rnd()<.1)||(sv<5&&y<S-this.r*.2&&m.rnd()<.05)))this.merge(i);}
    for(const s of x2)m.emit({e:'splash',p:[s[0],s[1],s[2]],v:[s[3],s[4],s[5]],s:s[6]});return sp*this.vp/9000;}
  /** hand the momentum the water lost to whatever stopped it */
  push(){const m=this.m,S=m.S;let hot=false;for(const[id,l]of this.load){const s=id>0?S.isl[id]:-id,J=Math.hypot(l[4],l[5],l[6]);
      if(id>0&&!s){if(J<30)continue;if(m.asleepHood(id)){if(J*this.punch<6000)continue;m.rouse(id);}const cap=(S.vol[id]*2e5+3e4)*(1+3*this.pow),f=Math.min(1,cap/J)/.14*(this.punch||1);m.ext[id*3]+=l[4]*f;m.ext[id*3+1]+=l[5]*f*.6;m.ext[id*3+2]+=l[6]*f;hot=true;continue;}
      const b=m.slots[s];if(!b?.rb)continue;const M=b.pmass||b.mass||1;let x=l[4],y=l[5],z=l[6];
      if(id<0){const k=Math.min(.35,.05*l[3]),V=b.prop.s[0]*b.prop.s[1]*b.prop.s[2];x=x*.3+(l[0]/l[3]-b.v[0])*M*k;z=z*.3+(l[2]/l[3]-b.v[2])*M*k;y=y*.2+(l[1]/l[3]-b.v[1])*M*k*.4+Math.min(1,l[3]*this.vp/Math.max(.2,V))*Math.min(V*1000*G*DT*.6,M*G*DT*1.25);}
      const T=Math.hypot(x,y,z),mx=M*(id<0?3+3*this.pow:(.12+.55*this.pow*this.pow)*Math.max(1,l[7]-Math.hypot(...b.v)));if(T>mx){const f=mx/T;x*=f;y*=f;z*=f;}if(b.asleep&&Math.hypot(x,y,z)/M<.12)continue;m.thaw(s);
      const c=id>0?m.nodePos(id,[0,0,0]):b.wc;b.rb.applyImpulseAtPoint({x,y,z},{x:c[0],y:c[1],z:c[2]},true);b.slow=0;b.kick=m.n;}
    if(hot){m.extHot=1;m.solverQuiet=0;}}
  // ------------------------------------------------------------------ standing water
  porosity(){const m=this.m,S=m.S,o=[0,0,0],por=this.por;por.fill(0);for(let i=1;i<S.n;i++){if(!S.alive[i]||!m.flag[i])continue;m.nodePos(i,o);if(o[1]>BASE+1.6)continue;const c=this.cellOf(o[0],o[2]);if(c<0)continue;const V=S.vol[i]*(o[1]>BASE+.9?.5:1);por[c]+=V*.4;const x=c%N;if(x>0)por[c-1]+=V*.15;if(x<N-1)por[c+1]+=V*.15;if(c>=N)por[c-N]+=V*.15;if(c<N*N-N)por[c+N]+=V*.15;}
    for(let c=0;c<N*N;c++)por[c]=1-Math.min(.7,por[c]/1.3);}
  flood(dt){const{d,fx,fz,bed,por,eta,spd,sf}=this;for(let c=0;c<N*N;c++)eta[c]=bed[c]+d[c]/por[c];const fr=.984;
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const c=j*N+i;if(bed[c]>50){fx[c]=fz[c]=0;continue;}
      if(i<N-1){if(bed[c+1]>50)fx[c]=0;else{const D=eta[c]-eta[c+1],up=D>0?c:c+1,w=eta[up]-Math.max(bed[c],bed[c+1]);if(w<.012&&Math.abs(fx[c])<1e-4)fx[c]=0;else{fx[c]=fx[c]*fr+dt*G*Math.max(0,w)*D*Math.min(por[c],por[c+1]);const mx=Math.max(0,w)*7;fx[c]=Math.max(-mx,Math.min(mx,fx[c]));}}}else fx[c]=Math.max(0,d[c]-.03)*2;
      if(j<N-1){const e=c+N;if(bed[e]>50)fz[c]=0;else{const D=eta[c]-eta[e],up=D>0?c:e,w=eta[up]-Math.max(bed[c],bed[e]);if(w<.012&&Math.abs(fz[c])<1e-4)fz[c]=0;else{fz[c]=fz[c]*fr+dt*G*Math.max(0,w)*D*Math.min(por[c],por[e]);const mx=Math.max(0,w)*7;fz[c]=Math.max(-mx,Math.min(mx,fz[c]));}}}else fz[c]=Math.max(0,d[c]-.03)*2;}
    // never take out more than there is
    const K=this.kk||(this.kk=new Float32Array(N*N));for(let j=0;j<N;j++)for(let i=0;i<N;i++){const c=j*N+i,out=Math.max(0,fx[c])+Math.max(0,fz[c])+(i?Math.max(0,-fx[c-1]):0)+(j?Math.max(0,-fz[c-N]):0);K[c]=out*dt>d[c]?d[c]/(out*dt):1;}
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const c=j*N+i;let a=fx[c];if(a!==0){const e=c+1;a*=a>0?K[c]:i<N-1?K[e]:0;fx[c]=a;d[c]-=a*dt;if(i<N-1)d[e]+=a*dt;else this.drained+=a*dt;}let b=fz[c];if(b!==0){const e=c+N;b*=b>0?K[c]:j<N-1?K[e]:0;fz[c]=b;d[c]-=b*dt;if(j<N-1)d[e]+=b*dt;else this.drained+=b*dt;}if(d[c]<0)d[c]=0;}
    for(let c=0;c<N*N;c++){const w=d[c];if(w<.004){spd[c]=0;sf[c]*=.81;continue;}spd[c]=Math.min(8,Math.hypot(fx[c],fz[c])/Math.max(w,.06));sf[c]=Math.min(1,sf[c]*.976+Math.max(0,spd[c]-1.6)*.024);}this.sheetId+=2;}
  /** cars, sofas and crates bob in deep standing water */
  float(){const m=this.m;for(let s=1;s<m.slotHi;s++){const b=m.slots[s];if(b?.kind!=='prop'||!b.rb)continue;const P=b.prop,c=b.asleep&&b.wc?b.wc:m.toWorld(s,...P.p),i=this.cellOf(c[0],c[2]);if(i<0)continue;const w=this.d[i];if(w<.12)continue;const hh=Math.min(...P.s)/2,sub=Math.min(1,(this.eta[i]-(c[1]-hh))/(2*hh));if(sub<=0)continue;const V=P.s[0]*P.s[1]*P.s[2]*.55,M=b.pmass,up=1000*G*V*sub*DT;if(b.asleep&&up<M*G*DT)continue;
      const x=(this.fx[i]/Math.max(w,.2)-b.v[0])*M*.03,z=(this.fz[i]/Math.max(w,.2)-b.v[2])*M*.03;m.thaw(s);b.slow=0;b.rb.applyImpulse({x,y:Math.min(up,M*G*DT*1.5)-b.v[1]*M*.06*sub,z},true);}}
  // ------------------------------------------------------------------ out
  stat(){if(!this.on)return null;const mv=this.n*(this.vp||0);return{total:this.total,bucket:this.bk?this.bk.left+this.bk.carry:0,moving:mv,pooled:this.pooled||0,drained:this.drained,rate:this.rate};}
  frame(){if(!this.on){if(this.gone){this.gone=false;return{clear:true};}return undefined;}const n=this.n,a=this.sent.slice(0,n*4),b=new Float32Array(n*4);for(let i=0;i<n;i++){b[i*4]=this.p[i*3];b[i*4+1]=this.p[i*3+1];b[i*4+2]=this.p[i*3+2];b[i*4+3]=this.foam[i];}this.sent.set(b);
    const w={n,a,b,r:this.r||.3,N,size:128,sheetId:this.sheetId,sheet:null,bucket:null};if(this.sheetId-this.sheetSent>=2){this.sheetSent=this.sheetId;const s=w.sheet=new Float32Array(N*N*4);for(let c=0;c<N*N;c++){const o=c*4,d=this.d[c];s[o]=this.bed[c]>50?0:this.bed[c]+d/this.por[c];s[o+1]=this.bed[c]>50?0:d;s[o+2]=this.sf[c];s[o+3]=this.spd[c];}}
    const k=this.bk;if(k)w.bucket={p:[k.p[0],Math.max(0,1-k.t/.45)**1*18,k.p[2]],yaw:k.yaw,tilt:k.tilt,r:k.R,h:k.H,fill:k.left/k.V,k:k.k??0};return w;}
}
const irot=(q,x,y,z)=>{const a=-q[0],b=-q[1],c=-q[2],w=q[3],tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);return[x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];};
const rot=(q,x,y,z)=>{const a=q[0],b=q[1],c=q[2],w=q[3],tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);return[x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];};
