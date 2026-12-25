// node test/shot.mjs out WxH building "script js run in page" waitMs [more: script wait ...]
import {createRequire} from 'module';const require=createRequire(import.meta.url);let pw;try{pw=require('playwright')}catch{pw=(await import('/opt/node22/lib/node_modules/playwright/index.js')).default}
import {spawn} from 'child_process';
const [,,out,size,b,...rest]=process.argv,[w,h]=size.split('x').map(Number),port=8300+Math.floor(Math.random()*600);
const srv=spawn('node',['serve.mjs',port],{stdio:'ignore'});await new Promise(r=>setTimeout(r,400));
const br=await pw.chromium.launch(),cx=await br.newContext({viewport:{width:w,height:h},hasTouch:w<1000,isMobile:w<1000,deviceScaleFactor:1}),pg=await cx.newPage();
const logs=[];pg.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(m.type()+': '+m.text().slice(0,300))});pg.on('pageerror',e=>logs.push('PAGEERR '+e.stack.slice(0,500)));
await pg.addInitScript(b=>{try{localStorage.setItem('deadload.building',b);localStorage.setItem('deadload.quality','med')}catch{}},b);
await pg.goto(`http://localhost:${port}/#free`);await pg.waitForFunction(()=>window.__game&&window.__game.world,null,{timeout:40000}).catch(()=>logs.push('boot timeout'));
await pg.waitForFunction(()=>{const b=document.querySelector('.t-start');if(!b)return true;if(!b.disabled){b.click();return true}},null,{timeout:45000,polling:300}).catch(()=>logs.push('no start'));await pg.waitForTimeout(3000);let k=0;await pg.screenshot({path:`shots/${out}_${k++}.png`});
for(let i=0;i<rest.length;i+=2){try{const r=await pg.evaluate(rest[i]);if(r!==undefined)console.log(JSON.stringify(r))}catch(e){logs.push('EVAL '+e.message.slice(0,300))}await pg.waitForTimeout(+rest[i+1]||0);await pg.screenshot({path:`shots/${out}_${k++}.png`});}
console.log('mode',await pg.evaluate(()=>window.__game?.host.mode),[...new Set(logs)].slice(0,12).join('\n'));await br.close();srv.kill();
