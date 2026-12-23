import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectEstateLots,estimateEstateCart,BULK_MAX} from './estates-bulk-cart.mjs';
const lot=(tier,n,released=true)=>({tier,id:tier+'-'+String(n).padStart(n<11?2:4,'0'),district:tier,released});
const tiers=[{id:'trailer',price:3,shareUnits:1},{id:'starter',price:75,shareUnits:25},{id:'family',price:150,shareUnits:50},{id:'mansion',price:300,shareUnits:100}];
test('1,000 released trailers remain browsable; a 150-trailer cart estimates 450 XRP',()=>{
 const lots=Array.from({length:1000},(_,i)=>lot('trailer',i+1)).reverse();
 const s=selectEstateLots(lots,{tier:'trailer',quantity:150});
 assert.equal(s.ids[0],'trailer-01');assert.equal(s.ids[149],'trailer-0150');
 const q=estimateEstateCart(lots,tiers,s.ids);
 assert.equal(selectEstateLots(lots,{tier:'trailer',quantity:151}).error,'invalid_selection');
 assert.equal(selectEstateLots(lots,{mode:'all-district',district:'trailer'}).error,'selection_too_large');
 assert.equal(estimateEstateCart(lots,tiers,[...s.ids,'trailer-0151']).error,'invalid_cart');
 assert.equal(q.totalDrops,'450000000');assert.equal(q.totalXrp,'450');assert.equal(q.shareUnits,'150');assert.equal(q.estimateOnly,true);
});
test('all homes respects availability, ignores unreleased generation and excludes trailers/apartments',()=>{
 const lots=[lot('starter',1),lot('family',1),lot('mansion',1,false),lot('trailer',1),lot('apartment',1)];
 assert.deepEqual(selectEstateLots(lots,{mode:'all-homes'},['family-01']),{ok:true,ids:['starter-01']});
 assert.deepEqual(selectEstateLots(lots,{tier:'mansion',quantity:1}),{ok:false,error:'insufficient_available',available:0});
 assert.deepEqual(selectEstateLots(lots,{mode:'all-district',district:'family'}),{ok:true,ids:['family-01']});
});
test('duplicate/stale IDs, unsupported selections, and huge carts do not create partial selections',()=>{
 const same=lot('family',1);
 assert.equal(selectEstateLots([same,same],{tier:'family'}).error,'catalog_conflict');
 assert.equal(selectEstateLots([same],{tier:'family',quantity:2}).error,'insufficient_available');
 assert.equal(estimateEstateCart([same],tiers,[same.id,same.id]).error,'invalid_cart');
 assert.equal(estimateEstateCart([lot('mansion',1,false)],tiers,['mansion-01']).error,'unavailable_lot');
 assert.equal(selectEstateLots([],{tier:'trailer',quantity:BULK_MAX+1}).error,'invalid_selection');
});

test('grandfathered cabin IDs count as starter homes without renaming them',()=>{
 const cabins=[{id:'cabin-01',tier:'starter',released:true},{id:'cabin-02',tier:'starter',released:true}];
 const selection=selectEstateLots(cabins,{mode:'all-homes'});
 assert.deepEqual(selection,{ok:true,ids:['cabin-01','cabin-02']});
 assert.equal(estimateEstateCart(cabins,tiers,selection.ids).totalXrp,'150');
});
