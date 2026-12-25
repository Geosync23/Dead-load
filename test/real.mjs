// real taps through the UI on one building
import {createRequire} from 'module';import {spawn} from 'child_process';const pw=createRequire(import.meta.url)('playwright');
const b=process.argv[2],port=8900+b.charCodeAt(1)%50+b.length;const srv=spawn('node',['serve.mjs',port],{stdio:'ignore'});await new Promise(r=>setTimeout(r,400));
const br=await pw.chromium.launch(),pg=await(await br.newContext({viewport:{width:412,height:915},hasTouch:true,isMobile:true})).newPage(),L=new Set();pg.setDefaultTimeout(60000);
pg.on('console',m=>['error','warning'].includes(m.type())&&!/ReadPixels/.test(m.text())&&L.add(m.text().slice(0,300)));pg.on('pageerror',e=>L.add('PAGEERR '+e.message));
await pg.addInitScript(b=>{localStorage.setItem('deadload.building',b);localStorage.setItem('deadload.quality','low')},b);await pg.goto(`http://localhost:${port}/#free`);
await pg.waitForFunction(()=>{const b=document.querySelector('.t-start');return b&&!b.disabled},null,{timeout:40000});await pg.evaluate(()=>document.querySelector('.t-start').click());await pg.waitForTimeout(2500);
await pg.evaluate(()=>{window.__s=[];const h=__game.host,o=h.send;h.send=c=>{__s.push(c.c);o.call(h,c)}});
const tap=(x,y,w)=>pg.touchscreen.tap(x,y).then(()=>pg.waitForTimeout(w));
for(const x of[110,173,302,366]){await tap(x,865,500);await tap(206,440,1200);}
await tap(173,865,700);const d=await pg.evaluate(()=>{const e=[...document.querySelectorAll('button')].find(e=>/detonate/i.test(e.textContent)&&e.offsetParent);if(!e)return null;const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]});if(d)await tap(...d,3500);else L.add('no detonate');
console.log(b,await pg.evaluate(()=>[...new Set(__s)].join()+' st '+__game.stats.standing.toFixed(2)+' bodies '+__game.stats.bodies),[...L].join('\n'));await pg.screenshot({path:`shots/r_${b}.png`});await br.close();srv.kill();
