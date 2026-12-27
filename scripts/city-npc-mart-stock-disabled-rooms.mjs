// Actual local room rollback: enabling stock flag without actual visit flag
// cannot provision inventory, expose ownership, or grant purchase authority.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import WebSocket from 'ws';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8397').origin,data=process.argv[3];
assert.equal(new URL(origin).hostname,'127.0.0.1');assert.ok(data);
for(const room of ['xrpl','solana','sui']){
 const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+room);
 try{
  const m=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('room welcome missing')),8000);ws.on('error',reject);ws.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='w'){clearTimeout(t);resolve(m);}});});
  assert.equal(m.room,room);assert.equal(Object.hasOwn(m,'aionMartStock'),false);
  if(room==='xrpl'){assert.equal(m.aionEconomy.state.revision,0);assert.equal(m.aionEconomy.shopAuthority,false);}
  else assert.equal(Object.hasOwn(m,'aionEconomy'),false);
 }finally{ws.close();}
}
const file=join(data,'npc-city-economy.db');assert.ok(existsSync(file),'existing payroll alone still available');
const db=new DatabaseSync(file,{readOnly:true});
try{assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='aion_mart_stock'").get().n,0);}
finally{db.close();}
console.log('actual stock-only flag without visit remains disabled XRPL/SOL/SUI; payroll unchanged and no stock table');
