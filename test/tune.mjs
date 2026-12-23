import {Sim,ready} from '../src/sim/sim.js';await ready();const[,,b,...ns]=process.argv;
for(const n of ns.map(Number)){const m=new Sim(b,1,'med');m.cmd({c:'tips'});const L=m.events.filter(e=>e.e==='tips').pop().list;m.events=[];
 for(const c of L.slice(0,n)){const y=c.p[1]+1.3;for(const id of [...m.sn])if(m.eid[id]===c.id&&Math.abs(m.S.c[id*3+1]-y)<.65)m.knock(id,'cut');}
 m.touched=true;m.still=false;m.rested=0;
 let first=0,half=0,cr=0,i,pk=0;const t0=performance.now();for(i=0;i<2400&&performance.now()-t0<24000;i++){m.step();const f=m.frame();pk=Math.max(pk,m.stepMs);for(const e of f.events)if(e.e==='crack'){cr++;first=first||i/60;}if(m.standing<.6){half=i/60;break;}}
 console.log(b,'cut',n,'first crack',first.toFixed(1),'collapse',half?half.toFixed(1)+'s':'no ('+(i/60|0)+'s, standing '+m.standing.toFixed(2)+', strain '+m.strain.toFixed(2)+')','cracks',cr);}
