// Talks to the simulation. Tries a module worker, then the pre-bundled copy
// from a blob (sandboxed frames with no origin of their own), then the main thread. Rebuild the copy with: npm run worker
export function createHost(onMessage){
  const url=new URL('./worker.js',import.meta.url).href;
  let worker=null,loop=null,queue=[],mode='starting',lastInit=null,guard=0,revived=0,good=-1;
  const all=[()=>new Worker(url,{type:'module'}),async()=>{const r=await fetch(new URL('../../vendor/sim-worker.js',import.meta.url));if(!r.ok)throw 0;return new Worker(URL.createObjectURL(new Blob([await r.text()],{type:'text/javascript'})));}];
  let tries=all.slice();
  /** no sign of life after asking for a building: start a fresh worker and ask again */
  function revive(why){clearTimeout(guard);if(!lastInit||revived++>3)return;console.warn('restarting the simulation:',why);try{worker?.terminate();}catch{}worker=null;mode='starting';queue=[lastInit];tries=good>=0?[all[good]]:all.slice();next();}
  function watch(ms,why){clearTimeout(guard);guard=setTimeout(()=>revive(why),ms);}
  const relay=m=>{if(m.type==='ack'){watch(60000,'building took too long');return;}if(m.type==='built'){clearTimeout(guard);revived=0;}if(m.type==='error'&&!m.tape&&mode==='worker'&&lastInit&&revived<2){revive(m.message);return;}onMessage(m);};
  async function local(){
    if(mode==='local')return;mode='local';const{Loop}=await import('./loop.js');const l=new Loop(m=>m.type==='ack'||onMessage(m));loop=l;for(const m of queue)l.msg(m);queue=[];
  }
  async function next(){
    try{worker?.terminate();}catch{}worker=null;const make=tries.shift(),index=all.indexOf(make);if(!make){local();return;}
    let done=false;const fail=()=>{if(done)return;done=true;clearTimeout(t);next();},t=setTimeout(fail,15000);
    try{const w=await make();if(done){w.terminate();return;}worker=w;
      w.onmessage=e=>{if(e.data.type!=='hello'){relay(e.data);return;}if(done)return;done=true;clearTimeout(t);mode='worker';good=index;for(const m of queue)w.postMessage(m);queue=[];};
      w.onerror=e=>{e.preventDefault?.();if(mode==='worker')revive(e.message);else fail();};
    }catch{fail();}
  }
  next();
  return{send(m){if(m.c==='init'){lastInit=m;if(mode==='worker')watch(9000,'no answer');}if(mode==='worker')worker.postMessage(m);else if(loop)loop.msg(m);else queue.push(m);},tick(){loop?.tick();},get mode(){return mode;}};
}
