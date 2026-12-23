import test from 'node:test';
import assert from 'node:assert/strict';
import {planEstateLotDressing} from './estates-lot-dressing.mjs';
import {ESTATE_KIT_YARD} from './estates-kit-models.mjs';

const specs=[['trailer',6,5],['apartment',7,8],['starter',8,7],['family',10,9],['mansion',13,11],['cabin',6,5]];
const fixture=(tier,w,d,id=tier)=>({
 id:'lot-'+id,propertyId:id,tier,position:{x:35,y:.15,z:-21},
 dimensions:{width:20,depth:18},buildingFootprint:{width:w,depth:d,height:5}
});
const walk=lot=>lot.position.x+(lot.tier==='apartment'?0:-(lot.buildingFootprint.width-.6)*.24);
const path=p=>p.id.startsWith('path');
const fence=p=>p.id.startsWith('fence');
test('street upgrades are cumulative for six archetypes, including on low graphics',()=>{
 const finalMarkers=new Set();
 for(const low of [false,true])for(const [tier,w,d] of specs){
  const lot=fixture(tier,w,d);
  const basic=planEstateLotDressing(lot,{low});
  assert.deepEqual(planEstateLotDressing(lot,{low,level:5,upgradeIds:['porch-lights']}),basic,'unowned lot stays baseline');
  assert.deepEqual(planEstateLotDressing(lot,{low,owned:true,level:'5'}),basic,'bad level stays baseline');
  let prior=basic;
  for(let level=1;level<=5;level++){
   const props=planEstateLotDressing(lot,{low,owned:true,level});
   assert(props.length>prior.length,tier+' level '+level+' adds detail');
   for(const part of prior)assert(props.some(next=>JSON.stringify(part)===JSON.stringify(next)),tier+' retains the previous stage');
   assert(props.some(p=>p.step===level));
   assert(props.every(p=>ESTATE_KIT_YARD.includes(p.id)&&Math.abs(p.x-lot.position.x)<10&&p.z-lot.position.z<9));
   assert(props.every(p=>path(p)?p.x===walk(lot):Math.abs(p.x-walk(lot))>=1.95),'clear entry lane');
   prior=props;
  }
  for(const p of prior.filter(p=>p.step===5))finalMarkers.add(p.id);
 }
 assert(finalMarkers.size>=4,'tier-specific finishes');
});

test('confirmed paid specialty pieces keep their reserved space and addresses stay deterministic',()=>{
 const lot=fixture('starter',8,7,'starter-03');
 const flags={owned:true,level:5,upgradeIds:['porch-lights','privacy-fence','flower-garden']};
 const installed=planEstateLotDressing(lot,flags);
 assert(installed.length>0);
 assert(installed.every(p=>!path(p)&&!fence(p)&&!p.id.startsWith('flower')));
 assert(installed.some(p=>p.step===2),'light planting still develops when authored beds are installed');
 assert.deepEqual(planEstateLotDressing(lot,flags),installed);
 assert.notDeepEqual(planEstateLotDressing(fixture('starter',8,7,'starter-04'),flags),installed);
 assert.deepEqual(planEstateLotDressing({}),[]);
});
