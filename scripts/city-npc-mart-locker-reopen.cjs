// Separate process, exact persisted preview DB. No fresh room restart claim.
'use strict';
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const {createNpcEconomyStore}=require('../server/city-npc-economy-store');
const {readPublicMartLocker}=require('../client/js/city-aion-field-locker-core.mjs');
const filename=process.argv[2];assert.ok(filename);
function raw(){
 const db=new DatabaseSync(filename,{readOnly:true});
 try{assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 return ['aion_npc_economy','aion_mart_stock','aion_mart_locker'].map(t=>db.prepare('SELECT * FROM '+t).all());
 }finally{db.close();}
}
const before=raw();assert.ok(before.every(t=>t.length===1));
function bundle(on){const store=createNpcEconomyStore({filename,stockPreview:true,storagePreview:on});try{return store.snapshotBundle();}finally{store.close();}}
const enabled=bundle(true),disabled=bundle(false),reopened=bundle(true),{aionEconomy:e,aionMartStock:s,aionMartLocker:l}=enabled;
assert.deepEqual(enabled,reopened);assert.deepEqual(disabled,{...enabled,aionMartLocker:{...l,automaticStorage:false}});
assert.equal(e.state.revision,2);assert.equal(e.state.accounts['rowan-hale'].cash,0);assert.equal(e.state.accounts['rowan-hale'].bank,24);assert.equal(e.state.accounts['rowan-hale'].spent,6);assert.equal(e.state.businesses.mart,6);
assert.equal(s.stock,7);assert.equal(s.owned,1);assert.equal(l.carried,0);assert.equal(l.stored,1);assert.equal(l.lastVisitSeq,e.state.accounts['rowan-hale'].lastVisit.visitSeq);assert.equal(l.lastArrivedAt,e.state.accounts['rowan-hale'].lastVisit.arrivedAt);assert.ok(l.lastReturnedAt>l.lastArrivedAt);
assert.deepEqual(readPublicMartLocker(disabled.aionMartLocker,s,e),disabled.aionMartLocker);assert.deepEqual(raw(),before);
console.log('actual persisted store independently reopened with storage enabled, off, enabled; three exact rows unchanged',JSON.stringify({locker:l,stock:s,account:e.state.accounts['rowan-hale'],business:e.state.businesses.mart}));
