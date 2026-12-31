// Test-only evidence gate for the matched native airport tower grade.
// Raw direct rendering is the material isolation oracle. The compositor
// can diffuse tiny changes over many pixels; count is diagnostic, not a
// substitute for checking their magnitude and exact same-state repeatability.
import assert from 'node:assert/strict';
export function assertTowerSpatialScope(report){
  assert.ok(Number.isSafeInteger(report.width)&&report.width>0&&
    Number.isSafeInteger(report.height)&&report.height>0,'actual measured frame');
  for(const state of [report,report.raw]){
    for(const key of ['totalChanged','insideChanged','outsideChanged','outsideMax','outsideGt1','outsideGt2']){
      assert.ok(Number.isSafeInteger(state[key])&&state[key]>=0,key+' is measured');
    }
    assert.equal(state.totalChanged,state.insideChanged+state.outsideChanged);
    assert.ok(state.totalChanged<=report.width*report.height);
    assert.ok(state.outsideGt2<=state.outsideGt1&&state.outsideGt1<=state.outsideChanged);
    assert.ok(state.outsideMax<=255);
  }
  assert.equal(report.raw.outsideChanged,0,'strict raw material scope');
  assert.equal(report.raw.outsideMax,0);
  assert.equal(report.raw.outsideGt1,0);
  assert.equal(report.raw.outsideGt2,0);
  assert.ok(report.raw.insideChanged>100&&report.insideChanged>100,'actual local visible change');
  assert.ok(report.outsideMax<=1&&report.outsideGt1===0&&report.outsideGt2===0,'no composite channel change beyond one 8-bit LSB outside projected tower');
}
export function assertTowerRepeats(report){
  for(const name of ['compositeGraded','compositeUngraded','rawGraded','rawUngraded'])
    assert.equal(report.repeats?.[name],true,'exact same-state repeated RGBA '+name);
}
