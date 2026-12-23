import {buildBuilding,BUILDINGS} from '../src/sim/buildings.js';import {Struct} from '../src/sim/struct.js';import {contact} from '../src/sim/geom.js';
for(const B of BUILDINGS){const r=buildBuilding(B.id,1,'high'),C=r.sim.chunks,S=new Struct(12288);let t=performance.now();
 C.forEach((c,i)=>S.node(i,c.c,c.V*(i?r.sim.elements[c.eid].rho:2400),c.V,i===0));
 const G=new Map(),k=1.6;C.forEach((c,i)=>{for(let x=Math.floor((c.lo[0]-.01)/k);x<=Math.floor((c.hi[0]+.01)/k);x++)for(let y=Math.floor((c.lo[1]-.01)/k);y<=Math.floor((c.hi[1]+.01)/k);y++)for(let z=Math.floor((c.lo[2]-.01)/k);z<=Math.floor((c.hi[2]+.01)/k);z++){const h=(x+100)*1e6+(y+100)*1e3+z+100;(G.get(h)||G.set(h,[]).get(h)).push(i);}});
 const seen=new Set();for(const a of G.values())for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const p=a[i],q=a[j],h=p*20000+q;if(seen.has(h))continue;seen.add(h);const P=C[p],Q=C[q];
  if(P.lo[0]>Q.hi[0]+.01||Q.lo[0]>P.hi[0]+.01||P.lo[1]>Q.hi[1]+.01||Q.lo[1]>P.hi[1]+.01||P.lo[2]>Q.hi[2]+.01||Q.lo[2]>P.hi[2]+.01)continue;
  const ct=contact(P.poly,Q.poly);if(!ct)continue;const e=c=>c.eid<0?1:r.sim.elements[c.eid].stiff;S.bond(p,q,ct,Math.min(e(P),e(Q)),{ft:4e6,fc:25e6,fv:4e6});}
 const bt=performance.now()-t;
 // connectivity
 const vis=new Uint8Array(S.n);const st=[0];vis[0]=1;let cnt=1;while(st.length){const i=st.pop();for(const b of S.adj[i]){const j=S.ba[b]===i?S.bb[b]:S.ba[b];if(!vis[j]){vis[j]=1;cnt++;st.push(j);}}}
 const nodes=[...Array(S.n).keys()].filter(i=>vis[i]),bonds=[...Array(S.b).keys()];nodes.forEach(i=>{if(i)S.f[i*6+1]=-9.81*S.m[i];});
 const log=[];let res=S.solve(nodes,nodes.length,bonds,bonds.length,0,true);t=performance.now();
 let tot=0;for(const n of [50,100,200,400,800,1600]){res=S.solve(nodes,nodes.length,bonds,bonds.length,n-tot,false);tot=n;let md=0,mu=[];for(const i of nodes)md=Math.min(md,S.u[i*6+1]);log.push(n+':'+res.toExponential(1)+' sag'+(md*1000).toFixed(1)+'mm');}
 const ms=(performance.now()-t)/tot;const by={};for(const b of bonds){const e=S.ba[b]?r.sim.elements[C[S.ba[b]].eid]:{type:'base'};const f=S.ba[b]?r.sim.elements[C[S.bb[b]].eid]:e;const key=[e.type,f.type].sort().join('-')+(e.infill||f.infill?'*':'');const d=S.stress(b);(by[key]??=[]).push([d[0]/1e6,d[1]/1e6,d[2]/1e6]);}
 console.log(B.id,'n',S.n,'conn',cnt,'bonds',S.b,'bondgen',bt|0,'ms/iter',ms.toFixed(3),log.join(' '));
 for(const k in by){const m=[0,1,2].map(q=>{const a=by[k].map(v=>v[q]).sort((x,y)=>x-y);return a[a.length>>1].toFixed(1)+'/'+a[a.length*.95|0].toFixed(1)+'/'+a[a.length-1].toFixed(1)});console.log('   ',k.padEnd(18),by[k].length,'T',m[0],' C',m[1],' V',m[2]);}
}
