// geometry check of the steel buildings: counts, ground connection through shared faces, overlaps, brace attachment, member ends, and a linear
// solve of the untouched frame with braces as pin-ended bars (own model: E and strengths of the sim are not used, stresses are in MPa)
import {buildBuilding,BUILDINGS} from '../src/sim/buildings.js';import {contact} from '../src/sim/geom.js';import {Struct,D} from '../src/sim/struct.js';
const only=process.argv[2]?.split(','),q=process.argv[3]||'med';
for(const b of BUILDINGS){if(only?!only.includes(b.id):!b.mats)continue;const B=buildBuilding(b.id,1,q,false,'steel'),C=B.sim.chunks,E=B.sim.elements,n=C.length,ty=i=>i?E[C[i].eid].type:'base';
 const kinds={};for(const m of B.steel.members)kinds[m.kind]=(kinds[m.kind]||0)+1;
 console.log(`\n${b.id}: chunks ${n} members ${JSON.stringify(kinds)} height ${B.info.height.toFixed(1)} footprint ${B.info.footprint.map(v=>v.toFixed(1)).join(' x ')} mass ${(B.info.mass/1e3)|0} t panes ${B.panes.length} props ${B.props.length}`);
 const xs=C.map((c,i)=>i).sort((p,r)=>C[p].lo[0]-C[r].lo[0]),adj=Array.from({length:n},()=>[]),bonds=[];let over=[];
 for(let a=0;a<n;a++)for(let c=a+1;c<n;c++){const i=xs[a],j=xs[c],P=C[i],R=C[j];if(R.lo[0]>P.hi[0]+.01)break;if(P.lo[1]>R.hi[1]+.01||R.lo[1]>P.hi[1]+.01||P.lo[2]>R.hi[2]+.01||R.lo[2]>P.hi[2]+.01)continue;
  const ct=contact(i<j?P.poly:R.poly,i<j?R.poly:P.poly);if(ct){adj[i].push(j);adj[j].push(i);bonds.push([Math.min(i,j),Math.max(i,j),ct]);}
  if(i&&j&&P.eid!==R.eid&&ty(i)!=='slab'+0){const d=[0,1,2].map(k=>Math.min(P.hi[k],R.hi[k])-Math.max(P.lo[k],R.lo[k]));if(Math.min(...d)>.015&&!(P.poly.f.concat(R.poly.f).some(f=>[0,1,2].every(k=>Math.abs(f.n[k])<.99)&&d[1]<.0)))over.push([ty(i),ty(j),d.map(v=>v.toFixed(2)).join('/'),C[i].c.map(v=>v.toFixed(1)).join()]);}}
 const flood=skip=>{const s=new Uint8Array(n);s[0]=1;const st=[0];while(st.length)for(const j of adj[st.pop()])if(!s[j]&&!skip?.(j)){s[j]=1;st.push(j);}return s;};
 const s=flood(),loose=[...s.keys()].filter(i=>!s[i]);console.log('  not connected:',loose.length,loose.slice(0,5).map(i=>ty(i)+' '+C[i].c.map(v=>v.toFixed(1))));
 const inf=flood(j=>E[C[j].eid].infill||E[C[j].eid].type==='parapet'),bad=[...inf.keys()].filter(i=>!inf[i]&&!E[C[i].eid].infill&&ty(i)!=='parapet');console.log('  only held by infill:',bad.length);
 const g={};for(const o of over){const k=o[0]+'|'+o[1];(g[k]=g[k]||[]).push(o.slice(2).join(' @ '));}console.log('  box overlaps:',over.length,Object.entries(g).map(([k,v])=>`${k} x${v.length} e.g. ${v[0]}`).join('; '));
 // member ends: both ends touch something that is not the member itself
 let free=[];for(const m of B.steel.members){if(m.kind==='brace')continue;for(const e of[m.cids[0],m.cids[m.cids.length-1]]){if(!adj[e].some(j=>!m.cids.includes(j)))free.push(m.kind+' '+C[e].c.map(v=>v.toFixed(1)));}}console.log('  free member ends:',free.length,free.slice(0,4).join(' ; '));
 // braces: were all kept, what do they hold on to, how far
 const br=B.steel.members.filter(m=>m.kind==='brace'),dist=(c,p)=>Math.hypot(...[0,1,2].map(k=>Math.max(c.lo[k]-p[k],0,p[k]-c.hi[k])));let far=0;const on={};for(const m of br)for(const[c,p]of[[m.cids[0],m.a],[m.cids[1],m.b]]){far=Math.max(far,dist(C[c],p));on[ty(c)]=(on[ty(c)]||0)+1;}
 console.log('  braces hold on to',JSON.stringify(on),'max gap',far.toFixed(2),'m');
 const S=new Struct(n+4);C.forEach((c,i)=>{S.node(i,c.c,i?c.V*E[c.eid].rho:1,c.V,i===0);});
 for(const[i,j,ct]of bonds){const st=x=>x&&E[C[x].eid].steel?8:x?E[C[x].eid].stiff:1;S.bond(i,j,ct,Math.min(9,2/(1/st(i)+1/st(j))),{ft:1e6,fc:1e6,fv:1e6});}
 const nb0=S.b;for(const m of br){const[i,j]=m.cids,u=[0,1,2].map(k=>m.b[k]-m.a[k]),L=Math.hypot(...u),nn=u.map(v=>v/L),t=Math.abs(nn[1])<.9?[0,1,0]:[1,0,0],c=[0,1,2].map(k=>(m.a[k]+m.b[k])/2);
  let t1=[t[1]*nn[2]-t[2]*nn[1],t[2]*nn[0]-t[0]*nn[2],t[0]*nn[1]-t[1]*nn[0]];const l=Math.hypot(...t1);t1=t1.map(v=>v/l);const t2=[nn[1]*t1[2]-nn[2]*t1[1],nn[2]*t1[0]-nn[0]*t1[2],nn[0]*t1[1]-nn[1]*t1[0]],A=m.w*m.w*.5;
  const e=S.bond(i,j,{A,n:nn,c,t1,t2,w:m.w,h:m.w},1,{ft:1e6,fc:1e6,fv:1e6}),o=e*27;S.g[o+15]=3e9*8*A/L;S.g[o+16]=1;S.g[o+17]=S.g[o+18]=S.g[o+19]=0;}
 for(let i=0;i<n;i++)S.f[i*6+1]=-9.81*S.m[i];const N=Int32Array.from({length:n},(_,i)=>i),L=Int32Array.from({length:S.b},(_,i)=>i);let r=S.solve(N,n,L,S.b,1500,true);for(let k=0;k<4&&r>1e-3;k++)r=S.solve(N,n,L,S.b,1500,true);
 let mv=0,mh=0;for(let i=0;i<n;i++){mv=Math.min(mv,S.u[i*6+1]);mh=Math.max(mh,Math.hypot(S.u[i*6],S.u[i*6+2]));}
 console.log(`  linear solve: residual ${r.toExponential(1)} sag ${(-mv*1e3).toFixed(0)} mm sway ${(mh*1e3).toFixed(0)} mm`);
 const w=new Map();for(let e=0;e<S.b;e++){const d=S.stress(e),a=S.ba[e],c=S.bb[e],k=e>=nb0?'brace':[ty(a),ty(c)].sort().join('-');const v=Math.max(d[0],d[1],d[2]);const p=w.get(k)||[];p.push([v/1e6,S.g[e*27+24],S.g[e*27+25],S.g[e*27+26],d[3]/1e3]);w.set(k,p);}
 for(const[k,p]of w){p.sort((x,y)=>y[0]-x[0]);console.log('   ',k.padEnd(16),'n',String(p.length).padStart(4),' max',p[0][0].toFixed(1),'MPa  median',p[p.length>>1][0].toFixed(1),' worst at',p.slice(0,2).map(v=>v.slice(1,4).map(z=>z.toFixed(1)).join()+` ${v[4].toFixed(0)}kN`).join(' | '));}
}
