import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSE,HOLES,modelFor,bearing,distance} from './course.mjs';
import {COURSE as LEGACY,createPractice,WINDS,readBest,saveBest,recommend} from './physics.mjs';
import {courseGroundArt,ART_WIDTH,ART_HEIGHT} from './course-art.mjs';
import {createRound,readRoundBest,saveRoundBest,ROUND_PAR,ROUND_BEST_KEY} from './round.mjs';
import {ROUND_PLAN,ROUND_TOTAL} from '../../scripts/golf-round-test-plan.mjs';
const play=(game,h,[id,a,p,spin])=>{
 assert.equal(game.start(id,bearing(game.state.ball,h.pin)+a,p,{spin}),true);
 for(let i=0;i<200&&['swing','moving'].includes(game.state.phase);i++)game.advance(.25);
 assert.ok(['ready','holed'].includes(game.state.phase));
};
test('three original hole samplers agree with their real texture and collision lies',()=>{
 assert.equal(HOLES[0],COURSE);assert.equal(LEGACY,COURSE);assert.equal(ROUND_PAR,10);
 assert.equal(new Set(HOLES.map(h=>h.id)).size,3);
 const lengths=HOLES.map(h=>distance(h.tee,h.pin));assert.ok(lengths[1]<100&&lengths[0]>120&&lengths[2]>200);
 for(const h of HOLES){
  const m=modelFor(h),game=createPractice({course:h}),b=h.bounds;
  assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
  assert.equal(m.inside(h.tee.x,h.tee.z),true);assert.equal(m.inside(b.maxX+.01,h.pin.z),false);
  assert.equal(game.state.ball.x,h.tee.x);assert.equal(game.state.ball.z,h.tee.z);
  for(const sand of h.bunkers){const lie=m.surfaceAt(sand.x,sand.z);if(h===COURSE)assert.ok(['sand','green'].includes(lie),'legacy green precedence preserved');else assert.equal(lie,'sand');assert.ok(Number.isFinite(m.heightAt(sand.x,sand.z)))}
  const art=courseGroundArt(h),names=['rough','fairway','green','tee','sand'],dx=(b.maxX-b.minX)/ART_WIDTH,dz=(b.maxZ-b.minZ)/ART_HEIGHT;
  for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++)assert.equal(names[art.lies[j*ART_WIDTH+i]],m.surfaceAt(b.minX+(i+.5)*dx,b.minZ+(j+.5)*dz));
  assert.equal(art.pixels.byteLength,524288);
 }
 assert.equal(recommend(HOLES[1].tee,HOLES[1]),'8i');
 assert.notEqual(modelFor(HOLES[1]).heightAt(-10,50),modelFor(HOLES[2]).heightAt(-10,50));
 assert.throws(()=>modelFor({...HOLES[1]}));
});
test('whole round plays real shots, protects transitions and a separate legacy PB',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 saveBest(storage,2);assert.equal(readBest(storage),2);assert.equal(readRoundBest(storage),null);
 const r=createRound(),other=createRound({windOffset:1});
 assert.notDeepEqual(other.game.state.wind,r.game.state.wind);
 assert.equal(r.next(),false);assert.equal(r.capture(),false);
 assert.equal(saveRoundBest(storage,r.snapshot()),false);
 let total=0;
 for(let i=0;i<HOLES.length;i++){
  const h=HOLES[i],g=r.game;
  assert.equal(r.course,h);assert.equal(g.state.strokes,0);assert.equal(g.state.contactCount,0);
  assert.deepEqual(g.state.wind,WINDS[i]);assert.equal(r.next(),false);
  for(const p of ROUND_PLAN[i]){
   const before=g.state.strokes;play(g,h,p);assert.equal(g.state.strokes,before+1);
   assert.equal(g.state.penalties,0);
   if(g.state.phase!=='holed')assert.equal(r.capture(),false);
  }
  if(i===2)assert.equal(g.state.contactCount,3);
  assert.equal(g.state.phase,'holed');assert.equal(g.state.ball.x,h.pin.x);assert.equal(g.state.ball.z,h.pin.z);
  assert.equal(r.capture(),true);assert.equal(r.capture(),false);
  total+=g.state.strokes;
  const score=r.snapshot();assert.equal(score.total,total);assert.equal(score.finishedTotal,total);assert.equal(score.holes.length,i+1);
  if(i<2){assert.equal(saveRoundBest(storage,score),false);assert.equal(r.next(),true);assert.equal(r.next(),false)}
 }
 const score=r.snapshot();assert.equal(score.complete,true);assert.equal(score.total,ROUND_TOTAL);assert.equal(r.next(),false);
 assert.equal(saveRoundBest(storage,score),true);assert.equal(readRoundBest(storage),ROUND_TOTAL);assert.equal(saveRoundBest(storage,score),false);
 assert.equal(readBest(storage),2);assert.equal(store.get(ROUND_BEST_KEY),String(ROUND_TOTAL));
 assert.equal(other.course,HOLES[0]);assert.equal(other.snapshot().total,0);assert.equal(other.game.state.strokes,0);
 assert.equal(saveRoundBest(storage,{...score,total:1}),false);
 const newRound=createRound({windOffset:1});assert.equal(newRound.snapshot().total,0);assert.equal(readRoundBest(storage),ROUND_TOTAL);
});
