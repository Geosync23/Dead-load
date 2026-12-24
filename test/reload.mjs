// play and switch buildings many times inside one engine, like one long session in the browser
import {Loop} from '../src/sim/loop.js';const out=[];const l=new Loop(m=>{if(m.type!=='frame')out.push(m.type+(m.message?': '+m.message.slice(0,160):''));});
const ids=['spire','court','needle','loop','exchange','gate','logs','twins'];const t0=performance.now();let k=0;
for(;performance.now()-t0<50000&&k<+(process.argv[2]||60);k++){await l.msg({c:'init',building:ids[k%8],seed:1,quality:'high',token:k});if(!l.sim){console.log('FAILED at build',k,out.slice(-2));break;}
 if(process.argv[3]!=='idle'){l.sim.cmd({c:'c4fill',mode:'columns',floors:'low3',size:.5});l.sim.cmd({c:'boom'});for(let i=0;i<30;i++){l.sim.step();l.sim.frame();}}
 if(k%6===0)console.log(k,ids[k%8],'rss MB',(process.memoryUsage().rss/1e6)|0,'array buffers',(process.memoryUsage().arrayBuffers/1e6)|0,'external',(process.memoryUsage().external/1e6)|0);}
console.log('done',k,out.filter(m=>!/^built/.test(m)).slice(-3));
