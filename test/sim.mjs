import {Sim,ready} from '../src/sim/sim.js';import {BUILDINGS} from '../src/sim/buildings.js';
await ready();
const only=process.argv[2]?.split(','),mode=process.argv[3]||'idle',secs=+process.argv[4]||10,qual=process.argv[5]||'high';
for(const b of BUILDINGS){if(only&&only[0]!=='all'&&!only.includes(b.id))continue;let t=performance.now();const m=new Sim(b.id,1,qual);const init=performance.now()-t;
 const h=c=>{m.cmd({c:'tips'});return m.events.filter(e=>e.e==='tips').pop().list};
 for(let i=0;i<30;i++){m.step();m.frame();}
 const counts={};const act=()=>{const L=h();console.log('  tips',L.map(x=>`${x.p.map(v=>v.toFixed(1))} ${x.tons}t`).join(' | '));
  const n=mode.match(/\d+/)?+mode.match(/\d+/)[0]:3;
  for(const c of L.slice(0,n)){const y=c.p[1]+1.3;const o=[c.p[0]+30*Math.sign(c.p[0]||1),y,c.p[2]+.02],d=[-Math.sign(c.p[0]||1),0,0];
   if(mode.startsWith('cut')){for(const id of m.sn)if(m.eid[id]===c.id&&Math.abs(m.S.c[id*3+1]-y)<.6){m.knock(id,'cut');}}
   if(mode.startsWith('c4')){const id=[...m.sn].filter(i=>m.eid[i]===c.id).sort((p,q)=>Math.abs(m.S.c[p*3+1]-y)-Math.abs(m.S.c[q*3+1]-y))[0];m.c4.push({id:m.c4Id++,cid:id,p:[m.S.c[id*3],y,m.S.c[id*3+2]],n:[1,0,0],size:.5});}
   if(mode.startsWith('ham'))m.cmd({c:'hammer',o,d,power:.3});if(mode.startsWith('abs'))m.cmd({c:'hammer',o,d,power:1});
   if(mode.startsWith('tap'))m.cmd({c:'cutTap',o,d});if(mode.startsWith('can'))m.cmd({c:'cannon',o,d,speed:70,density:7800,radius:.6});}
  if(mode.startsWith('c4'))m.cmd({c:'boom',stagger:.1});};
 if(mode!=='idle')act();let mx=0,line=[];const T=[];
 for(let i=0;i<secs*60;i++){t=performance.now();m.step();const f=m.frame();const d=performance.now()-t;T.push(d);mx=Math.max(mx,d);for(const e of f.events)counts[e.e]=(counts[e.e]||0)+1;
  if(i%60===59)line.push(`${(i+1)/60}s st${m.standing.toFixed(2)} str${m.strain.toFixed(2)} ov${m.over} b${m.bodies} aw${m.awake} ms${(T.slice(-60).reduce((a,b)=>a+b)/60).toFixed(1)}[${m.prof.map(x=>x.toFixed(1))}] n${m.S.n}`);}
 console.log(b.id,'init',init|0,'ms  max step',mx.toFixed(1),JSON.stringify(counts));for(const l of line)console.log('   ',l);}
