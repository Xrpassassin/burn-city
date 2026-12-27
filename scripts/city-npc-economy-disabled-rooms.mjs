// Actual room adapter's default/rollback must never provision a payroll DB
// or send a fictional economy snapshot when the feature is disabled.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import WebSocket from 'ws';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8399').origin,data=process.argv[3];
assert.ok(data);assert.equal(new URL(origin).hostname,'127.0.0.1');
for(const room of ['xrpl','solana','sui']){
 const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city'+(room==='xrpl'?'':'&city='+room));
 try{
  const m=await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('no room welcome '+room)),8000);
   ws.on('error',reject);ws.on('message',raw=>{try{const m=JSON.parse(raw);if(m.t==='w'){clearTimeout(t);resolve(m);}}catch(e){clearTimeout(t);reject(e);}});
  });
  assert.equal(m.room,room);assert.equal(Object.hasOwn(m,'aionEconomy'),false);
 }finally{ws.close();}
 assert.equal(existsSync(join(data,'npc-city-economy.db')),false);
}
console.log('actual default or explicit disabled XRPL/SOL/SUI economy absent; no ledger database');
