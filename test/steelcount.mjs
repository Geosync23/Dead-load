import {buildBuilding as b,BUILDINGS as B} from '../src/sim/buildings.js';
for(const x of B){try{const d=b(x.id,1,'med',false),s=b(x.id,1,'med',false,'steel');const k={};for(const m of s.steel?.members||[])k[m.kind]=(k[m.kind]||0)+1;console.log(x.id,'chunks',d.chunkCount,'->',s.chunkCount,JSON.stringify(k));}catch(e){console.log(x.id,'FAILED',e.stack.split('\n').slice(0,3).join(' | '));}}
