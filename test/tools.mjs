// the same tool against each material: node test/tools.mjs id mat tool
import {Sim,ready} from '../src/sim/sim.js';await ready();const [,,id,mat,tool]=process.argv;const t0=performance.now(),m=new Sim(id,1,'med',false,{mat}),ev={};const run=s=>{for(let i=0;i<s*60&&performance.now()-t0<52000;i++){m.step();for(const e of m.events)ev[e.e]=(ev[e.e]||0)+1;m.events.length=0;}};let used='';
const H=m.info.height,low=m.sn.filter(i=>i&&/col/.test(m.els[m.eid[i]].type)&&m.S.c[i*3+1]>.9&&m.S.c[i*3+1]<2.4),seen=new Set(),cols=low.filter(i=>!seen.has(m.eid[i])&&seen.add(m.eid[i]));
if(tool.startsWith('c4')){const size=+tool.slice(2)/10;m.cmd({c:'c4fill',mode:'columns',floors:'ground',size});used=JSON.stringify(m.plan.count());m.cmd({c:'boom'});run(10);}
if(tool==='cut'){for(const i of cols.slice(0,Math.ceil(cols.length/2))){const c=[m.S.c[i*3],m.S.c[i*3+1],m.S.c[i*3+2]];for(const j of m.S.adj[i].slice())void j;m.knock(i,'cut');m.removeNode(i,0);run(.3);}used=Math.ceil(cols.length/2)+' of '+cols.length+' columns';run(8);}
if(tool==='wave'){m.cmd({c:'wave',o:[50,45,50],d:[-50,-40,-50],size:.45,power:.45});run(10);}
if(tool==='quake'){m.cmd({c:'quake',on:true,amp:.6,freq:m.gear.nat(),dir:.6});run(8);}
if(tool==='hammer'){let n=0;for(;n<60&&cols.length;n++){const i=m.resolve(cols[0]);if(!m.S.alive[i]||m.S.isl[i])break;const c=[m.S.c[i*3],m.S.c[i*3+1],m.S.c[i*3+2]],l=Math.hypot(c[0],c[2])||1,d=[-c[0]/l,0,-c[2]/l];m.cmd({c:'hammer',o:c.map((v,k)=>v-d[k]*2),d,power:.35});run(.1);}used=n+' blows on one column';}
console.log(id,mat.padEnd(8),tool.padEnd(6),used.padEnd(24),'standing',m.standing.toFixed(2),'bend',ev.steelBend||0,'tear',ev.steelTear||0,'blasts',ev.blast||0,'sim s',m.time.toFixed(1),'wall',((performance.now()-t0)/1000).toFixed(0));
