'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {Worker}=require('node:worker_threads');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {openGiftRehearsal}=require('./estate-gift-acceptance-rehearsal.cjs');

const sender='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const receiver='r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59';
const outsider='r4aZhvkiKi5vXPeP2NmpMbaHEiSxUWNk31';
const lot='CEDAR-0001',other='CEDAR-0002';
function setup(t,file=':memory:',recipientCap=5){
 const db=new DatabaseSync(file);t.after(()=>db.close());
 let time=1000;
 const g=openGiftRehearsal(db,{now:()=>time,recipientCap});
 for(const id of [lot,other])g.seedLot({id,sponsor:sender,weight:3});
 return {g,db,tick:n=>time+=n,offer:(id=lot)=>g.offer({lot:id,actor:sender,recipient:receiver,revision:0,ttl:10})};
}

test('only the named recipient can accept; exactly one lot moves and DEV stays',t=>{
 const {g,offer}=setup(t),o=offer();
 assert.equal(g.title(lot).owner,sender);
 assert.throws(()=>offer(),/gift_already_open/);
 assert.throws(()=>g.accept({id:o.id,actor:outsider}),/recipient_did_not_accept/);
 const event=g.accept({id:o.id,actor:receiver});
 assert.equal(event.weight,3);
 assert.equal(g.title(lot).owner,receiver);
 assert.equal(g.title(lot).weight,3);
 assert.equal(g.title(lot).sponsor,sender);
 assert.equal(g.title(other).owner,sender);
 assert.throws(()=>g.accept({id:o.id,actor:receiver}),/gift_not_pending/);
 assert.equal(g.history().length,1);
});

test('expiry at the exact cutoff, cancellation and decline never change title',t=>{
 const {g,offer,tick}=setup(t),o=offer();tick(10);
 assert.throws(()=>g.accept({id:o.id,actor:receiver}),/gift_expired/);
 const fresh=offer();assert.notEqual(fresh.id,o.id);
 assert.throws(()=>g.close({id:fresh.id,actor:receiver}),/wallet_not_authorized/);
 assert.equal(g.close({id:fresh.id,actor:sender}).status,'cancelled');
 assert.throws(()=>g.accept({id:fresh.id,actor:receiver}),/gift_not_pending/);
 const third=offer();
 assert.equal(g.close({id:third.id,actor:receiver,decline:true}).status,'declined');
 assert.throws(()=>g.accept({id:third.id,actor:receiver}),/gift_not_pending/);
 assert.equal(g.title(lot).owner,sender);assert.equal(g.history().length,0);
});

test('pending operations, changed title revision and recipient limits are rechecked',t=>{
 const {g,db,offer}=setup(t,':memory:',1),o=offer();
 db.prepare('UPDATE rehearsal_lots SET blocked=1 WHERE id=?').run(lot);
 assert.throws(()=>g.accept({id:o.id,actor:receiver}),/lot_has_conflict/);
 db.prepare('UPDATE rehearsal_lots SET blocked=0,revision=revision+1 WHERE id=?').run(lot);
 assert.throws(()=>g.accept({id:o.id,actor:receiver}),/wrong_or_stale_owner/);
 g.seedLot({id:'CEDAR-0003',sponsor:sender,owner:receiver});
 const next=offer(other);
 assert.throws(()=>g.accept({id:next.id,actor:receiver}),/recipient_at_cap/);
 assert.equal(g.title(other).owner,sender);assert.equal(g.history().length,0);
});

test('a journal failure rolls back ownership and leaves the offer retryable',t=>{
 const {g,db,offer}=setup(t),o=offer();
 db.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON rehearsal_transfers BEGIN SELECT RAISE(ABORT,'fixture_failure'); END");
 assert.throws(()=>g.accept({id:o.id,actor:receiver}),/fixture_failure/);
 assert.equal(g.title(lot).owner,sender);
 assert.equal(g.title(lot).revision,0);
 assert.equal(g.history().length,0);
 db.exec('DROP TRIGGER fixture_fail');
 assert.equal(g.accept({id:o.id,actor:receiver}).lot,lot);
});

test('two workers competing for the last recipient slot settle only one gift',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'estate-gift-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'fixture.sqlite'),{g,offer}=setup(t,file,1);
 const a=offer(),b=offer(other);
 const gate=new SharedArrayBuffer(4),signal=new Int32Array(gate);
 const path=require.resolve('./estate-gift-acceptance-rehearsal.cjs');
 const source=`const {parentPort,workerData:w}=require('node:worker_threads');
 const {DatabaseSync}=require('node:sqlite');
 const db=new DatabaseSync(w.file);
 const g=require(w.path).openGiftRehearsal(db,{now:()=>1001,recipientCap:1});
 const gate=new Int32Array(w.gate);
 parentPort.postMessage('ready');
 Atomics.wait(gate,0,0);
 try{g.accept({id:w.id,actor:w.receiver});parentPort.postMessage('accepted');}
 catch(e){parentPort.postMessage(e.message);}
 finally{db.close();}`;
 let ready=0;
 const run=id=>new Promise((resolve,reject)=>{
  const w=new Worker(source,{eval:true,workerData:{id,path,file,gate,receiver}});
  t.after(()=>w.terminate());
  w.on('message',value=>{
   if(value==='ready'){
    if(++ready===2){Atomics.store(signal,0,1);Atomics.notify(signal,0);}
   }else resolve(value);
  });
  w.on('error',reject);
  w.on('exit',code=>{if(code!==0)reject(Error('worker exited '+code));});
 });
 assert.deepEqual((await Promise.all([run(a.id),run(b.id)])).sort(),['accepted','recipient_at_cap']);
 assert.equal(g.history().length,1);
 const reopened=new DatabaseSync(file);
 try{
  const otherConnection=openGiftRehearsal(reopened);
  assert.equal(otherConnection.history().length,1);
  assert.equal([lot,other].filter(id=>otherConnection.title(id).owner===receiver).length,1);
 }finally{reopened.close();}
});
