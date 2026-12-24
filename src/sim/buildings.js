// Building definitions. Each returns structural elements (convex solids + fracture density), glass, decor and furniture.
import {STEEL_BUILDINGS,STEEL_PAL,STEEL_MAKE} from './steelworks.js';
import {buildHood} from './neighbours.js';
import {MAT} from './const.js';
import {box,hexa,clip,voronoi,massProps,GeoWriter,rng} from './geom.js';
const {EXT,INT,FLOOR,ROOF,CORE,ACC,FRAME,RAIL,WOOD,SIGN,BRICK,STEEL}=MAT;
export const BASE=.14; // top of the plinth

export const BUILDINGS=[
 {id:'corner',name:'Corner House',floors:3,height:11,tag:'Small',blurb:'Brick bearing walls. Every wall you open is a wall that was holding something up.'},
 {id:'court',name:'Marlow Court',floors:5,height:17,tag:'Wide',blurb:'A long apartment block on a regular column grid. Lots of redundancy, so plan a line.'},
 {id:'stilts',name:'The Overhang',floors:6,height:25,tag:'Top-heavy',blurb:'Five floors of flats standing on eight tall legs. You can guess the rest.'},
 {id:'exchange',name:'Harbor Exchange',floors:9,height:33,tag:'Mid-rise',blurb:'Glass offices hung around a stiff concrete core. Columns alone will not finish it.'},
 {id:'needle',name:'The Needle',floors:19,height:62,tag:'Tall',blurb:'Sixty metres on a footprint you could park a bus in. Pick which way it falls.'},
 {id:'stack',name:'Mill Stack',floors:1,height:46,tag:'Chimney',blurb:'A tapered concrete chimney beside its boiler house. The classic topple.'},
 {id:'twins',name:'The Tandem',floors:14,height:45,tag:'Linked',blurb:'Two slim towers holding hands across a sky bridge. Drop one and see what it does to the other.'},
 {id:'gate',name:'The Gate',floors:10,height:33,tag:'Arch',blurb:'Offices wrapped around a hole. Everything over the void rides on two legs.'},
 {id:'spire',name:'The Spire',floors:26,height:85,tag:'Tallest',blurb:'Twenty-six floors on a footprint you could park a truck in. The skyline is holding its breath.'},
 {id:'loop',name:'The Loop',floors:12,height:39,tag:'Ring',blurb:'Two towers bent into one: joined at the foot, joined again in mid-air. Cut it anywhere and watch where the load runs.'},
 {id:'logs',name:'Crosswise',floors:9,height:29,tag:'Stacked',blurb:'Six long blocks piled up like firewood. Each one is somebody else\'s foundation.'},
 {id:'crooked',name:'Crooked Tom',floors:11,height:36,tag:'Leaning',blurb:'The plans were fine. Tom read them at an angle. It stands, and that is the nicest thing you can say about it.'},
 {id:'topheavy',name:'Top Heavy',floors:8,height:27,tag:'Upside down',blurb:'A pyramid somebody unpacked the wrong way up.'},
 {id:'garage',name:'Level Five',floors:5,height:16,tag:'Open deck',blurb:'Parking decks, no walls, plenty of cars. Slabs this bare love to pancake.'},
 {id:'cooling',name:'Number Two',floors:1,height:36,tag:'Shell',blurb:'A cooling tower: huge, hollow and only as thick as your forearm is long.'},
 {id:'viaduct',name:'Old Viaduct',floors:1,height:11,tag:'Bridge',blurb:'Four piers, three spans, morning traffic. Take a pier and the road remembers gravity.'},
];
const PAL={corner:{ext:0xb5684a,acc:0x2f5d62,int:0xece3d2},court:{ext:0xe3d6bd,acc:0xd9784a,int:0xf0e8da},stilts:{ext:0xd8dcd6,acc:0x3d7a78,int:0xf1ece2},
 exchange:{ext:0xc9c4b8,acc:0x2c4a5e,int:0xf2efe8},needle:{ext:0xdcc7ae,acc:0xa8432f,int:0xefe6d8},twins:{ext:0xe6dccb,acc:0x2d6f7e,int:0xf1eadd},gate:{ext:0xe9e4da,acc:0xb8862f,int:0xf3efe6},spire:{ext:0xe2d4bb,acc:0x3e6b5c,int:0xf0e8da},loop:{ext:0xd3d6d2,acc:0x27536b,int:0xf1eee6},logs:{ext:0xe6dfd0,acc:0xc46a3a,int:0xf2ebdf},crooked:{ext:0xc98d6b,acc:0x35606a,int:0xeee3d2},topheavy:{ext:0xdad2c4,acc:0x8a3f35,int:0xf0e9dc},garage:{ext:0xcfc9bd,acc:0xd8a02a,int:0xe2ddd2},cooling:{ext:0xc9c2b5,acc:0xb5472f,int:0xd8d2c5},viaduct:{ext:0xbdb6a8,acc:0x4b7a58,int:0xcfc8ba},
 stack:{ext:0xc7b9a6,acc:0xc4452c,int:0xd9d2c4}};

class Kit{
  constructor(seed,q){this.r=rng(seed);this.q=q;this.el=[];this.panes=[];this.props=[];this.decor=[];this.floorsY=[];this.cols=[];this.steel=[];}
  j(a){return(this.r()-.5)*2*a;}
  add(type,poly,sites,o={}){this.el.push({type,poly,sites,rho:2400,stiff:1,rebar:true,floor:0,...o});return this.el.length-1;}
  /** jittered grid of fracture sites in a box, cell ~ s */
  grid(x0,y0,z0,x1,y1,z1,s,extra){
    s/=Math.sqrt(this.q);const nx=Math.max(1,Math.round((x1-x0)/s)),ny=Math.max(1,Math.round((y1-y0)/s)),nz=Math.max(1,Math.round((z1-z0)/s)),out=extra?extra.slice():[];
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
      const p=[x0+(i+.5+this.j(.36))*(x1-x0)/nx,y0+(j+.5+this.j(.36))*(y1-y0)/ny,z0+(k+.5+this.j(.36))*(z1-z0)/nz];
      let ok=true;if(extra)for(const e of extra)if(Math.hypot(e[0]-p[0],e[1]-p[1],e[2]-p[2])<s*.62){ok=false;break;}
      if(ok)out.push(p);}
    return out;
  }
  // ---- steel: members are made of pieces about 1.3 m long; the renderer draws the real profile bending along them
  member(kind,a,b,w,h,poly,o={}){const L=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),n=Math.max(1,Math.round(L/(o.piece||1.3))),s=Array.from({length:n},(_,i)=>a.map((v,q)=>v+(b[q]-v)*(i+.5)/n));
    const id=this.add(kind==='col'?'scol':kind==='plate'?'plate':'beam',poly,s,{rho:o.rho||1700,floor:o.floor||0,steel:true,...(o.e||{})});this.steel.push({kind,eid:id,a,b,w,h,...(o.profile?{profile:o.profile}:{}),up:kind==='col'?[0,0,1]:[0,1,0]});return id;}
  /** steel column, w = outer size of the profile */
  scol(x,z,y0,y1,w,o={}){const id=this.member('col',[x,y0,z],[x,y1,z],w,w,box(x-w/2,y0,z-w/2,x+w/2,y1,z+w/2,{all:STEEL}),o);this.cols.push({p:[x,y0,z],h:y1-y0,e:id,floor:o.floor||0});return id;}
  /** steel beam along x or z between two points on its TOP edge line */
  beam(p,q,o={}){const w=o.w||.26,h=o.h||.36,x=Math.abs(q[0]-p[0])>Math.abs(q[2]-p[2]),b=x?[Math.min(p[0],q[0]),p[1]-h,p[2]-w/2,Math.max(p[0],q[0]),p[1],p[2]+w/2]:[p[0]-w/2,p[1]-h,Math.min(p[2],q[2]),p[0]+w/2,p[1],Math.max(p[2],q[2])];
    const c=p[1]-h/2,a=x?[b[0],c,p[2]]:[p[0],c,b[2]],e=x?[b[3],c,p[2]]:[p[0],c,b[5]];return this.member('beam',a,e,w,h,box(...b,{all:STEEL}),o);}
  /** a bar between two points, held by whatever stands nearest to its ends */
  brace(a,b,o={}){this.steel.push({kind:'brace',a,b,w:o.w||.16,h:o.w||.16,up:[0,1,0],floor:o.floor||0});}
  slab(x0,z0,x1,z1,top,t,o={}){
    const caps=(o.caps||[]).filter(c=>c[0]>x0&&c[0]<x1&&c[1]>z0&&c[1]<z1).map(c=>[c[0]+this.j(.05),top-t/2,c[1]+this.j(.05)]);
    // sites vary slightly in y so the crack planes are inclined rather than cookie-cutter vertical
    const s=this.grid(x0,top-t/2,z0,x1,top-t/2,z1,o.cell||1.45,caps);for(const p of s)p[1]+=this.j(t*.55);
    const side=o.side??EXT;
    return this.add('slab',box(x0,top-t,z0,x1,top,z1,{b:o.b??CORE,t:o.t??FLOOR,all:side}),s,{floor:o.floor,...(o.e||{})});
  }
  col(x,z,y0,y1,w,d,o={}){
    const n=Math.max(2,Math.round((y1-y0)/(1.05/Math.sqrt(this.q)))),s=[];
    for(let i=0;i<n;i++)s.push([x+this.j(w*.45),y0+(i+.5+this.j(.2))*(y1-y0)/n,z+this.j(d*.45)]);
    const id=this.add('col',box(x-w/2,y0,z-d/2,x+w/2,y1,z+d/2,{all:o.m??CORE,...(o.mats||{})}),s,{floor:o.floor,...(o.e||{})});
    this.cols.push({p:[x,y0,z],h:y1-y0,e:id,floor:o.floor||0});return id;
  }
  /** wall along x (axis 0) or z (axis 1), openings [{a,b,y0,y1}] measured along the wall and from its base */
  wall(ax,at,a0,a1,y0,y1,t,o={}){
    const ops=(o.open||[]).slice().sort((p,q)=>p.a-q.a),out=o.out??0; // out: +1/-1 which side is the exterior
    const mats=ax===0?{z0:out<0?o.m??EXT:INT,z1:out>0?o.m??EXT:INT,all:o.edge??o.m??EXT}:{x0:out<0?o.m??EXT:INT,x1:out>0?o.m??EXT:INT,all:o.edge??o.m??EXT};
    if(!out&&o.m===undefined)mats.all=INT;
    const put=(p,q,h0,h1,cell)=>{if(q-p<.02||h1-h0<.02)return;const b=ax===0?[p,h0,at-t/2,q,h1,at+t/2]:[at-t/2,h0,p,at+t/2,h1,q];
      const s=this.grid(...b,cell||o.cell||1.35);for(const c of s)c[ax===0?2:0]+=this.j(t*.4);
      this.add(o.type||'wall',box(...b,mats),s,{floor:o.floor,...(o.e||{})});};
    let c=a0;
    for(const w of ops){put(c,w.a,y0,y1);put(w.a,w.b,y0,y0+w.y0);put(w.a,w.b,y0+w.y1,y1);c=w.b;}
    put(c,a1,y0,y1);
    const n=ax===0?[0,0,out||1]:[out||1,0,0];
    for(const w of ops)if(!w.void){this.window(ax,at+(out||1)*t*.12,w.a,w.b,y0+w.y0,y0+w.y1,n,w);
      if(w.y0>.2&&o.sill!==false){const e=out*(t/2+.05);this.boxDecor(o.sillMat??CORE,ax,at+e,w.a-.08,w.b+.08,y0+w.y0-.09,y0+w.y0,.12);}}
  }
  boxDecor(m,ax,at,a0,a1,y0,y1,t){this.decor.push({m,b:ax===0?[a0,y0,at-t/2,a1,y1,at+t/2]:[at-t/2,y0,a0,at+t/2,y1,a1]});}
  /** framed glazing; div = target pane width */
  window(ax,at,a0,a1,y0,y1,n,o={}){
    const f=.055,k=Math.max(1,Math.round((a1-a0)/(o.div||1.3))),w=(a1-a0)/k,D=(p,q,h0,h1)=>this.boxDecor(FRAME,ax,at,p,q,h0,h1,.08);
    D(a0,a1,y0,y0+f);D(a0,a1,y1-f,y1);for(let i=0;i<=k;i++){const c=Math.min(Math.max(a0+i*w,a0+f/2),a1-f/2);D(c-f/2,c+f/2,y0+f,y1-f);}
    const rows=o.rows||1;for(let r=1;r<rows;r++){const y=y0+(y1-y0)*(o.split||r/rows);D(a0,a1,y-f/2,y+f/2);}
    for(let i=0;i<k;i++)for(let r=0;r<rows;r++){
      const p=a0+i*w+f/2,q=a0+(i+1)*w-f/2,h0=r?y0+(y1-y0)*(o.split||r/rows)+f/2:y0+f,h1=r<rows-1?y0+(y1-y0)*(o.split||(r+1)/rows)-f/2:y1-f;
      const P=(a,y)=>ax===0?[a,y,at]:[at,y,a];this.panes.push({c:[...P(p,h0),...P(q,h0),...P(q,h1),...P(p,h1)],n});}
  }
  rail(ax,at,a0,a1,y,h=1.0){const n=Math.max(1,Math.round((a1-a0)/.22));this.boxDecor(RAIL,ax,at,a0,a1,y+h-.06,y+h,.06);this.boxDecor(RAIL,ax,at,a0,a1,y+.06,y+.1,.04);
    for(let i=0;i<=n;i+=1)this.boxDecor(RAIL,ax,at,a0+(a1-a0)*i/n-.012,a0+(a1-a0)*i/n+.012,y,y+h-.05,.024);}
  prop(type,x,y,z,yaw=0,hue){const S={desk:[1.5,.75,.75],chair:[.55,.95,.55],sofa:[2,.8,.9],bed:[1.6,.7,2.05],table:[1.5,.75,.95],shelf:[1.1,1.9,.38],fridge:[.7,1.8,.7],plant:[.55,1.3,.55],tv:[1.3,1.05,.4],bath:[1.65,.6,.75],cabinet:[1.2,.85,.5],
      tank:[2.6,4,2.6],ac:[1.9,1.1,1.1],antenna:[.9,5,.9],vent:[.7,1.1,.7],car:[1.8,1.45,4.2],planter:[1.6,.6,.6],lamp:[.4,3.2,.4],solar:[1.8,.7,1.1],dish:[1.3,1.4,1.3]};
    const s=S[type];this.props.push({type,p:[x,y+s[1]/2+.01,z],yaw,s,hue:hue??this.r()});}
  /** furnish a room rectangle */
  room(kind,x0,z0,x1,z1,y){
    const w=x1-x0,d=z1-z0,cx=(x0+x1)/2,cz=(z0+z1)/2,H=Math.PI/2,r=this.r;if(w<2.2||d<2.2)return;
    if(kind==='living'){this.prop('sofa',cx,y,z0+.75,0);this.prop('tv',cx,y,z1-.4,Math.PI);if(d>3.4)this.prop('table',cx,y,cz+.1,0);if(w>3.6)this.prop(r()<.5?'plant':'shelf',x1-.7,y,z0+.4,0);}
    if(kind==='bed'){this.prop('bed',cx,y,z0+1.25,0);this.prop('cabinet',x1-.75,y,z1-.4,Math.PI);}
    if(kind==='kitchen'){this.prop('fridge',x0+.55,y,z0+.5,0);this.prop('cabinet',x0+1.6,y,z0+.4,0);if(d>3){this.prop('table',cx,y,cz+.4,0);this.prop('chair',cx-.3,y,cz+1.25,Math.PI);}}
    if(kind==='bath'){this.prop('bath',cx,y,z0+.55,0);}
    if(kind==='office'){const k=Math.max(1,Math.floor(w/2.6));for(let i=0;i<k;i++){const x=x0+(i+.5)*w/k;this.prop('desk',x,y,cz,r()<.5?0:Math.PI);this.prop('chair',x,y,cz+(r()<.5?.85:-.85),0);}if(r()<.5)this.prop(r()<.5?'plant':'shelf',x1-.7,y,z1-.5,Math.PI);}
  }
  /** one storey of a rectangular block: columns, four sides, plate on top. sides: [x0,x1,z0,z1] each 'win' curtain glazing, 'wall' panels, 'beam' solid and load bearing, 0 open */
  storey(x0,z0,x1,z1,y,h,f,o){const c=o.c||.5,t=o.t||.22,y1=y+h-t,cs=o.cols,cell=o.cell||1.8;
    for(const[x,z]of cs)this.col(x,z,y,y1,c,c,{floor:f,mats:{all:o.colMat??EXT}});
    const side=(ax,at,a,b,out,kind)=>{if(!kind)return;const on=cs.map(p=>ax===0?p:[p[1],p[0]]).filter(p=>Math.abs(p[1]-at)<.75&&p[0]>a-.1&&p[0]<b+.1).map(p=>p[0]).sort((p,q)=>p-q),e=[a,...on,b],w=at-out*.1;
      for(let i=0;i+1<e.length;i++){const p=e[i]+(i||on.includes(e[0])?c/2:0),q=e[i+1]-(i+2<e.length?c/2:0);if(q-p<.35)continue;const L=q-p;
        if(kind==='win'&&L>1.1)this.window(ax,w,p,q,y+.02,y1,ax===0?[0,0,out]:[out,0,0],{div:1.5,rows:2,split:.3});
        else{const beam=kind==='beam',n=L<1.6?0:Math.max(1,Math.round(L/3.2)),open=[];for(let k=0;k<n;k++){const u=p+(k+.18)*L/n,v=p+(k+.82)*L/n;open.push({a:u,b:v,y0:beam?1.0:.85,y1:beam?2.1:Math.min(2.5,h-.6),div:1.5});}
          this.wall(ax,w,p,q,y,y1,beam?.26:.18,{floor:f,out,cell:beam?1.6:cell,m:o.wallMat,open,...(beam?{type:'bridge',e:{stiff:1}}:{e:light})});}}};
    const S=o.sides||['wall','wall','win','win'];side(1,x0,z0+.2,z1-.2,-1,S[0]);side(1,x1,z0+.2,z1-.2,1,S[1]);side(0,z0,x0,x1,-1,S[2]);side(0,z1,x0,x1,1,S[3]);
    if(o.plate!==false)this.slab(x0,z0,x1,z1,y+h,t,{caps:cs,floor:f+1,t:o.roof?ROOF:FLOOR,cell:o.slabCell||1.75,...(o.slab||{})});}
  core(cx,cz,w,d,y,y1,f,t=.24,cell=1.8){for(const z of[-1,1])this.wall(0,cz+z*(d/2-t/2),cx-w/2,cx+w/2,y,y1,t,{floor:f,m:CORE,edge:CORE,type:'core',cell,...(z>0&&w>1.9?{open:[{a:cx-.5,b:cx+.5,y0:0,y1:2.2,void:true}]}:{})});
    for(const x of[-1,1])this.wall(1,cx+x*(w/2-t/2),cz-d/2+t,cz+d/2-t,y,y1,t,{floor:f,m:CORE,edge:CORE,type:'core',cell});}
  parapet(x0,z0,x1,z1,y,h,t,m=EXT,o={}){const e={stiff:.5,...(o.e||{})},q={floor:99,m,e,type:'parapet',cell:1.7,edge:m};
    this.wall(0,z0+t/2,x0,x1,y,y+h,t,{...q,out:-1});this.wall(0,z1-t/2,x0,x1,y,y+h,t,{...q,out:1});
    this.wall(1,x0+t/2,z0+t,z1-t,y,y+h,t,{...q,out:-1});this.wall(1,x1-t/2,z0+t,z1-t,y,y+h,t,{...q,out:1});}
}
const lin=(a,b,n)=>Array.from({length:n},(_,i)=>a+(b-a)*i/(n-1));
const light={stiff:.12,rho:1500,rebar:false,infill:true};

const MAKE={
spire(k){
  const C=3.05,cols=[];for(const x of[-C,0,C])for(const z of[-C,0,C])if(x||z)cols.push([x,z]);let y=BASE;const N=26;
  for(let f=0;f<N;f++){const h=f?3.1:4.8,tier=f<9?0:f<18?1:2,W=[5.1,4.4,3.7][tier],next=f+1<9?5.1:f+1<18?4.4:3.7,s=.2;k.floorsY.push(y);
    k.core(0,0,2.5,2.3,y,y+h-s,f,.2,2.1);const glaz=f===0||f%9===8;
    k.storey(-W,-W,W,W,y,h,f,{cols,c:.66-.013*f,t:s,cell:2.3,slabCell:2.05,roof:f===N-1,sides:glaz?['win','win','win','win']:(f%2?['wall','wall','wall','wall']:['wall','wall','win','win']),wallMat:f%6===4?ACC:undefined});
    k.room(['office','living','bed'][f%3],-W+.5,1.5,W-.5,W-.4,y);if(f%3===1)k.room('kitchen',-W+.5,-W+.4,W-.5,-1.4,y);
    y+=h;if(next<W&&f<N-1){for(const q of[-1,1]){k.boxDecor(ACC,0,q*(W-.12),-W,W,y,y+.7,.16);k.boxDecor(ACC,1,q*(W-.12),-W+.2,W-.2,y,y+.7,.16);}}}
  k.floorsY.push(y);k.parapet(-3.7,-3.7,3.7,3.7,y,1.1,.2,ACC);for(const x of[-1,1])k.wall(1,x*1.35,-1.35,1.35,y,y+3.2,.24,{floor:N,m:EXT,out:x,edge:EXT,type:'core',cell:1.7});for(const z of[-1,1])k.wall(0,z*1.23,-1.23,1.23,y,y+3.2,.24,{floor:N,m:EXT,out:z,edge:EXT,type:'core',cell:1.7});
  k.slab(-1.6,-1.6,1.6,1.6,y+3.44,.24,{floor:N+1,t:ROOF,side:ACC,cell:1.6});k.prop('antenna',0,y+3.44,0);k.prop('ac',2.4,y,2.4);k.prop('vent',-2.6,y,2.5);
},
loop(k){
  // tower A stands back left, tower B front right; a foot runs round one corner, the bridge storeys round the opposite one, in the air
  const H=3.1,s=.24,a0=-11.2,a1=-4.8,b0=4.8,b1=11.2,z0=-8.2,z1=-1.8,w0=1.8,w1=8.2,q=.45;let y=BASE;const N=12,T=9;
  const grid=(xs,zs)=>xs.flatMap(x=>zs.map(z=>[x,z])),A=grid([a0+q,a1-q],[z0+q,z1-q]),B=grid([b0+q,b1-q],[w0+q,w1-q]);
  for(let f=0;f<N;f++){k.floorsY.push(y);const h=f?H:4.2,top=y+h-s,c=.74-.025*f,o={c,t:s,roof:f===N-1,slabCell:1.8};
    k.core((a0+a1)/2,(z0+z1)/2,2.6,2.6,y,top,f,.26);k.core((b0+b1)/2,(w0+w1)/2,2.6,2.6,y,top,f,.26);
    const foot=f<2,high=f>=T,kd=high?'beam':'wall';
    k.storey(a0,z0,a1,z1,y,h,f,{...o,cols:A,sides:[kd,high?0:'wall',high?'beam':'win',foot?0:high?'beam':'win'],wallMat:f%4===2?ACC:undefined});
    k.storey(b0,w0,b1,w1,y,h,f,{...o,cols:B,sides:[foot?0:high?'beam':'wall',kd,high?0:'win',high?'beam':'win'],wallMat:f%4===2?ACC:undefined});
    if(foot){ // back-left tower to the front-left corner, then along the front to tower B
      k.storey(a0,z1,a1,w1,y,h,f,{...o,roof:f===1,cols:grid([a0+q,a1-q],[w0+q,w1-q]),sides:['wall',0,0,'win']});
      k.storey(a1,w0,b0,w1,y,h,f,{...o,roof:f===1,cols:grid([0],[w0+q,w1-q]),sides:[0,0,'win','win']});k.room('office',-4,2.6,4,7.6,y);}
    if(high){ // over the void: along the back, then round the corner to tower B
      k.storey(a1,z0,b0,z1,y,h,f,{...o,cols:grid([0],[z0+q,z1-q]),sides:[0,0,'beam','beam']});
      k.storey(b0,z0,b1,z1,y,h,f,{...o,cols:grid([b0+q,b1-q],[z0+q,z1-q]),sides:[0,'beam','beam',0]});
      k.storey(b0,z1,b1,w0,y,h,f,{...o,cols:[],sides:['beam','beam',0,0]});if(f===T||f===T+1)k.room('office',-4,-7.4,4,-2.6,y);}
    if(f%2)k.room('office',a0+.8,z0+.6,a1-.8,z0+2.3,y);else k.room('living',b0+.8,w1-2.4,b1-.8,w1-.6,y);
    y+=h;
    if(f===T-1){for(const[x0,q0,x1,q1]of[[a1,z0,b0,z1],[b0,z0,b1,z1],[b0,z1,b1,w0]])k.slab(x0,q0,x1,q1,y,.34,{floor:f+1,cell:1.7,side:ACC});}}
  k.floorsY.push(y);for(const[ax,at,p,r,o]of[[0,z0+.1,a0,b1,-1],[1,b1-.1,z0+.2,w1,1],[1,a0+.1,z0+.2,z1,-1],[0,w1-.1,b0,b1-.2,1]])k.wall(ax,at,p,r,y,y+.9,.2,{floor:99,type:'parapet',m:ACC,edge:ACC,out:o,e:{stiff:.5},cell:1.9});
  k.prop('tank',b0+3,y,5);k.prop('ac',a0+2,y,-6.5);k.prop('solar',-1,y,-5);k.prop('solar',1.6,y,-5);k.prop('dish',8,y,-6.4);k.prop('antenna',-7,y,-3);
},
logs(k){
  const Hf=2.95,s=.22,P=[5.35,11.65],W0=4.7,W1=12.3,L=13.4;let y=BASE;
  for(let l=0;l<3;l++){const alongX=l%2===0;
    if(l){for(const q of[-1,1]){const a=q<0?-W1:W0,b=q<0?-W0:W1;if(alongX)k.slab(-L,a,L,b,y+.26,.26,{floor:l*3,cell:1.85,side:ACC});else k.slab(a,-L,b,L,y+.26,.26,{floor:l*3,cell:1.85,side:ACC});}y+=.26;}
    for(let f=0;f<3;f++){const F=l*3+f,h=!l&&!f?3.7:Hf;k.floorsY.push(y);
      for(const q of[-1,1]){const lo=q<0?-W1:W0,hi=q<0?-W0:W1,across=P.map(v=>v*q),along=[-P[1],-P[0],0,P[0],P[1]],cols=along.flatMap(u=>across.map(v=>alongX?[u,v]:[v,u])),long=l===0&&f===0?'win':f===1?'wall':'win',e='wall';
        const m=f===1?ACC:undefined;if(alongX){k.storey(-L,lo,L,hi,y,h,F,{cols,c:.62-.02*F,t:s,cell:2.2,slabCell:1.9,roof:f===2,wallMat:m,sides:[e,e,long,long]});k.room(['living','office','bed'][(F+(q>0))%3],-10.8,lo+1.2,-6,hi-1.2,y);k.room('living',1,lo+1.2,5,hi-1.2,y);}
        else{k.storey(lo,-L,hi,L,y,h,F,{cols,c:.62-.02*F,t:s,cell:2.2,slabCell:1.9,roof:f===2,wallMat:m,sides:[long,long,e,e]});k.room(['kitchen','office','bed'][(F+(q>0))%3],lo+1.2,-4.6,hi-1.2,-.8,y);}}
      y+=h;}}
  k.floorsY.push(y);for(const q of[-1,1]){k.prop('ac',q*9,y,q*8);k.prop('solar',-3,y,q*8);k.prop('solar',0,y,q*8);k.prop('vent',q*5,y,-q*8.5);}k.prop('tank',9,y,-8);
},
crooked(k){
  const W=3.7,D=3.6,N=11,H=3.05;let y=BASE;const off=f=>.30*f+.012*f*f;
  for(let f=0;f<N;f++){k.floorsY.push(y);const h=f?H:3.9,x=off(f)-1.9,n=off(f+1)-1.9,s=.24,c=.6-.018*f,y1=y+h-s,cols=[-1,1].flatMap(i=>[-1,0,1].map(j=>[x+i*(W-.45),j*(D-.45)]));
    k.storey(x-W,-D,x+W,D,y,h,f,{cols,c,t:s,plate:false,cell:1.9,wallMat:f%3===2?ACC:undefined,sides:f%2?['wall','wall','win','win']:['win','wall','wall','win']});
    if(f<8)k.wall(0,.2,x-1.2,x+1.2,y,y1,.2,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.8});
    k.room(['living','bed','kitchen'][f%3],x-3.1,.7,x+3.1,3.2,y);y+=h;
    k.slab(Math.min(x,n)-W,-D,Math.max(x,n)+W-(f===N-1?n-x:0),D,y,s,{caps:cols,floor:f+1,t:f<N-1?FLOOR:ROOF,cell:1.6});}
  const x=off(N-1)-1.9;k.floorsY.push(y);k.parapet(x-W,-D,x+W,D,y,.9,.2,ACC);k.prop('tank',x+1.9,y,-1.6);k.prop('ac',x+2.2,y,1.6);k.prop('dish',x-2.4,y,2);k.prop('vent',x-2,y,-2.2);
  for(const[i,h]of[[0,2.6],[1,1.7]])k.boxDecor(WOOD,1,off(0)-1.9+W+.5+i*.55,-1.8+i*.4,-1.5+i*.4,BASE,BASE+h,.22); // somebody propped it up with timber, once
},
topheavy(k){
  const N=8,H=3.15,s=.26;let y=BASE;const hx=f=>4.3+1.05*f,hz=f=>3.7+.62*f,ring=[-3.3,0,3.3].flatMap(x=>[-2.8,2.8].map(z=>[x,z]));
  for(let f=0;f<N;f++){k.floorsY.push(y);const h=f?H:4.1,X=hx(f),Z=hz(f),c=.78-.03*f,out=[];
    if(f>1){const ex=hx(f-1)-.5,ez=hz(f-1)-.45;for(const x of[-ex,0,ex])for(const z of[-ez,ez])out.push([x,z]);for(const x of[-ex,ex])out.push([x,0]);}
    k.core(0,0,3.4,2.8,y,y+h-s,f,.3,1.8);const last=f===N-1,Xn=last?X:hx(f+1),Zn=last?Z:hz(f+1);
    k.storey(-X,-Z,X,Z,y,h,f,{cols:[...ring,...out],c,t:s,plate:false,cell:2.1,wallMat:f%2?ACC:undefined,sides:f%2?['win','win','wall','wall']:['wall','wall','win','win']});
    k.room('office',-X+.9,3.1,X-.9,Math.max(Z-.6,5.4),y);if(f>3)k.room('living',-X+.8,-Z+.7,-4.2,-3.2,y);
    y+=h;k.slab(-Xn,-Zn,Xn,Zn,y,s,{caps:[...ring,...out],floor:f+1,t:last?ROOF:FLOOR,cell:1.95,side:f%2?EXT:ACC});}
  k.floorsY.push(y);const X=hx(N-1),Z=hz(N-1);k.parapet(-X,-Z,X,Z,y,.95,.2,ACC);for(const x of[-8,8])k.prop('tank',x,y,-4);for(const x of[-5,-2,1,4])k.prop('solar',x,y,4.5);k.prop('ac',5,y,-3);k.prop('ac',-5,y,-3);k.prop('antenna',0,y,-5);
},
twins(k){
  const H=3.1,s=.2,T=9.2,W=3.35,C=2.95;const slabY=[];
  for(const q of[-1,1]){let y=BASE;const cx=q*T,caps=[[-C,-C],[C,-C],[-C,C],[C,C]].map(([x,z])=>[cx+x,z]);
    for(let f=0;f<14;f++){const h=f?H:4;if(q<0)k.floorsY.push(y);const y1=y+h-s,c=.6-.016*f;
      for(const[x,z]of caps)k.col(x,z,y,y1,c,c,{floor:f,mats:{all:EXT}});
      for(const x of[-1,1])k.wall(1,cx+x*1.05,-1.3,1.3,y,y1,.2,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.7});
      k.wall(0,-1.2,cx-.95,cx+.95,y,y1,.2,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.7});
      const link=f===8||f===9;
      for(const z of[-1,1]){const a=cx-C+c/2,b=cx+C-c/2;if(f%3===1)k.wall(0,z*(W-.1),a,b,y,y1,.18,{floor:f,out:z,e:light,cell:1.7,m:ACC,open:[{a:a+.5,b:b-.5,y0:.9,y1:2.5,div:1.4}]});else k.window(0,z*(W-.06),a,b,y+.02,y1,[0,0,z],{div:1.3,rows:2,split:.3});}
      for(const x of[-1,1]){const a=-C+c/2,b=C-c/2;if(link&&x===-q)k.wall(1,cx+x*(W-.1),a,b,y,y1,.18,{floor:f,out:x,e:light,cell:1.7,open:[{a:-1.3,b:1.3,y0:0,y1:2.4,void:true}]});
        else k.wall(1,cx+x*(W-.1),a,b,y,y1,.18,{floor:f,out:x,e:light,cell:1.7,open:[{a:a+.35,b:b-.35,y0:f?.85:.1,y1:f?2.55:3.3,div:1.5}]});}
      k.room(['living','bed','kitchen'][(f+(q>0))%3],cx-2.7,.9,cx+2.7,3.15,y);if(f%2)k.room('bed',cx-2.6,-3.6,cx+2.4,-1.35,y);
      y+=h;k.slab(cx-W,-W,cx+W,W,y,s,{caps,floor:f+1,t:f<13?FLOOR:ROOF,cell:1.6});if(q<0)slabY.push(y);}
    if(q<0)k.floorsY.push(y);k.parapet(cx-W,-W,cx+W,W,y,.9,.2,ACC);k.prop(q<0?'tank':'ac',cx+.8,y,-1);k.prop(q<0?'vent':'antenna',cx-1.8,y,1.6);k.prop('solar',cx+1.2,y,1.8);}
  const x0=-T+W,x1=T-W,y8=slabY[7],y9=slabY[8],y10=slabY[9];
  for(const[y,t]of[[y8,FLOOR],[y9,FLOOR],[y10,ROOF]])k.slab(x0,-1.7,x1,1.7,y,.28,{floor:98,t,side:ACC,cell:1.45});
  for(const[a,b]of[[y8,y9-.28],[y9,y10-.28]])for(const z of[-1,1]){const op=[];for(let i=0;i<4;i++)op.push({a:x0+.5+i*2.75,b:x0+2.8+i*2.75,y0:.7,y1:2.35,div:1.2});k.wall(0,z*1.6,x0,x1,a,b,.2,{floor:98,out:z,type:'bridge',e:{stiff:1},cell:1.4,open:op});}
  for(const x of[-3.5,-.5,2.6])k.prop(x<0?'planter':'sofa',x,y8,-.9);k.prop('planter',0,y9,.9);
},
gate(k){
  const D=4.8,W=13.2,I=6.4,H=3.1,s=.22;let y=BASE;const zs=[-4.3,4.3],leg=[-12.7,-6.9,6.9,12.7],cz=zs;
  for(let f=0;f<8;f++){k.floorsY.push(y);const h=f?H:4.2,y1=y+h-s,c=.66-.025*f,caps=leg.flatMap(x=>cz.map(z=>[x,z]));
    for(const[x,z]of caps)k.col(x,z,y,y1,c,c,{floor:f,mats:{all:EXT}});
    for(const q of[-1,1]){const cx=q*9.8;for(const x of[-1,1])k.wall(1,cx+x*1.2,-1.5,1.5,y,y1,.24,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.7});
      for(const z of[-1,1])k.wall(0,z*1.38,cx-1.08,cx+1.08,y,y1,.24,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.7});
      const a=q<0?-12.7+c/2:6.9+c/2,b=q<0?-6.9-c/2:12.7-c/2;
      for(const z of[-1,1])k.wall(0,z*(D-.1),a,b,y,y1,.18,{floor:f,out:z,e:light,cell:1.7,open:[0,1,2].map(i=>({a:a+.35+i*(b-a)/3,b:a-.35+(i+1)*(b-a)/3,y0:f?.8:.1,y1:f?2.5:3.4,div:1.4}))});
      for(const x of[-1,1]){const at=x*q>0?q*(W-.1):q*(I+.1);k.wall(1,at,-4.3+c/2,4.3-c/2,y,y1,.18,{floor:f,out:x*q>0?q:-q,e:light,cell:1.8,m:x*q>0?EXT:ACC,open:[-2.6,0,2.6].map(v=>({a:v-.8,b:v+.8,y0:.8,y1:2.5}))});}
      k.room('office',cx-2.8,1.7,cx+2.8,4.4,y);if(f%2)k.room('office',cx-2.8,-4.4,cx+2.8,-1.7,y);}
    y+=h;
    if(f<7)for(const q of[-1,1])k.slab(q<0?-W:I,-D,q<0?-I:W,D,y,s,{caps,floor:f+1,cell:1.7});}
  // transfer deck over the void, then two full-width floors
  const X=[-12.7,-6.9,-2.3,2.3,6.9,12.7];k.slab(-W,-D,W,D,y+.5,.5+s,{caps:X.flatMap(x=>cz.map(z=>[x,z])),floor:8,side:ACC,cell:1.75});y+=.5;
  for(let f=8;f<10;f++){k.floorsY.push(y);const y1=y+H-s,c=.44;for(const x of X)for(const z of cz)k.col(x,z,y,y1,c,c,{floor:f,mats:{all:EXT}});
    for(const z of[-1,1])for(let i=0;i<5;i++)k.window(0,z*(D-.08),X[i]+c/2,X[i+1]-c/2,y+.02,y1,[0,0,z],{div:1.4,rows:2,split:.3});
    for(const x of[-1,1])k.wall(1,x*(W-.1),-4.3+c/2,4.3-c/2,y,y1,.18,{floor:f,out:x,e:light,cell:1.8,open:[-2.4,0,2.4].map(v=>({a:v-.8,b:v+.8,y0:.8,y1:2.5}))});
    k.room('office',-12,1,-3,4,y);k.room('office',-2,-4,12,-1,y);k.room('living',2,1,8,4,y);
    y+=H;k.slab(-W,-D,W,D,y,s,{caps:X.flatMap(x=>cz.map(z=>[x,z])),floor:f+1,t:f<9?FLOOR:ROOF,cell:1.8});}
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.9,.2,ACC);for(const x of[-10,-7.6])k.prop('ac',x,y,-1.5);k.prop('tank',9.6,y,0);for(const x of[-2,.2,2.4])k.prop('solar',x,y,2);k.prop('antenna',5,y,-2);k.prop('dish',-4.6,y,2.6);
},
garage(k){
  const X=lin(-13,13,5),Z=[-8,0,8],W=13.6,D=8.6,H=3,s=.26;let y=BASE;const caps=X.flatMap(x=>Z.map(z=>[x,z]));
  for(let f=0;f<5;f++){k.floorsY.push(y);const y1=y+H-s,c=.5-.025*f;
    for(const[x,z]of caps)if(!(x>12&&z===0))k.col(x,z,y,y1,c,c,{floor:f});
    k.wall(1,11.2,-2,2,y,y1,.24,{floor:f,m:ACC,edge:CORE,type:'core',cell:1.7,open:[{a:-.6,b:.6,y0:0,y1:2.2,void:true}]});k.wall(1,13.3,-2,2,y,y1,.24,{floor:f,out:1,m:ACC,edge:CORE,type:'core',cell:1.7});
    for(const z of[-1,1])k.wall(0,z*1.88,11.32,13.18,y,y1,.24,{floor:f,out:z,m:ACC,edge:CORE,type:'core',cell:1.7});
    if(f){const r={floor:99,cell:1.7,e:{stiff:.4,type:'parapet'}};for(const z of[-1,1])for(let i=0;i<4;i++)k.wall(0,z*(D-.09),X[i]+c/2,X[i+1]-c/2,y,y+.95,.18,{...r,out:z,m:i%2?EXT:ACC});for(let i=0;i<2;i++)k.wall(1,-W+.09,Z[i]+c/2,Z[i+1]-c/2,y,y+.95,.18,{...r,out:-1});}
    for(const z of[-5.4,5.4])for(let i=0;i<9;i++)if(k.r()<(k.q>.7?.62:.42)){const x=-11.6+i*2.75;if(X.some(v=>Math.abs(v-x)<1.2&&false))continue;k.prop('car',x,y,z,k.r()<.5?0:Math.PI);}
    y+=H;k.slab(-W,-D,W,D,y,s,{caps,floor:f+1,t:f<4?CORE:CORE,cell:1.85,side:ACC});}
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.95,.18);for(const z of[-5.4,5.4])for(let i=0;i<8;i++)if(k.r()<.5)k.prop('car',-11.4+i*2.75,y,z,k.r()<.5?0:Math.PI);
  for(const x of[-8,0,8])k.prop('lamp',x,y,0);
  k.decor.push({m:SIGN,b:[-13.5,BASE+2.3,D+.02,-9.5,BASE+3.1,D+.2]});
},
cooling(k){
  const N=26,H=35.5,rows=16,y=BASE;k.floorsY.push(y);const R=t=>7.6*Math.sqrt(1+Math.pow((t-.74)*1.62,2)),T=t=>.62-.26*Math.min(1,t*1.4);
  for(let i=0;i<rows;i++){const t0=i/rows,t1=(i+1)/rows,y0=y+t0*H,y1=y+t1*H;
    for(let j=0;j<N;j++){if(i===0&&j%2)continue;const c=[];for(const[t,h]of[[t0,y0],[t1,y1]]){const a0=j/N*2*Math.PI,a1=(j+1)/N*2*Math.PI,r=R(t),q=r-T(t);c.push([Math.cos(a0)*r,h,Math.sin(a0)*r],[Math.cos(a1)*r,h,Math.sin(a1)*r],[Math.cos(a1)*q,h,Math.sin(a1)*q],[Math.cos(a0)*q,h,Math.sin(a0)*q]);}
      const m=i===rows-1?ACC:i===rows-4?ACC:EXT,p=hexa(c,[CORE,CORE,m,CORE,CORE,CORE]),g=massProps(p),n=k.q>.7?2:1;
      k.add('shell',p,Array.from({length:n},()=>[g.c[0]+k.j(.7),g.c[1]+k.j(.6),g.c[2]+k.j(.7)]),{floor:Math.floor(y0/4)});}}
  for(let i=0;i<5;i++){const a=i*1.256;k.prop('vent',Math.cos(a)*4,y,Math.sin(a)*4);}k.prop('tank',0,y,0);
},
viaduct(k){
  const L=15.8,W=4.6,top=9.6,X=[-12,-4,4,12];k.floorsY.push(BASE);
  for(const x of X){for(const z of[-1.7,1.7])k.col(x,z,BASE,6.6,1.05,1.05,{floor:0,m:CORE});
    const s=[];for(let i=0;i<5;i++)s.push([x+k.j(.3),7.15+k.j(.2),-3.2+i*1.6+k.j(.3)]);k.add('slab',box(x-.75,6.6,-4,x+.75,7.7,4,{all:CORE}),s,{floor:1});}
  for(const z of[-3.2,0,3.2])k.add('girder',box(-L,7.7,z-.4,L,9.3,z+.4,{all:CORE,z0:z<0?EXT:CORE,z1:z>0?EXT:CORE}),k.grid(-L,8.1,z-.2,L,8.9,z+.2,1.35),{floor:1});
  k.slab(-L,-W,L,W,top,.3,{floor:1,t:ROOF,side:ACC,cell:1.5});
  for(const z of[-1,1])k.wall(0,z*(W-.13),-L,L,top,top+.95,.24,{floor:99,out:z,m:EXT,edge:EXT,type:'parapet',cell:1.7,e:{stiff:.3}});
  k.floorsY.push(top);for(const z of[-2.2,2.2])for(let i=0;i<5;i++)if(k.r()<.75)k.prop('car',-12.5+i*6+k.j(.8),top,z,Math.PI/2*(z<0?1:-1));
  for(const x of[-8,0,8]){k.prop('lamp',x,top,0);}
},
corner(k){
  const W=5,D=4.2,t=.3,H=3.2,s=.22;let y=BASE;const caps=[[0,-.6]];
  for(let f=0;f<3;f++){
    k.floorsY.push(y);const y1=y+H-s,shop=f===0,o={m:BRICK,edge:BRICK,floor:f,e:{rho:2000,rebar:false},cell:1.2};
    const wins=(a,b,n)=>lin(a,b,n).map(c=>({a:c-.55,b:c+.55,y0:.9,y1:2.35,div:1.2,rows:2,split:.66}));
    k.wall(0,D-t/2,-W,W,y,y1,t,{...o,out:1,open:shop?[{a:-4.3,b:-1.5,y0:.45,y1:2.45,div:1.4},{a:-.65,b:.65,y0:0,y1:2.35,void:true},{a:1.5,b:4.3,y0:.45,y1:2.45,div:1.4}]:wins(-3.5,3.5,4)});
    k.wall(0,-D+t/2,-W,W,y,y1,t,{...o,out:-1,open:wins(-3.3,3.3,3)});
    k.wall(1,-W+t/2,-D+t,D-t,y,y1,t,{...o,out:-1,open:wins(-2,2,2)});
    k.wall(1,W-t/2,-D+t,D-t,y,y1,t,{...o,out:1,open:shop?[{a:.4,b:3.1,y0:.45,y1:2.45,div:1.35}]:wins(-2,2,2)});
    k.col(0,-.6,y,y1,.34,.34,{floor:f});
    k.wall(0,-.6,-W+t,-.17,y,y1,.18,{floor:f,e:{rebar:false,stiff:.6,rho:1800},open:[{a:-2.2,b:-1.2,y0:0,y1:2.15,void:true}]});
    if(f){k.room('living',-W+t,.0,-.3,D-t,y);k.room('kitchen',.2,.2,W-t,D-t,y);k.room('bed',-W+t,-D+t,-.3,-.9,y);k.room('bath',1,-D+t,W-t,-1,y);}
    else{k.prop('shelf',-3.4,y,-.2);k.prop('shelf',-1.9,y,-.2);k.prop('cabinet',2.4,y,1.2,0);k.prop('table',-2.8,y,1.8);k.prop('plant',3.9,y,3.1);k.prop('fridge',4.1,y,-3.2);}
    if(shop){k.boxDecor(WOOD,0,D-t/2,-.6,.6,y,y+2.3,.07);
      for(const a of[-4.5,1.3])for(let i=0;i<3;i++)k.decor.push({m:i&1?EXT:SIGN,b:[a+i*1.067,y+2.5-.02,D,a+(i+1)*1.067,y+2.62,D+1.05]});k.boxDecor(SIGN,0,D+.06,-1.1,1.1,y+2.5,y+2.95,.1);}
    y+=H;k.slab(-W,-D,W,D,y,s,{caps,floor:f+1,side:f<2?CORE:BRICK,t:f<2?FLOOR:ROOF,b:INT,cell:1.35});
  }
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.85,.25,BRICK);
  for(let i=0;i<2;i++)k.boxDecor(CORE,0,(i?1:-1)*(D+.02),-W-.08,W+.08,y+.78,y+.9,.36);
  k.col(-3.6,-2.9,y,y+2.1,.9,.6,{m:BRICK,floor:99,e:{type:'parapet'}});k.prop('ac',2.6,y,-2,0);k.prop('dish',3.8,y,2.6,.5);k.prop('vent',-1,y,-2.2);
},
court(k){
  const X=lin(-12.6,12.6,7),Z=[-4.9,-.4,4.9],W=12.9,D=5.2,H=3.05,s=.2;let y=BASE;const caps=X.flatMap(x=>Z.map(z=>[x,z]));
  for(let f=0;f<5;f++){
    k.floorsY.push(y);const y1=y+H-s,c=.46-.03*f;
    for(const x of X)for(const z of Z)k.col(x+(x>12?.0:0),z,y,y1,c,c,{floor:f,mats:Math.abs(z)>1?{all:EXT}:{}});
    for(let i=0;i<6;i++){
      const a=X[i]+c/2,b=X[i+1]-c/2,o={floor:f,e:light,cell:1.6},door=f===0&&(i===1||i===4);
      // street side: sill + ribbon, alternate bays get balconies with full glazing
      if(door){k.window(0,4.95,a,b,y,y1,[0,0,1],{div:1.25,rows:2,split:.78});}
      else if(i%2===0){k.window(0,4.95,a,b,y+.02,y1,[0,0,1],{div:1.25});}
      else k.wall(0,5.0,a,b,y,y1,.18,{...o,out:1,open:[{a:a+.45,b:b-.45,y0:.95,y1:2.5,div:1.4}]});
      k.wall(0,-5.0,a,b,y,y1,.18,{...o,out:-1,open:[{a:a+.6,b:a+1.7,y0:1,y1:2.4,div:1.2},{a:b-1.7,b:b-.6,y0:1,y1:2.4,div:1.2}]});
      if(i>0&&i%2===0)k.wall(1,X[i],Z[1]+c/2,Z[2]-c/2,y,y1,.14,{floor:f,e:light,cell:1.9});
      k.wall(0,-.4,a,b,y,y1,.12,{floor:f,e:light,cell:1.9,open:[{a:a+1.4,b:a+2.35,y0:0,y1:2.15,void:true}]});
      if(f>0||!door)k.room(i%2?'living':'bed',a,-.1,b,4.7,y);if(k.q>.7||i%2)k.room(['kitchen','bath','bed'][(i+f)%3],a,-4.7,b,-.6,y);
    }
    for(const x of[-1,1]){k.wall(1,x*12.7,Z[0]+c/2,Z[1]-c/2,y,y1,.18,{floor:f,out:x,e:light,cell:1.7,m:ACC});k.wall(1,x*12.7,Z[1]+c/2,Z[2]-c/2,y,y1,.18,{floor:f,out:x,e:light,cell:1.7,open:[{a:1.6,b:3,y0:.95,y1:2.4,div:1.4}]});}
    y+=H;k.slab(-W,-D,W,D,y,s,{caps,floor:f+1,t:f<4?FLOOR:ROOF,cell:1.65});
    if(f<4)for(const i of[0,2,4]){const a=X[i]+.1,b=X[i+1]-.1;k.slab(a,D,b,D+1.35,y,s,{floor:f+1,cell:1.5,side:ACC,e:{type:'balcony'}});
      k.rail(0,D+1.3,a,b,y);k.rail(1,a+.03,D+.03,D+1.28,y);k.rail(1,b-.03,D+.03,D+1.28,y);if(k.r()<.6)k.prop(k.r()<.6?'plant':'chair',a+.6+k.r()*2.5,y,D+.7);}
  }
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.7,.18);
  k.wall(0,-2.6,-2,2,y,y+2.3,.2,{floor:99,out:-1,e:{stiff:.5}});k.wall(0,1,-2,2,y,y+2.3,.2,{floor:99,out:1,e:{stiff:.5},open:[{a:-.5,b:.5,y0:0,y1:2,void:true}]});
  k.wall(1,-1.9,-2.5,.9,y,y+2.3,.2,{floor:99,out:-1,m:ACC,e:{stiff:.5}});k.wall(1,1.9,-2.5,.9,y,y+2.3,.2,{floor:99,out:1,m:ACC,e:{stiff:.5}});
  k.slab(-2.2,-2.9,2.2,1.3,y+2.5,.2,{floor:99,t:ROOF});
  for(const x of[-9.5,-6.8,6.8,9.5])k.prop('solar',x,y,-1.5,0);k.prop('tank',9.6,y,2.2);k.prop('ac',-5,y,2.4);k.prop('ac',-9,y,2.4);k.prop('vent',5,y,1);k.prop('antenna',0,y+2.5,-1);
  for(const i of[1,4])k.decor.push({m:SIGN,b:[X[i]+.4,BASE+2.55,D,X[i+1]-.4,BASE+2.68,D+1.2]});
},
stilts(k){
  const W=8.6,D=5.4,X=[-6.4,-2.15,2.15,6.4],Z=[-3.5,3.5],s=.24,L=6;let y=BASE;k.floorsY.push(y);
  const caps=X.flatMap(x=>Z.map(z=>[x,z]));
  for(const x of X)for(const z of Z)k.col(x,z,y,y+L-.6,.62,.62,{floor:0,m:CORE});
  // entrance lobby: glass box and a slim lift shaft that touches the deck
  k.wall(1,-1,-1.1,1.1,y,y+L-.6,.2,{floor:0,m:ACC,e:{stiff:.35}});k.wall(1,1,-1.1,1.1,y,y+L-.6,.2,{floor:0,m:ACC,e:{stiff:.35}});
  k.window(0,1.1,-.9,.9,y,y+2.9,[0,0,1],{div:.9});k.window(0,-1.1,-.9,.9,y,y+2.9,[0,0,-1],{div:.9});
  y+=L;k.slab(-W,-D,W,D,y,.6,{caps,floor:1,side:ACC,cell:1.75,e:{type:'slab'}});
  const H=3.05,XX=[-8.3,-6.4,-2.15,2.15,6.4,8.3];
  for(let f=1;f<=5;f++){
    k.floorsY.push(y);const y1=y+H-s;
    for(const x of X)for(const z of Z)k.col(x,z,y,y1,.42,.42,{floor:f});
    for(const z of[-1,1])for(let i=0;i<5;i++){const a=i?XX[i]:-W,b=i<4?XX[i+1]:W,o={floor:f,out:z,e:light,cell:1.6};
      if((i+f)%2)k.wall(0,z*(D-.09),a,b,y,y1,.18,{...o,open:[{a:a+.35,b:b-.35,y0:.9,y1:2.5,div:1.3}]});
      else k.wall(0,z*(D-.09),a,b,y,y1,.18,{...o,open:b-a>3?[{a:a+.3,b:b-.3,y0:.12,y1:2.55,div:1.3}]:[{a:a+.45,b:b-.45,y0:.9,y1:2.5}]});}
    for(const x of[-1,1])k.wall(1,x*(W-.09),-D+.18,D-.18,y,y1,.18,{floor:f,out:x,e:light,cell:1.7,m:f%2?EXT:ACC,open:[{a:-3.4,b:-1.6,y0:.9,y1:2.5},{a:1.6,b:3.4,y0:.9,y1:2.5}]});
    k.wall(0,0,-W+.18,W-.18,y,y1,.13,{floor:f,e:light,cell:1.9,open:[-6,-1,4.5].map(a=>({a,b:a+1,y0:0,y1:2.15,void:true}))});
    k.wall(1,0,.07,D-.18,y,y1,.13,{floor:f,e:light,cell:1.9});
    const R=['living','bed','kitchen','bath'];for(let i=0;i<4;i++){const a=-W+.3+i*4.2;k.room(R[(i+f)%4],a,.15,a+4,D-.25,y);if(k.q>.7||i%2)k.room(R[(i+f+2)%4],a,-D+.25,a+4,-.15,y);}
    y+=H;k.slab(-W,-D,W,D,y,s,{caps,floor:f+1,t:f<5?FLOOR:ROOF,cell:1.6});
  }
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.75,.18);k.prop('tank',-5,y,0);k.prop('ac',2,y,-2);k.prop('ac',4.6,y,-2);for(const x of[1,3.2,5.4])k.prop('solar',x,y,2.2);k.prop('antenna',7,y,-3.6);k.prop('vent',-1,y,2);
},
exchange(k){
  const X=[-7.4,-2.6,2.6,7.4],Z=[-6,-2,2,6],W=7.8,D=6.4,s=.22;let y=BASE;const caps=[];
  for(const x of X)for(const z of Z)if(Math.abs(x)>3||Math.abs(z)>3)caps.push([x,z]);
  for(let f=0;f<9;f++){
    const H=f?3.4:4.3;k.floorsY.push(y);const y1=y+H-s,c=.58-.025*f;
    for(const[x,z]of caps)k.col(x,z,y,y1,c,c,{floor:f});
    // core box with door
    k.wall(0,-1.9,-2.6,2.6,y,y1,.26,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.6});
    k.wall(0,1.9,-2.6,2.6,y,y1,.26,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.6,open:[{a:-.7,b:.7,y0:0,y1:2.3,void:true}]});
    for(const x of[-1,1])k.wall(1,x*2.47,-1.77,1.77,y,y1,.26,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.6});
    // curtain wall
    const g={div:1.72,rows:2,split:f?.27:.72};
    for(const z of[-1,1])k.window(0,z*(D+.03),-W,W,y+.02,y1+.02,[0,0,z],g);for(const x of[-1,1])k.window(1,x*(W+.03),-D,D,y+.02,y1+.02,[x,0,0],g);
    if(f){k.room('office',-7,2.6,7,5.6,y);if(k.q>.7||f%2)k.room('office',-7,-5.6,7,-2.6,y);if(f%2)k.room('office',-7,-1.6,-3,1.6,y);else k.room('living',3.2,-1.7,7.2,1.7,y);}
    else{k.prop('desk',4.4,y,3.6,0);k.prop('sofa',-4.6,y,4.4,0);k.prop('sofa',-4.6,y,-4.4,Math.PI);for(const x of[-6.4,6.4])k.prop('plant',x,y,5.2);}
    y+=H;k.slab(-W,-D,W,D,y,s,{caps,floor:f+1,t:f<8?FLOOR:ROOF,cell:1.75,side:ACC});
    for(const z of[-1,1])k.boxDecor(ACC,0,z*(D+.09),-W-.14,W+.14,y-s-.12,y+.14,.1);for(const x of[-1,1])k.boxDecor(ACC,1,x*(W+.09),-D-.14,D+.14,y-s-.12,y+.14,.1);
  }
  k.floorsY.push(y);k.parapet(-W,-D,W,D,y,.9,.2);
  for(const z of[-1,1])k.wall(0,z*2.3,-3,3,y,y+2.4,.2,{floor:99,out:z,m:EXT,e:{stiff:.5}});for(const x of[-1,1])k.wall(1,x*2.9,-2.2,2.2,y,y+2.4,.2,{floor:99,out:x,e:{stiff:.5}});
  k.slab(-3.2,-2.6,3.2,2.6,y+2.62,.22,{floor:99,t:ROOF});k.prop('ac',-5.2,y,-4);k.prop('ac',-5.2,y,-2);k.prop('ac',5,y,-3.6,1.57);k.prop('vent',5.4,y,2);k.prop('solar',-5.3,y,3.2);k.prop('antenna',0,y+2.62,0);k.prop('dish',5.6,y,4.4);
  k.decor.push({m:SIGN,b:[-2.4,BASE+3.1,D+.1,2.4,BASE+3.25,D+1.7]});
},
needle(k){
  const X=[-3.9,0,3.9],W=4.25,s=.2;let y=BASE;const caps=[];for(const x of X)for(const z of X)if(x||z)caps.push([x,z]);
  for(let f=0;f<19;f++){
    const H=f?3.05:4.2;k.floorsY.push(y);const y1=y+H-s,c=.62-.017*f;
    for(const[x,z]of caps)k.col(x,z,y,y1,c,c,{floor:f,mats:{all:EXT}});
    for(const z of[-1,1])k.wall(0,z*1.1,-1.25,1.25,y,y1,.2,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.75,...(z>0?{open:[{a:-.5,b:.5,y0:0,y1:2.2,void:true}]}:{})});
    for(const x of[-1,1])k.wall(1,x*1.15,-1,1,y,y1,.2,{floor:f,m:CORE,edge:CORE,type:'core',cell:1.75});
    for(const q of[-1,1])for(let i=0;i<2;i++){const a=X[i]+c/2,b=X[i+1]-c/2,solid=(f+i+(q>0))%3===0&&f>0,v={floor:f,out:q,e:light,cell:1.7,m:solid?ACC:EXT,open:[{a:a+.05,b:b-.05,y0:f?.85:.1,y1:f?2.55:3.5,div:1.5}]};
      k.wall(0,q*(W-.1),a,b,y,y1,.18,v);k.wall(1,q*(W-.1),a,b,y,y1,.18,v);}
    const R=['living','bed','kitchen'];if(k.q>.7||f%2){k.room(R[f%3],-3.6,1.35,-.3,3.7,y);}k.room(R[(f+1)%3],.3,-3.7,3.6,-1.35,y);
    y+=H;k.slab(-W,-W,W,W,y,s,{caps,floor:f+1,t:f<18?FLOOR:ROOF,cell:1.6});
    if(f%6===5)for(const q of[-1,1]){k.boxDecor(ACC,0,q*(W+.08),-W-.16,W+.16,y-.3,y+.12,.16);k.boxDecor(ACC,1,q*(W+.08),-W,W,y-.3,y+.12,.16);}
  }
  k.floorsY.push(y);k.parapet(-W,-W,W,W,y,1,.2,ACC);k.prop('tank',1.8,y,-1.6);k.prop('ac',-2,y,1.6);k.prop('antenna',-2.4,y,-2.4);k.prop('vent',2.4,y,2.4);
},
stack(k){
  const cx=-4,cz=-1,N=10,H=46,rows=26;let y=BASE;k.floorsY.push(y);
  const R=t=>2.9-1.35*Math.pow(t,.75),T=t=>.42-.2*t;
  for(let i=0;i<rows;i++){
    const t0=i/rows,t1=(i+1)/rows,y0=y+t0*H,y1=y+t1*H;
    for(let j=0;j<N;j++){const c=[];for(const[t,h]of[[t0,y0],[t1,y1]]){const a0=(j)/N*2*Math.PI,a1=(j+1)/N*2*Math.PI,r=R(t),q=r-T(t);
        c.push([cx+Math.cos(a0)*r,h,cz+Math.sin(a0)*r],[cx+Math.cos(a1)*r,h,cz+Math.sin(a1)*r],[cx+Math.cos(a1)*q,h,cz+Math.sin(a1)*q],[cx+Math.cos(a0)*q,h,cz+Math.sin(a0)*q]);}
      const band=i>=rows-4?(i%2?ACC:EXT):i===rows-9?ACC:EXT,p=hexa(c,[CORE,CORE,band,CORE,CORE,CORE]),m=massProps(p);
      if(i===0&&j===2)continue; // flue door
      const s=[0,1].map(()=>[m.c[0]+k.j(.35),m.c[1]+k.j(.7),m.c[2]+k.j(.35)]);
      k.add('shell',p,s,{floor:Math.floor(y0/4)});}
  }
  for(let i=2;i<rows*2-2;i++)k.decor.push({m:RAIL,b:[cx-.25,y+i*H/rows/2,cz+R(i/rows/2)+.06,cx+.25,y+i*H/rows/2+.05,cz+R(i/rows/2)+.14]});
  // boiler house
  const x0=1,x1=10.5,z0=-5,z1=4.4,h=5.2,XS=[1.25,5.75,10.25],ZS=[-4.75,-.3,4.15],caps=XS.flatMap(x=>ZS.map(z=>[x,z]));
  for(const[x,z]of caps)k.col(x,z,y,y+h,.42,.42,{floor:0});
  for(let i=0;i<2;i++){const a=XS[i]+.21,b=XS[i+1]-.21,c=ZS[i]+.21,d=ZS[i+1]-.21,o={floor:0,m:BRICK,edge:BRICK,e:light,cell:1.5};
    k.wall(0,z1-.15,a,b,y,y+h,.24,{...o,out:1,open:i?[{a:a+.6,b:b-.6,y0:1.3,y1:4.2,div:.95,rows:2}]:[{a:a+.7,b:b-.7,y0:0,y1:3.3,void:true}]});
    k.wall(0,z0+.15,a,b,y,y+h,.24,{...o,out:-1,open:[{a:a+.6,b:b-.6,y0:1.3,y1:4.2,div:.95,rows:2}]});
    k.wall(1,x1-.15,c,d,y,y+h,.24,{...o,out:1,open:[{a:c+.6,b:d-.6,y0:1.3,y1:4.2,div:.95,rows:2}]});
    k.wall(1,x0+.15,c,d,y,y+h,.24,{...o,out:-1,open:i?[]:[]});}
  k.slab(x0,z0,x1,z1,y+h+.24,.24,{caps,floor:1,t:ROOF,cell:1.7});k.floorsY.push(y+h+.24);k.parapet(x0,z0,x1,z1,y+h+.24,.7,.2,BRICK);
  k.prop('tank',3.4,y+h+.24,-2.4);k.prop('vent',8,y+h+.24,-2);k.prop('vent',8,y+h+.24,1);k.prop('ac',5,y+h+.24,2);
  k.prop('cabinet',8.4,y,-3.9);k.prop('desk',3.4,y,-3.4);k.prop('shelf',6.4,y,-4.2);k.prop('table',7.6,y,1.6);k.prop('chair',7.6,y,2.7,Math.PI);
},
};

BUILDINGS.push(...STEEL_BUILDINGS);Object.assign(PAL,STEEL_PAL);Object.assign(MAKE,STEEL_MAKE);
/** Turn a finished concrete design into a steel one: steel columns, a beam on every column line, trusses under the floors, and for a full frame a steel core as well. Stiff joints hold it upright, no bracing. */
function steelize(k,full){
  const B=e=>{const m=e.bb||(e.bb=massProps(e.poly));return[...m.lo,...m.hi];},tops=new Map(),r=v=>Math.round(v*100)/100,put=c=>{const y=r(c.y);if(!tops.has(y))tops.set(y,[]);tops.get(y).push(c);};
  for(const c of k.cols.slice()){const e=k.el[c.e];if(e.type!=='col')continue;const b=B(e),w=b[3]-b[0],d=b[5]-b[2],n=Math.max(2,Math.round((b[4]-b[1])/1.25)),x=(b[0]+b[3])/2,z=(b[2]+b[5])/2;
    Object.assign(e,{type:'scol',steel:true,rho:1700,poly:box(...b,{all:STEEL}),sites:Array.from({length:n},(_,i)=>[x,b[1]+(i+.5)*(b[4]-b[1])/n,z])});k.steel.push({kind:'col',eid:c.e,a:[x,b[1],z],b:[x,b[4],z],w,h:d,up:[0,0,1]});put({x,z,w,d,y0:b[1],y:b[4],f:c.floor});}
  // a full frame has no concrete core: four steel columns and ring beams around the lift, closed with light partitions
  const cores=[];if(full)k.el.forEach((e,i)=>{if(e.type!=='core'||!e.poly)return;const b=B(e),near=cores.filter(c=>Math.abs(c.b[1]-b[1])<.1&&b[0]<c.b[3]+.15&&b[3]>c.b[0]-.15&&b[2]<c.b[5]+.15&&b[5]>c.b[2]-.15),c={b:b.slice(),ids:[i],f:e.floor||0};
    for(const n of near){for(let q=0;q<3;q++){c.b[q]=Math.min(c.b[q],n.b[q]);c.b[q+3]=Math.max(c.b[q+3],n.b[q+3]);}c.ids.push(...n.ids);cores.splice(cores.indexOf(n),1);}cores.push(c);});
  for(const g of cores){const c={cx:(g.b[0]+g.b[3])/2,cz:(g.b[2]+g.b[5])/2,w:g.b[3]-g.b[0],d:g.b[5]-g.b[2],y:g.b[1],y1:g.b[4],f:g.f},s=.34,X=c.w/2,Z=c.d/2;for(const i of g.ids){const e=k.el[i];const b=B(e),q=b[3]-b[0]>b[5]-b[2]?[[1,0,0,c.cx+X-s],[-1,0,0,-(c.cx-X+s)]]:[[0,0,1,c.cz+Z-s],[0,0,-1,-(c.cz-Z+s)]];
        for(const p of q)if(e.poly)e.poly=clip(e.poly,...p,INT)||null;e.bb=null;Object.assign(e,{type:'wall',infill:true,rho:1100,stiff:.12,rebar:false});if(e.poly)for(const f of e.poly.f)if(f.m===CORE)f.m=INT;}
      for(const a of c.w<.8?[0]:[-1,1])for(const b of c.d<.8?[0]:[-1,1]){const x=c.cx+a*(X-s/2),z=c.cz+b*(Z-s/2);k.scol(x,z,c.y,c.y1,s,{floor:c.f,piece:1.7,e:{lift:true}});put({x,z,w:s,d:s,y0:c.y,y:c.y1,f:c.f,core:true});}}
  const solid=k.el.filter(e=>e.poly&&(e.type==='core'||e.type==='bridge')),hit=(b,e)=>{const q=B(e);return b[0]<q[3]-.01&&b[3]>q[0]+.01&&b[1]<q[4]-.01&&b[4]>q[1]+.01&&b[2]<q[5]-.01&&b[5]>q[2]+.01;},H=.34,W=.24;
  /** partitions end below the steel that crosses them */
  const trim=(bb,y)=>{for(const e of k.el){if(!e.poly||e.steel||(e.type!=='wall'&&e.type!=='parapet'))continue;if(!hit(bb,e))continue;const g=B(e);if(g[1]>y-.08){e.poly=null;continue;}e.poly=clip(e.poly,0,1,0,y,CORE)||null;e.bb=null;if(e.poly)e.sites=e.sites.map(s=>[s[0],Math.min(s[1],y-.1),s[2]]);}};
  const plan=[],long=k.el.reduce((s,e)=>s+(e.poly?e.sites.length:0),0)>2000?2.1:1.3;
  for(const[y,l]of tops){const lines=[[],[]];for(const ax of[0,1]){const rows=new Map();for(const c of l){const q=r(ax?c.x:c.z),key=[...rows.keys()].find(v=>Math.abs(v-q)<.12)??q;if(!rows.has(key))rows.set(key,[]);rows.get(key).push(c);}
      for(const row of rows.values()){row.sort((a,b)=>ax?a.z-b.z:a.x-b.x);for(let i=0;i+1<row.length;i++){const a=row[i],b=row[i+1],p=ax?a.z+a.d/2:a.x+a.w/2,q=ax?b.z-b.d/2:b.x-b.w/2,m=ax?a.x:a.z;if(q-p<.8||q-p>9.5||Math.abs(ax?a.x-b.x:a.z-b.z)>.05)continue;
          const bb=ax?[m-W/2,a.y-H,p,m+W/2,a.y,q]:[p,a.y-H,m-W/2,q,a.y,m+W/2];if(solid.some(e=>hit(bb,e)))continue;trim(bb,a.y-H);
          if(ax)k.beam([m,a.y,p],[m,a.y,q],{w:W,h:H,floor:a.f,piece:long});else k.beam([p,a.y,m],[q,a.y,m],{w:W,h:H,floor:a.f,piece:long});lines[ax].push({m,p,q,core:a.core&&b.core});}}}
    // floor trusses run from beam to beam, one way per storey
    const f=l[0].f,runs=ax=>{const L=lines[ax],out=[];if(L.length<2)return out;const lo=Math.min(...L.map(b=>b.p)),hi=Math.max(...L.map(b=>b.q)),n=Math.max(1,Math.round((hi-lo)/1.9));
      for(let i=0;i<n;i++){const u=lo+(i+.5)*(hi-lo)/n,on=L.filter(b=>u>b.p+.12&&u<b.q-.12).sort((a,b)=>a.m-b.m);for(let j=0;j+1<on.length;j++){if(on[j].core&&on[j+1].core)continue;let parts=[[on[j].m+W/2,on[j+1].m-W/2]];
          for(const e of solid){const g=B(e);if(y<g[1]+.05||y-H>g[4]-.05)continue;const c=ax?[g[2],g[5],g[0],g[3]]:[g[0],g[3],g[2],g[5]];if(u+.08<c[0]||u-.08>c[1])continue;parts=parts.flatMap(([a,b])=>b<=c[2]||a>=c[3]?[[a,b]]:[[a,c[2]],[c[3],b]].filter(v=>v[1]-v[0]>.05));}
          for(const[a,b]of parts)if(b-a>1.4&&b-a<13.5)out.push({ax,u,a,b,y,f});}}return out;};
    const A=runs(0),C=runs(1),worth=v=>{const t=v.reduce((s,t)=>s+t.b-t.a,0);return t/(1+.05*t/Math.max(1,v.length));};plan.push(...(worth(A)>=worth(C)?A:C)); // the direction that carries more floor, preferring short trusses
    }
  // on big buildings only as many as a phone can carry, evenly thinned out
  const have=k.el.reduce((s,e)=>s+(e.poly?e.sites.length:0),0),need=plan.reduce((s,t)=>s+Math.max(1,Math.round((t.b-t.a)/2.1)),0),keep=Math.min(1,Math.max(.25,(2650-have)/Math.max(1,need)));let acc=0;
  for(const t of plan){acc+=keep;if(acc<1)continue;acc-=1;const w=.16,h=.32,bb=t.ax?[t.a,t.y-h,t.u-w/2,t.b,t.y,t.u+w/2]:[t.u-w/2,t.y-h,t.a,t.u+w/2,t.y,t.b];trim(bb,t.y-h);
    const o={w,h,floor:t.f,piece:2.1,rho:700,profile:'truss'};if(t.ax)k.beam([t.a,t.y,t.u],[t.b,t.y,t.u],o);else k.beam([t.u,t.y,t.a],[t.u,t.y,t.b],o);}
  for(const[i,e]of k.el.entries()){if(!e.poly)continue;
    if(e.type==='shell'){Object.assign(e,{type:'plate',steel:true,rho:1300});for(const f of e.poly.f)if(f.m===CORE||f.m===EXT)f.m=STEEL;}
    if(e.type==='girder'){const b=B(e),x=b[3]-b[0]>b[5]-b[2],n=Math.round((x?b[3]-b[0]:b[5]-b[2])/1.5),y=(b[1]+b[4])/2,m=x?(b[2]+b[5])/2:(b[0]+b[3])/2;Object.assign(e,{type:'beam',steel:true,rho:1100,poly:box(...b,{all:STEEL}),sites:Array.from({length:n},(_,j)=>x?[b[0]+(j+.5)*(b[3]-b[0])/n,y,m]:[m,y,b[2]+(j+.5)*(b[5]-b[2])/n])});
      k.steel.push({kind:'beam',eid:i,a:x?[b[0],y,m]:[m,y,b[2]],b:x?[b[3],y,m]:[m,y,b[5]],w:x?b[5]-b[2]:b[3]-b[0],h:b[4]-b[1],up:[0,1,0]});}}
}
/** buildings whose steel version is steel through and through; the others keep their concrete core or walls */
const FULL=new Set(['spire','needle','exchange','gate','loop','crooked','twins']);
/** Generate, fracture and package. Result: contract `built` payload plus .sim (elements and chunk polys) for the simulation. */
export function buildBuilding(id,seed=1,quality='high',hood=true,mat='default'){
  const q={low:.62,med:.85,high:1.1}[quality]||1,k=new Kit(seed*7919+id.length*131+id.charCodeAt(0),q),meta=BUILDINGS.find(b=>b.id===id)||BUILDINGS[0];
  MAKE[meta.id](k);if(mat==='steel'&&!k.steel.length)steelize(k,FULL.has(meta.id));
  const chunks=[],w=new GeoWriter();
  let lx=1e9,hx=-1e9,lz=1e9,hz=-1e9,top=0;
  for(const e of k.el){if(!e.poly)continue;const m=massProps(e.poly);lx=Math.min(lx,m.lo[0]);hx=Math.max(hx,m.hi[0]);lz=Math.min(lz,m.lo[2]);hz=Math.max(hz,m.hi[2]);top=Math.max(top,m.hi[1]);}
  // chunk 0: indestructible plinth
  const pl=box(lx-.35,-.3,lz-.35,hx+.35,BASE,hz+.35,{all:CORE,t:FLOOR});chunks.push({poly:pl,eid:-1,...massProps(pl)});w.poly(pl,0);
  k.el.forEach((e,eid)=>{if(!e.poly)return;for(const p of voronoi(e.poly,e.sites)){const m=massProps(p);if(m.V<2e-4)continue;chunks.push({poly:p,eid,...m});w.poly(p,chunks.length-1);}});
  // attach decor and glass to the nearest solid chunk
  const g=new Map(),S=2.2,key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
  chunks.forEach((c,i)=>{if(!i)return;for(let x=Math.floor(c.lo[0]/S);x<=Math.floor(c.hi[0]/S);x++)for(let y=Math.floor(c.lo[1]/S);y<=Math.floor(c.hi[1]/S);y++)for(let z=Math.floor(c.lo[2]/S);z<=Math.floor(c.hi[2]/S);z++){const h=key(x,y,z);let a=g.get(h);if(!a)g.set(h,a=[]);a.push(i);}});
  const nearest=(p,pref)=>{let b=0,bd=1e9;const X=Math.floor(p[0]/S),Y=Math.floor(p[1]/S),Z=Math.floor(p[2]/S);
    for(let x=X-1;x<=X+1;x++)for(let y=Y-1;y<=Y+1;y++)for(let z=Z-1;z<=Z+1;z++)for(const i of g.get(key(x,y,z))||[]){const c=chunks[i];
      const dx=Math.max(c.lo[0]-p[0],0,p[0]-c.hi[0]),dy=Math.max(c.lo[1]-p[1],0,p[1]-c.hi[1]),dz=Math.max(c.lo[2]-p[2],0,p[2]-c.hi[2]);
      const d=dx*dx+dy*dy+dz*dz+(pref&&c.c[1]>p[1]?.05:0);if(d<bd){bd=d;b=i;}}return b;};
  for(const d of k.decor){const b=d.b,c=nearest([(b[0]+b[3])/2,(b[1]+b[4])/2-(b[4]-b[1]>1?(b[4]-b[1])/2:0),(b[2]+b[5])/2],true);w.poly(box(...b,{all:d.m}),c,d.m);}
  // decor that reuses a structural material id would vanish with the concrete; keep contract ids >=7 plus baked concrete trims
  const panes=k.panes.map((p,i)=>({id:i,cid:nearest([(p.c[0]+p.c[3])/2,p.c[1]-.05,(p.c[2]+p.c[5])/2],true),c:p.c,n:p.n}));
  let mass=0;const own=chunks.length;chunks.forEach((c,i)=>{if(i)mass+=c.V*k.el[c.eid].rho;});const nb=hood?buildHood(k.el,chunks):null;for(let i=own;i<chunks.length;i++)w.poly(chunks[i].poly,i);const geo=w.done();
  // steel members: their pieces in order along the axis; braces find the piece nearest to each end
  let steel=null;if(k.steel.length){const by=new Map();chunks.forEach((c,i)=>{if(i&&i<own&&k.el[c.eid].steel){let l=by.get(c.eid);if(!l)by.set(c.eid,l=[]);l.push(i);}});
    const dist=(c,p)=>{let s=0;for(let q=0;q<3;q++)s+=Math.max(c.lo[q]-p[q],0,p[q]-c.hi[q])**2;return s;},near=p=>{let b=-1,bd=1.2;for(let i=1;i<own;i++){const c=chunks[i],t=k.el[c.eid];if(t.infill||t.type==='parapet')continue;const d=dist(c,p)+(t.steel?0:.05);if(d<bd){bd=d;b=i;}}return b;};
    steel={members:[]};for(const m of k.steel){const u=m.b.map((v,q)=>v-m.a[q]),t=c=>c.c[0]*u[0]+c.c[1]*u[1]+c.c[2]*u[2];let cids;if(m.kind==='brace'){const p=near(m.a),q=near(m.b);if(p<0||q<0||p===q)continue;cids=[p,q];}else cids=(by.get(m.eid)||[]).sort((p,q)=>t(chunks[p])-t(chunks[q]));if(cids.length)steel.members.push({id:steel.members.length,kind:m.kind,cids,a:m.a,b:m.b,w:m.w,h:m.h,up:m.up,...(m.profile?{profile:m.profile}:{})});}}
  const cols=k.cols.filter(c=>c.floor<90);
  return{type:'built',steel,mat,narrow:Uint8Array.from(chunks,c=>c.eid<0||/slab|roof|balcony/.test(k.el[c.eid].type)?1:0),info:{...meta,height:top,footprint:[hx-lx,hz-lz],mass,palette:PAL[meta.id],chunks:own},hood:nb,geo,chunkCount:chunks.length,panes,
    props:k.props.map((p,i)=>({id:i,slot:i+1,...p})),floorsY:k.floorsY,columns:cols.map(c=>({p:c.p,h:c.h,load:0})),
    sim:{chunks,elements:k.el,cols}};
}
