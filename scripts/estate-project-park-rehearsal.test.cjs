'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {rehearsePark,samplePark}=require('./estate-project-park-rehearsal.cjs');
const amounts=p=>Object.fromEntries(p.allocations.map(a=>[a.wallet,a.units]));

test('one gift moves only one stable title; delayed credit still belongs to the old owner',()=>{
 const fixture=samplePark(),out=rehearsePark(fixture),{sponsor,lots}=fixture,{recipient}=fixture.events[0];
 assert.equal(out.executionEnabled,false);
 assert.equal(out.parkSponsor,sponsor,'park branding does not move with title');
 assert.deepEqual(out.lots.map(l=>[l.propertyId,l.acct,l.weight]),[[lots[0],recipient,3],[lots[1],sponsor,1]]);
 assert.equal(out.plans[0].processedAt,60);
 assert.deepEqual(amounts(out.plans[0]),{[sponsor]:'4000'});
 assert.deepEqual(amounts(out.plans[1]),{[sponsor]:'2000',[recipient]:'2000'});
 assert.deepEqual(amounts(out.plans[2]),{[sponsor]:'1000',[recipient]:'3000'});
 assert.deepEqual(out.plans.map(p=>p.totalWeight),['2','2','4']);
});

test('verified upgrade weight follows the property, not its sponsor',()=>{
 const f=samplePark(),{recipient}=f.events[0];
 f.events.unshift({kind:'upgradeSettled',at:5,propertyId:f.lots[0],owner:f.sponsor,drops:'3000000'});
 const out=rehearsePark(f);
 assert.deepEqual(out.plans[1].snapshot[0],{propertyId:f.lots[0],acct:recipient,weight:2});
});

test('receipt replays, duplicate lot IDs, ambiguous ordering and wrong-wallet acceptance fail closed',()=>{
 const f=samplePark();
 assert.throws(()=>rehearsePark({...f,lots:[f.lots[0],f.lots[0]]}),/duplicate_lot/);
 assert.throws(()=>rehearsePark({...f,receipts:[...f.receipts,{...f.receipts[0],at:70}]}),/duplicate_or_invalid_receipt/);
 assert.throws(()=>rehearsePark({...f,receipts:[...f.receipts,{...f.receipts[0],at:20}]}),/ambiguous/);
 assert.throws(()=>rehearsePark({...f,events:[{...f.events[0],acceptingWallet:f.sponsor}]}),/recipient_did_not_accept/);
 assert.throws(()=>rehearsePark({...f,events:[...f.events,{...f.events[0],at:25}]}),/stale_owner/);
});

test('prior owner cannot improve payout weight after giving away the trailer; zero receipts pay zero',()=>{
 const f=samplePark();
 assert.throws(()=>rehearsePark({...f,events:[f.events[0],{...f.events[1],owner:f.sponsor}]}),/stale_owner/);
 const out=rehearsePark({...f,receipts:[{...f.receipts[0],units:'0'}]});
 assert(Object.values(amounts(out.plans[0])).every(v=>v==='0'));
});
