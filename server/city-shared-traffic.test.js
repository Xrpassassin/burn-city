'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {makeSharedTraffic,checkedMovingRoute}=require('./city-shared-traffic');
const {ensure}=require('./city-blockers');
const {indexBoxes,publicLayout}=require('../client/js/city-layout-core.mjs');
test('actual authored loop and conservative sedan footprint clear of buildings, shops and curb bays',()=>{
 const layout=ensure().full;assert.equal(checkedMovingRoute(layout),true);
 assert.equal(Object.hasOwn(publicLayout(layout),'streets'),false,'no new public fight-layout payload');
 assert.equal(checkedMovingRoute({...layout,streets:[]}),false);
 assert.equal(checkedMovingRoute({...layout,streets:[...layout.streets,{type:'line',a:{x:0,z:0},b:{x:0,z:60}}]}),false,'no traffic preview through a new junction');
 const boxes=[...layout.boxes,{x:38.75,z:0,hx:1,hz:1}];
 assert.equal(checkedMovingRoute({...layout,index:indexBoxes(boxes)}),false,'static route must fail closed if blocked');
});
test('dedicated moving row changes only with authoritative clock, bounded payload, fail-closed layout',()=>{
 let mark=0,valid=true,layout={v:1};const a=makeSharedTraffic(()=>mark++,{view:()=>layout,validate:()=>valid,now:1000});
 const initial=a.snapshot()[0];assert.equal(initial[0],'xrp-courier-1');assert.equal(initial[4],1);
 a.tick(1000);assert.equal(mark,1);
 a.tick(1333);const moving=a.snapshot()[0];assert.ok(moving[2]>initial[2]);assert.equal(moving[4],2);
 assert.ok(Buffer.byteLength(JSON.stringify({movingTraffic:[moving]}))<100);
 a.snapshot()[0][1]=999;assert.deepEqual(a.snapshot()[0],moving);
 a.tick(1200);assert.equal(mark,2,'time never goes backwards');
 valid=false;layout={v:2};a.tick(1666);assert.deepEqual(a.snapshot(),[]);assert.equal(mark,3);
 a.tick(2000);assert.equal(mark,3);
 valid=true;layout={v:3};a.tick(2333);assert.ok(a.snapshot()[0][4]>moving[4]);
});
