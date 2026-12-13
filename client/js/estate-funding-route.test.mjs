import test from 'node:test';
import assert from 'node:assert/strict';
import {estateFundingRoute,estatePayoutRoute} from './estate-funding-route.mjs';

const v4={capitalAllocationPolicy:{version:3,imgRlusdBps:9900,operatingReserveBps:100},imgRlusdFundingEnabled:false,
 monthlyPlan:{enabled:true,policyV4:{enabled:true,startedMs:1794801218121,splitBps:{imgPlx:9000,imgXrp:500,imgRlusd:500},polluxPayoutsEnabled:true,polluxXrp:{payoutAsset:'img'}}}};
test('the enabled split takes precedence over a v3 base policy or a disabled legacy worker',()=>{
 assert.match(estateFundingRoute(v4),/1% is set aside.*90% IMG\/PLX, 5% IMG\/XRP, and 5% IMG\/RLUSD/);
 assert.match(estateFundingRoute(v4),/not proof/);
 assert.match(estatePayoutRoute(v4),/normally converted to IMG/);
 const other=structuredClone(v4);other.monthlyPlan.policyV4.splitBps={imgPlx:7000,imgXrp:2000,imgRlusd:1000};
 assert.match(estateFundingRoute(other),/70% IMG\/PLX, 20% IMG\/XRP, and 10% IMG\/RLUSD/);
});
test('missing current v3 route or inconsistent splits do not invent allocations',()=>{
 assert.match(estateFundingRoute(null),/could not be verified/);
 assert.match(estateFundingRoute({capitalAllocationPolicy:v4.capitalAllocationPolicy}),/could not be verified/);
 const bad=structuredClone(v4);bad.monthlyPlan.policyV4.splitBps.imgPlx=8000;
 assert.match(estateFundingRoute(bad),/could not be verified/);
 assert.doesNotMatch(estatePayoutRoute(null),/converted to IMG/);
});
