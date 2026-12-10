'use strict';
const test = require('node:test');
const {equal, deepEqual, throws} = require('node:assert/strict');
const {plan} = require('./plan.cjs');

function fixture(city='solara', chain='solana', native='SOL') {
  return {
    city, inventoryUnits:'1000',
    policy:{approved:true,liquidityBps:2500,reserveBps:1000},
    pool:{chain,native,approvedFixture:true,nativeUnits:'3',pairedUnits:'2',minNativeUnits:'10'},
    receipts:[{city,chain,native,finalized:true,tx:'fixture-1',gross:'1000',fees:'25',refunds:'100'}],
  };
}

test('nets fees and refunds before rounding reserve and calculating pool inventory',()=>{
  deepEqual(plan(fixture()),{chain:'solana',native:'SOL',count:1,reservedUnits:'88',budgetUnits:'196',status:'review_only',pairedRequiredUnits:'131'});
});
test('Sui batches remain denominated in SUI; BURN City is out of scope',()=>{
  equal(plan(fixture('suiren','sui','SUI')).native,'SUI');
  equal(plan(fixture('burn','xrpl','XRP')).status,'city_out_of_scope');
});
test('no approved allocation, no plan',()=>{
  const f=fixture();
  equal(plan({...f,policy:undefined}).status,'policy_unset');
});
test('pending rows do not fund liquidity',()=>{
  const f=fixture();
  f.receipts[0].finalized=false;
  equal(plan(f).status,'below_batch_minimum');
  equal(plan(f).budgetUnits,'0');
});
test('wrong city, chain or asset cannot count',()=>{
  for (const change of [{city:'suiren'},{chain:'sui'},{native:'WSOL'}]){
    const f=fixture();
    Object.assign(f.receipts[0],change);
    equal(plan(f).status,'receipt_route_mismatch');
  }
  const f=fixture();
  f.pool.chain='sui';
  equal(plan(f).status,'pool_mismatch');
});
test('duplicate receipts and over-refunds stop the batch',()=>{
  const f=fixture();
  equal(plan({...f,receipts:[...f.receipts,...f.receipts]}).status,'duplicate_or_missing_receipt');
  f.receipts[0].refunds='1000';
  equal(plan(f).status,'unreconciled_receipt');
});
test('inventory shortage queues review rather than buying tokens',()=>{
  const f=fixture();
  const row=plan({...f,inventoryUnits:'130'});
  equal(row.status,'inventory_shortfall');
  equal(row.pairedRequiredUnits,'131');
});
test('fractions and unsafe JS numeric inputs are rejected',()=>{
  for(const bad of ['1.1', Number.MAX_SAFE_INTEGER+1]){
    const f=fixture();
    f.receipts[0].gross=bad;
    throws(()=>plan(f),/invalid base units/);
  }
});
