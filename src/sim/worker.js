import {Loop} from './loop.js';
const loop=new Loop((m,t)=>self.postMessage(m,t));
self.onmessage=e=>loop.msg(e.data);
const go=()=>{const w=loop.tick();setTimeout(go,w);};go();
self.postMessage({type:'hello'});
