import {Sim,ready} from '../src/sim/sim.js';await ready();const m=new Sim('stilts',1,'med');
for(const id of [...m.sn])if(m.els[m.eid[id]]?.floor===0&&m.els[m.eid[id]].type==='col'&&m.S.c[id*3]>0)m.knock(id,'cut');
const pv=new Map();let c=0;const st={};const t0=performance.now();for(let i=0;i<1000&&performance.now()-t0<45000&&c<4000;i++){const ws=m.world.step.bind(m.world);
 const pre=new Map();for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(r?.rb&&r.kind==='isl'){const v=r.rb.linvel();pre.set(r,Math.hypot(v.x,v.y,v.z));}}
 m.step();for(let s=1;s<m.slotHi;s++){const r=m.slots[s];if(!r||r.kind!=='isl')continue;const v=Math.hypot(...r.v),p=pre.get(r);if(p!==undefined&&v>p+7){c++;let n=0,deep=0,wt='';const co=m.col[r.nodes[0]];m.world.contactPairsWith(co,o=>{m.world.contactPair(co,o,(mf)=>{for(let k=0;k<mf.numContacts();k++){const d=mf.contactDist(k);if(d<deep){deep=d;const h=m.byHandle.get(o.handle);wt=h===undefined?'ground':h>0?(m.S.isl[h]?'isl'+m.slots[m.S.isl[h]].nodes.length:'static'):h<0?'prop':'plinth';}}});n++;});
  st[wt]=(st[wt]||0)+1;if(c%25===1)console.log(i,'v',p.toFixed(1),'->',v.toFixed(1),'nodes',r.nodes.length,'vol',r.V.toFixed(3),'y',r.cw[1].toFixed(1),'contacts',n,'deep',deep.toFixed(2),wt,'dampd',!!r.damped,'link',m.links.filter(l=>m.S.isl[l.a]===s||m.S.isl[l.b]===s).length);}}m.frame();}
console.log(c,JSON.stringify(st));
