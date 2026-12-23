import {Sim,ready} from '../src/sim/sim.js';await ready();const [,,b,mode]=process.argv;const has=k=>mode.includes(k);
globalThis.TW=w=>{const p=w.integrationParameters;if(has('F14'))p.contact_natural_frequency=14;if(has('E'))p.normalizedAllowedLinearError=.02;if(has('P'))p.normalizedPredictionDistance=.02;if(has('I'))w.numSolverIterations=8;};
const m=new Sim(b,1,'med');if(has('D'))m.detachDyn=1;if(has('D'))m.solveDynamic=()=>{};if(has('L'))m.stepLinks=()=>{};if(has('G'))m.noRest=true;
m.cmd({c:'c4fill',mode:'columns',floors:'low3',size:.5});m.cmd({c:'boom'});const t0=performance.now();let out=[],i;for(i=1;i<=1200&&performance.now()-t0<50000;i++){if(i===700){if(has('S'))m.shatter=()=>null;if(has('C'))m.contacts=()=>{m.eq.drainContactForceEvents(()=>{});};if(has('X'))m.solveDynamic=()=>{};if(has('K'))m.stepLinks=()=>{};}m.step();m.frame();if(i%200===0)out.push(m.moving);}
console.log(b,mode,'moving every 3.3s',out.join(' '),'awake',m.awake);
