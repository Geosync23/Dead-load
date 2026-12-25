import './detmath.js';
// The demolition simulation: Rapier rigid bodies for motion, Struct for load paths, runtime convex fracture for damage.
// Runs in a worker or on the main thread, no DOM. All concrete keeps its REST coordinates; a body's pose maps rest -> world.
import RAPIER from '../../vendor/rapier.js';
import {MAX_CHUNKS,MAX_SLOTS,MAX_VERTS,MAT} from './const.js';
import {buildBuilding,BASE} from './buildings.js';
import {clip,voronoi,contact,massProps,GeoWriter,rng,basis,box} from './geom.js';
import {Struct,Coarse,D} from './struct.js';
import {Planner} from './c4.js';
import {Gear} from './gear.js';
import {Water} from './water.js';
import {Lab} from './lab.js';
import {Rules} from './rules.js';
import {THINGS,TOUGH} from './neighbours.js';

const DT=1/60,G=9.81;
const Q={low:{awake:200,solve:7,dyn:4,shat:3},med:{awake:320,solve:9,dyn:5,shat:4},high:{awake:470,solve:11,dyn:6,shat:5}};
// strengths in Pa: [tension incl. rebar, compression, shear, creep speed, ductile?]
const CLASS={bridge:[1.8e6,5e6,1.7e6,.7],girder:[2.2e6,5.2e6,1.8e6,.7],col:[2.6e6,5.4e6,2.2e6,1],slab:[1.15e6,4.2e6,.95e6,.6],balcony:[1.2e6,4e6,.9e6,.6],core:[1.7e6,5.2e6,2.1e6,.8],wall:[.55e6,2.3e6,.7e6,.9],parapet:[.5e6,2e6,.6e6,1],shell:[.75e6,2.7e6,.95e6,.9],steel:[13e6,13e6,8e6,0],brace:[26e6,17e6,26e6,0],infill:[.4e6,1.2e6,.5e6,1.3],base:[1e6,6e6,2e6,.7]};
const G_STATIC=1,G_BIG=2,G_SMALL=4,G_PROP=8,G_BALL=16,grp=(m,f)=>(m<<16)|f;
const GROUPS={stat:grp(G_STATIC,0xffff),big:grp(G_BIG,0xffff),small:grp(G_SMALL,G_STATIC|G_BIG|G_BALL),prop:grp(G_PROP,G_STATIC|G_BIG|G_BALL|G_PROP),ball:grp(G_BALL,0xffff)};
const rot=(q,x,y,z,o)=>{const a=q[0],b=q[1],c=q[2],w=q[3],tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);o[0]=x+w*tx+b*tz-c*ty;o[1]=y+w*ty+c*tx-a*tz;o[2]=z+w*tz+a*ty-b*tx;return o;};
const irot=(q,x,y,z,o)=>rot([-q[0],-q[1],-q[2],q[3]],x,y,z,o);
const norm=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const T=[0,0,0],T2=[0,0,0];
export const ready=()=>RAPIER.init();

export class Sim{
  constructor(id,seed=1,quality='high',hood=true,opts={}){
    this.q=this.q0=Q[quality]||Q.high;this.mat=opts.mat||'default';this.weak=this.mat==='concrete';this.lab=new Lab(this,opts.phys);const P=this.P=this.lab.P;this.rnd=rng(seed*31+7);
    const B=this.B=buildBuilding(id,seed,quality,hood,this.mat);this.hood=(B.hood?.structures||[]).map((h,k)=>({...h,k,on:false,sized:false,mass:0,left:1}));this.hoodThings=0;this.info=B.info;this.events=[];this.later=[];this.time=0;this.n=0;
    const w=this.world=new RAPIER.World({x:0,y:-G,z:0});w.timestep=DT;w.numSolverIterations=4;w.numInternalPgsIterations=2;w.integrationParameters.contact_natural_frequency=P.hard;w.integrationParameters.normalizedAllowedLinearError=.008;if(globalThis.TW)globalThis.TW(w);this.eq=new RAPIER.EventQueue(true);
    this.byHandle=new Map();this.fixedBody=w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const gd=RAPIER.ColliderDesc.cuboid(300,2,300).setTranslation(0,-2,0).setFriction(.9).setCollisionGroups(GROUPS.stat);this.ground=w.createCollider(gd,this.fixedBody);
    // slots
    this.slots=[{kind:'static',rb:this.fixedBody,nodes:[],q:[0,0,0,1],t:[0,0,0],v:[0,0,0],w:[0,0,0]}];this.freeSlots=[];this.slotHi=1;
    // nodes
    const S=this.S=new Struct(MAX_CHUNKS);this.poly=[];this.eid=[];this.col=[];this.heir=new Int32Array(MAX_CHUNKS).fill(-1);this.flag=new Uint8Array(MAX_CHUNKS);
    this.ext=new Float64Array(MAX_CHUNKS*3);this.ndmg=new Float32Array(MAX_CHUNKS);this.nutil=new Float32Array(MAX_CHUNKS);this.vutil=new Float32Array(MAX_CHUNKS);this.scorch=new Float32Array(MAX_CHUNKS);this.dutil=new Float32Array(MAX_CHUNKS);this.dusty=new Float32Array(MAX_CHUNKS).fill(1);this.lastHit=new Int32Array(MAX_CHUNKS).fill(-99);
    this.vis=new Float32Array(MAX_CHUNKS*3);this.u0=new Float64Array(MAX_CHUNKS*3);
    this.verts=B.geo.cid.length;this.els=B.sim.elements;
    B.sim.chunks.forEach((c,i)=>{const m=c.V*(i?this.els[c.eid].rho:2400)*(i?P.mass:1);S.node(i,c.c,m,c.V,i===0);this.poly[i]=c.poly;this.eid[i]=c.eid;this.flag[i]=1;this.slots[0].nodes.push(i);this.collider(i,this.fixedBody,true);});
    this.initialBonds(B.sim.chunks);this.braces(B.steel);
    if(this.hood.length){const g=box(-160,-1,-160,160,.13,160,{all:5});for(const h of this.hood)for(let i=h.first;i<=h.last;i++){h.mass+=S.m[i];if(B.sim.chunks[i].lo[1]<.2){const ct=contact(g,this.poly[i]);if(ct)this.makeBond(0,i,ct);}}}
    this.calibrate();
    this.mass0=0;for(let i=1;i<S.n;i++)if(!this.nbOf(i))this.mass0+=S.m[i];
    // panes
    this.panes=B.panes.map(p=>({...p,on:true,m:[0,1,2].map(k=>(p.c[k]+p.c[3+k]+p.c[6+k]+p.c[9+k])/4)}));this.paneBy=new Map();for(const p of this.panes){if(!this.paneBy.has(p.cid))this.paneBy.set(p.cid,[]);this.paneBy.get(p.cid).push(p);}this.glaze();
    // props
    w.step(this.eq);this.eq.clear();B.props=B.props.filter(p=>this.placeProp(p));if(B.hood)for(const t of THINGS){const s=this.addThing(t);if(s>0)B.hood.things.push({id:t.id,slot:s});}
    this.links=[];this.latent=[];this.bent=new Set();this.torn=new Set();this.linkId=1;this.c4=[];this.c4Id=1;this.balls=[];this.ballId=1;this.wreck=null;this.boomQ=[];
    this.dirty=new Set();this.impulses=[];this.standing=1;this.wasDown=false;this.strain=.4;this.topY=B.info.height;this.stepMs=0;this.chunkDirty=true;this.geoOut=new GeoWriter();this.awake=0;this.hitN=new Map();
    this.onto=new Map();this.calmT=0;this.still=false;this.touched=false;this.rested=0;this.chOut=null;this.hash=0;this.solverQuiet=0;this.births=[];this.plan=new Planner(this);this.gear=new Gear(this);this.qname=quality;this.water=new Water(this);this.rules=new Rules(this);this.lab.apply();this.still=false;
  }
  built(){const{sim,...b}=this.B;return b;}
  /** the physics engine lives outside the garbage collector: give its memory back */
  dispose(){try{this.eq.free();this.world.free();}catch{}this.world=null;}
  rand(a,b){return a+(b-a)*this.rnd();}
  emit(e){if((e.e==='dust'||e.e==='powder')&&this.P.dust!==1){if(this.P.dust<.02)return;e.s=Math.min(1,(e.s||.2)*this.P.dust);}
    if(this.calmT>90&&(e.e==='dust'||e.e==='powder')&&e.s){const k=1-(this.calmT-90)/170;if(k<=.05)return;e.s*=k;} // grinding rubble in an otherwise quiet heap raises nothing
    if((e.e==='dust'||e.e==='powder')&&this.water?.on&&e.p&&this.water.wet(e.p)){if(this.rnd()<.75)return;e.s*=.35;} // soaked concrete does not raise dust
    if(this.events.length<420||e.id!==undefined||e.list)this.events.push(e);}
  at(t,fn){this.later.push({t:this.time+t,fn});}

  // ---------------------------------------------------------------- construction
  collider(i,body,stat){
    const P=this.poly[i],c=this.S.c,cx=c[i*3],cy=c[i*3+1],cz=c[i*3+2],vs=[];
    const big=this.S.vol[i]>.045,k=stat?1:(big?.972:.95),bx=stat?0:this.vis[i*3],by=stat?0:this.vis[i*3+1],bz=stat?0:this.vis[i*3+2]; // broken pieces collide in the shape they sagged into
    for(const f of P.f)for(let a=0;a<f.v.length;a+=3){const x=bx+cx+(f.v[a]-cx)*k,y=by+cy+(f.v[a+1]-cy)*k,z=bz+cz+(f.v[a+2]-cz)*k;let d=false;for(let b=0;b<vs.length;b+=3)if(Math.abs(vs[b]-x)+Math.abs(vs[b+1]-y)+Math.abs(vs[b+2]-z)<4e-3){d=true;break;}if(!d)vs.push(x,y,z);}
    let desc=RAPIER.ColliderDesc.convexHull(new Float32Array(vs));
    if(!desc){desc=RAPIER.ColliderDesc.ball(.08).setTranslation(cx,cy,cz);}
    desc.setMass(this.S.m[i]).setFriction(this.P.friction).setRestitution(this.P.bounce).setCollisionGroups(stat?GROUPS.stat:big?GROUPS.big:GROUPS.small);
    if(i){desc.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(9000);}
    let co;try{co=this.world.createCollider(desc,body);}catch(e){co=this.world.createCollider(RAPIER.ColliderDesc.ball(.1).setTranslation(cx,cy,cz).setMass(this.S.m[i]),body);}
    this.col[i]=co;this.byHandle.set(co.handle,i);
  }
  uncollide(i,wake=true){if(this.onto?.size)this.release(i);const c=this.col[i];if(c){this.byHandle.delete(c.handle);this.world.removeCollider(c,wake);this.col[i]=null;}}
  cls(a,b){const e=i=>this.eid[i]<0?null:this.els[this.eid[i]],A=e(a),B=e(b);if((!A||A.steel)&&(!B||B.steel)&&(A||B))return'steel';if(!A||!B)return'base';if(A.infill||B.infill)return'infill';
    if(A.steel||B.steel){const o=A.steel?B:A;return o.steel?'steel':o.type;}const r=['parapet','wall','balcony','slab','bridge','girder','shell','core','col'];return r[Math.min(r.indexOf(A.type),r.indexOf(B.type))]||'slab';}
  makeBond(a,b,ct,dmg=0,scale=1){
    const e=i=>this.eid[i]<0?null:this.els[this.eid[i]],A=e(a),B=e(b),c=CLASS[this.cls(a,b)],st=(A?.steel||B?.steel?2.2:1)*Math.min(A?A.stiff:1,B?B.stiff:1);
    const cl=this.cls(a,b),st2=cl==='steel',reb=!st2&&(!A||A.rebar)&&(!B||B.rebar);const id=this.S.bond(a,b,ct,st,{ft:c[0]*scale*1.03*(reb||st2?1:.8),fc:c[1]*scale*1.03,fv:c[2]*scale*1.03,kind:st2?2:reb?1:0},dmg);
    if(id>=0){this.rate[id]=c[3]*(.75+.5*this.rnd());this.scale[id]=scale;}return id;
  }
  isSteel(i){const e=this.eid[i];return e>=0&&!!this.els[e].steel;}
  /** bracing bars: bonds between two pieces that do not touch, stiff only along their length */
  braces(steel){this.members=steel?.members||[];this.bar=new Map();this.memOf=new Map();for(const m of this.members){if(m.kind!=='brace'){m.cids.forEach((c,k)=>this.memOf.set(c,[m.id,k]));continue;}
      const[a,b]=m.cids,n=norm(m.b.map((v,k)=>v-m.a[k])),[t1,t2]=basis(...n),A=m.w*m.w*.45,id=this.S.bond(a,b,{n,t1,t2,c:m.a.map((v,k)=>(v+m.b[k])/2),A,w:m.w,h:m.w},6,{ft:CLASS.brace[0],fc:CLASS.brace[1],fv:CLASS.brace[2],kind:3});
      if(id<0)continue;for(let q=16;q<20;q++)this.S.g[id*27+q]*=.02;this.rate[id]=0;this.scale[id]=1;this.bar.set(id,m);}}
  /** joint index along a member for two neighbouring pieces, or null */
  joint(a,b){const p=this.memOf.get(this.root(a)),q=this.memOf.get(this.root(b));if(p&&q&&p[0]===q[0])return[p[0],Math.min(p[1],q[1])];const o=p||q;return o?[o[0],p&&q?0:Math.max(0,o[1]-(o[1]?1:0))]:null;}
  root(i){return i;}
  initialBonds(C){
    this.rate=new Float32Array(60000);this.scale=new Float32Array(60000);
    const Gd=new Map(),k=1.6,put=(c,i)=>{for(let x=Math.floor((c.lo[0]-.01)/k);x<=Math.floor((c.hi[0]+.01)/k);x++)for(let y=Math.floor((c.lo[1]-.01)/k);y<=Math.floor((c.hi[1]+.01)/k);y++)for(let z=Math.floor((c.lo[2]-.01)/k);z<=Math.floor((c.hi[2]+.01)/k);z++){const h=(x+100)*1e6+(y+100)*1e3+z+100;let a=Gd.get(h);if(!a)Gd.set(h,a=[]);a.push(i);}};
    C.forEach(put);const seen=new Set();
    for(const a of Gd.values())for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const p=a[i],q=a[j],h=p*20000+q;if(seen.has(h))continue;seen.add(h);const P=C[p],R=C[q];
      if(P.lo[0]>R.hi[0]+.01||R.lo[0]>P.hi[0]+.01||P.lo[1]>R.hi[1]+.01||R.lo[1]>P.hi[1]+.01||P.lo[2]>R.hi[2]+.01||R.lo[2]>P.hi[2]+.01)continue;
      const ct=contact(P.poly,R.poly);if(ct)this.makeBond(p,q,ct);}
  }
  /** The "engineer": solve the untouched building, then size every member so nothing starts above ~45% utilisation. */
  calibrate(){
    const S=this.S,P=this.P;this.lists();this.gravity(9.81/P.mass);if(this.mat==='steel'||this.B.steel){this.coarse=new Coarse(S);S.solve2(this.sn,this.sn.length,this.sb,this.sb.length,400,true,this.coarse);}else S.solve(this.sn,this.sn.length,this.sb,this.sb.length,900,true);
    const worst=new Map(),target=({corner:.53,court:.47,stilts:.37,exchange:.385,needle:.44,stack:.43,twins:.42,gate:.4,garage:.44,cooling:.4,viaduct:.42,spire:.44,loop:.42,logs:.42,crooked:.60,topheavy:.46}[this.info.id]||.43)*.94/P.reserve,base=this.weak?Math.min(.67,target*1.55):target,stl=.27/P.reserve,floor=Math.min(1,P.reserve); // sized with a healthy reserve
    for(const i of this.sb){const u=S.utilOf(i),e=Math.max(this.eid[S.ba[i]],this.eid[S.bb[i]]);const k=(this.els[e]?.type||'')+(this.els[e]?.floor??0);worst.set(e,Math.max(worst.get(e)||0,u));worst.set(k,Math.max(worst.get(k)||0,u*.8));}
    for(const i of this.sb){const e=Math.max(this.eid[S.ba[i]],this.eid[S.bb[i]]),k=(this.els[e]?.type||'')+(this.els[e]?.floor??0);
      const s=Math.max(floor,Math.max(S.utilOf(i),.75*worst.get(e),this.els[e]?.type==='slab'?.5*worst.get(k):.8*worst.get(k))/(S.kind[i]>1?stl:base));S.ft[i]*=s;S.fc[i]*=s;S.fv[i]*=s;this.scale[i]=s;}
    for(let i=0;i<S.n;i++)for(let k=0;k<3;k++)this.u0[i*3+k]=S.u[i*6+k];
    for(const i of this.sb){const u=S.utilOf(i);S.util[i]=u;}
    this.nodeUtil(true);
  }
  lists(){ // node/bond lists of the standing structure
    const S=this.S,n=this.hood.some(h=>!h.on)?this.slots[0].nodes.filter(i=>!this.asleepHood(i)):this.slots[0].nodes;this.sn=n.slice();const b=[];for(const i of n)for(const e of S.adj[i])if(S.ba[e]===i&&(i||!this.asleepHood(S.bb[e])))b.push(e);this.sb=Int32Array.from(b);this.sn=Int32Array.from(this.sn);
  }
  gravity(design){const S=this.S,[gx,gy,gz]=design?[0,-design,0]:this.lab.g;for(const i of this.sn){const o=i*6,k=i*3;S.f[o]=this.ext[k]+gx*S.m[i];S.f[o+1]=this.ext[k+1]+gy*S.m[i];S.f[o+2]=this.ext[k+2]+gz*S.m[i];S.f[o+3]=S.f[o+4]=S.f[o+5]=0;}if(!design)this.lab.load();}
  /** keep furniture out of columns and walls: nudge, else drop it */
  nbOf(i){const e=this.eid[i];return e<0?0:this.els[e].nb||0;}
  asleepHood(i){const k=this.nbOf(i);return k>0&&!this.hood[k-1].on;}
  /** something is happening to a neighbour: size its members once, then let it take part */
  rouse(i){const k=this.nbOf(i);if(!k)return;const h=this.hood[k-1];h.t=this.n;if(h.on)return;h.on=true;const S=this.S;
    if(!h.sized){h.sized=true;this.emit({e:'hood',id:h.id,on:true});const n=[],b=[];for(const j of this.slots[0].nodes)if(this.nbOf(j)===k){n.push(j);for(const e of S.adj[j])if(S.ba[e]===j||S.ba[e]===0)b.push(e);const o=j*6;for(let d=0;d<6;d++)S.f[o+d]=0;S.f[o+1]=-G*S.m[j]/this.P.mass;}
      for(const e of b){S.ft[e]*=.45;S.fc[e]*=.6;S.fv[e]*=.45;} // old masonry, mortar joints
      S.solve(Int32Array.from(n),n.length,Int32Array.from(b),b.length,260,true);let top=0;const w=new Map();for(const e of b){const u=S.utilOf(e),m=this.eid[S.bb[e]];w.set(m,Math.max(w.get(m)||0,u));top=Math.max(top,u);}
      for(const e of b){const s=Math.max(1,Math.max(S.utilOf(e),.8*(w.get(this.eid[S.bb[e]])||0),.45*top)/.46);S.ft[e]*=s;S.fc[e]*=s;S.fv[e]*=s;this.scale[e]=s;}for(const e of b)S.util[e]=S.utilOf(e);for(const j of n)for(let d=0;d<3;d++)this.u0[j*3+d]=S.u[j*6+d];}
    this.lists();S.fresh=true;this.solverQuiet=0;}
  /** neighbours that have come to terms with what happened go back to sleep */
  lull(){if(this.calmT<240||this.over&&this.calmT<900||this.gear.shaking)return;let c=false;for(const h of this.hood)if(h.on&&this.n-h.t>240){h.on=false;c=true;}if(c)this.lists();}
  addThing(t){const s=this.newSlot('prop');if(s<0)return-1;const rb=this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()),hy=Math.sin(t.yaw/2),hw=Math.cos(t.yaw/2),[w,h,d]=t.s,p=t.p,y0=p[1]-h/2,slim=t.type==='tree'||t.type==='lamp'||t.type==='sign',ps=slim?[Math.min(w,.5),h,Math.min(d,.5)]:t.s.slice();
    const co=(desc,x,y,z,m)=>{const c=this.world.createCollider(desc.setTranslation(x,y,z).setRotation({x:0,y:hy,z:0,w:hw}).setMass(m).setFriction(.6).setCollisionGroups(t.type==="car"||t.type==="van"||t.type==="digger"?GROUPS.big:GROUPS.prop).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(9000),rb);this.byHandle.set(c.handle,-s);};
    if(t.type==='tree'){const r=Math.min(w,d)*.42;co(RAPIER.ColliderDesc.cuboid(.2,(h-r)/2,.2),p[0],y0+(h-r)/2,p[2],t.mass*.6);co(RAPIER.ColliderDesc.ball(r),p[0],y0+h-r,p[2],t.mass*.4);}else co(RAPIER.ColliderDesc.cuboid(ps[0]/2,h/2,ps[2]/2),p[0],p[1],p[2],t.mass);
    Object.assign(this.slots[s],{rb,prop:{id:t.id,type:t.type,p:p.slice(),s:ps,yaw:t.yaw},thing:true,metal:t.type==='car'||t.type==='van'||t.type==='digger',pmass:t.mass,mass:t.mass,asleep:true,frozen:true,fid:0,cw:p.slice(),cap:TOUGH[t.type]||1e5});return s;}
  placeProp(p){
    const h=new RAPIER.Cuboid(p.s[0]/2,p.s[1]/2-.03,p.s[2]/2),y=Math.sin(p.yaw/2),q={x:0,y,z:0,w:Math.cos(p.yaw/2)},p0=p.p.slice();
    for(const[dx,dz]of[[0,0],[.45,0],[-.45,0],[0,.45],[0,-.45],[.7,.5],[-.7,-.5],[.7,-.5],[-.7,.5]]){p.p=[p0[0]+dx,p0[1]+.02,p0[2]+dz];if(!this.world.intersectionWithShape({x:p.p[0],y:p.p[1],z:p.p[2]},q,h)){this.addProp(p);return true;}}
    return false;
  }
  addProp(p){
    const s=this.newSlot('prop');if(s<0)return;const H={tank:9000,car:1300,planter:300,lamp:120,ac:500,fridge:90,bed:80,sofa:70,bath:220}[p.type]||40;
    const rb=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setLinearDamping(.1).setAngularDamping(.4).setSleeping(true)),hy=Math.sin(p.yaw/2),hw=Math.cos(p.yaw/2);
    const c=this.world.createCollider(RAPIER.ColliderDesc.cuboid(p.s[0]/2*.94,p.s[1]/2,p.s[2]/2*.94).setTranslation(...p.p).setRotation({x:0,y:hy,z:0,w:hw}).setMass(H).setFriction(.6).setCollisionGroups(p.type==='car'?GROUPS.big:GROUPS.prop).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(9000),rb);
    const r=this.slots[s];Object.assign(r,{rb,prop:p,pmass:H,metal:p.type==='car',asleep:true,cap:p.type==='tank'?9e5:3.2e4+H*60});p.slot=s;this.byHandle.set(c.handle,-s);
  }
  newSlot(kind){let s=this.freeSlots.pop();if(s===undefined){if(this.slotHi>=MAX_SLOTS)return -1;s=this.slotHi++;}this.slots[s]={kind,rb:null,nodes:[],q:[0,0,0,1],t:[0,0,0],v:[0,0,0],w:[0,0,0],slow:0,asleep:false,hot:0};return s;}
  dropSlot(s){const r=this.slots[s];if(!r)return;if(r.kind==='prop')this.release(-s);if(r.rb)this.world.removeRigidBody(r.rb);this.slots[s]=null;this.freeSlots.push(s);}
  toWorld(s,x,y,z,o=[0,0,0]){const r=this.slots[s];rot(r.q,x,y,z,o);o[0]+=r.t[0];o[1]+=r.t[1];o[2]+=r.t[2];return o;}
  toRest(s,p){const r=this.slots[s];return irot(r.q,p[0]-r.t[0],p[1]-r.t[1],p[2]-r.t[2],[0,0,0]);}
  nodePos(i,o){const c=this.S.c,v=this.vis,k=i*3;return this.toWorld(this.S.isl[i],c[k]+v[k],c[k+1]+v[k+1],c[k+2]+v[k+2],o);}
  /** world point -> rest coordinates of chunk i, undoing its frozen sag */
  toChunk(i,p){const s=this.S.isl[i],r=this.toRest(s,p);if(s)for(let k=0;k<3;k++)r[k]-=this.vis[i*3+k];return r;}
  fromChunk(i,p){const s=this.S.isl[i],v=this.vis,k=i*3;return this.toWorld(s,p[0]+v[k],p[1]+v[k+1],p[2]+v[k+2]);}

  // ---------------------------------------------------------------- fracture
  breakBond(e,how='stress'){ // how: stress | hit | cut | blast
    const S=this.S;if(!S.on[e])return;const a=S.ba[e],b=S.bb[e],o=e*27,s=S.isl[a],c=[S.g[o+24],S.g[o+25],S.g[o+26]];
    S.cut(e);this.dirty.add(s);this.chunkDirty=true;
    const A=S.A[e],p=this.toWorld(s,...c);
    if(how==='stress'){this.emit({e:'crack',p,f:Math.min(1,.25+A*1.4)});if(this.rnd()<.5)this.emit({e:'dust',p,s:Math.min(.5,A*.9),v:[0,-.5,0]});}
    if(S.kind[e]>1){this.steelBroke(e,how,p,c);return;}
    if(this.P.chain&&(how==='stress'||how==='hit')&&this.rnd()<this.P.chain*.05&&(this.chained=(this.chained||0)*.9)<4){this.chained++;this.at(.06+this.rnd()*.1,()=>{this.emit({e:'blast',p,r:1.4,k:.3});this.shock(p,1.5,.7,null,9,30);});}
    if(S.kind[e]&&this.latent.length<1500&&how!=='cut'){
      const w=S.g[o+20],h=S.g[o+21],t=[0,1,2].map(k=>S.g[o+3+k]),v=[0,1,2].map(k=>S.g[o+6+k]),n=[0,1,2].map(k=>S.g[o+k]),wide=w>.7||h>.7,nb=this.weak&&this.rnd()<.6?0:wide?(this.rnd()<.6?2:1):(A>.12?3:2);
      for(let i=0;i<nb;i++){const x=(wide?(i-(nb-1)/2)*.5+this.rand(-.15,.15):(i&1?.34:-.34))*w,y=(wide?this.rand(-.2,.2):(((i>>1)^i)&1?.34:-.34))*h,q=[0,1,2].map(k=>c[k]+t[k]*x+v[k]*y);
        this.latent.push({a,b,p:q,n,r:wide?.013:.017,cap:(wide?7e4:1.3e5)*(how==='blast'?.4:1)});}
    }
    for(const i of[a,b])for(const g of this.paneBy.get(i)||[])if(g.on&&this.rnd()<(how==='stress'?.05:.6))this.shatterPane(g,.4);
  }
  /** a steel section gives way: when merely overloaded its flanges hold on as a stiff hinge; cut or blown through, it is gone */
  steelBroke(e,how,p,c){const S=this.S,a=S.ba[e],b=S.bb[e],o=e*27,bar=this.bar.get(e);if(bar){this.bar.delete(e);this.emit({e:'steelTear',id:bar.id,i:0,p});return;}
    const j=this.joint(a,b);if(how==='cut'||how==='blast'||this.latent.length>1500){if(j)this.emit({e:'steelTear',id:j[0],i:j[1],p});return;}
    if(j)this.emit({e:'steelBend',id:j[0],i:j[1],p});const h=Math.max(S.g[o+20],S.g[o+21]),t=[0,1,2].map(k=>S.g[o+3+k]),v=[0,1,2].map(k=>S.g[o+6+k]),n=[0,1,2].map(k=>S.g[o+k]),A=S.A[e];
    this.latent.push({a,b,p:c.slice(),n,r:.05,cap:Math.min(1.1e7,S.ft[e]*A*.9),steel:j||[-1,0],h});}
  shatterPane(g,imp,v,sure){if(!g.on)return;if(!sure&&this.P.glass!==1&&(this.P.glass>1&&this.rnd()>1/this.P.glass))return;g.on=false;const s=this.S.isl[this.resolve(g.cid)]||0,r=this.slots[s]||this.slots[0];this.emit({e:'glass',id:g.id,p:this.toWorld(r===this.slots[0]?0:s,...g.m),v:v||r.v.slice(),imp});}
  resolve(i){let k=0;while(this.heir[i]>=0&&k++<60)i=this.heir[i];return i;}
  removeNode(i,flag){const S=this.S;for(const e of S.adj[i].slice())S.cut(e);S.alive[i]=0;this.uncollide(i);const r=this.slots[S.isl[i]];const k=r.nodes.indexOf(i);if(k>=0){r.nodes[k]=r.nodes[r.nodes.length-1];r.nodes.pop();}this.flag[i]=flag;this.chunkDirty=true;this.dirty.add(S.isl[i]);r.lists=null;}
  /** Replace chunk i with convex pieces (rest space). opts.free(k) -> piece starts unbonded, opts.lose = fraction pulverised. Returns new ids. */
  replace(i,pieces,opts={}){
    const S=this.S,slot=S.isl[i],r=this.slots[slot],rho=S.m[i]/Math.max(S.vol[i],1e-6),adj=[],out=[];
    if(S.n+pieces.length>=MAX_CHUNKS-4||this.verts>MAX_VERTS-3000)return null;
    for(const e of S.adj[i])adj.push({o:S.ba[e]===i?S.bb[e]:S.ba[e],dmg:S.dmg[e],sc:this.scale[e]});
    const u=[0,1,2,3,4,5].map(k=>S.u[i*6+k]),ext=[0,1,2].map(k=>this.ext[i*3+k]);
    let powder=0;const keep=[];
    pieces.forEach((p,k)=>{const m=massProps(p);const free=opts.free?opts.free(k,m):false;if(m.V<(opts.min??.007)||(free&&opts.lose&&this.rnd()<opts.lose)){powder+=m.V;return;}keep.push({p,m,free,k});});
    const w=this.toWorld(slot,S.c[i*3],S.c[i*3+1],S.c[i*3+2]);
    this.removeNode(i,keep.length?2:0);
    const calm=(this.slots[slot].touch||0)>50&&!(this.slots[slot].kick>this.n-3);if(powder>(calm?.05:.004))this.emit({e:'powder',p:w,s:Math.min(1,.04+powder*4)*(calm?.35:1)});
    let best=-1,bv=0;
    for(const{p,m,free,k}of keep){
      const id=S.n;S.node(id,m.c,m.V*rho,m.V,false);for(let d=0;d<6;d++)S.u[id*6+d]=u[d];for(let d=0;d<3;d++){this.vis[id*3+d]=this.vis[i*3+d];this.u0[id*3+d]=this.u0[i*3+d];}
      this.poly[id]=p;this.eid[id]=this.eid[i];this.flag[id]=1;S.isl[id]=slot;r.nodes.push(id);this.ndmg[id]=this.ndmg[i];this.dusty[id]=Math.min(.8,this.dusty[i]*.7+.15);this.lastHit[id]=this.lastHit[i];this.scorch[id]=this.scorch[i];this.vutil[id]=this.vutil[i];
      this.collider(id,r.rb,slot===0);this.geoOut.poly(p,id);for(const f of p.f)this.verts+=f.v.length/3;out.push({id,free,k,V:m.V});
      if(m.V>bv){bv=m.V;best=id;}
    }
    this.heir[i]=best;
    for(const a of out){if(a.free)continue;
      for(const n of adj){if(!S.alive[n.o])continue;const ct=contact(this.poly[a.id],this.poly[n.o]);if(ct)this.makeBond(a.id,n.o,ct,n.dmg,n.sc);}
      if(!opts.loose)for(const b of out)if(b.id>a.id&&!b.free){if(opts.sep&&opts.sep(a.k,b.k))continue;const ct=contact(this.poly[a.id],this.poly[b.id]);if(ct)this.makeBond(a.id,b.id,ct,opts.dmg||.1,adj[0]?.sc||1);}}
    if(best>=0)for(let d=0;d<3;d++)this.ext[best*3+d]=ext[d];
    r.lists=null;return out;
  }
  /** break a chunk into n random shards, around a rest-space point if given */
  shatter(i,n,pt,opts={}){
    if(this.isSteel(i))return null;if(this.P.powder!==.35&&opts.lose)opts={...opts,lose:Math.min(.95,opts.lose*this.P.powder/.35)};if(this.weak)opts={...opts,lose:Math.min(.8,(opts.lose||.16)*1.5)};
    const S=this.S,m=massProps(this.poly[i]),s=[];if(m.V<.012)return null;
    for(let k=0;k<n;k++){const j=()=>this.rnd();let p=[m.lo[0]+(m.hi[0]-m.lo[0])*j(),m.lo[1]+(m.hi[1]-m.lo[1])*j(),m.lo[2]+(m.hi[2]-m.lo[2])*j()];if(pt&&k<n*.6)p=p.map((v,a)=>v*.45+pt[a]*.55);s.push(p);}
    return this.replace(i,voronoi(this.poly[i],s),{free:()=>true,lose:.16,...opts});
  }
  knock(i,how){for(const e of this.S.adj[i].slice())this.breakBond(e,how);}

  // ---------------------------------------------------------------- islands
  islands(){
    const S=this.S;if(!this.dirty.size)return;const mark=this.mark||(this.mark=new Uint32Array(MAX_CHUNKS));
    for(const s of this.dirty){
      const r=this.slots[s];if(!r||r.kind==='prop'||r.kind==='ball')continue;r.lists=null;
      if(!r.nodes.length){if(s)this.dropSlot(s);continue;}
      const id=this.stamp=(this.stamp||0)+1,comps=[];
      const flood=i=>{const c=[i];mark[i]=id;for(let k=0;k<c.length;k++)for(const e of S.adj[c[k]]){const j=S.ba[e]===c[k]?S.bb[e]:S.ba[e];if(mark[j]!==id){mark[j]=id;c.push(j);}}return c;};
      if(s===0){const base=flood(0);if(base.length===r.nodes.length){this.lists();continue;}for(const i of r.nodes)if(mark[i]!==id)comps.push(flood(i));r.nodes=base;this.lists();S.fresh=true;}
      else{for(const i of r.nodes)if(mark[i]!==id)comps.push(flood(i));if(comps.length<2)continue;comps.sort((a,b)=>b.length-a.length);r.nodes=comps.shift();}
      for(const c of comps)this.detach(c,s);
    }
    this.dirty.clear();
  }
  detach(c,from){
    if(from)this.thaw(from);else if(c.length>3)this.calmT=0;
    const S=this.S,r=this.slots[from];let V=0,m=0,x=0,y=0,z=0;for(const i of c){V+=S.vol[i];m+=S.m[i];x+=S.c[i*3]*S.m[i];y+=S.c[i*3+1]*S.m[i];z+=S.c[i*3+2]*S.m[i];}
    // under heavy load the smallest crumbs become dust instead of bodies
    let slot=-1;const crowd=this.awake/this.q.awake,min=crowd>1.3?.05+Math.min(.09,(crowd-1.3)*.09):.009;const crumb=c.length===1&&V<min&&!this.isSteel(c[0]);if(V>.009&&!crumb)slot=this.newSlot('isl');
    if(slot<0&&V>.009&&!crumb&&this.evict())slot=this.newSlot('isl');
    const cw=this.toWorld(from,x/m,y/m,z/m);
    if(slot<0){for(const i of c){for(const e of S.adj[i].slice())S.cut(e);S.alive[i]=0;this.uncollide(i);this.flag[i]=0;}if(!(r.touch>50))this.emit({e:'powder',p:cw,s:Math.min(.6,V*3)});this.chunkDirty=true;return;}
    const n=this.slots[slot];n.q=r.q.slice();n.t=r.t.slice();
    // velocity of the parent at the new centre of mass
    const pc=r.cw||cw,dx=cw[0]-pc[0],dy=cw[1]-pc[1],dz=cw[2]-pc[2],w=r.w;n.v=[r.v[0]+w[1]*dz-w[2]*dy,r.v[1]+w[2]*dx-w[0]*dz,r.v[2]+w[0]*dy-w[1]*dx];n.w=w.slice();n.cw=cw;n.mass=m;n.V=V;if(from)n.touch=Math.min(60,(r.touch||0)*.9); // crumbs of a settled piece are settled too
    const desc=RAPIER.RigidBodyDesc.dynamic().setTranslation(...n.t).setRotation({x:n.q[0],y:n.q[1],z:n.q[2],w:n.q[3]}).setLinearDamping(this.P.air).setAngularDamping(c.length>12?.05:.35).setCcdEnabled(false);
    this.births.push(slot,from);n.rb=this.world.createRigidBody(desc);n.nodes=c;n.hot=.2;
    for(const i of c){this.uncollide(i,from===0);S.isl[i]=slot;if(from===0){for(let d=0;d<6;d++)S.u[i*6+d]=0;for(let d=0;d<3;d++)this.ext[i*3+d]=0;for(const e of S.adj[i]){S.dmg[e]*=.75;S.util[e]=0;}}this.collider(i,n.rb,false);}
    n.rb.setLinvel({x:n.v[0],y:n.v[1],z:n.v[2]},true);n.rb.setAngvel({x:n.w[0],y:n.w[1],z:n.w[2]},true);
    if(from===0&&c.length>8){const p=[cw[0],cw[1],cw[2]];this.emit({e:'creak',p,f:1});
      for(const i of c)for(const g of this.paneBy.get(i)||[])if(g.on&&this.rnd()<.45)this.at(this.rnd()*1.2,()=>this.shatterPane(g,.3));}
    this.chunkDirty=true;
  }
  /** out of slots: turn the smallest resting crumbs to dust */
  // ---------------------------------------------------------------- rest
  // One wobbling piece keeps a whole heap awake in a physics engine. So whatever has come to rest on solid ground, or on something
  // already at rest, is set in place: it costs nothing, makes no dust, and is let go the moment something hits it or its support goes.
  thaw(s){const r=this.slots[s];if(!r||!r.frozen)return;if(r.thing&&!r.met){r.met=true;this.hoodThings++;}r.frozen=false;r.asleep=false;r.p0=null;r.quiet=0;r.slow=0;r.touch=Math.min(r.touch||0,46);r.sp0=0;r.vy0=0;r.w0=0;r.at=r.cw?.slice();r.rb.setBodyType(RAPIER.RigidBodyType.Dynamic,true);}
  /** what rested on this piece is free again; it frees the next layer only if it really moves */
  release(key){const l=this.onto.get(key);if(!l)return;this.onto.delete(key);for(const[t,id]of l){const r=this.slots[t];if(r?.frozen&&r.fid===id)this.thaw(t);}}
  letGo(s,r){r.at=null;if(r.kind==='prop')this.release(-s);else for(const i of r.nodes)this.release(i);}
  tryFreeze(s,r){const S=this.S,cols=r.kind==='prop'?Array.from({length:r.rb.numColliders()},(_,i)=>r.rb.collider(i)):r.nodes.map(i=>this.col[i]),near=[],y=r.cw[1];let held=false;
    for(const c of cols){if(!c)continue;this.world.contactPairsWith(c,o=>{const k=this.byHandle.get(o.handle);if(k===undefined){let t=false;this.world.contactPair(c,o,m=>{if(m.numContacts())t=true;});if(t)held=true;return;}const t=k>0?S.isl[k]:-k;if(t===s)return;const O=this.slots[t];if(!O||O.kind==='ball')return;
        let hit=false;this.world.contactPair(c,o,m=>{if(m.numContacts())hit=true;});if(!hit)return;near.push(k);if((!t||O.frozen)&&(k>0?this.nodePos(k,T)[1]:O.cw?.[1]??0)<y+.15)held=true;});}
    if(!held)return false;r.frozen=true;r.asleep=true;r.fid=this.fid=(this.fid||0)+1;r.v[0]=r.v[1]=r.v[2]=r.w[0]=r.w[1]=r.w[2]=0;r.hot=0;r.rb.setBodyType(RAPIER.RigidBodyType.Fixed,false);
    for(const k of near){let l=this.onto.get(k);if(!l)this.onto.set(k,l=[]);l.push([s,r.fid]);}return true;}
  settle(){const ct=++this.calmT;if(this.gear.shaking||this.lab.wild||!this.P.settle)return;const loose=(.05+Math.min(.32,Math.max(0,ct-60)*.0011)+Math.min(1,Math.max(0,ct-900)*.002))*this.P.settle;
    for(let s=1+(this.n%12);s<this.slotHi;s+=12){const r=this.slots[s];if(!r?.rb||r.asleep||r.kind==='ball'||!r.cw||!(r.touch>20)||r.kick>this.n-12)continue;if(this.gear.w&&this.S.isl[this.resolve(this.gear.w.cid)]===s)continue;
      const p=r.p0;if(p){const d=Math.hypot(p[0]-r.cw[0],p[1]-r.cw[1],p[2]-r.cw[2]),a=1-Math.abs(p[3]*r.q[0]+p[4]*r.q[1]+p[5]*r.q[2]+p[6]*r.q[3]);const big=r.nodes.length>8,lim=big?.03+Math.max(0,ct-600)*.0002:loose;r.quiet=d<lim&&a<(big?2e-5:lim*.06)?(r.quiet||0)+1:0;}
      r.p0=[r.cw[0],r.cw[1],r.cw[2],r.q[0],r.q[1],r.q[2],r.q[3]];if(r.quiet>=2&&(r.nodes.length<=8||ct>120&&(!r.gain||this.P.oldBrake))&&this.tryFreeze(s,r))r.p0=null;}}
  evict(){let b=[],S=this.S;for(let s=1;s<this.slotHi;s++){const r=this.slots[s];if(r&&r.kind==='isl'&&r.nodes.length===1&&r.asleep)b.push([r.V,s]);}
    b.sort((x,y)=>x[0]-y[0]);for(const[,s]of b.slice(0,24)){const i=this.slots[s].nodes[0];this.release(i);S.alive[i]=0;this.byHandle.delete(this.col[i].handle);this.col[i]=null;this.flag[i]=0;this.dropSlot(s);}return b.length>0;}

  // ---------------------------------------------------------------- tools
  /** first thing the finger can SEE along the ray: whatever the close-up cutaway hides from view is passed through (same shape as dlCutK in glsl.js) */
  cast(o,d,max=400,noBall=true,noProp=false){
    const w=this.view;if(!w||w.k<.2||Math.hypot(o[0]-w.o[0],o[1]-w.o[1],o[2]-w.o[2])>1.2)return this.castRaw(o,d,max,noBall,noProp);
    let t=0;for(let i=0;i<24;i++){const h=this.castRaw([o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t],d,max-t,noBall,noProp);if(!h)return null;h.t+=t;if(!this.hidden(h.p,h.node>0&&!/slab|roof|balcony/.test(this.els[this.eid[h.node]].type)?1:0))return h;t=h.t+.12;}return null;}
  hidden(p,wide){const{o,p:q,k}=this.view,ax=[q[0]-o[0],q[1]-o[1],q[2]-o[2]],L=Math.hypot(...ax)||1,v=[p[0]-o[0],p[1]-o[1],p[2]-o[2]],a=(v[0]*ax[0]+v[1]*ax[1]+v[2]*ax[2])/L,r=Math.hypot(v[0]-ax[0]*a/L,(v[1]-ax[1]*a/L)*1.45,v[2]-ax[2]*a/L),R=.35+a*(wide?.36:.13),e=.22+.05*a,S=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x);};
    return(1-S(R-e,R,r))*(1-S(L-1.05,L-.65,a))*S(.15,.55,k)>.5;}
  castRaw(o,d,max=400,noBall=true,noProp=false){
    const ray=new RAPIER.Ray({x:o[0],y:o[1],z:o[2]},{x:d[0],y:d[1],z:d[2]}),h=this.world.castRayAndGetNormal(ray,max,true,undefined,undefined,undefined,undefined,noBall?c=>{const k=this.byHandle.get(c.handle);if(this.sunk&&k>0&&!this.S.isl[k]&&this.sunk.has(this.nbOf(k)-1))return false;return !(k<0&&(noProp||this.slots[-k]?.kind==='ball'));}:undefined);
    if(!h)return null;const t=h.timeOfImpact??h.toi,k=this.byHandle.get(h.collider.handle);
    return{t,p:[o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t],n:[h.normal.x,h.normal.y,h.normal.z],node:k>0?k:k===undefined?-1:0,slot:k>0?this.S.isl[k]:k<0?-k:0,prop:k<0};
  }
  raypanes(o,d,tmax,imp){for(const g of this.panes){if(!g.on)continue;const s=this.S.isl[this.resolve(g.cid)];if(!this.slots[s]){g.on=false;continue;}const c=this.toWorld(s,...g.m),n=rot(this.slots[s].q,...g.n,[0,0,0]);const dn=d[0]*n[0]+d[1]*n[1]+d[2]*n[2];if(Math.abs(dn)<.05)continue;
      const t=((c[0]-o[0])*n[0]+(c[1]-o[1])*n[1]+(c[2]-o[2])*n[2])/dn;if(t<0||t>tmax)continue;const p=this.toRest(s,[o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t]);if(this.inPane(g,p,.03))this.shatterPane(g,imp,[d[0]*5,d[1]*5,d[2]*5]);}}
  inPane(g,p,m){const c=g.c;for(let k=0;k<3;k++){let lo=1e9,hi=-1e9;for(let i=0;i<4;i++){lo=Math.min(lo,c[i*3+k]);hi=Math.max(hi,c[i*3+k]);}if(hi-lo>.01&&(p[k]<lo-m||p[k]>hi+m))return false;}return true;}
  cmd(m){
    if(!QUIET.has(m.c)){this.still=false;this.rested=0;this.touched=true;this.calmT=0;}
    switch(m.c){
      case'hammer':return this.hammer(m.o,norm(m.d),m.power);
      case'view':this.view=m.k>.1?m:null;this.sunk=m.sunk?.length?new Set(m.sunk):null;return;case'c4':return this.plan.place(m);case'c4preview':return this.plan.preview(m);case'c4fill':return this.plan.fill(m);case'c4undo':return this.plan.undo();case'c4pick':return this.plan.pick(m);case'c4group':return this.plan.group(m);case'c4clear':return this.plan.clear(m.g);case'boom':return this.plan.boom(m);
      case'wave':case'waterClear':return this.water.cmd(m);
      case'quake':case'winch':case'winchTo':case'winchFree':case'winchOff':case'lance':case'drop':return this.gear.cmd(m);
      case'pick':{const h=this.cast(m.o,norm(m.d));this.emit(h?{e:'pick',p:h.p,n:h.n,floor:Math.max(0,this.B.floorsY.findLastIndex(y=>y<=h.p[1]+.3))}:{e:'pick',p:null});return;}
      case'cut':return this.cutRays(m.rays);
      case'cutTap':return this.cutTap(m.o,norm(m.d));
      case'wreck':return this.wreckOn(m);
      case'wreckTo':if(this.wreck){this.wreck.to=m.p.slice();this.wreck.held=true;}return;
      case'wreckFree':if(this.wreck&&this.wreck.held){const k=this.wreck,r=this.slots[k.slot];k.held=false;k.L=Math.max(3,.97*Math.hypot(k.hook[0]-r.t[0],k.hook[1]-r.t[1],k.hook[2]-r.t[2]));}return;
      case'cannon':return this.cannon(m);
      case'clearBalls':for(const b of this.balls.slice())if(!b.wreck)this.dropBall(b);return;
      case'tips':return this.tips();
      case'quality':this.q0=Q[m.quality]||this.q0;this.lab.apply();return;
      case'phys':return this.lab.set(m.set||{});
      case'bench':return this.lab.bench(m);
      case'peek':return this.rules.peek({o:m.o,d:norm(m.d)});case'take':return this.rules.take(m);case'zone':return this.rules.setZone(m);case'limit':this.plan.max=m.c4;return;
    }
  }
  hammer(o,d,pw){
    const h=this.cast(o,d);if(!h){this.emit({e:'miss'});return;}this.raypanes(o,d,h.t+.05,.3+pw*.7);
    if(h.node>0&&!h.slot)this.rouse(h.node);
    if(h.node<=0){if(h.prop){this.thaw(h.slot);const r=this.slots[h.slot],j=60+900*pw+6e4*pw**4;r.rb.applyImpulseAtPoint({x:d[0]*j,y:d[1]*j+j*.3,z:d[2]*j},{x:h.p[0],y:h.p[1],z:h.p[2]},true);if(pw>.45)this.breakProp(h.slot,d.map(x=>x*5));}this.emit({e:'hit',tool:'hammer',p:h.p,n:h.n,k:.15+pw*.4});return;}
    this.emit({e:'hit',tool:'hammer',p:h.p,n:h.n,k:.2+.8*pw,m:this.isSteel(h.node)?'steel':'concrete'});this.solverQuiet=0;
    if(pw>.42){ // a swing from a very large person: directional shock
      const k=(pw-.42)/.58,R=.7+k*k*7.5;this.shock([h.p[0]+d[0]*R*.35,h.p[1]+d[1]*R*.35,h.p[2]+d[2]*R*.35],R,.45+k*1.3,d,6+k*k*46);if(k>.55)this.emit({e:'blast',p:h.p,r:R,k:k*.55});return;}
    // chip: carve a pocket around the impact, everything else stays attached
    if(!h.slot)this.rouse(h.node);
    const i=h.node,s=h.slot,pt=this.toChunk(i,h.p),dl=irot(this.slots[s].q,...d,[0,0,0]),nl=irot(this.slots[s].q,...h.n,[0,0,0]),rad=.13+pw*.62;
    if(this.isSteel(i)){for(const e of this.S.adj[i].slice()){this.S.dmg[e]=Math.min(1,this.S.dmg[e]+.004+pw*.05/this.P.steelTough);if(this.S.dmg[e]>=1)this.breakBond(e,'hit');}this.emit({e:'clang',p:h.p,k:.2+pw});return;}
    const hits=(this.hitN.get(i)||0)+1;this.hitN.set(i,hits);
    for(const e of this.S.adj[i])this.S.dmg[e]=Math.min(1,this.S.dmg[e]+.03+pw*.16);
    this.ndmg[i]=Math.min(1,this.ndmg[i]+.12+pw*.5);this.chunkDirty=true;
    const c=[pt[0]-nl[0]*rad*.45,pt[1]-nl[1]*rad*.45,pt[2]-nl[2]*rad*.45],[t1,t2]=basis(...nl),sites=[c],a0=this.rnd()*6.28,k=5;
    for(let a=0;a<k;a++){const A=a0+a/k*6.283,q=rad*this.rand(1.15,1.9);sites.push([0,1,2].map(j=>c[j]+(t1[j]*Math.cos(A)+t2[j]*Math.sin(A))*q-nl[j]*this.rand(-.1,.25)*rad));}
    sites.push([0,1,2].map(j=>c[j]-nl[j]*rad*this.rand(1.2,1.8)));
    const near=[i];for(const e of this.S.adj[i]){const j=this.S.ba[e]===i?this.S.bb[e]:this.S.ba[e];if(j&&!near.includes(j)){const o2=e*27,g=this.S.g;if(Math.hypot(g[o2+24]-pt[0],g[o2+25]-pt[1],g[o2+26]-pt[2])<rad*1.6)near.push(j);}}
    for(const j of near){
      // carve only the pocket cell out; the rest is re-merged by keeping the bonds between the remaining cells healthy
      const cells=voronoi(this.poly[j],sites),first=clipCell(this.poly[j],sites),V0=this.S.vol[j];if(!first||cells.length<2)continue;const fV=massProps(first).V;if(fV<1e-4)continue;
      const slot=this.S.isl[j],res=this.replace(j,cells,{free:(q,m)=>Math.abs(m.V-fV)<1e-6||m.V<.004+pw*.02,lose:.35,dmg:.08+pw*.3,min:.0035});
      if(res)for(const r of res)if(r.free)this.impulses.push({i:r.id,v:[-d[0]*1.5+h.n[0]*this.rand(1,3)+this.rand(-1,1),this.rand(.5,2.5),-d[2]*1.5+h.n[2]*this.rand(1,3)+this.rand(-1,1)]});
    }
    const r=this.slots[s];if(s&&r?.rb){this.thaw(s);const j=250*pw+30;r.rb.applyImpulseAtPoint({x:d[0]*j*4,y:d[1]*j*4,z:d[2]*j*4},{x:h.p[0],y:h.p[1],z:h.p[2]},true);}
    this.emit({e:'powder',p:h.p,s:.05+pw*.25});
  }
  /** radial damage: k strength (1 = C4), dir optional push direction, sp = push speed */
  shock(p,R,k,dir,sp,more=0){
    const S=this.S,hit=[];for(let s=0;s<this.slotHi;s++){const r=this.slots[s];if(!r)continue;
      if(r.kind==='isl'||s===0)for(const i of r.nodes){if(!i)continue;this.nodePos(i,T);const x=T[0]-p[0],y=T[1]-p[1],z=T[2]-p[2],e=Math.cbrt(S.vol[i])*.45,dist=Math.max(0,Math.hypot(x,y,z)-e);if(dist<R)hit.push([dist,i,x,y,z]);}
      else if(r.kind==='prop'){const w=this.toWorld(s,...r.prop.p),x=w[0]-p[0],y=w[1]-p[1],z=w[2]-p[2],l=Math.hypot(x,y,z)||1;if(l<R*1.7){const f=(1-l/(R*1.7));if(f>.45&&this.rnd()<f+.2)this.breakProp(s,r.metal?[x/l*sp*f*.6,sp*f*.4+2,z/l*sp*f*.6]:[x/l*8*f,4*f,z/l*8*f]);else this.thaw(s),r.kick=this.n,r.rb.setLinvel({x:x/l*sp*f*.7,y:y/l*sp*f*.4+3*f,z:z/l*sp*f*.7},true);}}
    }
    hit.sort((a,b)=>a[0]-b[0]);let budget=more>40?6:more>12?13:26;const crowd=this.awake>this.q.awake*1.4;
    const push=(i,x,y,z,f)=>{const l=Math.hypot(x,y,z)||1,j=()=>this.rand(.6,1.2);let v=[x/l*sp*f*j(),y/l*sp*f*j()+sp*f*.12,z/l*sp*f*j()];if(dir)v=v.map((q,a)=>q*.35+dir[a]*sp*f*j());this.impulses.push({i,v});};
    for(const[dist,i]of hit)if((1-dist/R)*k>.08&&S.alive[i]&&!S.isl[i])this.rouse(i);
    for(const[dist,i,x,y,z]of hit){
      if(!S.alive[i])continue;const f=1-dist/R,mt=Math.min(1.3,(.8/Math.cbrt(S.vol[i]+.05))),q=f*k;
      this.scorch[i]=Math.max(this.scorch[i],Math.min(1,this.scorch[i]+(dir?.1:f*1.1)));
      if(this.isSteel(i)){ // steel is not shattered: a charge must sit right on it to sever a joint
        for(const e of S.adj[i].slice()){const o=S.ba[e]===i?S.bb[e]:S.ba[e],own=S.kind[e]>1;const hurt=own?Math.max(0,q-.3)*1.05/this.P.steelTough:q*1.6;S.dmg[e]=own&&S.dmg[e]+hurt<.97?S.dmg[e]+hurt*.45:Math.min(1,S.dmg[e]+hurt);if(S.dmg[e]>.97)this.breakBond(e,'blast');}
        if(!S.adj[i].length)push(i,x,y,z,f*.35);continue;}
      if(q>.34){this.knock(i,'blast');const pt=this.toChunk(i,p);
        const res=budget-->0&&this.awake<this.q.awake*1.6?this.shatter(i,Math.round(3+q*this.q.shat*1.1),pt,{lose:Math.min(.5,.12+q*.3)}):null;
        if(res)for(const r of res){this.nodePos(r.id,T);push(r.id,T[0]-p[0],T[1]-p[1],T[2]-p[2],f*mt);}else if(crowd&&S.vol[i]<.3&&this.rnd()<.55){this.emit({e:'powder',p:this.nodePos(i,[0,0,0]),s:.3});this.removeNode(i,0);}else push(i,x,y,z,f*mt*.8);}
      else for(const e of S.adj[i].slice()){S.dmg[e]=Math.min(1,S.dmg[e]+q*(1.2+this.rnd()*1.6));if(S.dmg[e]>.97)this.breakBond(e,'blast');}
      this.ndmg[i]=Math.min(1,this.ndmg[i]+q);
    }
    this.chunkDirty=true;this.solverQuiet=0;
    const RG=dir?R*1.5:R*2.6;for(const g of this.panes)if(g.on){const s=S.isl[this.resolve(g.cid)];this.toWorld(s,...g.m,T);const x=T[0]-p[0],y=T[1]-p[1],z=T[2]-p[2],l=Math.hypot(x,y,z);if(l<RG*this.rand(.7,1.1)){const f=1-l/RG/1.1;this.at(l/90,()=>this.shatterPane(g,.4+f*.6,[x/l*12*f,2*f,z/l*12*f]));}}
  }
  detonate(c,more=0){const i=this.resolve(c.cid);this.emit({e:'c4off',id:c.id});if(!this.flag[i])return;const p=this.fromChunk(i,c.p),P=this.P,R=(1.5+c.size*2.4)*P.blastSize,k=(.8+c.size*.5)*P.blastPower;this.emit({e:'blast',p,r:R,k:.35+.6*c.size});this.shock(p,R,k,null,(10+c.size*9)*P.blastPush,more);}
  // -- cutter
  planeNodes(o,d1,d2,tmin,tmax,out){ // nodes crossed by the wedge between two rays
    const n=norm(cross(d1,d2)),m=norm([d1[0]+d2[0],d1[1]+d2[1],d1[2]+d2[2]]),ca=Math.min(d1[0]*m[0]+d1[1]*m[1]+d1[2]*m[2],.99999),S=this.S,sa=Math.sqrt(1-ca*ca);
    for(let s=0;s<this.slotHi;s++){const r=this.slots[s];if(!r||(s&&r.kind!=='isl'))continue;const list=r.nodes;for(const i of list){if(!i)continue;this.nodePos(i,T);const x=T[0]-o[0],y=T[1]-o[1],z=T[2]-o[2],h=x*n[0]+y*n[1]+z*n[2],R=Math.cbrt(S.vol[i])*1.4;if(Math.abs(h)>R)continue;const t=x*m[0]+y*m[1]+z*m[2];if(t<tmin-R*.5||t>tmax+R*.3)continue;
        const lat=Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t-h*h));if(lat>t*sa/ca+R*.42)continue;out.push(i);}}return n;}
  slice(i,n,p,kerf=.012){ // split chunk i by a WORLD plane, no bond across
    if(this.isSteel(i)){this.sever(i,n,p);return;}
    const S=this.S,s=S.isl[i],q=this.slots[s].q,nl=irot(q,...n,[0,0,0]),pl=this.toChunk(i,p),d=nl[0]*pl[0]+nl[1]*pl[1]+nl[2]*pl[2],P=this.poly[i];
    const a=clip(P,nl[0],nl[1],nl[2],d-kerf),b=clip(P,-nl[0],-nl[1],-nl[2],-d-kerf);
    if(!a||!b||a===P||b===P){ // plane runs along a joint: sever the bonds that lie in it
      for(const e of S.adj[i].slice()){const o=e*27,g=S.g;if(Math.abs(g[o]*nl[0]+g[o+1]*nl[1]+g[o+2]*nl[2])>.8&&Math.abs(g[o+24]*nl[0]+g[o+25]*nl[1]+g[o+26]*nl[2]-d)<.09)this.breakBond(e,'cut');}return;}
    const res=this.replace(i,[a,b],{sep:()=>true,min:.0015});
    this.solverQuiet=0;return res;
  }
  /** cut a steel piece: the joint nearest to the plane parts */
  sever(i,n,p){const S=this.S,g=S.g;let b=-1,bd=.75;for(const e of S.adj[i]){if(S.kind[e]!==2)continue;const o=e*27,q=this.fromChunk(i,[g[o+24],g[o+25],g[o+26]]),d=Math.abs((q[0]-p[0])*n[0]+(q[1]-p[1])*n[1]+(q[2]-p[2])*n[2]);if(d<bd){bd=d;b=e;}}if(b>=0)this.breakBond(b,'cut');this.scorch[i]=Math.max(this.scorch[i],1.6);this.solverQuiet=0;}
  cutBars(o,d1,d2,n,t1){for(const[e,m]of[...this.bar]){const S=this.S;if(!S.on[e])continue;const A=this.toWorld(S.isl[S.ba[e]],...m.a,[0,0,0]),B=this.toWorld(S.isl[S.bb[e]],...m.b,[0,0,0]),h=q=>(q[0]-o[0])*n[0]+(q[1]-o[1])*n[1]+(q[2]-o[2])*n[2],x=h(A),y=h(B);if(x*y>0)continue;const k=x/(x-y),v=norm(A.map((q,i)=>q+(B[i]-q)*k-o[i])),l=Math.hypot(...A.map((q,i)=>q+(B[i]-q)*k-o[i])),c=d1[0]*d2[0]+d1[1]*d2[1]+d1[2]*d2[2];if(l<t1&&v[0]*d1[0]+v[1]*d1[1]+v[2]*d1[2]>c-1e-5&&v[0]*d2[0]+v[1]*d2[1]+v[2]*d2[2]>c-1e-5)this.breakBond(e,'cut');}}
  cutRays(rays){
    const[[o,a],[,b]]=rays,d1=norm(a),d2=norm(b),mid=norm([d1[0]+d2[0],d1[1]+d2[1],d1[2]+d2[2]]);const hs=[this.cast(o,d1),this.cast(o,mid),this.cast(o,d2)].filter(h=>h&&(h.node>0||h.prop));
    if(!hs.length)return;const t=Math.min(...hs.map(h=>h.t)),list=[];this.raypanes(o,mid,t+.6,.4);const n=this.planeNodes(o,d1,d2,t-.4,t+1.1,list);if(!Number.isFinite(n[0]))return;
    this.emit({e:'cut',pts:hs.map(h=>h.p)});this.emit({e:'hit',tool:'cut',p:hs[0].p,n:hs[0].n,k:.4});for(const i of list)if(!this.S.isl[i])this.rouse(i);for(const i of list)if(this.S.alive[i])this.slice(i,n,o,.012);if(this.bar.size)this.cutBars(o,d1,d2,n,t+1.1);
  }
  cutTap(o,d){
    const h=this.cast(o,d);if(!h||h.node<=0){this.emit({e:'miss'});return;}this.raypanes(o,d,h.t+.05,.4);
    if(!h.slot)this.rouse(h.node);
    const S=this.S,i=h.node,e=this.els[this.eid[i]],s=h.slot;
    if(e.steel){for(const x of S.adj[i].slice())this.breakBond(x,'cut');this.scorch[i]=1.8;this.impulses.push({i,v:[h.n[0]*3,.4,h.n[2]*3]});const w=norm(cross(d,[0,1,0]));this.emit({e:'cut',pts:[h.p.map((v,a)=>v-w[a]*.5),h.p,h.p.map((v,a)=>v+w[a]*.5)]});this.emit({e:'hit',tool:'cut',p:h.p,n:h.n,k:.7,m:'steel'});this.solverQuiet=0;return;}
    const slant=norm([this.rand(-.22,.22)+d[0]*.35,1,this.rand(-.22,.22)+d[2]*.35]);
    const vert=['col','core','wall','shell'].includes(e.type);
    const near=[];const R=vert?(e.type==='col'?1.3:1.15):1.1;for(const j of(s?this.slots[s].nodes:this.sn)){if(!j)continue;if(e.type==='col'&&this.eid[j]!==this.eid[i])continue;this.nodePos(j,T);if(Math.hypot(T[0]-h.p[0],T[1]-h.p[1],T[2]-h.p[2])<R+Math.cbrt(S.vol[j])*.5)near.push(j);}
    if(vert){ // two slanted cuts, kick the wedge out
      const ga=.24,up=[h.p[0]+slant[0]*ga,h.p[1]+ga,h.p[2]+slant[2]*ga],dn=[h.p[0],h.p[1]-ga,h.p[2]],s2=norm([-slant[0]*.5,1,-slant[2]*.5]);
      const pass=(list,n,p)=>{const out=[];for(const j of list){if(!S.alive[j])continue;const r=this.slice(j,n,p,.01);if(r)for(const q of r)out.push(q.id);else out.push(j);}return out;};
      let l=pass(near,slant,up);l=pass(l,s2,dn);
      for(const j of l){if(!S.alive[j])continue;this.nodePos(j,T);const a=(T[0]-up[0])*slant[0]+(T[1]-up[1])*slant[1]+(T[2]-up[2])*slant[2],b=(T[0]-dn[0])*s2[0]+(T[1]-dn[1])*s2[1]+(T[2]-dn[2])*s2[2];
        if(a<0&&b>0){this.knock(j,'cut');this.impulses.push({i:j,v:[h.n[0]*3.2+this.rand(-.4,.4),.6,h.n[2]*3.2+this.rand(-.4,.4)]});}}
      const sd=norm(cross(slant,d)),w=e.type==='col'?.45:1.1;for(const q of[up,dn])this.emit({e:'cut',pts:[q.map((v,a)=>v+sd[a]*w),q,q.map((v,a)=>v-sd[a]*w)]});
    }else{for(const j of near)if(j===i||this.rnd()<.35)this.knock(j,'cut');this.emit({e:'cut',pts:[h.p,h.p.map((v,a)=>v+[.6,0,.6][a])]});}
    this.emit({e:'hit',tool:'cut',p:h.p,n:h.n,k:.7});this.solverQuiet=0;
  }
  // -- balls
  addBall(p,r,density,kind,v){const s=this.newSlot('ball');if(s<0)return null;const mass=(kind==='weight'?8:4.18879)*r*r*r*density;
    const rb=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setLinvel(...v).setCcdEnabled(true).setLinearDamping(0).setAngularDamping(.3));
    const c=this.world.createCollider(RAPIER.ColliderDesc[kind==='weight'?'cuboid':'ball'](r,r,r).setMass(mass).setFriction(.5).setRestitution(.12).setCollisionGroups(GROUPS.ball).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(5000),rb);
    this.byHandle.set(c.handle,-s);const rec=this.slots[s];Object.assign(rec,{rb,r,mass,t:p.slice(),v:v.slice()});const b={id:this.ballId++,slot:s,r,wreck:kind==='wreck'};rec.ball=b;this.balls.push(b);this.emit({e:'ball',id:b.id,slot:s,r,kind,density});return b;}
  dropBall(b){this.balls=this.balls.filter(x=>x!==b);const r=this.slots[b.slot];this.byHandle.forEach((v,k)=>{if(v===-b.slot)this.byHandle.delete(k);});if(r)this.dropSlot(b.slot);this.emit({e:'ballGone',id:b.id});}
  cannon(m){const d=norm(m.d);if(this.balls.filter(b=>!b.wreck).length>11)this.dropBall(this.balls.find(b=>!b.wreck));
    // start just outside the plot along the ray so the shot reads on screen
    const h=this.cast(m.o,d),t=Math.max(3,(h?h.t:60)-46),p=m.o.map((v,k)=>v+d[k]*t);p[1]=Math.max(p[1],m.radius+.3);
    const to=h?h.p:p.map((v,k)=>v+d[k]*60),D0=Math.hypot(to[0]-p[0],to[1]-p[1],to[2]-p[2]),tf=D0/m.speed,v=[0,1,2].map(k=>(to[k]-p[k])/tf);v[1]+=.5*G*tf;this.addBall(p,m.radius,m.density,'cannon',v);}
  wreckOn(m){if(this.wreck){this.dropBall(this.wreck.ball);this.wreck=null;}if(!m.on)return;const a=m.mass??.5,r=.75+a*.85,mass=2500+a*a*34000,fp=this.info.footprint,H=Math.max(14,this.info.height+7);
    const side=norm([m.o?m.o[0]:1,0,m.o?m.o[2]:1]),R=Math.max(...fp)/2+7,p=[side[0]*R,Math.min(9,this.info.height*.4),side[2]*R];
    const b=this.addBall(p,r,mass/(4.18879*r*r*r),'wreck',[0,0,0]);if(!b)return;this.wreck={ball:b,slot:b.slot,hook:[p[0],H,p[2]],to:p,held:false,L:H-p[1]};}
  stepWreck(){const k=this.wreck;if(!k)return;const r=this.slots[k.slot],h=k.hook,p=r.t,v=r.v;
    if(k.held){const dx=k.to[0]-p[0],dy=Math.max(k.to[1],r.r+.25)-p[1],dz=k.to[2]-p[2],vm=25;let a=[dx*7,dy*7,dz*7],l=Math.hypot(...a);if(l>vm)a=a.map(x=>x*vm/l);
      const acc=130*DT;let dv=[a[0]-v[0],a[1]-v[1]+G*DT,a[2]-v[2]];l=Math.hypot(...dv);if(l>acc)dv=dv.map(x=>x*acc/l);r.rb.setLinvel({x:v[0]+dv[0],y:v[1]+dv[1],z:v[2]+dv[2]},true);h[0]+=(p[0]-h[0])*.05;h[2]+=(p[2]-h[2])*.05;}
    else{const dx=p[0]-h[0],dy=p[1]-h[1],dz=p[2]-h[2],l=Math.hypot(dx,dy,dz);if(l>k.L){const n=[dx/l,dy/l,dz/l],vn=v[0]*n[0]+v[1]*n[1]+(v[2]*n[2])-G*DT*n[1],b=Math.min(3,(l-k.L)*8);if(vn>-b){const c=vn+b;r.rb.setLinvel({x:v[0]-n[0]*c,y:v[1]-n[1]*c,z:v[2]-n[2]*c},true);}}}
  }
  /** Cars are never deleted: a hard hit crushes them, and what is left stays solid and part of the chaos. */
  crumple(s,r,v){const p=this.toWorld(s,...r.prop.p);this.thaw(s);
    if(!r.wrecked){r.wrecked=true;if(r.thing&&!r.met){r.met=true;this.hoodThings++;}for(let k=0;k<r.rb.numColliders();k++){const c=r.rb.collider(k),h=c.halfExtents();if(!h)continue;const t=c.translationWrtParent?.()||c.translation(),d=h.y*.36;c.setHalfExtents({x:h.x,y:h.y-d,z:h.z});c.setTranslationWrtParent({x:t.x,y:t.y-d,z:t.z});}
      this.emit({e:r.thing?'thingBreak':'propWreck',id:r.prop.id,live:true,p,v:v||r.v.slice()});}
    if(v){r.kick=this.n;r.rb.setLinvel({x:r.v[0]+v[0],y:r.v[1]+v[1],z:r.v[2]+v[2]},true);r.rb.setAngvel({x:this.rand(-3,3),y:this.rand(-2,2),z:this.rand(-3,3)},true);}}
  /** petrol: the pump goes first, the tank under the forecourt a moment later */
  fuel(p){const bang=(q,R,k,sp,r,tank)=>{this.emit({e:'blast',p:q,r,k:Math.min(1.3,k*.6),fuel:tank?2:1});this.shock(q,R,k,null,sp);};this.at(.12,()=>bang(p,6,1.5,24,7,false));
    if(!this.tankGone){this.tankGone=true;const l=THINGS.filter(t=>t.type==='pump'),q=[0,1,2].map(k=>l.reduce((s,t)=>s+t.p[k],0)/l.length);q[1]=.5;this.at(.8,()=>bang(q,12.5,2.2,36,13,true));}}
  breakProp(s,v,lost){const r=this.slots[s];if(!r||r.kind!=='prop')return;if(r.metal&&!lost)return this.crumple(s,r,v);const p=this.toWorld(s,...r.prop.p);if(r.thing){if(!r.met)this.hoodThings++;if(r.prop.type==='pump')this.fuel(p);}this.emit({e:r.thing?'thingBreak':'propBreak',id:r.prop.id,p,v:v||r.v.slice()});this.byHandle.forEach((q,k)=>{if(q===-s)this.byHandle.delete(k);});this.dropSlot(s);}

  // ---------------------------------------------------------------- step
  step(){
    if(this.still)return; // nothing can change until somebody does something: planning time costs nothing and replays skip it
    const t0=now();this.time+=DT;this.n++;const S=this.S;
    for(let i=0;i<this.later.length;i++)if(this.later[i].t<=this.time){const f=this.later[i].fn;this.later.splice(i--,1);f();}
    this.plan.step();this.gear.step(DT);this.lab.step();this.water.step();
    this.islands();this.pushAll();this.newLinks();
    this.stepWreck();this.stepLinks();
    this.world.step(this.eq);const t1=now();
    this.contacts();this.solveStatic();this.solveDynamic();
    this.islands();this.pushAll();this.newLinks();S.recycle();const t2=now();
    this.sync();if(this.touched)this.footing();this.settle();if(this.n%60===0)this.lull();this.ballGlass();
    this.stepMs+=(now()-t0-this.stepMs)*.1;this.prof=[t1-t0,t2-t1,now()-t2];
    if(this.n%6===0)this.judge();this.rules.step();
    if(this.verts!==this.vertsAt||this.chunkDirty||this.n%4===0){this.vertsAt=this.verts;this.chOut=this.chunkState();this.chunkDirty=false;}
    const g=this.gear,calm=!this.lab.busy&&!this.lab.wild&&!this.awake&&!this.later.length&&!this.plan.q.length&&!g.q&&!(g.tail>0)&&!g.w&&!this.water.on&&!(this.wreck&&this.wreck.held)&&(!this.extHot||this.sn.length<2);
    this.rested=calm&&(!this.touched||!this.over||this.sn.length<2)?this.rested+1:0;if(this.rested>=(this.touched?90:4))this.still=true;
    if(this.n%120===0){let h=this.n|0;for(let i=1;i<this.slotHi;i++){const r=this.slots[i];if(r)h=Math.imul(h^((r.t[0]*1e4)|0),16777619)^((r.t[1]*1e4)|0)^Math.imul((r.t[2]*1e4)|0,31);}h=Math.imul(h^this.S.n,16777619)^((this.standing*1e6)|0);this.hash=h|0;}
  }
  pushAll(){for(const{i,v}of this.impulses){if(!this.S.alive[i])continue;const s=this.S.isl[i];if(!s)continue;const r=this.slots[s];if(!r||!r.rb)continue;this.thaw(s);r.kick=this.n;
      if(r.nodes.length===1){r.v=[r.v[0]+v[0],r.v[1]+v[1],r.v[2]+v[2]];r.w=[this.rand(-6,6),this.rand(-6,6),this.rand(-6,6)];r.rb.setLinvel({x:r.v[0],y:r.v[1],z:r.v[2]},true);r.rb.setAngvel({x:r.w[0],y:r.w[1],z:r.w[2]},true);}
      else{const m=this.S.m[i]*.5;this.nodePos(i,T);r.rb.applyImpulseAtPoint({x:v[0]*m,y:v[1]*m,z:v[2]*m},{x:T[0],y:T[1],z:T[2]},true);}}
    this.impulses.length=0;}
  contacts(){
    const ld=this.awake/this.q.awake;this.tough=1+3*ld*ld; // the busier the physics, the better concrete holds together
    const S=this.S,hits=[],rest=new Map();
    if(this.n%3===0)for(let s=1+this.n%9/3;s<this.slotHi;s+=3){const r=this.slots[s];if(!r||r.kind!=='isl'||r.asleep||r.nodes.length!==1||!(r.age>4))continue; // pieces buried inside others are crushed, not sprung out
      if(this.isSteel(r.nodes[0]))continue;const co=this.col[r.nodes[0]];let d=0;this.world.contactPairsWith(co,o=>this.world.contactPair(co,o,mf=>{for(let q=mf.numContacts();q-->0;){const x=mf.contactDist(q);if(x<d)d=x;}}));
      const old=r.touch>50;if(d<(old?-.2:-.09)){r.deep=(r.deep||0)+1;if(r.deep>1){const i=r.nodes[0],p=this.nodePos(i,[0,0,0]);if(r.V<.06||r.deep>5||!this.shatter(i,3,null,{lose:.4})){if(!old||this.rnd()<.2)this.emit({e:'powder',p,s:Math.min(.7,.1+r.V*2)*(old?.4:1)});this.removeNode(i,0);}}}else r.deep=0;}
    this.eq.drainContactForceEvents(ev=>{const F=ev.totalForceMagnitude();if(F>1500){const f=ev.totalForce();hits.push([F,ev.collider1(),ev.collider2(),f.x,f.y,f.z]);}});
    const node=h=>this.byHandle.get(h);
    for(const[F0,ha,hb,fx,fy,fz]of hits){let F=F0;
      const A=node(ha),B=node(hb);const sa=A===undefined?0:A>0?S.isl[A]:-A,sb=B===undefined?0:B>0?S.isl[B]:-B,ra=this.slots[sa],rb=this.slots[sb];if(!ra||!rb)continue;if(ra.kind==='ball')rb.kick=this.n;if(rb.kind==='ball')ra.kick=this.n;
      // closing speed separates impacts from resting weight
      const dv=Math.hypot(ra.v[0]-rb.v[0],ra.v[1]-rb.v[1],ra.v[2]-rb.v[2]),spin=Math.hypot(...ra.w)+Math.hypot(...rb.w),imp=dv+spin*.6;
      for(const[N,s,r,os,o,ON]of[[A,sa,ra,sb,rb,B],[B,sb,rb,sa,ra,A]]){
        if(N===undefined)continue;
        if(N<0){if(r.frozen&&imp>2.6)this.thaw(s);if(r.kind==='prop'&&!r.wrecked&&F>r.cap&&imp>1.5)this.at(0,()=>this.breakProp(s));else if(r.kind==='ball')acc(rest,s,F,0);continue;}
        if(!N||!S.alive[N])continue;
        if(r.frozen){if(imp>2.6&&(o.kind==='ball'||F0>(r.mass||0)*40)||!o.frozen&&s&&!S.adj[N].length&&F0>S.vol[N]*6e6+4e4)this.thaw(s);else continue;}
        if(!s&&this.asleepHood(N)){if(F0<1.6e5||imp<1.5&&F0<6e5)continue;this.rouse(N);}else if(!s&&this.nbOf(N)&&imp>1.2)this.rouse(N);
        // external load on the structural model (rest frame), pushed away from the other body
        this.nodePos(N,T);const c=T.slice();let ox=0,oy=1,oz=0;if(ON>0){this.nodePos(ON,T2);ox=T2[0]-c[0];oy=T2[1]-c[1];oz=T2[2]-c[2];}else if(o.kind==='ball'){ox=o.t[0]-c[0];oy=o.t[1]-c[1];oz=o.t[2]-c[2];}else if(o.kind==='prop'){oy=1;}else oy=-1;
        let cap=0;for(const e of S.adj[N])cap+=S.A[e]*S.fv[e]*(1-.6*S.dmg[e]);
        const crush=cap*.9+2e4; // a member cannot pass on more than it takes to crush it
        const sg=(fx*ox+fy*oy+fz*oz)>0?-1:1,tau=s?.05:.14,k=DT/tau*sg*Math.min(1,(s?crush:crush*2)/F);irot(r.q,fx*k,fy*k,fz*k,T);this.ext[N*3]+=T[0];this.ext[N*3+1]+=T[1];this.ext[N*3+2]+=T[2];r.hot=.25;if(!s)this.extHot=1;
        if(imp<(r.touch>45&&(o.touch>45||!os)?3:1.2))continue; // a settled heap leans on itself, it does not keep hitting itself
        cap=cap*.85+S.vol[N]*2.4e5+3.3e4;if(s||o.kind!=='ball')cap*=this.tough;if(this.P.strength!==1||this.P.shear!==1)cap*=this.P.strength*this.P.shear;
        const p=c,om=o.mass||o.pmass||0;if(om)F=Math.min(F0,om*(imp+1)*90);const lift=this.P.slam?Math.max(this.lab.fall(N,r),this.lab.fall(ON,o)):1;F*=this.P.impact*lift;if(F0>3e5&&r.nodes?.length>12)this.lab.thump(p,Math.min(F0,r.mass*(imp+1)*60),r,o); // no more force than the striker's momentum can supply
        if(F>cap*.35){this.ndmg[N]=Math.min(1,this.ndmg[N]+.07*Math.min(3,F/cap));this.chunkDirty=true;for(const g of this.paneBy.get(N)||[])if(g.on)this.shatterPane(g,.5);
          const fresh=this.dusty[N],quick=this.n-this.lastHit[N]>14;if(imp>2.2&&quick)this.lastHit[N]=this.n,this.emit({e:'impact',p,f:Math.min(1,F/6e6+imp*.012),m:o.kind==='ball'?'ball':this.isSteel(N)?'steel':'concrete'});if(quick&&imp>2&&fresh>.1){this.dusty[N]=fresh*(o.kind==='ball'?.8:.5);this.emit({e:'dust',p,s:Math.min(1,.12+F/1.2e7)*fresh,v:[r.v[0]*.2,.4,r.v[2]*.2]});}}
        // loose rubble squeezed beyond its crushing strength goes to powder (also keeps huge mass ratios out of the solver)
        if(s&&!S.adj[N].length&&(r.touch<60||imp>3)&&F0>(S.vol[N]*5e6+1.5e4)*this.P.crush&&!this.isSteel(N)&&o.kind!=='ball'){
          if(S.vol[N]<.05||this.rnd()<.25){this.emit({e:'powder',p,s:Math.min(.8,.1+S.vol[N]*3)});this.removeNode(N,0);continue;}
          if(ld<1.2&&this.rnd()<.5){this.shatter(N,3,null,{lose:.35});continue;}
        }
        if(F>cap){
          acc(rest,s,F,cap);acc(rest,os,F,cap);
          const load=this.awake/this.q.awake,busy=load>1,multi=S.adj[N].length>0;if(s&&multi&&o.kind!=='ball'&&r.nodes.length<(load>1?30:load>.7?9:4))continue;
          if(multi&&this.isSteel(N)){let w=-1,wd=-1;for(const e of S.adj[N].slice()){const own=S.kind[e]>1;S.dmg[e]=Math.min(1,S.dmg[e]+(own?.1/this.P.steelTough:.4)*Math.min(3,F/cap)*(.6+.8*this.rnd()));if(S.dmg[e]>=1){if(!own)this.breakBond(e,'hit');else if(S.dmg[e]+S.util[e]>wd){wd=S.dmg[e]+S.util[e];w=e;}}}if(w>=0)this.breakBond(w,'hit');continue;}
          if(multi)this.knock(N,'hit');else if(busy)continue;
          const hard=F/cap;const vS=o.kind==='ball'?o.v.map(x=>x*.45):s===0?o.v.map(x=>x*.35):r.v.map(x=>x*.6);
          if(hard>1.6&&S.vol[N]>.03&&!busy){const pt=this.toChunk(N,o.kind==='ball'?o.t:p);const res=this.shatter(N,Math.min(3+(hard*.5|0),this.q.shat+1),pt,{lose:Math.min(.38,.08+hard*.03)});if(res&&!s)for(const q of res)this.impulses.push({i:q.id,v:vS.map(x=>x*this.rand(.6,1.2)+this.rand(-.8,.8))});}
          else if(!s)this.impulses.push({i:N,v:vS});
        }else{acc(rest,s,F,F);acc(rest,os,F,F);if(F>cap*.5)for(const e of S.adj[N].slice()){S.dmg[e]=Math.min(1,S.dmg[e]+.22*(F/cap)*this.rnd());if(S.dmg[e]>=1)this.breakBond(e,'hit');}}
      }
    }
    // Rapier stopped the bodies as if everything were unbreakable: give back the momentum the broken concrete could not absorb
    for(const[s,a]of rest){if(!s)continue;const r=this.slots[s];if(!r||!r.rb||a[0]<=0||(r.touch>25&&r.nodes.length<9))continue;const k=Math.max(0,Math.min(this.P.carry,1-a[1]/a[0]));if(k<.05||this.noRest)continue;const v=r.rb.linvel(),w=r.rb.angvel(),m=(p,q)=>p*k+q*(1-k);
      r.v=[m(r.v[0],v.x),m(r.v[1],v.y),m(r.v[2],v.z)];r.w=[m(r.w[0],w.x),m(r.w[1],w.y),m(r.w[2],w.z)];r.rb.setLinvel({x:r.v[0],y:r.v[1],z:r.v[2]},true);r.rb.setAngvel({x:r.w[0],y:r.w[1],z:r.w[2]},true);}
  }
  solveStatic(){
    const S=this.S,q=this.q;if(this.sn.length<2){this.strain*=.95;return;}
    const shake=this.gear.shaking;if(this.extHot||S.fresh||shake||this.n%20===0){this.gravity();if(shake)this.gear.sway();}
    const restart=S.fresh||this.extHot||shake||this.n%20===0,C=this.coarse;if(C&&S.fresh)C.want=true;if(C&&C.want&&(C.list!==this.sb||this.n-(C.at||-99)>=12)){C.dirty=true;C.want=false;C.at=this.n;C.list=this.sb;}
    if(restart)this.solverQuiet=0;S.fresh=false;
    if(this.solverQuiet<40){const it=shake?q.solve+7:q.solve,res=C?S.solve2(this.sn,this.sn.length,this.sb,this.sb.length,it,restart,C):S.solve(this.sn,this.sn.length,this.sb,this.sb.length,it,restart);if(res<2e-3)this.solverQuiet++;}
    // decay of external loads (a resting pile keeps re-applying itself through contact events)
    let hot=0;const dk=Math.exp(-DT/.14);if(this.extHot)for(const i of this.sn){const k=i*3;if(this.ext[k]||this.ext[k+1]||this.ext[k+2]){for(let a=0;a<3;a++)this.ext[k+a]*=dk;if(Math.abs(this.ext[k+1])+Math.abs(this.ext[k])+Math.abs(this.ext[k+2])<300)this.ext[k]=this.ext[k+1]=this.ext[k+2]=0;else hot=1;}}this.extHot=hot;
    this.damage(this.sb,DT,1);
  }
  /** Sustained overload wears bonds down; softened bonds shed load to their neighbours, which then start to creep themselves. */
  damage(list,dt,creepK){
    const S=this.S;let worst=0,wi=-1,top=0,nt=0,over=0,cand=null,steelCand=null;const P=this.P,at=P.creepAt,span=at===.72?.28:Math.max(.02,1-at),soft=P.soft,crp=P.creep*(this.weak?1.8:1);
    for(let k=0;k<list.length;k++){const e=list[k];if(!S.on[e])continue;const dm=S.dmg[e];let u=S.utilOf(e)/(1-(S.kind[e]>1?.12:.45)*dm);const us=S.util[e]+=(u-S.util[e])*(creepK===1?.12:.6);
      if(S.kind[e]>1){if(us>.55){const y=this.yields(e,u,us,dt,creepK);if(y)(steelCand||(steelCand=[])).push([y,e]);}if(us>.3){top+=us*us*us;nt+=us*us;}if(us>worst&&us>at){worst=us;wi=e;}continue;}
      if(us>at){const x=(us-at)/span;let rate=.12*Math.pow(x,2.2)*this.rate[e]*creepK*crp;if(rate>14)rate=14;if(creepK>1)rate/=this.tough*1.6*this.P.whole;const nd=dm+rate*dt;if(creepK>1&&nd>=1){(cand||(cand=[])).push([us,e]);S.dmg[e]=Math.min(.97,dm+.03);continue;}S.dmg[e]=nd;over++;
        const key=this.rate[e]>.3;if(key&&us>worst){worst=us;wi=e;}
        if(nd>=1){this.breakBond(e,'stress');continue;}
        if(soft&&nd-(1-S.sf[e])/soft>.15)S.soften(e,1-soft*nd);
        const a=S.ba[e],b=S.bb[e];if(nd>this.ndmg[a])this.ndmg[a]=nd;if(nd>this.ndmg[b])this.ndmg[b]=nd;
      }
      if(us>.3){top+=us*us*us;nt+=us*us;}
    }
    // brittle fracture localises: only the worst cracks open this step, which relieves the rest
    if(steelCand){steelCand.sort((a,b)=>b[0]-a[0]);const mx=1+list.length*.0012;for(let k=0;k<steelCand.length&&k<mx;k++)this.breakBond(steelCand[k][1],'stress');}
    if(cand){cand.sort((a,b)=>b[0]-a[0]);const mx=(2+list.length*.005)/(1+.35*(this.tough-1))/this.P.whole;for(let k=0;k<cand.length&&k<mx;k++)this.breakBond(cand[k][1],'stress');}
    if(creepK===1){const st=nt?top/nt:0;this.strain+=(Math.min(1,Math.max(st,(worst-.35)*.9))-this.strain)*.05;this.over=over;
      if(wi>=0&&this.rnd()<Math.min(.14,.012+over*.0009)){const o=wi*27;this.emit({e:'creak',p:[S.g[o+24],S.g[o+25],S.g[o+26]],f:Math.min(1,.2+(worst-.72)*.9+over*.004)});if(this.rnd()<.5)this.emit({e:'dust',p:[S.g[o+24],S.g[o+25],S.g[o+26]],s:.08,v:[0,-.6,0]});}}
  }
  /** Steel does not crack. Past its strength it keeps carrying that much and stretches, so load moves on to its neighbours; only after a lot of
   *  stretching does the section fold into a hinge, and that one tears later still (see stepLinks). */
  yields(e,u,us,dt,creepK){const S=this.S,tough=this.P.steelTough;
    if(creepK>1){if(us>1){S.dmg[e]+=Math.min(4,us-1)*dt*1.8/tough;if(S.dmg[e]>=1){S.dmg[e]=.97;return us;}}return 0;}
    if(us<=1.02)return;const bar=S.kind[e]===3,mu=us/S.sf[e];S.dmg[e]=Math.min(1,S.dmg[e]+Math.min(1.2,us-1)*dt*(bar?1.6:.55)/tough);
    const a=S.ba[e],b=S.bb[e];this.ndmg[a]=Math.max(this.ndmg[a],Math.min(.6,S.dmg[e]*.6));this.ndmg[b]=Math.max(this.ndmg[b],Math.min(.6,S.dmg[e]*.6));
    const j=!bar&&S.dmg[e]>.25&&!this.bent.has(e)?this.joint(a,b):null;if(j){this.bent.add(e);const o=e*27;this.emit({e:'steelBend',id:j[0],i:j[1],p:[S.g[o+24],S.g[o+25],S.g[o+26]]});}
    if(S.dmg[e]>=1||mu>40*tough){this.bent.delete(e);this.breakBond(e,'stress');return;}
    if(this.n%6===0){const f=Math.max(.05,S.sf[e]/Math.min(1.35,us));if(f<S.sf[e]*.97){S.sf[e]=f;S.preDirty[a]=S.preDirty[b]=1;S.fresh=true;}}}
  solveDynamic(){ // falling pieces: contact loads balanced by inertia, truncated CG so stress stays near the impact
    const S=this.S,c=S.c,busy=this.awake>this.q.awake*1.15;let work=0;
    for(let s=1;s<this.slotHi;s++){const r=this.slots[s];if(!r||r.kind!=='isl')continue;const n=r.nodes;if(n.length<2){r.hot=0;continue;}if(!(r.hot>0))continue;r.hot-=DT;if(n.length<(busy?40:5))continue;if(work>9000)break;
      if(!r.lists){const b=[];for(const i of n)for(const e of S.adj[i])if(S.ba[e]===i)b.push(e);let M=0,x=0,y=0,z=0;for(const i of n){const m=S.m[i];M+=m;x+=m*c[i*3];y+=m*c[i*3+1];z+=m*c[i*3+2];}r.lists={b:Int32Array.from(b),M,c:[x/M,y/M,z/M]};
        let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0;for(const i of n){const a=c[i*3]-x/M,d=c[i*3+1]-y/M,e=c[i*3+2]-z/M,m=S.m[i];xx+=m*(d*d+e*e);yy+=m*(a*a+e*e);zz+=m*(a*a+d*d);xy-=m*a*d;xz-=m*a*e;yz-=m*d*e;}
        const eps=M*.02;xx+=eps;yy+=eps;zz+=eps;const A=yy*zz-yz*yz,B2=xz*yz-xy*zz,C2=xy*yz-xz*yy,det=xx*A+xy*B2+xz*C2||1;r.lists.I=[A/det,B2/det,C2/det,(xx*zz-xz*xz)/det,(xy*xz-xx*yz)/det,(xx*yy-xy*xy)/det];}
      const L=r.lists,C=L.c;let Fx=0,Fy=0,Fz=0,Mx=0,My=0,Mz=0;
      for(const i of n){const k=i*3,fx=this.ext[k],fy=this.ext[k+1],fz=this.ext[k+2];if(!fx&&!fy&&!fz)continue;const x=c[k]-C[0],y=c[k+1]-C[1],z=c[k+2]-C[2];Fx+=fx;Fy+=fy;Fz+=fz;Mx+=y*fz-z*fy;My+=z*fx-x*fz;Mz+=x*fy-y*fx;}
      if(Math.abs(Fx)+Math.abs(Fy)+Math.abs(Fz)<2000)continue;
      const ax=Fx/L.M,ay=Fy/L.M,az=Fz/L.M,J=L.I,wx=J[0]*Mx+J[1]*My+J[2]*Mz,wy=J[1]*Mx+J[3]*My+J[4]*Mz,wz=J[2]*Mx+J[4]*My+J[5]*Mz,dk=Math.exp(-DT/.05);
      for(const i of n){const k=i*3,o=i*6,m=S.m[i],x=c[k]-C[0],y=c[k+1]-C[1],z=c[k+2]-C[2];S.f[o]=this.ext[k]-m*(ax+wy*z-wz*y);S.f[o+1]=this.ext[k+1]-m*(ay+wz*x-wx*z);S.f[o+2]=this.ext[k+2]-m*(az+wx*y-wy*x);S.f[o+3]=S.f[o+4]=S.f[o+5]=0;for(let d=0;d<6;d++)S.u[o+d]*=.6;for(let d=0;d<3;d++)this.ext[k+d]*=dk;}
      S.solve(n,n.length,L.b,L.b.length,this.q.dyn,true,this.dst||(this.dst={}));for(const e of L.b)if(S.on[e]){const u=S.utilOf(e)*.8,a=S.ba[e],b=S.bb[e];if(u>this.dutil[a])this.dutil[a]=u;if(u>this.dutil[b])this.dutil[b]=u;}this.damage(L.b,DT,n.length>25?16:9);work+=n.length;
    }
  }
  // -- reinforcing bars between separated chunks: capped (yielding) force, plastic stretch, then rupture
  newLinks(){const S=this.S;if(!this.latent.length)return;const keep=[];for(const l of this.latent){const a=this.resolve(l.a),b=this.resolve(l.b);if(!S.alive[a]||!S.alive[b])continue;if(S.isl[a]===S.isl[b]){if(keep.length<900)keep.push(l);continue;}
      if(this.links.length>(this.coarse?950:520)){const k=this.links.findIndex(q=>!q.steel);this.snapped(k>=0?this.links.splice(k,1)[0]:this.links.shift());}
      const id=this.linkId++,P=this.P;if(l.steel){this.links.push({id,a,b,p:l.p,L:.03,max:this.rand(.7,1.5)*P.steelTough,cap:l.cap*P.steelYield,bk:.3*P.steelBend,age:0,steel:l.steel});continue;}if(!P.rebar)continue;const foot=!S.isl[a]||!S.isl[b];this.links.push({id,a,b,p:l.p,L:.03,max:this.rand(.55,1.5)*P.rebarLen,cap:l.cap*P.rebar*(foot?P.hinge:1),bk:.09*P.rebarBend,age:0});this.emit({e:'rebar',id,ca:a,pa:l.p,da:l.n,cb:b,pb:l.p,db:l.n.map(x=>-x),r:l.r});}
    this.latent=keep;}
  stepLinks(){const S=this.S,fade=this.P.oldHinge?0:this.P.hingeFade,out=[],pa=[0,0,0],pb=[0,0,0],cnt=this.lc||(this.lc=new Uint16Array(MAX_SLOTS));cnt.fill(0);
    for(const l of this.links){cnt[S.isl[this.resolve(l.a)]]++;cnt[S.isl[this.resolve(l.b)]]++;}
    for(const l of this.links){const a=l.a=this.resolve(l.a),b=l.b=this.resolve(l.b);if(!S.alive[a]||!S.alive[b]){this.snapped(l);continue;}const sa=S.isl[a],sb=S.isl[b];if(sa===sb){out.push(l);continue;}
      const A=this.slots[sa],B=this.slots[sb];if((A.asleep||!sa)&&(B.asleep||!sb)){out.push(l);continue;}
      {const v=this.vis,i=a*3,j=b*3;this.toWorld(sa,l.p[0]+v[i],l.p[1]+v[i+1],l.p[2]+v[i+2],pa);this.toWorld(sb,l.p[0]+v[j],l.p[1]+v[j+1],l.p[2]+v[j+2],pb);}const dx=pb[0]-pa[0],dy=pb[1]-pa[1],dz=pb[2]-pa[2],d=Math.hypot(dx,dy,dz);l.age++;if(A.touch>50&&(!sb||B.touch>50)||B.touch>50&&!sa)l.L=Math.max(l.L,d); // settled steel keeps the shape it was bent into
      if(d>l.max){this.snapped(l,pa);continue;}
      if(d>l.L){const n=[dx/d,dy/d,dz/d],va=velAt(A,pa),vb=velAt(B,pb),vn=(vb[0]-va[0])*n[0]+(vb[1]-va[1])*n[1]+(vb[2]-va[2])*n[2],im=(sa?1/A.mass:0)+(sb?1/B.mass:0)+(this.P.oldHinge?0:(sa?lever(A,pa,n):0)+(sb?lever(B,pb,n):0)),hold=l.steel&&l.wear?Math.max(.04,1-l.wear):1,want=(vn+Math.min(1.5,(d-l.L)*4))*.5/Math.max(1,sa?cnt[sa]:1,sb?cnt[sb]:1)/im,mx=l.cap*hold*DT,J=Math.min(want,mx);
        if(J>0){const j={x:n[0]*J,y:n[1]*J,z:n[2]*J};if(sa){A.rb.applyImpulseAtPoint(j,{x:pa[0],y:pa[1],z:pa[2]},true);}if(sb)B.rb.applyImpulseAtPoint({x:-j.x,y:-j.y,z:-j.z},{x:pb[0],y:pb[1],z:pb[2]},true);
          if(!sa){this.ext[a*3]+=j.x/.14;this.ext[a*3+1]+=j.y/.14;this.ext[a*3+2]+=j.z/.14;this.extHot=1;}if(!sb){this.ext[b*3]-=j.x/.14;this.ext[b*3+1]-=j.y/.14;this.ext[b*3+2]-=j.z/.14;this.extHot=1;}}
        if(want>mx){l.L=Math.min(d,l.L+Math.max(0,vn)*DT);if(fade&&l.steel)l.wear=(l.wear||0)+(DT*.5+Math.max(0,vn)*DT/l.max)*fade;}A.linked=B.linked=this.n;}
      // plastic hinge: bars resist rotation with a constant yield moment, so slabs fold down slowly and stay bent
      const wx=B.w[0]-A.w[0],wy=B.w[1]-A.w[1],wz=B.w[2]-A.w[2],wl=Math.hypot(wx,wy,wz);
      if(wl>.02){const iA=sa?1/inertia(A):0,iB=sb?1/inertia(B):0,c=Math.max(1,sa?cnt[sa]:1,sb?cnt[sb]:1),J=Math.min(wl*.5/(iA+iB)/c,l.cap*(l.steel&&l.wear?Math.max(.04,1-l.wear):1)*l.bk*DT*(l.bend=Math.max(.35,(l.bend??1)-wl*DT*.12)))/wl;
        if(sa)A.rb.applyTorqueImpulse({x:wx*J,y:wy*J,z:wz*J},false);if(sb)B.rb.applyTorqueImpulse({x:-wx*J,y:-wy*J,z:-wz*J},false);}
      if(fade&&l.steel&&!(A.touch>50&&(!sb||B.touch>50)||B.touch>50&&!sa)){l.wear=(l.wear||0)+wl*DT*1.2*fade;if(l.wear>=1){this.snapped(l,pa);continue;}} // steel tires as it folds, until it lets go
      out.push(l);}
    this.links=out;}
  /** has a large part arrived, or is it a tower that is only beginning to go? What still gains speed has not landed. */
  landed(r,e){return this.calmT>120&&r.cw[1]<this.info.height*.24||this.calmT>240&&e<.5&&!r.gain;}
  snapped(l,p){if(!l.steel){this.emit({e:'rebarSnap',id:l.id});return;}const k=l.steel[0]+':'+l.steel[1];if(l.steel[0]>=0&&!this.torn.has(k)){this.torn.add(k);this.emit({e:'steelTear',id:l.steel[0],i:l.steel[1],p:p?p.slice():null});}}
  /** whatever stood on a floor that has gone must notice: sleeping bodies do not look down by themselves */
  footing(){for(let s=1+this.n%15;s<this.slotHi;s+=15){const r=this.slots[s];if(r?.kind!=='prop'||r.thing&&!r.met||!r.rb||!(r.asleep||r.frozen))continue;const q=r.prop,c=this.toWorld(s,...q.p,[0,0,0]),up=1-2*(r.q[0]*r.q[0]+r.q[2]*r.q[2]),half=Math.abs(up)*q.s[1]/2+(1-Math.abs(up))*Math.max(q.s[0],q.s[2])/2;
      const h=this.world.castRay(new RAPIER.Ray({x:c[0],y:c[1],z:c[2]},{x:0,y:-1,z:0}),half+.35,true,undefined,undefined,undefined,r.rb);if(h)continue;this.thaw(s);r.asleep=false;r.touch=0;r.rb.wakeUp();}}
  sync(){
    let aw=0,nb=0,mv=0;const S=this.S;
    for(let s=1;s<this.slotHi;s++){const r=this.slots[s];if(!r||!r.rb)continue;nb++;if(r.frozen)continue;if(r.rb.isSleeping()){r.asleep=true;r.v[0]=r.v[1]=r.v[2]=0;r.w[0]=r.w[1]=r.w[2]=0;continue;}r.asleep=false;aw++;
      const ps=r.sp0??Math.hypot(r.v[0],r.v[1],r.v[2]),vy0=r.vy0??r.v[1],t=r.rb.translation(),q=r.rb.rotation(),v=r.rb.linvel(),w=r.rb.angvel(),c=r.rb.worldCom();r.t=[t.x,t.y,t.z];r.q=[q.x,q.y,q.z,q.w];r.v=[v.x,v.y,v.z];r.w=[w.x,w.y,w.z];r.cw=[c.x,c.y,c.z];
      const e=Math.hypot(v.x,v.y,v.z)+.3*Math.hypot(w.x,w.y,w.z);
      const sp=Math.hypot(v.x,v.y,v.z);const rest=r.touch>45&&r.nodes.length<=20&&r.kind!=='ball',lim=r.kick>this.n-3?this.P.maxSpeed:rest?ps*.985+.2:Math.min(this.P.maxSpeed,ps+3.5);r.age=(r.age||0)+1; // only tools and balls may fling rubble
      if(r.kind!=='ball'&&sp>lim){const k=(rest?lim:Math.min(30,ps+.3))/sp;r.v=[v.x*k,v.y*k,v.z*k];r.rb.setLinvel({x:r.v[0],y:r.v[1],z:r.v[2]},true);}
      if(r.kind!=='ball'&&!(r.kick>this.n-3)&&this.P.bounce<.03){const up=rest?Math.max(vy0*.9,.25):Math.max(vy0,.3*ps+.9);if(r.v[1]>up){r.v[1]=up;r.rb.setLinvel({x:r.v[0],y:up,z:r.v[2]},true);}} // concrete does not bounce: squeezed pieces may not jump out of the heap
      if(rest&&!(r.kick>this.n-3)){const wl=Math.hypot(...r.w),wm=(r.w0||0)*.95+.12;if(wl>wm){const k=wm/wl;r.w=[r.w[0]*k,r.w[1]*k,r.w[2]*k];r.rb.setAngvel({x:r.w[0],y:r.w[1],z:r.w[2]},true);}}r.w0=Math.hypot(...r.w);
      r.sp0=Math.hypot(r.v[0],r.v[1],r.v[2]);r.vy0=r.v[1];
      if(r.at&&Math.abs(c.x-r.at[0])+Math.abs(c.y-r.at[1])+Math.abs(c.z-r.at[2])>.09)this.letGo(s,r);
      if(e>.6)mv++;if(sp>3&&r.nodes.length>6)this.calmT=0;
      if(r.kind!=='ball'){
        if(e<1.8||r.kind==='prop'||c.y<2.2)r.touch=(r.touch||0)+1; // been in contact for a while: rubble grinds to a halt
        const calm=r.touch>45,big=r.nodes.length>20;if(big&&this.n%60===0){r.gain=e>(r.e0||0)*1.02+.01;r.e0=e;}if(calm&&!r.damped&&(!big||this.P.oldBrake||this.landed(r,e))){r.damped=true;r.rb.setLinearDamping(r.nodes.length>20?this.P.tipDrag:this.P.slide);r.rb.setAngularDamping(r.nodes.length>20?this.P.tipSpin:5);}
        if(this.P.oldBrake&&r.damped&&r.nodes.length>20&&!r.laid&&this.calmT>120&&(c.y<this.info.height*.24||this.calmT>700)&&(this.P.tipDrag<.6||this.P.tipSpin<1)){r.laid=true;r.rb.setLinearDamping(Math.max(.6,this.P.tipDrag));r.rb.setAngularDamping(Math.max(1,this.P.tipSpin));} // it has landed: now it may come to rest
      if(e>4.5&&r.damped&&c.y>2.5){r.damped=false;r.laid=false;r.touch=0;r.rb.setLinearDamping(this.P.air);r.rb.setAngularDamping(.3);}
        if(e<(calm?.45:.25)&&r.linked!==this.n){if(++r.slow>22/Math.max(.05,this.P.settle)){r.rb.sleep();r.slow=0;}}else r.slow=0;}
      if(c.y<-6||Math.abs(c.x)>140||Math.abs(c.z)>140){if(r.kind==='ball'){if(!r.ball.wreck)this.dropBall(r.ball);}else if(r.kind==='prop')this.breakProp(s,null,true);else{for(const i of r.nodes.slice()){this.flag[i]=0;S.alive[i]=0;for(const x of S.adj[i].slice())S.cut(x);this.byHandle.delete(this.col[i].handle);this.col[i]=null;}this.dropSlot(s);this.chunkDirty=true;}}
    }
    this.awake=aw;this.bodies=nb;this.moving=mv;
  }
  /** Which pieces of the building hold the four corners of each pane, and how much the pane can take. */
  glaze(){const S=this.S,G=new Map(),z=2.4,key=(x,y,w)=>(x+200)*1e6+(y+20)*1e3+w+200;for(let i=1;i<S.n;i++){const e=this.els[this.eid[i]];if(!e||e.infill||e.type==='parapet')continue;const k=key(Math.floor(S.c[i*3]/z),Math.floor(S.c[i*3+1]/z),Math.floor(S.c[i*3+2]/z));let l=G.get(k);if(!l)G.set(k,l=[]);l.push(i);}
    this.panes.forEach((g,q)=>{g.at=[];for(let a=0;a<4;a++){const x=g.c[a*3],y=g.c[a*3+1],w=g.c[a*3+2],X=Math.floor(x/z),Y=Math.floor(y/z),Z=Math.floor(w/z);let b=0,bd=5;for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(let k=-1;k<2;k++)for(const n of G.get(key(X+i,Y+j,Z+k))||[]){const d=Math.hypot(S.c[n*3]-x,(S.c[n*3+1]-y)*1.3,S.c[n*3+2]-w);if(d<bd){bd=d;b=n;}}g.at.push(b);}
      const h=Math.abs(Math.sin((q+1)*12.9898+g.m[1]*7.13)*43758.5453)%1;g.lim=.012+.012*h+.075*h*h;});} // most panes are sound, a few are always on edge
  /** Glass does not mind moving, it minds its opening going out of square. Each pane has its own limit, so the weak ones warn first and a building that
   *  settles keeps the rest. */
  rack(){const S=this.S,v=this.vis,k=this.P.glass*(5/Math.max(.5,this.P.sag));for(const g of this.panes){if(!g.on||S.isl[this.resolve(g.cid)])continue;const t=g.at;let r=0;
      for(let a=0;a<3;a++)for(let b=a+1;b<4;b++){const i=t[a]*3,j=t[b]*3;if(!i||!j||i===j||!S.alive[t[a]]||!S.alive[t[b]]||S.isl[t[a]]||S.isl[t[b]])continue;const d=Math.hypot(v[i]-v[j],v[i+1]-v[j+1],v[i+2]-v[j+2])/Math.max(1.2,Math.hypot(S.c[i]-S.c[j],S.c[i+1]-S.c[j+1],S.c[i+2]-S.c[j+2]));if(d>r)r=d;}
      if(r>g.lim*k)this.shatterPane(g,.25,undefined,true);}}
  ballGlass(){for(const b of this.balls){const r=this.slots[b.slot];if(!r||r.asleep)continue;const v=r.v,sp=Math.hypot(...v);if(sp<.6)continue;
      for(const g of this.panes){if(!g.on)continue;const s=S0(this,g);if(!this.slots[s]){g.on=false;continue;}const p=s?this.toRest(s,r.t):r.t,x=p[0]-g.m[0],y=p[1]-g.m[1],z=p[2]-g.m[2];if(Math.abs(x)+Math.abs(y)+Math.abs(z)>9)continue;if(Math.abs(x*g.n[0]+y*g.n[1]+z*g.n[2])<b.r+sp*DT*.8&&this.inPane(g,p,b.r*.8))this.shatterPane(g,Math.min(1,.4+sp/40),v.map(k=>k*.5));}}}
  nodeUtil(first){const S=this.S,nu=this.nutil;nu.fill(0,0,S.n);for(const e of this.sb){if(!S.on[e])continue;const u=S.util[e],a=S.ba[e],b=S.bb[e];if(u>nu[a])nu[a]=u;if(u>nu[b])nu[b]=u;}nu[0]=0;if(first)this.vutil.set(nu.subarray(0,S.n));}
  /** peek: only report (while paused); otherwise this also advances sag and colour, so it must run once per due step, never per frame */
  chunkState(peek){
    const S=this.S;if(peek){const out=new Float32Array(S.n*8);for(let i=0;i<S.n;i++){const f=this.flag[i];if(!f)continue;const j=f===2?this.resolve(i):i;if(f===2&&!this.flag[j])continue;const o=i*8,k=i*3;out[o]=S.isl[j];out[o+1]=this.vutil[i];out[o+2]=this.ndmg[j];out[o+3]=f;out[o+4]=this.vis[k];out[o+5]=this.vis[k+1];out[o+6]=this.vis[k+2];out[o+7]=this.scorch[j];}return out;}
    const out=new Float32Array(S.n*8),VIS=this.P.sag,lim=this.gear.shaking?.6:.3,cool=Math.exp(-(this.time-(this.lastCS||0))/1.1);this.lastCS=this.time;this.nodeUtil();this.ndmg[0]=this.scorch[0]=0; // the plinth is indestructible
    for(let i=0;i<S.n;i++){const o=i*8;let f=this.flag[i];if(!f)continue;const j=f===2?this.resolve(i):i;if(f===2&&!this.flag[j]){f=0;continue;}const s=S.isl[j];
      if(s)this.vutil[i]=Math.max(this.vutil[i]*cool,Math.min(1.6,this.dutil[j]));else this.vutil[i]+=(this.nutil[j]-this.vutil[i])*.3;const k=i*3,uu=S.u;
      for(let d=0;d<3;d++){if(s)break;let t=(uu[j*6+d]-this.u0[j*3+d])*VIS;t=Math.max(-lim,Math.min(lim,t));const w=this.vis[k+d];this.vis[k+d]=w+(t-w)*.22;} // frozen for good once it breaks away
      out[o]=s;out[o+1]=this.vutil[i];out[o+2]=this.ndmg[j];out[o+3]=f;out[o+4]=this.vis[k];out[o+5]=this.vis[k+1];out[o+6]=this.vis[k+2];if(this.scorch[j]>1)this.scorch[j]=Math.max(1,this.scorch[j]-.03);out[o+7]=this.scorch[j];
    }
    this.rack();this.dutil.fill(0,0,S.n);return out;
  }
  frame(){
    const n=this.slotHi,b=new Float32Array(n*8);b[3]=1;b[7]=1;
    for(let s=1;s<n;s++){const r=this.slots[s],o=s*8;if(!r){b[o+3]=1;continue;}b[o]=r.q[0];b[o+1]=r.q[1];b[o+2]=r.q[2];b[o+3]=r.q[3];b[o+4]=r.t[0];b[o+5]=r.t[1];b[o+6]=r.t[2];b[o+7]=1;}
    const geo=this.geoOut.empty?null:this.geoOut.done();if(geo)this.geoOut=new GeoWriter();
    const ch=this.chOut||(geo||this.chunkDirty?this.chunkState(true):null);this.chOut=null;const ev=this.events;this.events=[];const births=this.births;this.births=[];const k=this.wreck&&this.slots[this.wreck.slot];
    return{type:'frame',water:this.water.frame(),n:this.n,time:this.time,slots:n,bodies:b,chunks:ch,geo,births,events:ev,stats:{stepMs:this.stepMs,bodies:this.bodies||0,awake:this.awake,chunks:this.live||0,standing:this.standing,topY:this.topY,maxUtil:this.strain,strain:this.strain,over:this.over||0,rubble:1-this.standing,c4:this.plan.count(),t:this.time,moving:this.moving||0,zone:this.rules.zs,lab:this.lab.stat(),quake:this.gear.quakeStat(),winch:this.gear.winchStat(),water:this.water.stat(),hood:this.hood.length?{hit:this.hood.filter(h=>h.sized).length,down:this.hood.filter(h=>h.sized&&h.left<.4).length,things:this.hoodThings}:null,wreck:k?{hook:this.wreck.hook.slice(),ball:k.t.slice(),r:k.r}:null}};
  }
  judge(){let m=0,top=0,live=0;const S=this.S;for(const i of this.sn)if(i&&!this.nbOf(i)){m+=S.m[i];}for(let i=1;i<S.n;i++)if(S.alive[i]&&!this.nbOf(i))live++;for(const i of this.sn)if(!this.nbOf(i))top=Math.max(top,S.c[i*3+1]);
    if(this.hood.length&&this.n%30===0)for(const h of this.hood)if(h.sized)h.left=0;if(this.hood.length&&this.n%30===0){for(const i of this.slots[0].nodes){const k=this.nbOf(i);if(k)this.hood[k-1].left+=S.m[i]/this.hood[k-1].mass;}for(const h of this.hood)if(!h.sized)h.left=1;}

    this.staticTop=top;let falling=false;for(let k=1;k<this.slotHi;k++){const r=this.slots[k];if(!r||r.kind!=='isl')continue;if(!this.nbOf(r.nodes[0]))for(const i of r.nodes)top=Math.max(top,this.nodePos(i,T)[1]);if(!r.asleep&&r.nodes.length>8&&Math.hypot(...r.v)+Math.hypot(...r.w)>.7)falling=true;}
    this.calm=falling||m/this.mass0>=.22?0:(this.calm||0)+1; /* quiet time since it came down */ this.live=live;this.standing=m/this.mass0;this.topY=top;
    if(!this.wasDown&&this.standing<.22&&(this.calm>9&&top<this.info.height*.62&&this.moving<Math.max(30,this.awake*.6)||(this.lowT=(this.lowT||0)+1)>110)){this.wasDown=true;this.emit({e:'down',standing:this.standing});}
    if(this.standing<.97){if(this.moving<4&&!this.quiet){this.quiet=true;this.emit({e:'settled'});}else if(this.moving>25)this.quiet=false;}}
  /** which supports are worth taking out: the most heavily loaded low members, biased to one side so the building has a direction to fall */
  tips(){
    const S=this.S,L=new Map();let minF=1e9;const el=i=>this.els[this.eid[i]];
    for(const e of this.sb){if(!S.on[e]||Math.abs(S.g[e*27+1])<.75)continue;let a=S.ba[e],b=S.bb[e];if(S.c[a*3+1]<S.c[b*3+1]){const t=a;a=b;b=t;}if(!a)continue;const E=el(a);if(!E||E.infill||!['col','scol','core','wall','shell','plate'].includes(E.type)||E.floor>1||this.eid[b]===this.eid[a])continue;
      S.stress(e);if(D[3]>0)continue;const r=L.get(this.eid[a])||{N:0,x:0,z:0,y:1e9,h:0,u:0};r.N-=D[3];r.x-=D[3]*S.g[e*27+24];r.z-=D[3]*S.g[e*27+26];r.y=Math.min(r.y,S.g[e*27+25]);r.u=Math.max(r.u,S.util[e]);L.set(this.eid[a],r);minF=Math.min(minF,E.floor);}
    const c=[];let tot=0;for(const[id,r]of L){const E=this.els[id];if(E.floor!==minF)continue;tot+=r.N;const m=massProps(E.poly);c.push({id,N:r.N,u:r.u,p:[r.x/r.N,r.y,r.z/r.N],h:Math.min(5,m.hi[1]-m.lo[1]),type:E.type});}
    if(!c.length){this.emit({e:'tips',list:[]});return;}
    let R=1;for(const q of c)R=Math.max(R,Math.hypot(q.p[0],q.p[2]));const mx=Math.max(...c.map(q=>q.N));for(const q of c)q.s=q.N/mx*(1+.55*(q.p[0]*.6+q.p[2]*.8)/R);
    c.sort((a,b)=>b.s-a.s);const out=[];for(const q of c){if(out.some(o=>Math.hypot(o.p[0]-q.p[0],o.p[2]-q.p[2])<1.4))continue;const r=Math.hypot(q.p[0],q.p[2])/R,t=Math.round(q.N/9810),pc=Math.round(q.N/tot*100),nm={scol:'steel column',plate:'steel plate',col:'column',core:'core wall',wall:'bearing wall',shell:'chimney wall'}[q.type],pos=r>.8?'Outer ':r>.45?'Edge ':'Inner ';
      const why=out.length===0?`${pos}${nm} carrying ${t} t, ${pc}% of the building. Its neighbours have to pick that up.`:q.u>.7?`${pos}${nm} already overloaded at ${Math.round(q.u*100)}%. One push finishes it.`:`${pos}${nm}, ${t} t. Take it with the first one and the building leans this way.`;
      out.push({id:q.id,p:q.p,h:q.h,why,score:q.s/c[0].s,tons:t});if(out.length>=5)break;}
    this.emit({e:'tips',list:out});
  }
}
const inertia=r=>r.mass*Math.max(.02,Math.pow(r.V,2/3)*.25*(r.nodes.length>6?2:1));
/** how much easier a pull along n at p turns the body than it moves it: a tug at the rim of a tower must not spin it up */
const lever=(r,p,n)=>{if(!r.cw)return 0;const x=p[0]-r.cw[0],y=p[1]-r.cw[1],z=p[2]-r.cw[2],a=y*n[2]-z*n[1],b=z*n[0]-x*n[2],c=x*n[1]-y*n[0];return(a*a+b*b+c*c)/inertia(r);};
const S0=(m,g)=>m.S.isl[m.resolve(g.cid)];
const acc=(m,s,F,cap)=>{if(!s)return;const a=m.get(s)||[0,0];a[0]+=F;a[1]+=cap;m.set(s,a);};
const velAt=(r,p)=>{if(!r.cw)return r.v;const x=p[0]-r.cw[0],y=p[1]-r.cw[1],z=p[2]-r.cw[2],w=r.w;return[r.v[0]+w[1]*z-w[2]*y,r.v[1]+w[2]*x-w[0]*z,r.v[2]+w[0]*y-w[1]*x];};
const now=()=>performance.now();
/** commands that plan or look but do not disturb the building */
export const QUIET=new Set(['view','pick','tips','quality','c4','c4preview','c4fill','c4undo','c4clear','c4pick','c4group','note','peek','zone','limit']);
function clipCell(poly,s){let p=poly;const a=s[0];for(let k=1;k<s.length&&p;k++){const q=s[k],D=Math.hypot(q[0]-a[0],q[1]-a[1],q[2]-a[2]);if(D<1e-4)continue;const n=[(q[0]-a[0])/D,(q[1]-a[1])/D,(q[2]-a[2])/D];p=clip(p,...n,n[0]*(a[0]+q[0])/2+n[1]*(a[1]+q[1])/2+n[2]*(a[2]+q[2])/2,MAT.RAW);}return p;}
