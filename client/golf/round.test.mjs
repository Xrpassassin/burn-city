import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSE,HOLES,COPPER_RIDGE,FOUR_HOLES,CYPRESS_HOLLOW,FIVE_HOLES,RIVER_REACH,SIX_HOLES,modelFor,bearing,distance} from './course.mjs';
import {COURSE as LEGACY,createPractice,WINDS,readBest,saveBest,recommend} from './physics.mjs';
import {courseGroundArt,ART_WIDTH,ART_HEIGHT} from './course-art.mjs';
import {createRound,readRoundBest,saveRoundBest,ROUND_PAR,ROUND_BEST_KEY,ROUND4_BEST_KEY,ROUND5_BEST_KEY,ROUND6_BEST_KEY} from './round.mjs';
import {ROUND_PLAN,ROUND_TOTAL,ROUND4_PLAN,ROUND4_TOTAL,ROUND5_PLAN,ROUND5_TOTAL,ROUND6_PLAN,ROUND6_TOTAL,RIVER_CROSS_PLAN} from '../../scripts/golf-round-test-plan.mjs';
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

test('Copper Ridge has a genuinely split fairway, mapped hazard and sloped green; texture samples exact physical lies',()=>{
 const h=COPPER_RIDGE,m=modelFor(h),b=h.bounds;
 assert.equal(FOUR_HOLES.length,4);assert.deepEqual(FOUR_HOLES.slice(0,3),HOLES);assert.equal(FOUR_HOLES[3],h);assert.equal(h.par,4);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 for(const [x,z,lie] of [[-20,112,'fairway'],[13,112,'fairway'],[-2,112,'rough'],[2,86,'sand'],[12,144,'sand']])assert.equal(m.surfaceAt(x,z),lie);
 for(const sand of h.bunkers)assert.equal(m.surfaceAt(sand.x,sand.z),'sand');
 assert.equal(m.fairwayRoute(-20,112),'left');assert.equal(m.fairwayRoute(13,112),'right');assert.equal(m.fairwayRoute(-2,112),null);
 assert.ok(m.heightAt(-20,112)>2.5);assert.ok(m.heightAt(-20,112)>m.heightAt(h.tee.x,h.tee.z)+2);
 const slope=m.slopeAt(h.pin.x,h.pin.z);assert.ok(Math.abs(slope[0]-.004)<1e-8&&Math.abs(slope[1]-.014)<1e-8);
 const art=courseGroundArt(h),names=['rough','fairway','green','tee','sand'],dx=(b.maxX-b.minX)/ART_WIDTH,dz=(b.maxZ-b.minZ)/ART_HEIGHT;
 let min=Infinity,max=-Infinity,rightSum=0,rightN=0,leftSum=0,leftN=0;
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){const x=b.minX+(i+.5)*dx,z=b.minZ+(j+.5)*dz,y=m.heightAt(x,z);assert.equal(names[art.lies[j*ART_WIDTH+i]],m.surfaceAt(x,z));min=Math.min(min,y);max=Math.max(max,y);if(names[art.lies[j*ART_WIDTH+i]]==='fairway'){const route=m.fairwayRoute(x,z),green=art.pixels[(j*ART_WIDTH+i)*4+1];if(route==='left'){leftSum+=green;leftN++}else if(route==='right'){rightSum+=green;rightN++}}}
 assert.ok(rightN>100&&leftN>rightN&&rightSum/rightN>leftSum/leftN+2,'narrow route has a subtle distinct mowing tone');
 assert.ok(min>h.baseY+.3&&max>3,'rendered terrain is above its supporting ground, with actual ridge');assert.equal(art.pixels.byteLength,524288);
 const safe=createPractice({course:h,wind:WINDS[0]}),risk=createPractice({course:h,wind:WINDS[0]});
 play(safe,h,['driver',-10,88,'neutral']);play(risk,h,['driver',4,88,'roll']);
 assert.equal(safe.state.shot.firstLanding.lie,'fairway');assert.equal(risk.state.shot.firstLanding.lie,'sand');
 assert.equal(m.surfaceAt(safe.state.ball.x,safe.state.ball.z),'fairway');assert.equal(m.surfaceAt(risk.state.ball.x,risk.state.ball.z),'fairway');
 assert.ok(distance(risk.state.ball,h.pin)+10<distance(safe.state.ball,h.pin),'riskier right-side bounce can shorten the approach');
 assert.throws(()=>modelFor({...h}));
});
test('four-hole preview uses actual safe left drive, green backspin and slope putt without modifying earlier round best',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 saveBest(storage,2);store.set(ROUND_BEST_KEY,String(ROUND_TOTAL));assert.equal(readRoundBest(storage),ROUND_TOTAL);assert.equal(readRoundBest(storage,{extended:true}),null);
 const r=createRound({extended:true}),legacy=createRound();
 assert.equal(r.snapshot().par,14);assert.equal(legacy.snapshot().par,10);
 for(let i=0;i<FOUR_HOLES.length;i++){
  const h=FOUR_HOLES[i],g=r.game;assert.equal(r.course,h);assert.deepEqual(g.state.wind,WINDS[i%WINDS.length]);assert.equal(r.next(),false);
  for(let j=0;j<ROUND4_PLAN[i].length;j++){
   const p=ROUND4_PLAN[i][j];play(g,h,p);assert.equal(g.state.strokes,j+1);assert.equal(g.state.penalties,0);
   if(i===3&&j===0){assert.equal(g.state.shot.firstLanding.lie,'fairway');assert.ok(g.state.ball.x<0&&g.state.ball.z>160);assert.equal(modelFor(h).surfaceAt(g.state.ball.x,g.state.ball.z),'fairway')}
   if(i===3&&j===1){assert.equal(g.state.shot.spin,'backspin');assert.equal(g.state.shot.firstLanding.lie,'green');assert.ok(distance(g.state.ball,h.pin)>1&&distance(g.state.ball,h.pin)<1.1)}
   if(g.state.phase!=='holed'){assert.equal(r.capture(),false);assert.equal(saveRoundBest(storage,r.snapshot(),{extended:true}),false)}
  }
  assert.equal(g.state.phase,'holed');assert.equal(g.state.ball.x,h.pin.x);assert.equal(g.state.ball.z,h.pin.z);assert.equal(r.capture(),true);assert.equal(r.capture(),false);
  if(i<3){assert.equal(saveRoundBest(storage,r.snapshot(),{extended:true}),false);assert.equal(r.next(),true);assert.equal(r.next(),false)}
 }
 const score=r.snapshot();assert.equal(score.complete,true);assert.equal(score.total,ROUND4_TOTAL);assert.equal(r.next(),false);
 assert.equal(saveRoundBest(storage,score),false);assert.equal(saveRoundBest(storage,score,{extended:true}),true);
 assert.equal(readRoundBest(storage,{extended:true}),ROUND4_TOTAL);assert.equal(store.get(ROUND4_BEST_KEY),String(ROUND4_TOTAL));assert.equal(readRoundBest(storage),ROUND_TOTAL);assert.equal(readBest(storage),2);
 assert.equal(legacy.course,COURSE);assert.equal(legacy.snapshot().total,0);assert.equal(createRound({extended:true}).snapshot().total,0);
});

test('Cypress Hollow is a real downhill par 3 with a safe fairway, dangerous paired bunkers and exact texture lies',()=>{
 const h=CYPRESS_HOLLOW,m=modelFor(h),b=h.bounds;
 assert.deepEqual(FIVE_HOLES.slice(0,4),FOUR_HOLES);assert.equal(FIVE_HOLES[4],h);
 assert.equal(h.par,3);assert.ok(Math.abs(m.heightAt(h.tee.x,h.tee.z)-m.heightAt(h.pin.x,h.pin.z)-4.8)<1e-8);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 for(const sand of h.bunkers)assert.equal(m.surfaceAt(sand.x,sand.z),'sand');
 assert.ok(m.heightAt(h.tee.x,h.tee.z)>m.heightAt(-4,116)+2);
 const art=courseGroundArt(h),names=['rough','fairway','green','tee','sand'],dx=(b.maxX-b.minX)/ART_WIDTH,dz=(b.maxZ-b.minZ)/ART_HEIGHT;
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const x=b.minX+(i+.5)*dx,z=b.minZ+(j+.5)*dz;
  assert.equal(names[art.lies[j*ART_WIDTH+i]],m.surfaceAt(x,z));assert.ok(m.heightAt(x,z)>h.baseY);
 }
 assert.equal(art.pixels.byteLength,524288);
 const safe=createPractice({course:h,wind:WINDS[1]}),risk=createPractice({course:h,wind:WINDS[1]});
 play(safe,h,ROUND5_PLAN[4][0]);play(risk,h,['4h',5,94,'neutral']);
 assert.equal(safe.state.shot.firstLanding.lie,'fairway');assert.equal(m.surfaceAt(safe.state.ball.x,safe.state.ball.z),'green');
 const d=distance(safe.state.ball,h.pin);assert.ok(d>2.3&&d<2.35);
 assert.equal(m.surfaceAt(risk.state.ball.x,risk.state.ball.z),'sand');
 assert.throws(()=>modelFor({...h}));
});
test('five-hole practice uses 12 real shots, safe state transitions and independent old PBs',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 saveBest(storage,2);store.set(ROUND_BEST_KEY,String(ROUND_TOTAL));store.set(ROUND4_BEST_KEY,String(ROUND4_TOTAL));
 const opts={five:true},r=createRound(opts);
 assert.equal(r.snapshot().par,17);assert.equal(readRoundBest(storage,opts),null);
 assert.equal(r.capture(),false);assert.equal(r.next(),false);
 for(const [i,h] of FIVE_HOLES.entries()){
  const g=r.game;assert.equal(r.course,h);assert.equal(g.state.contactCount,0);assert.equal(g.state.strokes,0);
  assert.deepEqual(g.state.wind,WINDS[i%WINDS.length]);assert.equal(r.next(),false);
  for(const [j,shot] of ROUND5_PLAN[i].entries()){
   play(g,h,shot);assert.equal(g.state.contactCount,j+1);assert.equal(g.state.strokes,j+1);assert.equal(g.state.penalties,0);
   if(g.state.phase!=='holed'){assert.equal(r.capture(),false);assert.equal(saveRoundBest(storage,r.snapshot(),opts),false)}
  }
  assert.equal(g.state.phase,'holed');assert.equal(g.state.ball.x,h.pin.x);assert.equal(g.state.ball.z,h.pin.z);
  assert.equal(r.capture(),true);assert.equal(r.capture(),false);
  if(i<FIVE_HOLES.length-1){assert.equal(saveRoundBest(storage,r.snapshot(),opts),false);assert.equal(r.next(),true);assert.equal(r.next(),false)}
 }
 const score=r.snapshot();assert.equal(score.complete,true);assert.equal(score.total,ROUND5_TOTAL);assert.deepEqual(score.holes.map(h=>h.strokes),[2,2,3,3,2]);assert.equal(r.next(),false);
 assert.equal(saveRoundBest(storage,score),false);assert.equal(saveRoundBest(storage,score,{extended:true}),false);
 assert.equal(saveRoundBest(storage,score,opts),true);assert.equal(saveRoundBest(storage,score,opts),false);
 assert.equal(readRoundBest(storage,opts),ROUND5_TOTAL);assert.equal(store.get(ROUND5_BEST_KEY),String(ROUND5_TOTAL));assert.equal(readRoundBest(storage),ROUND_TOTAL);assert.equal(readRoundBest(storage,{extended:true}),ROUND4_TOTAL);assert.equal(readBest(storage),2);
});

test('River Reach has one true river and two independently playable three-shot routes',()=>{
 const h=RIVER_REACH,m=modelFor(h),b=h.bounds;
 assert.deepEqual(SIX_HOLES.slice(0,5),FIVE_HOLES);assert.equal(SIX_HOLES[5],h);
 assert.ok(distance(h.tee,h.pin)>240&&h.par===4);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 assert.equal(m.surfaceAt(-18,76),'fairway');assert.equal(m.surfaceAt(0,76),'water');
 assert.equal(m.surfaceAt(3,119),'fairway');assert.equal(m.surfaceAt(13,197),'fairway');
 for(const sand of h.bunkers)assert.equal(m.surfaceAt(sand.x,sand.z),'sand');
 const art=courseGroundArt(h),names=['rough','fairway','green','tee','sand','water'],dx=(b.maxX-b.minX)/ART_WIDTH,dz=(b.maxZ-b.minZ)/ART_HEIGHT;
 const count=Object.fromEntries(names.map(x=>[x,0]));
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const x=b.minX+(i+.5)*dx,z=b.minZ+(j+.5)*dz,y=m.heightAt(x,z),lie=m.surfaceAt(x,z),k=j*ART_WIDTH+i;
  assert.equal(names[art.lies[k]],lie);assert.ok(Number.isFinite(y)&&y>h.baseY);
  count[lie]++;
  if(lie==='water'){assert.equal(y,h.waterLevel);assert.ok(art.pixels[k*4+2]>art.pixels[k*4+1]&&art.pixels[k*4+1]>art.pixels[k*4]);}
 }
 assert.ok(count.water>10000&&count.fairway>20000);assert.equal(art.pixels.byteLength,524288);
 const safe=createPractice({course:h,wind:WINDS[2]}),risk=createPractice({course:h,wind:WINDS[2]});
 // Airborne crossing is legal: it passes over real mapped water before
 // touching down well beyond the bent shore, and no penalty is charged.
 const cross=createPractice({course:h,wind:WINDS[2]});
 assert.ok(cross.start('driver',bearing(cross.state.ball,h.pin)+1,100));
 let aboveWater=0;
 for(let i=0;i<3900&&['moving','swing'].includes(cross.state.phase);i++){
  cross.advance(1/120);const b=cross.state.ball;
  if(cross.state.phase==='moving'&&m.surfaceAt(b.x,b.z)==='water'){aboveWater++;assert.ok(b.y>m.heightAt(b.x,b.z)+.1);}
 }
 assert.ok(aboveWater>30);assert.equal(cross.state.penalties,0);
 for(const [game,plan] of [[safe,ROUND6_PLAN[5]],[risk,RIVER_CROSS_PLAN]]){
  for(const [j,shot] of plan.entries()){
   play(game,h,shot);assert.equal(game.state.strokes,j+1);assert.equal(game.state.penalties,0);
   if(j===0){assert.equal(m.surfaceAt(game.state.ball.x,game.state.ball.z),'fairway');const d=distance(game.state.ball,h.pin);assert.ok(game===safe?d>107&&d<109:d>43&&d<46);}
   if(j===1)assert.equal(m.surfaceAt(game.state.ball.x,game.state.ball.z),'green');
  }
  assert.equal(game.state.phase,'holed');assert.equal(game.state.ball.x,h.pin.x);assert.equal(game.state.ball.z,h.pin.z);
 }
 console.log('River Reach exact texture sample counts',count);
});
test('six-hole round protects all earlier scores and stores real six-hole result independently',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 saveBest(storage,2);store.set(ROUND_BEST_KEY,'7');store.set(ROUND4_BEST_KEY,'10');store.set(ROUND5_BEST_KEY,'12');
 const opts={six:true},r=createRound(opts);assert.equal(r.snapshot().par,21);assert.equal(readRoundBest(storage,opts),null);
 for(const [i,h] of SIX_HOLES.entries()){
  const g=r.game;assert.equal(r.course,h);assert.equal(g.state.strokes,0);assert.equal(r.next(),false);
  for(const shot of ROUND6_PLAN[i])play(g,h,shot);
  assert.equal(g.state.penalties,0);assert.equal(g.state.phase,'holed');assert.equal(r.capture(),true);assert.equal(r.capture(),false);
  if(i<5){assert.equal(saveRoundBest(storage,r.snapshot(),opts),false);assert.equal(r.next(),true);assert.equal(r.next(),false);}
 }
 const score=r.snapshot();assert.equal(score.total,ROUND6_TOTAL);assert.equal(score.complete,true);
 assert.deepEqual(score.holes.map(h=>h.strokes),[2,2,3,3,2,3]);assert.equal(r.next(),false);
 assert.equal(saveRoundBest(storage,score,{five:true}),false);assert.equal(saveRoundBest(storage,score,opts),true);
 // The penalty scenario used by the native replay still records exactly
 // one extra stroke beyond the two committed contacts, not a hidden skip.
 const penalized=createRound(opts);
 for(const [i,h] of SIX_HOLES.entries()){
  if(i===5){play(penalized.game,h,['driver',0,76,'neutral']);assert.equal(penalized.game.state.strokes,2);assert.equal(penalized.game.state.penalties,1);}
  for(const shot of ROUND6_PLAN[i])play(penalized.game,h,shot);
  assert.equal(penalized.capture(),true);if(i<5)assert.equal(penalized.next(),true);
 }
 assert.equal(penalized.snapshot().total,17);assert.equal(penalized.snapshot().holes.at(-1).strokes,5);
 assert.equal(penalized.snapshot().holes.at(-1).penalties,1);assert.equal(saveRoundBest(storage,penalized.snapshot(),opts),false);
 assert.equal(store.get(ROUND6_BEST_KEY),'15');assert.equal(readRoundBest(storage,{five:true}),12);assert.equal(readRoundBest(storage,{extended:true}),10);assert.equal(readRoundBest(storage),7);assert.equal(readBest(storage),2);
});
