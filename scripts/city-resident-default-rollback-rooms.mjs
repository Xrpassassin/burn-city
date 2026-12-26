import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {validSharedRoutine} from '../client/js/citizens-core.mjs';
const origin=new URL(process.argv[2]);
assert.equal(origin.protocol,'http:');assert.equal(origin.hostname,'127.0.0.1');
const mode=process.argv[3];
assert.ok(['routine-off','resident-off','civic-off','default'].includes(mode));
async function welcome(key){
 const ws=new WebSocket(origin.origin.replace(/^http/,'ws')+'/?mode=city'+(key==='xrpl'?'':'&city='+key));
 try{return await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('missing actual welcome '+key)),8000);
  ws.on('error',e=>{clearTimeout(timer);reject(e)});
  ws.on('message',data=>{try{const w=JSON.parse(data);if(w.t==='w'){clearTimeout(timer);resolve(w)}}catch(e){clearTimeout(timer);reject(e)}});
 });}finally{ws.close();}
}
for(const room of ['solana','sui']){
 const w=await welcome(room);assert.equal(w.room,room);assert.equal(Object.hasOwn(w,'residents'),false);assert.equal(Object.hasOwn(w,'civic'),false);
}
const w=await welcome('xrpl');
assert.equal(w.room,'xrpl');assert.equal(w.wantedCitywide,true);
assert.equal(Object.hasOwn(w,'residentSocial'),false);
assert.equal(Object.hasOwn(w,'movingTraffic'),false);
if(mode==='resident-off')assert.equal(Object.hasOwn(w,'residents'),false);
else{
 assert.deepEqual(w.residents.map(r=>r[0]),['calloway','dex']);
 assert.ok(w.residents.every(r=>mode==='routine-off'?r.length===8:validSharedRoutine(r)));
}
assert.equal(Object.hasOwn(w,'civic'),mode==='default');
console.log('ordinary guest welcome and cross-chain gate',JSON.stringify({mode,rows:w.residents||null,civic:!!w.civic}));
