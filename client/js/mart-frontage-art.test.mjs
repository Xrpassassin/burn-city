import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAIN_STREET_WALLS} from './walk-in-shop-core.mjs';
import {MART_FRONTAGE,martFrontageEnabled,martFrontageBoxes} from './mart-frontage-art.mjs';

const bounds=b=>b.slice(0,3).map((w,i)=>[b[3+i]-w/2,b[3+i]+w/2]);
const inRange=(lo,hi,a,b)=>lo>=a-1e-8&&hi<=b+1e-8;
test('only existing XRPL BURN MART gets the default finish, with rollback',()=>{
  assert.equal(martFrontageEnabled(new URLSearchParams(),'xrpl','mart'),true);
  assert.equal(martFrontageEnabled(new URLSearchParams('martfrontage=0'),'xrpl','mart'),false);
  for(const scene of ['solana','sui','base']) assert.equal(martFrontageEnabled(new URLSearchParams(),scene,'mart'),false);
  for(const id of ['coffee','smoke','disp','arcade']) assert.equal(martFrontageEnabled(new URLSearchParams(),'xrpl',id),false);
});
test('all static detail stays inside original frontage height, roof and awning bounds',()=>{
  const b=martFrontageBoxes();
  assert.deepEqual(b,martFrontageBoxes());
  assert.ok(b.length*12<=900,'modest static detail budget, no draw batch added');
  for(const box of b){
    assert.equal(box.length,7);assert.ok(box.slice(0,3).every(v=>v>0));
    assert.ok(box.every(Number.isFinite));
    const [x,y,z]=bounds(box);
    assert.ok(inRange(...x,-5.3,5.3)&&inRange(...y,0,6.4)&&inRange(...z,-1.56,.05),JSON.stringify(box));
  }
});
test('unchanged shop walls define a clear entry and signs remain unobstructed',()=>{
 const doorLeft=MAIN_STREET_WALLS[3][3]+MAIN_STREET_WALLS[3][0]/2,doorRight=MAIN_STREET_WALLS[4][3]-MAIN_STREET_WALLS[4][0]/2;
 const doorTop=MAIN_STREET_WALLS[5][4]-MAIN_STREET_WALLS[5][1]/2;
 assert.ok(Math.abs(doorLeft-1.48)<1e-8&&Math.abs(doorRight-3.72)<1e-8&&Math.abs(doorTop-2.9)<1e-8);
 for(const box of martFrontageBoxes()){
   const [x,y,z]=bounds(box);
   assert.ok(y[0]>=doorTop-1e-8||x[1]<=doorLeft+1e-8||x[0]>=doorRight-1e-8,'detail must not narrow the real entrance '+JSON.stringify(box));
   // Existing signed plane -0.08; don't block its 6.4×1.6m rectangle.
   if(x[0]<3.2&&x[1]>-3.2&&y[0]<5.7&&y[1]>4.1)assert.ok(z[0]>-.08,'sign occlusion '+JSON.stringify(box));
 }
 const stones=martFrontageBoxes().filter(b=>MART_FRONTAGE.stones.includes(b[6])&&b[4]<6.25);
 assert.equal(stones.length,28);
 assert.equal(new Set(stones.map(b=>b[3])).size,7);
 assert.equal(new Set(stones.map(b=>b[4])).size,4);
});
