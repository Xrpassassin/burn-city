import test from 'node:test';
import assert from 'node:assert/strict';
import {SLATEWATER_VALE as h,SIX_HOLES,SEVEN_HOLES,bearing,distance,modelFor} from './course.mjs';
import {createPractice,WINDS,saveBest,readBest,FIXED_DT} from './physics.mjs';
import {courseGroundArt,ART_WIDTH,ART_HEIGHT,valleyTerrainAxes} from './course-art.mjs';
import {predict,projection} from './hole-map.mjs';
import {createRound,readRoundBest,saveRoundBest,ROUND_BEST_KEY,ROUND4_BEST_KEY,ROUND5_BEST_KEY,ROUND6_BEST_KEY,ROUND7_BEST_KEY} from './round.mjs';
import {VALE_LAYUP,VALE_CARRY,VALE_WATER,ROUND7_PLAN,ROUND7_TOTAL} from '../../scripts/golf-slatewater-plan.mjs';
const m=modelFor(h),play=(g,course,[id,a,p,spin])=>{
 assert.equal(g.start(id,bearing(g.state.ball,course.pin)+a,p,{spin}),true);
 let airWater=0;const mm=modelFor(course);
 for(let i=0;i<3800&&['swing','moving'].includes(g.state.phase);i++){
  g.advance(FIXED_DT);const b=g.state.ball;
  if(g.state.phase==='moving'&&mm.surfaceAt(b.x,b.z)==='water'&&b.y>mm.heightAt(b.x,b.z)+.1)airWater++;
 }
 assert.ok(['ready','holed'].includes(g.state.phase));return airWater;
};
test('seventh is an authored par five, with one mapped lake, two fairway routes and complete terrain parity',()=>{
 assert.deepEqual(SEVEN_HOLES.slice(0,6),SIX_HOLES);assert.equal(SEVEN_HOLES[6],h);
 assert.equal(h.par,5);assert.ok(distance(h.tee,h.pin)>368&&distance(h.tee,h.pin)<369);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 assert.equal(m.surfaceAt(h.loch.x,h.loch.z),'water');
 for(const s of h.bunkers)assert.equal(m.surfaceAt(s.x,s.z),'sand');
 assert.deepEqual([m.fairwayRoute(-28,115),m.fairwayRoute(18,115)],[ 'left','right' ]);
 assert.ok(m.heightAt(0,282)>m.heightAt(h.tee.x,h.tee.z)+2);
 assert.ok(m.heightAt(h.pin.x,h.pin.z)>m.heightAt(h.tee.x,h.tee.z)+.6);
 const slope=m.slopeAt(h.pin.x,h.pin.z);assert.ok(Math.abs(slope[0]-h.greenSlope.x)<1e-8&&Math.abs(slope[1]-h.greenSlope.z)<1e-8);
 const art=courseGroundArt(h),b=h.bounds,names=['rough','fairway','green','tee','sand','water'];
 const counts=Object.fromEntries(names.map(n=>[n,0])),{project,world}=projection(b);
 const {x:xs,z:zs}=valleyTerrainAxes(h);const tri=(xs.length-1)*(zs.length-1)*2;assert.ok(tri<105000);
 let maxErr=0,sumErr=0;
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const x=b.minX+(i+.5)*(b.maxX-b.minX)/ART_WIDTH,z=b.minZ+(j+.5)*(b.maxZ-b.minZ)/ART_HEIGHT,k=j*ART_WIDTH+i,lie=m.surfaceAt(x,z),y=m.heightAt(x,z);
  assert.equal(names[art.lies[k]],lie);assert.ok(Number.isFinite(y)&&y>h.baseY);counts[lie]++;
  if(lie==='water'){assert.equal(y,h.waterLevel);assert.ok(art.pixels[k*4+2]>art.pixels[k*4+1]&&art.pixels[k*4+1]>art.pixels[k*4]);}
  const ix=xs.findIndex(v=>v>x)-1,iz=zs.findIndex(v=>v>z)-1,X=xs[ix],XX=xs[ix+1],Z=zs[iz],ZZ=zs[iz+1],u=(x-X)/(XX-X),v=(z-Z)/(ZZ-Z);
  // Exact same diagonal interpolation as the rendered terrain triangles.
  const renderY=u+v<=1?(1-u-v)*m.heightAt(X,Z)+u*m.heightAt(XX,Z)+v*m.heightAt(X,ZZ):(u+v-1)*m.heightAt(XX,ZZ)+(1-v)*m.heightAt(XX,Z)+(1-u)*m.heightAt(X,ZZ);
  const e=Math.abs(renderY-y);maxErr=Math.max(maxErr,e);sumErr+=e;
  if(i%17===0&&j%19===0){const [xx,zz]=world(...project({x,z}));assert.ok(Math.abs(xx-x)<1e-8&&Math.abs(zz-z)<1e-8);}
 }
 assert.ok(counts.water>2000&&counts.fairway>25000&&counts.sand>1000);assert.ok(maxErr<.045&&sumErr/(ART_WIDTH*ART_HEIGHT)<.001);
 assert.equal(art.pixels.byteLength,524288);
 console.log('Slatewater exact pixel counts, terrain triangles & mesh error',counts,tri,maxErr,sumErr/(ART_WIDTH*ART_HEIGHT));
});
test('risk and reward are measured by actual physical shots, not marketing labels',()=>{
 const safe=createPractice({course:h,wind:WINDS[0]}),risk=createPractice({course:h,wind:WINDS[0]});
 assert.equal(play(safe,h,VALE_LAYUP[0]),0);assert.ok(play(risk,h,VALE_CARRY[0])>80);
 assert.equal(safe.state.shot.firstLanding.lie,'fairway');assert.equal(risk.state.shot.firstLanding.lie,'fairway');
 assert.equal(m.surfaceAt(safe.state.ball.x,safe.state.ball.z),'fairway');assert.equal(m.surfaceAt(risk.state.ball.x,risk.state.ball.z),'fairway');
 assert.ok(distance(safe.state.ball,h.pin)-distance(risk.state.ball,h.pin)>29);
 const failed=createPractice({course:h,wind:WINDS[0]});play(failed,h,VALE_WATER);
 assert.equal(failed.state.penalties,1);assert.equal(failed.state.strokes,2);assert.equal(failed.state.contactCount,1);assert.equal(failed.state.shot.firstLanding.lie,'water');assert.equal(failed.state.ball.x,h.tee.x);assert.equal(failed.state.ball.z,h.tee.z);
 for(const [g,plan] of [[safe,VALE_LAYUP],[risk,VALE_CARRY]]){
  for(const shot of plan.slice(1))play(g,h,shot);assert.equal(g.state.phase,'holed');assert.equal(g.state.penalties,0);assert.equal(g.state.strokes,plan.length);
 }
 const distro=(a)=>{
  const counts={water:0,fairway:0,rough:0,sand:0},remain=[];
  for(const d of [-2,-1,0,1,2])for(const p of [90,92,94,96,98,100]){
   const game=createPractice({course:h,wind:WINDS[0]});play(game,h,['driver',a+d,p,'neutral']);
   if(game.state.shot.waterHazard)counts.water++;else{counts[m.surfaceAt(game.state.ball.x,game.state.ball.z)]++;remain.push(distance(game.state.ball,h.pin));}
  }return {counts,mean:remain.reduce((n,x)=>n+x,0)/remain.length};
 };
 const broad=distro(-8),direct=distro(10);assert.deepEqual(broad.counts,{water:0,fairway:30,rough:0,sand:0});assert.equal(direct.counts.water,5);assert.ok(broad.mean-direct.mean>25);
 console.log('60 actual nearby tee shots, conservative vs direct',broad,direct);
});
test('actual map projection predicts real carry/roll and honest water penalty, never resets live state',()=>{
 for(const shot of [VALE_LAYUP[0],VALE_CARRY[0],VALE_WATER]){
  const [club,aim,power,spin]=shot,g=createPractice({course:h,wind:WINDS[0]}),before=structuredClone(g.state);
  const prediction=predict(h,g.state,{club,aim,power,spin});assert.deepEqual(g.state,before);play(g,h,shot);
  assert.deepEqual(prediction.bounce,g.state.shot.firstLanding);assert.equal(prediction.out,false);
  if(g.state.shot.waterHazard){assert.deepEqual(prediction.water,g.state.shot.waterHazard);assert.equal(prediction.end,null);}
  else{assert.deepEqual(prediction.end,{x:g.state.ball.x,z:g.state.ball.z});assert.equal(prediction.water,undefined);}
 }
});
test('full seven-hole round has 19 real strokes, with independent old PB keys and no premature save',()=>{
 const stored=new Map([[ROUND_BEST_KEY,'7'],[ROUND4_BEST_KEY,'10'],[ROUND5_BEST_KEY,'12'],[ROUND6_BEST_KEY,'15']]);
 const storage={getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)};
 saveBest(storage,2);const opts={seven:true},r=createRound(opts);assert.equal(r.snapshot().par,26);assert.equal(readRoundBest(storage,opts),null);
 for(const [i,course] of SEVEN_HOLES.entries()){
  const g=r.game;assert.equal(r.course,course);assert.equal(g.state.strokes,0);assert.equal(r.next(),false);
  for(const shot of ROUND7_PLAN[i])play(g,course,shot);
  assert.equal(g.state.phase,'holed');assert.equal(g.state.penalties,0);assert.equal(r.capture(),true);assert.equal(r.capture(),false);
  if(i<6){assert.equal(saveRoundBest(storage,r.snapshot(),opts),false);assert.equal(r.next(),true);assert.equal(r.next(),false);}
 }
 const score=r.snapshot();assert.equal(score.complete,true);assert.equal(score.total,ROUND7_TOTAL);assert.deepEqual(score.holes.map(x=>x.strokes),[2,2,3,3,2,3,4]);assert.equal(r.next(),false);
 assert.equal(saveRoundBest(storage,score,{six:true}),false);assert.equal(saveRoundBest(storage,score,opts),true);assert.equal(saveRoundBest(storage,score,opts),false);
 assert.equal(stored.get(ROUND7_BEST_KEY),'19');assert.equal(readRoundBest(storage),7);assert.equal(readRoundBest(storage,{extended:true}),10);assert.equal(readRoundBest(storage,{five:true}),12);assert.equal(readRoundBest(storage,{six:true}),15);assert.equal(readBest(storage),2);
});
