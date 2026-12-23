import {buildBuilding,BUILDINGS} from '../src/sim/buildings.js';
for(const b of BUILDINGS)for(const q of ['low','high']){const t=performance.now(),r=buildBuilding(b.id,1,q);const c0=r.sim.chunks,v=c0.slice(1).reduce((s,c)=>s+c.V,0);
 let ev=0;console.log(b.id,q,'chunks',r.chunkCount,'verts',r.geo.cid.length,'panes',r.panes.length,'props',r.props.length,'mass t',(r.info.mass/1e3)|0,'h',r.info.height.toFixed(1),'fp',r.info.footprint.map(x=>x.toFixed(1)).join('x'),(performance.now()-t|0)+'ms','orphans',r.panes.filter(p=>!p.cid).length)}
