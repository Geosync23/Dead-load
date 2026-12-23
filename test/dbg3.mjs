import {Sim,ready} from '../src/sim/sim.js';await ready();
const m=new Sim(process.argv[2],1,'high');m.cmd({c:'tips'});const L=m.events.pop().list;for(const c of L.slice(0,4))for(const id of [...m.sn])if(m.eid[id]===c.id&&Math.abs(m.S.c[id*3+1]-1.4)<.6)m.knock(id,'cut');
const N={};const bb=m.breakBond.bind(m);m.breakBond=(e,how)=>{const k=how+(m.S.isl[m.S.ba[e]]?'D':'S');N[k]=(N[k]||0)+1;bb(e,how)};
const sd=m.solveDynamic.bind(m);let big=0;
let start=0;for(let i=0;i<900;i++){m.step();m.frame();if(!start&&m.standing<.9)start=i;if(start&&i<start+90&&(i-start)%6===0){let sz=0,sl=0;for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(r?.kind==='isl'&&r.nodes.length>sz){sz=r.nodes.length;sl=r;}}
 let mu=0,n9=0,ex=0;if(sl.lists)for(const e of sl.lists.b){if(m.S.util[e]>1)n9++;mu=Math.max(mu,m.S.util[e]);}
 console.log(i-start,'big',sz,'v',sl.v.map(x=>x.toFixed(1)).join(),'aw',m.awake,'tough',m.tough?.toFixed(1),'over1',n9,'mu',mu.toFixed(1),JSON.stringify(N));for(const k in N)delete N[k];}if(start&&i>start+90)break;}
