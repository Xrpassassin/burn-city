import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEV_BATCH_MIN,reviewEstateProjectFunding as review} from './estates-bulk-project-funding.mjs';
const issuer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const opts={count:DEV_BATCH_MIN,issuer,currency:'DEV',route:'request_project_token',acknowledged:true};
test('XRP stays the default without an issuer and a preview never grants a role',()=>{
 for(const count of [1,24,25,150]){
  const p=review({count,issuer:'irrelevant'});assert.equal(p.ok,true);assert.equal(p.route,'xrp');
  assert.equal(p.meetsDevMinimum,count>=25);assert.equal(p.roleGranted,false);
  assert.equal('asset' in p,false);
 }
});
test('an optional request needs the minimum, exact asset fields, and acknowledgment',()=>{
 assert.equal(review({...opts,count:24}).error,'minimum_not_met');
 assert.equal(review({...opts,issuer:'bad'}).error,'invalid_asset');
 assert.equal(review({...opts,currency:'XRP'}).error,'invalid_asset');
 assert.equal(review({...opts,currency:'0'.repeat(40)}).error,'invalid_asset');
 assert.equal(review({...opts,acknowledged:false}).error,'review_required');
 const a=review(opts);assert.deepEqual(a.asset,{issuer,currency:'DEV'});
 assert.equal(a.previewOnly,true);assert.equal(a.approvalGranted,false);assert.equal(a.roleGranted,false);
 assert.equal(Object.values(a.plannedNetSplitBps).reduce((a,b)=>a+b,0),10000);
});
