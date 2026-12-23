import {Sim,ready} from '../src/sim/sim.js';await ready();
for(const b of ['stilts','viaduct'])for(const pw of[.4,1]){const m=new Sim(b,1,'med');const e=m.plan.el.filter(e=>e.floor===0&&e.type==='col').sort((a,b)=>b.c[0]+b.c[2]-a.c[0]-a.c[2])[0];
const L=()=>{let N=0;for(const q of m.sb)if(m.S.on[q]&&(m.eid[m.S.ba[q]]===e.id)!==(m.eid[m.S.bb[q]]===e.id)&&m.S.g[q*27+25]>e.c[1])N+=Math.abs(m.S.stress(q)[3]);return N/9810};const l0=L();
const vol=()=>{let v=0;for(const i of m.sn)if(i&&m.eid[i]===e.id)v+=m.S.vol[i];return v;};const v0=vol();m.cmd({c:'winch',o:[40,e.c[1],e.c[2]],d:[-1,0,0],power:pw});let t=0;for(let i=0;i<420;i++){m.cmd({c:'winchTo',p:[e.c[0]+12,1.5,e.c[2]]});m.step();m.frame();if(!t&&L()<l0*.2)t=i/60;}
console.log(b,pw,'column load',l0|0,'->',L()|0,'unloaded at',t,'vol left',(vol()/v0).toFixed(2),'standing',m.standing.toFixed(2));}
