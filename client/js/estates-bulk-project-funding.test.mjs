import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEV_MIN_XRP,readEstateDevSpend,reviewEstateProjectFunding as review} from './estates-bulk-project-funding.mjs';
const buyer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',issuer='r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59';
const receipt=(char,amountDrops,extra={})=>({buyer,kind:'primary',state:'settled',currency:'XRP',validated:true,hash:char.repeat(64),amountDrops,...extra});
const opts={count:1,plannedDrops:'75000000',issuer,currency:'DEV',route:'request_project_token',acknowledged:true};

test('the proposed threshold is verified spend, not the number of lots',()=>{
 assert.equal(DEV_MIN_XRP,75);
 for(const [count,plannedDrops] of [[1,'75000000'],[25,'75000000']]){
  const p=review({count,plannedDrops});assert.equal(p.ok,true);assert.equal(p.route,'xrp');
  assert.equal(p.meetsDevMinimum,false);assert.equal(p.wouldMeetDevMinimum,true);assert.equal(p.roleGranted,false);
 }
 assert.equal(review({count:24,plannedDrops:'72000000'}).wouldMeetDevMinimum,false);
 assert.equal(review({count:1,plannedDrops:'74999999'}).wouldMeetDevMinimum,false);
});

test('existing settled receipts qualify cumulatively without buying again',()=>{
 const first=receipt('A','45000000'),second=receipt('C','30000000');
 const rows=[first,second,{...first,hash:first.hash.toLowerCase()},
  receipt('B','30000000',{kind:'upgrade'}),receipt('D','30000000',{state:'pending'}),
  receipt('E','30000000',{kind:'resale'}),receipt('F','30000000',{buyer:issuer}),
  receipt('1','30000000',{state:'refunded'}),receipt('2','30000000',{validated:false})];
 assert.equal(readEstateDevSpend(buyer,rows),'75000000');
 assert.equal(readEstateDevSpend(buyer,[...rows,{...first,amountDrops:'1'}]),null);
 assert.equal(review({count:0,settledPrimaryDrops:'75000000'}).meetsDevMinimum,true);
});

test('a payout token request is separate and requires prior settlement, not a cart',()=>{
 const payout={...opts,route:'request_payout_token'};
 assert.equal(review(payout).error,'minimum_not_met');
 const past={...payout,count:0,plannedDrops:'0',settledPrimaryDrops:'75000000'};
 const a=review(past);assert.deepEqual(a.asset,{issuer,currency:'DEV'});
 assert.equal(a.approvalGranted,false);assert.equal(a.roleGranted,false);assert.equal(a.previewOnly,true);
 assert.equal('plannedNetSplitBps' in a,false);
 assert.equal(review({...past,acknowledged:false}).error,'review_required');
});

test('an optional payment token request never grants approval',()=>{
 assert.equal(review({...opts,plannedDrops:'74999999'}).error,'minimum_not_met');
 assert.equal(review({...opts,issuer:'bad'}).error,'invalid_asset');
 assert.equal(review({...opts,currency:'XRP'}).error,'invalid_asset');
 assert.equal(review({...opts,currency:'0'.repeat(40)}).error,'invalid_asset');
 assert.equal(review({...opts,acknowledged:false}).error,'review_required');
 const a=review(opts);assert.deepEqual(a.asset,{issuer,currency:'DEV'});
 assert.equal(a.previewOnly,true);assert.equal(a.approvalGranted,false);assert.equal(a.roleGranted,false);
 assert.equal(Object.values(a.plannedNetSplitBps).reduce((a,b)=>a+b,0),10000);
});
