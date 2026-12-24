// Buildings that live from steel: a hung tower, a braced tube, a stayed cantilever, a table of four legs and a truss hall.
// Appended to BUILDINGS / PAL / MAKE by buildings.js. Kit methods used: scol, beam, brace, member plus the usual slab, wall, window, storey.
// Ground rule of the frames here: columns and hangers run through, floors sit between them. A slab rests on cross beams and touches the edge beams
// and the inner faces of the columns with its sides, so every load has a face to travel through.
import {MAT} from './const.js';
import {box,hexa,clip} from './geom.js';
const {EXT,FLOOR,ROOF,CORE,ACC,SIGN,BRICK,STEEL}=MAT;
const BASE=.14; // same as in buildings.js, which imports this file first
const light={stiff:.12,rho:1500,rebar:false,infill:true};

export const STEEL_BUILDINGS=[
 {id:'scales',name:'The Scales',floors:12,height:55,tag:'Hanging',mats:['steel'],blurb:'Twelve floors and not one of them touches the ground. They hang from the roof, and the roof stands on four legs.'},
 {id:'xtower',name:'Double Cross',floors:24,height:88,tag:'Braced tube',mats:['steel'],blurb:'Every floor passes its trouble on to the next cross. Follow the crosses down and you find four corners doing all the work.'},
 {id:'longarm',name:'The Long Arm',floors:4,height:41,tag:'Cantilever',mats:['steel'],blurb:'Thirteen metres of office over nothing at all, held back by steel stays and one block of concrete. It really trusts that block.'},
 {id:'fourlegs',name:'Four on the Floor',floors:14,height:69,tag:'On legs',mats:['steel'],blurb:'A concrete tower on a steel table. The legs are in the middle of each side, because the corners were too easy.'},
 {id:'clearspan',name:'The Clear Span',floors:1,height:15,tag:'Truss hall',mats:['steel'],blurb:'Twenty-five metres without a column, and a restaurant hanging from the middle. The trusses are on the roof where you can reach them.'},
];
export const STEEL_PAL={scales:{ext:0xd9d5cb,acc:0x9c3f2c,int:0xf1ece2},xtower:{ext:0xbfc3c1,acc:0x2b3a44,int:0xefeae0},longarm:{ext:0xe4ddcf,acc:0x2f6b73,int:0xf2ede3},
  fourlegs:{ext:0xe0dbd0,acc:0x46627a,int:0xf1ece1},clearspan:{ext:0xd8d1c2,acc:0xb04a2e,int:0xece5d8}};

/** hanger, post or strut: a vertical steel member that is not one of the building's supports */
const post=(k,x,z,y0,y1,w,o={})=>k.member('col',[x,y0,z],[x,y1,z],w,w,box(x-w/2,y0,z-w/2,x+w/2,y1,z+w/2,{all:STEEL}),{floor:99,...o});
/** One floor between two rows of through-going verticals whose inner faces are at z = +-D. V = [[x,width],...] in order of x.
 *  Edge beams run flush with the slab outside it, cross beams under it from vertical to vertical. */
function tray(k,V,D,top,f,o={}){
  const t=o.t||.2,h=o.h||.42,ch=o.ch||.4,w=o.w||.36,e=D+w/2,n=V.length,x0=V[0][0]-V[0][1]/2,x1=V[n-1][0]+V[n-1][1]/2;
  for(const s of[-1,1])for(let i=0;i+1<n;i++)k.beam([V[i][0]+V[i][1]/2,top,s*e],[V[i+1][0]-V[i+1][1]/2,top,s*e],{w,h,floor:f});
  for(const[x,v]of V)k.beam([x,top-t,-D],[x,top-t,D],{w:Math.min(v,w),h:ch,floor:f,piece:1.5});
  k.slab(x0,-D,x1,D,top,t,{floor:f,cell:o.cell||2,t:o.roof?ROOF:FLOOR});}
/** a cross of two bars in one vertical panel; ax 0 = along x, 1 = along z */
function cross(k,ax,at,a,b,y0,y1,w,f){const P=(u,y)=>ax?[at,y,u]:[u,y,at];k.brace(P(a,y0),P(b,y1),{w,floor:f});k.brace(P(a,y1),P(b,y0),{w,floor:f});}

export const STEEL_MAKE={
/** Everything hangs: four mast legs, a truss across the top, two stacks of floors on hangers. A gap with small links keeps the stacks from leaning on the mast. */
scales(k){
  const D=3.2,H=3.2,N=12,F0=BASE+7.6,mx=2.4,mw=.76,mz=D+mw/2,hw=.3,hz=D+hw/2,HX=[3.6,7.1,10.6],L=HX.map(x=>[-x,hw]).reverse(),Rt=HX.map(x=>[x,hw]),C=[[-mx,mw],[mx,mw]],R=F0+N*H,T=R+4.4,M=T+4.6,cz=D+.3;
  k.floorsY.push(BASE);
  for(const x of[-mx,mx])for(const z of[-mz,mz])k.scol(x,z,BASE,M,mw);
  for(const q of[-1,1])for(const x of HX)for(const s of[-1,1])post(k,q*x,s*hz,F0-.52,T-.7,hw);
  // lobby ring
  for(const s of[-1,1]){k.beam([-mx+mw/2,BASE+3.7,s*mz],[mx-mw/2,BASE+3.7,s*mz],{w:.36,h:.4});k.beam([s*mx,BASE+3.7,-D],[s*mx,BASE+3.7,D],{w:.36,h:.4});
    k.window(0,s*(mz+.1),-mx+mw/2,mx-mw/2,BASE+.02,BASE+3.3,[0,0,s],{rows:2,split:.7});k.window(1,s*(mx+.1),-D,D,BASE+.02,BASE+3.3,[s,0,0],{rows:2,split:.7});}
  for(let f=0;f<=N;f++){const y=F0+f*H,roof=f===N,o={roof,w:.28,h:roof?.6:.28,ch:.32};k.floorsY.push(y);for(const V of[L,C,Rt])tray(k,V,D,y,f+1,o);
    // links across the gap: real chords on the roof, little more than door sills below
    for(const q of[-1,1])for(const s of[-1,1])k.beam([q*(mx+mw/2),y,s*(D+.14)],[q*(HX[0]-hw/2),y,s*(D+.14)],roof?{w:.28,h:.6,floor:f+1}:{w:.14,h:.16,floor:f+1});
    if(roof)break;for(const q of[-1,1]){k.boxDecor(CORE,1,q*3.1,-1.1,1.1,y-.08,y,.76);for(const s of[-1,1])k.rail(0,s*1.1,q>0?2.75:-3.45,q>0?3.45:-2.75,y,1);}
    const top=y+H-.28-(f===N-1?.32:0);
    for(const s of[-1,1]){for(const[a,b]of[[-10.45,-7.25],[-6.95,-3.75],[-mx+mw/2,mx-mw/2],[3.75,6.95],[7.25,10.45]])k.window(0,s*(D+.1),a,b,y+.02,top,[0,0,s],{div:1.35});
      if((f+(s>0))%3)k.window(1,s*10.62,-D,D,y+.02,y+H-.52,[s,0,0],{div:1.6});
      else k.wall(1,s*10.62,-D,D,y,y+H-.52,.16,{floor:f+1,out:s,m:ACC,e:light,cell:2,open:[{a:-1.1,b:1.1,y0:.85,y1:2.3,div:1.1}]});
      k.window(1,s*3.6,-D,-1.1,y+.02,y+H-.52,[-s,0,0],{div:1.05});k.window(1,s*3.6,1.1,D,y+.02,y+H-.52,[-s,0,0],{div:1.05});}
    k.wall(1,f%2?2.2:-2.2,-D,D,y,y+H-.52,.14,{floor:f+1,e:light,cell:2.2,open:[{a:-.55,b:.55,y0:0,y1:2.15,void:true}]});
    const K=['office','living','office','bed'];k.room(K[f%4],4,-D+.3,10.2,D-.3,y);k.room(K[(f+1)%4],-10.2,-D+.3,-4,D-.3,y);}
  // the truss on the roof: top chords over the hangers, ties, diagonals, and stays from the mast heads
  for(const s of[-1,1]){k.beam([-mx+mw/2,T,s*cz],[mx-mw/2,T,s*cz],{w:.6,h:.7,floor:99});for(const q of[-1,1]){k.beam([q*(mx+mw/2),T,s*cz],[q*10.75,T,s*cz],{w:.6,h:.7,floor:99});
      k.brace([q*mx,T-.35,s*hz],[q*7.1,R-.3,s*hz],{w:.3});k.brace([q*mx,R-.3,s*hz],[q*7.1,T-.8,s*hz],{w:.24});k.brace([q*7.1,T-.8,s*hz],[q*10.6,R-.3,s*hz],{w:.26});
      k.brace([q*mx,M-.5,s*(mz-.1)],[q*10.5,T-.2,s*cz],{w:.3});k.brace([q*mx,M-1.2,s*(mz-.1)],[q*7.1,T-.2,s*cz],{w:.24});}
    k.beam([-mx+mw/2,M,s*mz],[mx-mw/2,M,s*mz],{w:.5,h:.5,floor:99});k.beam([s*mx,M,-D],[s*mx,M,D],{w:.5,h:.5,floor:99});}
  for(const x of[-10.6,-7.1,-3.6,-mx,mx,3.6,7.1,10.6])k.beam([x,T,-D],[x,T,D],{w:.28,h:.4,floor:99,piece:1.6});
  // mast bracing, a cross every two floors; the lobby storey stays open, there the four legs are on their own
  const Y=[BASE+3.5,F0-.2];for(let f=2;f<=N;f+=2)Y.push(F0+f*H-.2);Y.push(M-.4);
  for(let i=0;i+1<Y.length;i++){for(const s of[-1,1])cross(k,0,s*mz,-mx,mx,Y[i],Y[i+1],.22,i*2);for(const x of[-mx,mx])if(i&&i<Y.length-2)k.brace([x,Y[i],i%2?mz:-mz],[x,Y[i+1],i%2?-mz:mz],{w:.22});else cross(k,1,x,-mz,mz,Y[i],Y[i+1],.24,i*2);}
  for(const[a,b]of[[-10.7,-3.5],[3.5,10.7]])for(const s of[-1,1])k.rail(0,s*(D-.1),a,b,R,1);for(const s of[-1,1]){k.rail(1,s*10.7,-D,D,R,1);k.rail(1,s*3.5,-D,D,R,1);}
  k.prop('ac',-8.8,R,0);k.prop('ac',8.8,R,-1);k.prop('vent',5.2,R,1.4);k.prop('tank',0,R,0);k.prop('dish',-5.2,R,1.2);
  k.prop('desk',0,BASE,-1.6,0);k.prop('sofa',0,BASE,1.6,Math.PI);for(const x of[-8,-5,5,8])k.prop('planter',x,BASE,0,0);
  k.decor.push({m:SIGN,b:[-1.9,BASE+3.75,mz+.1,1.9,BASE+3.9,mz+1.3]});
},
/** Tapering tube, big crosses on all four faces that only land on the corner columns. */
xtower(k){
  const N=24,t=.2,bh=.32,P=f=>6.1-f*.1,CW=f=>.72-.012*f,MW=f=>.4-.004*f,Wd=f=>P(f)+CW(f)/2,Y=[BASE];for(let f=0;f<N;f++)Y.push(Y[f]+(f?3.2:4.9));
  for(let f=0;f<N;f++){const y=Y[f],y1=Y[f+1]-t,p=P(f),c=CW(f),m=MW(f),W=Wd(f),q=W-m/2,e=W-.16,g=m+.06;k.floorsY.push(y);
    for(const x of[-p,p])for(const z of[-p,p])k.scol(x,z,y,y1,c,{floor:f});
    for(const s of[-1,1]){k.scol(0,s*q,y,y1,m,{floor:f});k.scol(s*q,0,y,y1,m,{floor:f});}k.scol(0,0,y,y1,g,{floor:f});
    const B={w:.24,h:bh,floor:f,piece:1.7};
    for(const s of[-1,1])for(const r of[-1,1]){const a=r*m/2,b=r*(p-c/2);k.beam([a,y1,s*e],[b,y1,s*e],B);k.beam([s*e,y1,a],[s*e,y1,b],B);}
    for(const s of[-1,1]){k.beam([0,y1,s*g/2],[0,y1,s*(W-m)],B);k.beam([s*g/2,y1,0],[s*(W-m),y1,0],B);}
    // skin: glass between the columns, dark spandrel band at every floor
    const top=y1-bh;for(const s of[-1,1])for(const r of[-1,1]){const a=Math.min(r*m/2,r*(p-c/2)),b=Math.max(r*m/2,r*(p-c/2)),o={div:1.6,rows:f?1:2,split:.7};k.window(0,s*(W-.14),a,b,y+.02,top,[0,0,s],o);k.window(1,s*(W-.14),a,b,y+.02,top,[s,0,0],o);}
    for(const s of[-1,1]){k.boxDecor(ACC,0,s*(W+.03),-W,W,y1-bh,y1+t,.05);k.boxDecor(ACC,1,s*(W+.03),-W,W,y1-bh,y1+t,.05);}
    if(f%2===0){k.wall(0,1.5,.35,W-1.6,y,y1,.13,{floor:f,e:light,cell:2.4});}else k.wall(1,-1.5,-W+1.6,-.35,y,y1,.13,{floor:f,e:light,cell:2.4});
    const K=['office','office','living','bed'];k.room(K[f%4],.5,-W+.9,W-.9,-.5,y);if(k.q>.7||f%2)k.room(K[(f+1)%4],-W+.9,.5,-.5,W-.9,y);
    k.slab(-W,-W,W,W,Y[f+1],t,{floor:f+1,cell:2.35,t:f===N-1?ROOF:FLOOR,caps:[[-p,-p],[p,-p],[-p,p],[p,p]],side:ACC});}
  // crosses over six floors, in front of the glass: corner - middle column - corner. The lowest ones stop above head height, below that the corners are bare
  for(let i=0;i<4;i++){const f=i*6,d=.13,w=.4-.03*i,A=[P(f),Y[f]+(i?.5:2.9),Wd(f)+d],B=[0,Y[f+3]+.25,Wd(f+3)+d],C=[P(f+5),Y[f+6]-t-.5,Wd(f+5)+d];
    for(const s of[-1,1])for(const r of[-1,1]){const X=q=>[r*q[0],q[1],s*q[2]],Z=q=>[s*q[2],q[1],r*q[0]];for(const G of[X,Z]){k.brace(G(A),G(B),{w,floor:f});k.brace(G(B),G(C),{w,floor:f+3});}}}
  const y=Y[N],W=Wd(N-1);k.floorsY.push(y);k.parapet(-W,-W,W,W,y,1,.18,ACC);
  // plant room frame and the two masts
  for(const x of[-1.9,1.9]){for(const z of[-1.6,1.6])post(k,x,z,y,y+2.6,.34);post(k,x,0,y,Math.min(y+9.2,89.6),.42);for(const s of[-1,1]){k.beam([x,y+2.6,s*.21],[x,y+2.6,s*1.43],{w:.26,h:.3,floor:99});k.brace([x,y+7.4,0],[0,y+2.45,s*1.6],{w:.1});}}
  for(const s of[-1,1])k.beam([-1.73,y+2.6,s*1.6],[1.73,y+2.6,s*1.6],{w:.26,h:.3,floor:99});
  k.prop('ac',0,y,-2.6);k.prop('ac',0,y,2.6);k.prop('tank',0,y,0);k.prop('vent',-3,y,-2.6);k.prop('dish',3,y,2.6);
  k.decor.push({m:SIGN,b:[-2.4,BASE+3.3,Wd(0),2.4,BASE+3.45,Wd(0)+1.6]});
},
/** Four floors reaching out from a pylon, stayed over its head to an anchor block. */
longarm(k){
  const o=1.2,D=3.9,H=3.3,N=4,F0=BASE+12.6,cw=.42,pw=.95,px=o-1,pz=D+pw/2,X=[o-5.4,px,o+3.2,o+7.4,o+11.6],V=X.map((x,i)=>[x,i===1?pw:cw]),cz=D+cw/2,R=F0+N*H,M=41;
  k.floorsY.push(BASE);
  for(const s of[-1,1]){k.scol(px,s*pz,BASE,M,pw,{rho:1500});k.scol(X[0],s*cz,BASE,R,cw);for(const x of X.slice(2))post(k,x,s*cz,F0-.6,R,cw,{floor:1});}
  for(let f=0;f<=N;f++){const y=F0+f*H,roof=f===N;k.floorsY.push(y);tray(k,V,D,y,f+1,{roof,cell:1.75,h:.5});if(roof)break;
    for(const s of[-1,1]){for(let i=0;i<4;i++){const a=V[i][0]+V[i][1]/2,b=V[i+1][0]-V[i+1][1]/2;
        if((i+f)%4===1)k.wall(0,s*(D+.09),a,b,y,y+H-.5,.18,{floor:f+1,out:s,m:f%2?ACC:EXT,e:light,cell:1.7,open:[{a:a+.6,b:b-.6,y0:.85,y1:2.4,div:1.2}]});
        else k.window(0,s*(D+.1),a,b,y+.02,y+H-.5,[0,0,s],{div:1.25,rows:2,split:.3});}}
    k.window(1,X[4]+.05,-D,D,y+.02,y+H-.6,[1,0,0],{div:1.3});k.wall(1,X[0],-D,D,y,y+H-.6,.18,{floor:f+1,out:-1,m:ACC,e:light,cell:1.8,open:[{a:-2.9,b:-1.1,y0:.85,y1:2.3},{a:1.1,b:2.9,y0:.85,y1:2.3}]});
    k.wall(1,X[2],-D,D,y,y+H-.6,.14,{floor:f+1,e:light,cell:2,open:[{a:-.6,b:.6,y0:0,y1:2.15,void:true}]});
    k.room('office',X[2]+.3,.3,X[4]-.4,D-.3,y);k.room(f%2?'office':'living',X[2]+.3,-D+.3,X[4]-.4,-.3,y);k.room(f%2?'living':'kitchen',X[0]+.4,-D+.4,X[1]-.3,D-.4,y);}
  // side trusses: every diagonal falls away from the pylon and pulls
  for(const s of[-1,1])for(let f=0;f<N;f+=2)for(let i=0;i<4;i++){const a=i?X[i]:X[1],b=i?X[i+1]:X[0];k.brace([a,F0+(f+2)*H-.25,s*(D+.3)],[b,F0+f*H-.2,s*(D+.3)],{w:.26,floor:f+1});}
  // pylon portal
  for(const y of[BASE+6.2,R+5.6,M]){k.beam([px,y,-D],[px,y,D],{w:.8,h:.8,floor:y>R?99:0});}
  cross(k,1,px,-pz,pz,BASE+6,F0-.4,.26,0);cross(k,1,px,-pz,pz,R+.2,R+5.2,.24,99);
  // the block and the stays
  const ax0=o-14.2,ax1=o-10.7,ah=3.6;k.add('core',box(ax0,BASE,-5.2,ax1,BASE+ah,5.2,{all:CORE,t:CORE}),k.grid(ax0,BASE,-5.2,ax1,BASE+ah,5.2,1.75),{floor:0});
  for(const s of[-1,1]){k.brace([px,M-.5,s*pz],[X[4],R-.2,s*(D+.2)],{w:.3});k.brace([px,M-1.8,s*pz],[X[3],R-.2,s*(D+.2)],{w:.26});
    k.brace([px,M-.5,s*pz],[ax0+1,BASE+ah-.5,s*(pz-.2)],{w:.34});k.brace([px,R+5.2,s*pz],[ax0+2.6,BASE+ah-.5,s*(pz-.2)],{w:.3});}
  for(const s of[-1,1])k.rail(0,s*(D-.12),X[0],X[4],R,1);k.rail(1,X[4]+.1,-D,D,R,1);k.rail(1,X[0]-.1,-D,D,R,1);
  k.prop('ac',X[2]+1.5,R,-1.8);k.prop('ac',X[2]+1.5,R,1.8);k.prop('solar',X[3]+1.4,R,-1.6);k.prop('solar',X[3]+1.4,R,1.2);k.prop('vent',X[0]+1.4,R,1.6);
  // reception between the legs and the square under the arm
  for(const s of[-1,1])k.window(0,s*D,X[0]+cw/2,px-pw/2,BASE+.02,BASE+3.2,[0,0,s],{rows:2,split:.7});
  k.prop('desk',o-3.4,BASE,-1.4,0);k.prop('sofa',o-3.4,BASE,1.8,Math.PI);k.prop('car',o+6,BASE,-2);k.prop('car',o+9,BASE,-2);for(const z of[-3.4,3.4])k.prop('planter',o+3.4,BASE,z);k.prop('lamp',o+11,BASE,3.2);k.prop('lamp',o+4.8,BASE,3.4);
},
/** Concrete tower on a two-level steel table; the legs stand in the middle of the sides. */
fourlegs(k){
  const W=7.2,I=6.2,lw=1.7,lc=I+lw/2,rc=(I+W)/2,L1=BASE+13.2,L2=BASE+18.4,rh=1.2,u=.3,f0=2;k.floorsY.push(BASE,L1);
  for(const s of[-1,1]){k.scol(0,s*lc,BASE,L2,lw,{rho:1300});k.scol(s*lc,0,BASE,L2,lw,{rho:1300});}
  // two rings with corner posts between them
  for(const y of[L1,L2])for(const s of[-1,1])for(const r of[-1,1]){k.beam([r*lw/2,y,s*rc],[r*W,y,s*rc],{w:1,h:rh,floor:1,rho:1300});k.beam([s*rc,y,r*lw/2],[s*rc,y,r*I],{w:1,h:rh,floor:1,rho:1300});}
  for(const x of[-rc,rc])for(const z of[-rc,rc])post(k,x,z,L1,L2-rh,.9,{floor:1});
  // girders from leg to leg, crossing under the middle column
  for(const y of[L1-u,L2]){k.beam([0,y,-I],[0,y,I],{w:.9,h:rh-.1,floor:1,rho:1300});for(const s of[-1,1])k.beam([s*.45,y,0],[s*I,y,0],{w:.9,h:rh-.1,floor:1,rho:1300});}
  post(k,0,0,L1,L2-rh+.1,.9,{floor:1});k.slab(-I,-I,I,I,L1,u,{floor:1,cell:2});
  const lo=L1-.6,hi=L2-.6;for(const s of[-1,1]){for(const r of[-1,1]){cross(k,0,s*rc,r*.7,r*rc,lo,hi,.42,1);cross(k,1,s*rc,r*.7,r*rc,lo,hi,.42,1);}
    k.brace([0,hi,s*(I+.1)],[0,L1-u-.6,0],{w:.4});k.brace([s*(I+.1),hi,0],[0,L1-u-.6,0],{w:.4});k.brace([0,lo,s*(I+.1)],[0,L2-.6,0],{w:.36});k.brace([s*(I+.1),lo,0],[0,L2-.6,0],{w:.36});
    k.rail(0,s*(W-.05),lw/2,W,L1,1);k.rail(0,s*(W-.05),-W,-lw/2,L1,1);k.rail(1,s*(W-.05),lw/2,W,L1,1);k.rail(1,s*(W-.05),-W,-lw/2,L1,1);}
  for(const x of[-3,3])for(const z of[-3,3]){k.prop('planter',x,L1,z);k.prop('plant',x+1.5,L1,z);}
  // the tower: ordinary concrete, floor by floor
  let y=L2+u;const N=14,H=3.15,cols=[];for(const x of[-6.8,0,6.8])for(const z of[-6.8,0,6.8])cols.push([x,z]);
  k.slab(-W,-W,W,W,y,u,{floor:f0,caps:cols,cell:2.15,side:ACC});
  for(let i=0;i<N;i++){const f=f0+i;k.floorsY.push(y);const band=i%7===6;
    k.storey(-W,-W,W,W,y,H,f,{cols,c:.66-.018*i,t:.22,slabCell:2.25,cell:2.3,roof:i===N-1,sides:band?['win','win','win','win']:i%2?['wall','win','win','win']:['win','wall','win','win'],wallMat:i%4<2?ACC:undefined,slab:{side:band?ACC:EXT}});
    k.wall(0,-1.6,-6,-.8,y,y+H-.22,.13,{floor:f,e:light,cell:2.4,open:[{a:-3.6,b:-2.6,y0:0,y1:2.15,void:true}]});
    const Q=['living','office','bed','office'];k.room(Q[i%4],.6,.6,6.2,6.2,y);k.room(Q[(i+1)%4],-6.2,.6,-.6,6.2,y);if(k.q>.7||i%2)k.room(Q[(i+2)%4],.6,-6.2,6.2,-.6,y);
    y+=H;}
  k.floorsY.push(y);
  // the wedge: walls cut to the slope, one tilted plate on top
  const m=.36,at=x=>y+3.7+m*x,n=1/Math.hypot(m,1),cut=b=>clip(box(...b,{all:EXT}),-m*n,n,0,(y+3.7)*n,CORE),rib=(b,c)=>k.add('wall',cut(b),k.grid(...b,c).filter(p=>p[1]<at(p[0])-.25),{floor:99,rebar:true});
  for(const z of[-W+.12,0,W-.12])rib([-W+.2,y,z-.12,W-.2,at(W-.2),z+.12],2.2);
  for(const x of[-W+.1,W-.1])rib([x-.1,y,-W,x+.1,at(x+.1),W],2.3);
  const q=(x,z,h)=>[x,at(x)+h,z],pl=hexa([q(-W,-W,0),q(W,-W,0),q(W,W,0),q(-W,W,0),q(-W,-W,.22),q(W,-W,.22),q(W,W,.22),q(-W,W,.22)],[CORE,ACC,EXT,EXT,EXT,EXT]);
  k.add('slab',pl,k.grid(-W,0,-W,W,0,W,2.3).map(p=>[p[0],at(p[0])+.11+k.j(.08),p[2]]),{floor:99});
  k.prop('tank',4,y,3.4);k.prop('ac',3.6,y,-3.4);
  // glass lobby around nothing much, and the lift everybody queues for
  for(const s of[-1,1]){k.window(0,s*2,-2,2,BASE+.02,BASE+3.4,[0,0,s],{rows:2,split:.7});k.window(1,s*2,-2,2,BASE+.02,BASE+3.4,[s,0,0],{rows:2,split:.7});}
  k.prop('desk',0,BASE,-.9,0);k.prop('sofa',0,BASE,1.1,Math.PI);for(const x of[-5,5])for(const z of[-5,5])k.prop('planter',x,BASE,z);k.prop('lamp',-4,BASE,0);k.prop('lamp',4,BASE,0);
},
/** A hall under five roof trusses that stand on top of the deck they carry. */
clearspan(k){
  const E=12.55,cw=.5,cx=E+cw/2,Z=[-10,-5,0,5,10],B=BASE+10.9,T=B+3.5,ch=.34,cb=.4,bw=.24,n=8,X=i=>-E+2*E*i/n,dk=.24;k.floorsY.push(BASE);
  for(const z of Z){for(const s of[-1,1])k.scol(s*cx,z,BASE,B,cw);
    k.beam([-E,B,z],[E,B,z],{w:bw,h:cb,floor:1});k.beam([X(1)-.16,T,z],[X(n-1)+.16,T,z],{w:.32,h:ch,floor:1});
    for(let i=1;i<n;i++)post(k,X(i),z,B,T-ch,.2,{floor:1});
    for(let i=0;i<n;i++){const l=i<n/2,a=i?X(i):-cx,b=i<n-1?X(i+1):cx;const end=i===0||i===n-1;k.brace([l?a:b,end?B-cb/2:T-ch/2,z],[l?b:a,end?T-ch/2:B-cb/2,z],{w:end?.3:.22,floor:1});}}
  for(let r=0;r<4;r++){const a=Z[r]+bw/2,b=Z[r+1]-bw/2;for(let i=1;i<n;i++)k.beam([X(i),B-dk,a],[X(i),B-dk,b],{w:.22,h:.16,floor:1,piece:1.6});
    for(const s of[-1,1]){k.beam([s*(E+.15),B,Z[r]+cw/2],[s*(E+.15),B,Z[r+1]-cw/2],{w:.3,h:cb,floor:1});}
    for(const i of[2,4,6])k.beam([X(i),T,Z[r]+.16],[X(i),T,Z[r+1]-.16],{w:.22,h:.3,floor:1,piece:1.6});
    k.slab(-E,a,E,b,B,dk,{floor:1,cell:2.1,t:ROOF,e:{rho:3000}});} // the roof is planted, soil and all
  // wind bracing: roof plane at both ends, side walls in the end bays
  for(const r of[0,3])for(const i of[2,4]){const y=T-.18,a=Z[r],b=Z[r+1];k.brace([X(i),y,a],[X(i+2),y,b],{w:.12});k.brace([X(i),y,b],[X(i+2),y,a],{w:.12});}
  for(const s of[-1,1])for(const r of[0,3])cross(k,1,s*(cx+.2),Z[r],Z[r+1],BASE+3.4,B-.3,.2,0);
  // gables: posts, brick below, glass above
  const G=[-E,-7.5,-2.5,2.5,7.5,E],gw=.36,gt=BASE+3.2;
  for(const s of[-1,1]){for(const x of G.slice(1,-1))k.scol(x,s*10,BASE,B-cb,gw);
    for(let i=0;i<5;i++){const a=i?G[i]+gw/2:G[0],b=i<4?G[i+1]-gw/2:G[5],door=i===2;k.wall(0,s*10,a,b,BASE,gt,.24,{out:s,m:BRICK,edge:BRICK,e:light,cell:2,open:door?[{a:a+.7,b:b-.7,y0:0,y1:2.7,void:true}]:[]});
      k.window(0,s*10,a,b,gt+.02,B-cb,[0,0,s],{div:1.6,rows:3});}
    for(let r=0;r<4;r++){const a=Z[r]+cw/2,b=Z[r+1]-cw/2;k.wall(1,s*(cx-.1),a,b,BASE,gt,.24,{out:s,m:BRICK,edge:BRICK,e:light,cell:2});k.window(1,s*(cx-.1),a,b,gt+.02,B-cb,[s,0,0],{div:1.45,rows:3});}}
  // the restaurant: a deck on nine hangers under the three middle trusses
  const y=BASE+5.4,hw=.28,hx=[X(2),0,X(6)],t=.24;k.floorsY.push(y);
  for(const z of[-5,0,5]){for(const x of hx)post(k,x,z,y-t-.36,B-cb,hw,{floor:1});for(let i=0;i<2;i++)k.beam([hx[i]+hw/2,y,z],[hx[i+1]-hw/2,y,z],{w:hw,h:.4,floor:1});}
  for(const z of[-5,0]){for(const x of hx)k.beam([x,y-t,z+hw/2],[x,y-t,z+5-hw/2],{w:hw,h:.36,floor:1});k.slab(hx[0]-hw/2,z+hw/2,hx[2]+hw/2,z+5-hw/2,y,t,{floor:1,cell:1.9});}
  for(const s of[-1,1]){k.rail(0,s*4.95,hx[0],hx[2],y,1);k.rail(1,s*6.35,-4.9,4.9,y,1);}
  for(const x of[-4.6,-1.8,1.8,4.6])for(const z of[-2.4,2.4]){k.prop('table',x,y,z);k.prop('chair',x-.3,y,z+.95,Math.PI);k.prop('chair',x+.3,y,z-.95,0);}
  k.prop('cabinet',5.6,y,.9);k.prop('plant',-5.7,y,.8);
  // the fair below and the machinery on top
  for(const x of[-9.6,-6,6,9.6])for(const z of[-7,7])k.prop('car',x,BASE,z,x*z>0?.5:-.5);for(const x of[-3,0,3])k.prop('desk',x,BASE,0,0);for(const x of[-10.5,10.5])for(const z of[-2,2])k.prop('planter',x,BASE,z);
  for(const x of[-9.4,-3.1,3.1,9.4])k.prop('ac',x,B,x>0?-2.5:2.5);for(const x of[-7.8,-4.7,4.7,7.8])for(const z of[-7.5,7.5])k.prop('solar',x,B,z);k.prop('vent',1.6,B,2.4);k.prop('vent',-1.6,B,-2.4);
  k.decor.push({m:SIGN,b:[-2.2,BASE+2.85,10.1,2.2,BASE+3,11.4]});
},
};
