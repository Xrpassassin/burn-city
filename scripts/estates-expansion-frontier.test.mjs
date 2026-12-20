import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextCedarSurvey} from '../client/js/estates-expansion-frontier.mjs';
import {buildEstateExpansion, ESTATE_BLOCK_CAP} from '../client/js/estates-expansion-layout.mjs';

const plan = trailer => buildEstateExpansion({released:{trailer}});
function overlap(a,b) {
  return Math.abs(a.position.x-b.position.x) < (a.dimensions.width+b.dimensions.width)/2 &&
         Math.abs(a.position.z-b.position.z) < (a.dimensions.depth+b.dimensions.depth)/2;
}

test('Cedar growth appends unique lots, preserves roads and homes and joins public collectors', () => {
  let total=160;
  while(total<1000){
    const survey=nextCedarSurvey(total,0,Math.min(150,1000-total));
    const old=plan(total),next=plan(survey.proposedTotal);
    assert.equal(survey.status,'survey-only');
    assert.equal(survey.parcelIds.length,survey.added);
    assert.deepEqual(next.properties.slice(0,old.properties.length),old.properties);
    assert.deepEqual(next.lots.slice(0,old.lots.length),old.lots);
    assert.deepEqual(next.connectorRoads,old.connectorRoads);
    old.blocks.forEach((b,i)=>{
      const after=next.blocks[i];
      assert.deepEqual(b.cedar.roads,after.cedar.roads);
      assert.deepEqual(b.cedar.turnarounds,after.cedar.turnarounds);
      for(const driveway of b.cedar.driveways)
        assert.deepEqual(driveway,after.cedar.driveways.find(d=>d.propertyId===driveway.propertyId));
    });
    for(const b of next.blocks.slice(survey.firstBlockIndex)){
      if(b.index<4)continue;
      const north=next.blocks[b.index-4].cedar.roads.find(r=>r.id==='collector');
      const south=b.cedar.roads.find(r=>r.id==='collector');
      assert.deepEqual(south.points.at(-1),north.points[0]);
      assert.ok(next.isWalkable(south.points.at(-1).x,south.points.at(-1).z,1));
    }
    const ids=new Set();
    next.lots.forEach((a,i)=>{
      assert.ok(!ids.has(a.propertyId));ids.add(a.propertyId);
      for(let j=i+1;j<next.lots.length;j++) assert.ok(!overlap(a,next.lots[j]));
    });
    assert.equal(next.nearbyBlocks({x:0,z:-400},{radius:20000}).length,ESTATE_BLOCK_CAP);
    total=survey.proposedTotal;
  }
  assert.equal(total,1000);
});
test('no survey when land suffices or cap cannot accommodate the shortfall',()=>{
  assert.equal(nextCedarSurvey(160,12,12),null);
  assert.equal(nextCedarSurvey(999,0,2),null);
  assert.equal(nextCedarSurvey(1000),null);
  assert.throws(()=>nextCedarSurvey(160,0,151));
  assert.throws(()=>nextCedarSurvey(160,151,1));
  const survey=nextCedarSurvey(160,0,150);
  assert.equal(survey.proposedTotal,330);
  assert.equal(survey.parcelIds[0],'trailer-0161');
  assert.ok(Object.isFrozen(survey.parcelIds));
});
