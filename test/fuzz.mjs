import {Sim,ready} from '../src/sim/sim.js';await ready();const id=process.argv[2],m=new Sim(id,+process.argv[4]||1,process.argv[3]||'med');
const R=m.rnd,H=m.info.height,ev={};let mx=0,sum=0,n=0;const t0=performance.now();
const ray=()=>{const a=R()*6.28,o=[Math.cos(a)*60,40+R()*20,Math.sin(a)*60],t=[(R()-.5)*m.info.footprint[0]*.9,R()*H*.6,(R()-.5)*m.info.footprint[1]*.9],d=t.map((v,i)=>v-o[i]),l=Math.hypot(...d);return{o,d:d.map(v=>v/l)}};
const seq=[];let i=0;
while(performance.now()-t0<38000&&i<900){const k=i%15;let c=null;
 if(i<500&&k===0){const r=ray(),z=(i/15|0)%17;c=[{c:'hammer',...r,power:R()*.4},{c:'c4',...r,size:R()},{c:'cutTap',...r},{c:'hammer',...r,power:.5+R()*.5},{c:'cannon',...r,speed:30+R()*100,density:7800,radius:.3+R()*.5},{c:'boom',stagger:.1},{c:'cut',rays:[[r.o,r.d],[r.o,[r.d[0]+.02,r.d[1]+.004,r.d[2]-.02]]]},{c:'wreck',on:true,...r,mass:R()},{c:'c4fill',mode:'corners',floors:'low3',size:.4,g:2},{c:'wave',...r,size:R(),power:R()},{c:'quake',on:R()<.6,amp:.4,freq:1},{c:'drop',...r,mass:R(),height:20},{c:'winch',...r,power:.8},{c:'winchTo',p:[30,3,20]},{c:'lance',...r,power:1},{c:'c4',...r,spread:['mirror','quad','oct','corners','row','columns','core','all'][(i/15|0)%8],floors:['this','up','low3','all','alt'][(i/15|0)%5],g:3},{c:'wreckTo',p:[(R()-.5)*8,R()*10+2,(R()-.5)*8]}][z];m.cmd(c);}
 if(i%100===50)m.cmd({c:'wreckFree'});if(i%60===0)m.cmd({c:'tips'});
 const t=performance.now();m.step();const f=m.frame(),d=performance.now()-t;mx=Math.max(mx,d);sum+=d;n++;for(const e of f.events){ev[e.e]=(ev[e.e]||0)+1;if(e.p&&e.p.some(v=>!Number.isFinite(v)))throw Error('NaN '+JSON.stringify(e));}
 for(const v of f.bodies)if(!Number.isFinite(v))throw Error('NaN body');if(f.chunks)for(const v of f.chunks)if(!Number.isFinite(v))throw Error('NaN chunk');i++;}
console.log(id,'steps',i,'avg',(sum/n).toFixed(1),'max',mx.toFixed(0),'stand',m.standing.toFixed(2),'awake',m.awake,'bodies',m.bodies,'nodes',m.S.n,'verts',m.verts,JSON.stringify(ev));
