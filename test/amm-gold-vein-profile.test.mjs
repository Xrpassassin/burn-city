import assert from 'node:assert/strict';
import {verifiedGoldFraction,goldCoreRadiusFraction,towerHelixRadius,towerStreamTaper,towerStreamOpacity,easeProfile,towerSpiralLane,towerJunctionGradient,towerJunctionOpacity} from '../client/js/amm-gold-vein-profile.mjs';
assert.equal(verifiedGoldFraction(null),0);
assert.equal(verifiedGoldFraction(undefined),0);
assert.equal(verifiedGoldFraction(NaN),0);
assert.equal(verifiedGoldFraction(-.05),0);
assert.equal(verifiedGoldFraction(1.001),0,'unverified/out-of-range data is never treated as 100% locked');
assert.equal(verifiedGoldFraction(.92),.92);
assert.equal(goldCoreRadiusFraction(0),0);
assert(Math.abs(goldCoreRadiusFraction(.25)-.44)<1e-8,'25% verified lock yields half the 100% bar radius');
assert(Math.abs(goldCoreRadiusFraction(1)-.88)<1e-8,'100% always leaves an activity-colour sheath');
for(let i=0;i<=100;i++){
 const q=i/100,r=goldCoreRadiusFraction(q);
 assert(r>=0&&r<=.88);
 if(i>0)assert(r>goldCoreRadiusFraction((i-1)/100),'more verified LP permanently locked must always widen the gold bar');
}
assert(goldCoreRadiusFraction(.99)>goldCoreRadiusFraction(.5),'relative LP share rather than raw token amount drives width');
assert(Math.abs(easeProfile(0))<1e-8&&Math.abs(easeProfile(1)-1)<1e-8);
const towerRadius=4.5,safe=3.75,results=[...Array(101)].map((_,i)=>towerHelixRadius(towerRadius,safe,i/100));
assert.equal(results[0],towerRadius);
assert(results.every(v=>v>=safe+.12-1e-8&&v<=towerRadius+1e-8),'spiral does not intersect the structure');
assert(results.every((v,i)=>i===0||v<=results[i-1]+1e-8),'spiral settles smoothly toward the wall');
assert(Math.abs(results[0]-results[1])<.00001,'no abrupt radial kink where the bridge connects');
assert(Math.abs(results[99]-results[100])<.001,'the final approach settles at the face');
const taper=[...Array(101)].map((_,i)=>towerStreamTaper(i/100));
const fade=[...Array(101)].map((_,i)=>towerStreamOpacity(i/100));
assert.equal(taper[0],1);assert(Math.abs(taper[100]-.34)<1e-8);
assert.equal(fade[0],1);assert.equal(fade[100],0);
assert(taper.every((v,i)=>i===0||v<=taper[i-1]+1e-8));
assert(fade.every((v,i)=>i===0||v<=fade[i-1]+1e-8));
assert(taper.every(v=>v>=.34-1e-8),'a shrinking gold core is still visible before it fades');
console.log('AMM gold bars: verified LP percentage, conservative unknowns, tangent-safe tower approach and smooth fade passed');

for(let i=1;i<=100;i++){
 const lane=towerSpiralLane(i);
 assert(lane.turns>=1,'every AMM must wrap its connected tower at least once');
 assert(lane.radialOffset>=0,'no wrap lane may pierce its building');
 assert(lane.radialOffset<7,'even 100 connections should not create a giant starburst');
 if(i>1)assert.notDeepEqual([lane.ring,lane.layer],[towerSpiralLane(i-1).ring,towerSpiralLane(i-1).layer]);
}
assert.equal(towerSpiralLane(1).radialOffset,0);
assert.equal(towerSpiralLane(7).layer,1,'beyond the former 6-spiral cap gets a second layer');
assert.equal(towerJunctionGradient(0),0);
assert.equal(towerJunctionGradient(1),1);
assert.equal(towerJunctionOpacity(.85,.22,0),.85,'seam starts with the EXACT rail shell alpha');
assert.equal(towerJunctionOpacity(.95,.45,0),.95,'inner core starts with the EXACT rail core alpha');
assert.equal(towerJunctionOpacity(.85,.22,1),0,'tower seam fades away at the tail');
const gs=Array.from({length:101},(_,i)=>towerJunctionGradient(i/100));
assert(gs.every((v,i)=>i===0||v>=gs[i-1]),'gradient must be monotone and free of steps');
assert(gs.every(v=>v>=0&&v<=1));
assert(Math.abs(gs[1]-gs[0])<.01,'junction gradient has a smooth start');
assert(Math.abs(gs[30]-gs[31])<.01,'junction gradient reaches plateau smoothly');
console.log('AMM endpoint lanes and bridge-to-tower gradient acceptance passed');

// Qualification is independent of the factual verified percentage and the
// strict forever plaque. All amount tests are two-sided XRP-equivalent TVL.
const {goldRailEligibility,railValuationSnapshot,freshRailValuation,isFreshRailSwap,railSwapPulse}=await import('../client/js/amm-gold-vein-profile.mjs');
const now=1770000000000, p={a:'XRP',b:'BURN',amm:'rA',tvl_xrp:10000,tvl_priced:true,tvl_verified_at:now};
const record=(pct,extra={})=>({status:'verified',amm:p.amm,locked_pct:pct,t_ms:now,...extra});
const val=(pool=p,extra={})=>railValuationSnapshot({live:true,ts:new Date(now).toISOString(),pools:[pool],...extra});
const g=(pct,pool=p,extra={})=>goldRailEligibility(pool,record(pct,extra),now,false,val(pool));
assert.equal(g(25).eligible,true);
assert.equal(g(25).lockedXrp,2500);
assert.equal(g(24.99).eligible,false);
assert.ok(Math.abs(g(24.99).share-.2499)<1e-12);
assert.equal(g(24.99).goldShare,0);
assert.equal(g(15,{...p,tvl_xrp:20000}).eligible,true);
assert.equal(g(14.99,{...p,tvl_xrp:20000}).eligible,false);
assert.equal(g(100,{...p,tvl_xrp:2499.99}).eligible,false);
assert.equal(g(100,{...p,tvl_xrp:2500}).eligible,true);
assert.equal(g(94.99).forever,false);
assert.equal(g(95,{...p,tvl_xrp:5000}).forever,true);
assert.equal(g(100,{...p,tvl_xrp:4999.99}).forever,false);
assert.equal(g(100,{...p,gone:true}).eligible,false);
assert.equal(g(100,{...p,tvl_priced:false}).eligible,false);
assert.equal(g(100,{...p,a:'IMM',tvl_priced:undefined}).eligible,false);
assert.equal(g(100,{...p,a:'IMM',tvl_priced:true}).eligible,true);
assert.equal(g(100,{...p,tvl_xrp:Infinity}).eligible,false);
assert.equal(g(100,{...p,tvl_xrp:'10000'}).eligible,false);
for(const bad of [null,NaN,Infinity,-1,101,'100'])assert.equal(g(bad).verified,false);
for(const extra of [{status:'partial'},{status:'unverified'},{amm:'rElse'},{t_ms:now+1000},{t_ms:now-21600001}])assert.equal(g(100,p,extra).eligible,false);
assert.equal(g(100,p,{t_ms:now-21600000}).eligible,true);
assert.equal(goldRailEligibility(p,{...record(100),t_ms:undefined,ts:'fixture'},now,true).eligible,true);
assert.equal(goldRailEligibility(p,{...record(100),t_ms:undefined,ts:'fixture'},now).eligible,false);
assert.equal(goldRailEligibility(p,record(100),now,false,val(p,{live:false})).eligible,false);
assert.equal(goldRailEligibility(p,record(100),now,false,val(p,{warming:true})).eligible,false);
assert.equal(goldRailEligibility(p,record(100),now,false,val(p,{warming:"true"})).eligible,false);
for(const valuation of [null,val(p,{ts:'garbled'}),val(p,{ts:new Date(now-1800001).toISOString()}),val(p,{ts:new Date(now+1).toISOString()}),val(p,{pools:{}}),val(p,{pools:{rA:{tvl_xrp:p.tvl_xrp}}}),val({...p,tvl_xrp:9999})]){
 const r=goldRailEligibility(p,record(100),now,false,valuation);assert.equal(r.eligible,false);assert.equal(r.lockedXrp,null);assert.equal(r.share,1,'factual fresh permanent share remains visible even when pricing cannot qualify');
}
assert.equal(freshRailValuation(p,val(p,{pools:{rA:{tvl_xrp:10000,tvl_priced:true,tvl_verified_at:now}}}),now),true);
const atOld={...p,tvl_verified_at:now-1800000};
assert.equal(freshRailValuation(atOld,val(atOld,{ts:new Date(now-1800000).toISOString()}),now),true);
for(const stamp of [null,undefined,now-7200001,now+1,'old']){
 const q={...p,tvl_verified_at:stamp},r=g(100,q);assert.equal(r.eligible,false);assert.equal(r.share,1);
}
assert.equal(g(100,{...p,tvl_verified_at:now-7200000}).eligible,true);
assert.equal(goldRailEligibility(p,record(100),now,false,val({...p,tvl_verified_at:now-1})).eligible,false);
assert.equal(g(10,p,{time_locked_pct:90}).eligible,false);
const swap={type:'trade',pool:p,hash:'A'.repeat(64),xrp:0.01,from:'XRP',to:'BURN',when:now-1,validated:true};
assert.equal(isFreshRailSwap(swap,p,now),true,'small validated swap activates the same pulse as larger trade');
assert.equal(isFreshRailSwap({...swap,validated:false,relay:1},p,now),true);
for(const extra of [{type:'lock'},{from:null},{to:null},{to:'DOGE'},{pool:{...p,amm:'rOther'}},{xrp:0},{xrp:Infinity},{hash:'demo'},{validated:false},{demo:1},{replay:1},{when:now-30001},{when:now+2001}])
 assert.equal(isFreshRailSwap({...swap,...extra},p,now),false);
assert.equal(railSwapPulse(10,undefined),0);assert.equal(railSwapPulse(10,11),0);assert.equal(railSwapPulse(10,10),0);assert.ok(Math.abs(railSwapPulse(10.08,10)-1)<1e-9);assert.equal(railSwapPulse(11,10),0);
for(let i=0;i<100;i++){const v=railSwapPulse(i/100,0);assert.ok(v>=0&&v<=1);}
console.log('Gold rail absolute + relative eligibility, fresh-only certification, truthful below-threshold share, bounded exact live-swap pulse passed');
