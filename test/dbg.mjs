import {Sim,ready} from '../src/sim/sim.js';await ready();
const m=new Sim('stilts',1,'high');let k=0;
const us=[...m.sb].map(e=>[m.S.utilOf(e),e]).sort((a,b)=>b[0]-a[0]).slice(0,5);console.log(us.map(([u,e])=>[u.toFixed(2),m.els[m.eid[m.S.ba[e]]]?.type,m.els[m.eid[m.S.bb[e]]]?.type,m.S.c[m.S.ba[e]*3+1].toFixed(1)]));
for(let i=0;i<40&&k<14;i++){m.step();const f=m.frame();if(i<3||f.events.length)console.log(i,m.strain.toFixed(2),m.sn.length,'aw',m.awake);for(const e of f.events)if(k++<14)console.log('  ',JSON.stringify(e).slice(0,150));}
