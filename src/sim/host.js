// Talks to the simulation. Tries a module worker, then the pre-bundled copy
// from a blob (sandboxed frames with no origin of their own), then the main thread. Rebuild the copy with: npm run worker
export function createHost(onMessage){
  const url=new URL('./worker.js',import.meta.url).href;
  let worker=null,loop=null,queue=[],mode='starting';
  const tries=[()=>new Worker(url,{type:'module'}),async()=>{const r=await fetch(new URL('../../vendor/sim-worker.js',import.meta.url));if(!r.ok)throw 0;return new Worker(URL.createObjectURL(new Blob([await r.text()],{type:'text/javascript'})));}];
  async function local(){
    if(mode==='local')return;mode='local';const{Loop}=await import('./loop.js');const l=new Loop(m=>onMessage(m));loop=l;for(const m of queue)l.msg(m);queue=[];
  }
  async function next(){
    try{worker?.terminate();}catch{}worker=null;const make=tries.shift();if(!make){local();return;}
    let done=false;const fail=()=>{if(done)return;done=true;clearTimeout(t);next();},t=setTimeout(fail,15000);
    try{const w=await make();if(done){w.terminate();return;}worker=w;
      w.onmessage=e=>{if(e.data.type!=='hello'){onMessage(e.data);return;}if(done)return;done=true;clearTimeout(t);mode='worker';for(const m of queue)w.postMessage(m);queue=[];};
      w.onerror=e=>{e.preventDefault?.();if(mode==='worker')console.warn('sim worker:',e.message);else fail();};
    }catch{fail();}
  }
  next();
  return{send(m){if(mode==='worker')worker.postMessage(m);else if(loop)loop.msg(m);else queue.push(m);},tick(){loop?.tick();},get mode(){return mode;}};
}
