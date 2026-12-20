'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {autoAssignmentRehearsal}=require('./estate-auto-assignment-rehearsal.cjs');
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=n=>'r'+('Z'.repeat(23))+alphabet[Math.floor(n/58)]+alphabet[n%58];
const sender=addr(190),receiver=addr(1),other=addr(2);
const id=i=>'CEDAR-'+String(i+1).padStart(4,'0');
function setup(t,{size=2,cap=5}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 let now=1000;const blockedRecipients=new Set();
 const s=autoAssignmentRehearsal(db,{recipientCap:cap,clock:()=>now,recipientEligible:(w,ledger)=>ledger===55&&!blockedRecipients.has(w)});
 for(let i=0;i<size;i++)s.seed({id:id(i),owner:sender,weight:3});
 const approve=(moves=[{lot:id(0),recipient:receiver,revision:0},{lot:id(1),recipient:other,revision:0}])=>s.approve({sender,snapshotLedger:55,moves});
 return {db,s,approve,advance:n=>now+=n,blockedRecipients};
}
test('150 planned titles move on sender approval alone; replay never moves them twice',async t=>{
 const {makeHolderDistribution}=await import('../client/js/estate-holder-distribution.mjs');
 const {s,approve}=setup(t,{size:150}),issuer=addr(191),currency='DEV';
 const fixtures=Array.from({length:150},(_,i)=>i);
 const plan=makeHolderDistribution({owner:sender,mode:'top',top:150,
  snapshot:{issuer,currency,ledgerIndex:55,complete:true,rows:fixtures.map(i=>({kind:'wallet',wallet:addr(i),issuer,currency,balance:String(500-i)}))},
  lots:fixtures.map(i=>({id:id(i),owner:sender,available:true}))});
 assert.equal(plan.ok,true);
 const {assignments}=plan;
 const batch=approve(assignments.flatMap(x=>x.propertyIds.map(lot=>({lot,recipient:x.wallet,revision:0}))));
 assert.equal(s.title(id(0)).owner,sender);
 assert.throws(()=>s.execute({id:batch,actor:receiver}),/sender_approval_required/);
 const result=s.execute({id:batch,actor:sender});
 assert.equal(result.transfers.length,150);assert.equal(result.transfers[0].recipient,addr(0));
 assert.equal(s.title(id(0)).owner,addr(0));assert.equal(s.title(id(0)).sponsor,sender);assert.equal(s.title(id(0)).weight,3);
 assert.equal(s.title(id(0)).revision,1);assert.deepEqual(s.execute({id:batch,actor:sender}),result);
});
test('a stale sibling approval or a newly ineligible wallet never partially assigns',t=>{
 const {s,approve,blockedRecipients}=setup(t);
 const both=approve();blockedRecipients.add(other);
 assert.throws(()=>s.execute({id:both,actor:sender}),/recipient_ineligible/);
 assert.equal(s.title(id(0)).owner,sender);assert.equal(s.title(id(1)).owner,sender);
 const first=approve([{lot:id(0),recipient:receiver,revision:0}]);s.execute({id:first,actor:sender});
 blockedRecipients.clear();
 assert.throws(()=>s.execute({id:both,actor:sender}),/stale_owner_or_revision/);
 assert.equal(s.title(id(1)).owner,sender);
});
test('capacity, existing sale lock and expiry are checked at assignment',t=>{
 const {db,s,approve,advance}=setup(t,{cap:1});
 const atCap=approve([0,1].map(i=>({lot:id(i),recipient:receiver,revision:0})));
 assert.throws(()=>s.execute({id:atCap,actor:sender}),/recipient_capacity/);
 const batch=approve();
 db.prepare('UPDATE fixture_titles SET blocked=1 WHERE id=?').run(id(1));
 assert.throws(()=>s.execute({id:batch,actor:sender}),/conflicting_lot_operation/);
 db.prepare('UPDATE fixture_titles SET blocked=0 WHERE id=?').run(id(1));
 advance(600000);
 assert.throws(()=>s.execute({id:batch,actor:sender}),/approval_expired/);
 assert.equal(s.title(id(0)).owner,sender);assert.equal(s.title(id(1)).owner,sender);
});
test('a write error after the first lot leaves all titles and the commit journal unchanged',t=>{
 const {db,s,approve}=setup(t),batch=approve();
 db.exec("CREATE TRIGGER fail_after_first BEFORE INSERT ON fixture_transfers WHEN NEW.lot='CEDAR-0002' BEGIN SELECT RAISE(ABORT,'fixture_abort'); END");
 assert.throws(()=>s.execute({id:batch,actor:sender}),/fixture_abort/);
 assert.equal(s.title(id(0)).owner,sender);assert.equal(s.title(id(1)).owner,sender);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM fixture_transfers').get().n,0);
 db.exec('DROP TRIGGER fail_after_first');
 assert.equal(s.execute({id:batch,actor:sender}).transfers.length,2);
});
