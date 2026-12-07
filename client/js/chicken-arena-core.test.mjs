import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { callUpReserves, draftChickens, draftRoostRoster, runExhibition, ROOST_PENS, previewExhibitionBird } from './chicken-arena-core.mjs';

test('rosters use different fighters/mutations and fights are bounded, random and nonnegative', () => {
  let v = 5403;
  const random = () => ((v = (Math.imul(v,1664525)+1013904223)>>>0) / 2**32);
  const outcomes = new Set(), mutations = new Set(), events = new Set();
  for (let i=0; i<200; i++) {
    const birds = draftChickens(random);
    assert.notEqual(birds[0].name,birds[1].name);
    assert.notEqual(birds[0].mutation.id,birds[1].mutation.id);
    for (const bird of birds) {
      mutations.add(bird.mutation.id);
      for (const stat of Object.values(bird.stats)) assert.ok(stat >= 1 && stat <= 10);
    }
    const { full, beats, winner } = runExhibition(birds,random);
    outcomes.add(winner);
    assert.ok(beats.length && beats.length <= 15);
    let previous=full;
    for (const beat of beats) {
      assert.ok(beat.energy.every((e,i)=>e>=0 && e <= previous[i]));
      events.add(beat.kind);
      previous=beat.energy;
    }
    assert.equal(winner, previous[0] === previous[1] ? null : Number(previous[1]>previous[0]));
  }
  assert.deepEqual([...mutations].sort(),['copper','double','ghost']);
  assert.ok(outcomes.has(0) && outcomes.has(1));
  assert.deepEqual([...events].sort(),['bicker','dodge','peck','special']);
});
test('CC0 model includes the requested animations, a rig and no external images', async () => {
  const bytes=await readFile(new URL('../assets/chicken-arena/blacktide-hen.glb',import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  const data=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.deepEqual(data.animations.map(a=>a.name).sort(),['Idle1','Pecking1','Pecking2','Walk']);
  assert.ok(data.skins[0].joints.length > 12);
  assert.ok(!data.images?.length);
  assert.ok(data.buffers.every(b=>!b.uri));
  assert.ok(bytes.length < 500_000);
});

test('the holding cages unlock before the chickens move, and do not close until they are back inside', async () => {
  const {cageStage,CAGE_X,CORNER_X,STAGING_SECONDS} = await import('./chicken-arena-core.mjs');
  assert.deepEqual(cageStage('entry',0),{gate:0,x:CAGE_X,done:false});
  assert.deepEqual(cageStage('entry',STAGING_SECONDS),{gate:1,x:CORNER_X,done:true});
  assert.deepEqual(cageStage('return',0),{gate:1,x:CORNER_X,done:false});
  assert.deepEqual(cageStage('return',STAGING_SECONDS),{gate:0,x:CAGE_X,done:true});
  for (const direction of ['entry','return']) for(let i=0;i<=100;i++){
    const pose=cageStage(direction,STAGING_SECONDS*i/100);
    if(pose.gate<1)assert.equal(pose.x,CAGE_X);
    if(pose.x<CAGE_X)assert.equal(pose.gate,1);
  }
});

test('calling up the holding row rotates eight unique birds without rerolling their stats', () => {
  let v = 62;
  const random = () => ((v = (Math.imul(v,1664525)+1013904223)>>>0) / 2**32);
  for (let i = 0; i < 100; i++) {
    const roster = draftRoostRoster(random);
    assert.equal(new Set(roster.map(bird => bird.name)).size, 8);
    assert.notEqual(roster[0].mutation, roster[1].mutation);
    assert.notEqual(roster[2].mutation, roster[3].mutation);
    const called = callUpReserves(roster);
    assert.equal(called[0], roster[2]);
    assert.equal(called[1], roster[3]);
    assert.deepEqual(callUpReserves(callUpReserves(callUpReserves(called))), roster);
  }
});

test('the loft adds six reserves without expanding onto the spectator walkway',()=>{
 assert.equal(ROOST_PENS.length,8);
 assert.equal(new Set(ROOST_PENS.map(p=>p.join(','))).size,8);
 assert.equal(ROOST_PENS.slice(2).filter(p=>p[1]>2).length,2);
 for(const [x,y,z] of ROOST_PENS){assert.ok(Math.abs(x)+.8<3.45);assert.ok(z>=0&&z+.8<2.75);}
 for(let i=0;i<ROOST_PENS.length;i++)for(let j=0;j<i;j++){
   const [x,y,z]=ROOST_PENS[i], [a,b,c]=ROOST_PENS[j];
   assert.ok(Math.abs(x-a)>=1.58||Math.abs(y-b)>=2.2||Math.abs(z-c)>=1.58);
 }
});
test('feather finishes change only appearance; mock ownership is not a perk',()=>{
 const [bird]=draftRoostRoster(()=>.6);
 const a=previewExhibitionBird(bird,'midnight'),b=previewExhibitionBird(bird,'ember'),c=previewExhibitionBird(bird,'constructor');
 assert.notEqual(a.palette.feathers,b.palette.feathers);
 assert.equal(a.stats,bird.stats);assert.equal(a.mutation,bird.mutation);
 assert.equal(c.palette.feathers,undefined);assert.equal(a.name,'Your Chicken (preview)');
});

test('layered wearables do not affect any exhibition event or winner',()=>{
 const [bird,rival]=draftRoostRoster(()=>.6);
 const customized=previewExhibitionBird(bird,'ember',{face:'brass',neck:'captain'});
 assert.deepEqual(customized.outfit,{face:'brass',neck:'captain'});
 assert.deepEqual(runExhibition([customized,rival],()=>.67),runExhibition([bird,rival],()=>.67));
 assert.deepEqual(previewExhibitionBird(bird,'natural',{face:'__proto__',neck:'x'}).outfit,{face:'none',neck:'none'});
});

test('companion follows grounded footprints, catches up, and resets on large changes',async()=>{
 const {tickRoostCompanion:step,roostCompanionName:name}=await import('./chicken-arena-core.mjs');
 assert.equal(name('   Flásh & Moon!  '),'Flásh  Moon');
 assert.equal(name('🦅'), 'Deckhand');
 const p=(x,z=0,y=0)=>({x,y,z});
 let state=step(null,p(0),.1);
 for(let i=1;i<=12;i++)state=step(state,p(.55*i),.03);
 assert.equal(state.pace,'sprint');
 assert.equal(state.pos.z,0);
 for(let i=1;i<=10;i++)state=step(state,p(6.6,i*.45),.06);
 for(let i=1;i<=15;i++)state=step(state,p(6.6,4.5),.07);
 assert.ok(state.pos.z>2 && state.pos.z<4.5);
 assert.ok(Math.abs(state.pos.x-6.6)<.01);
 assert.equal(state.pace,'idle');
 assert.equal(step(state,null,.1),null);
 assert.deepEqual(step(state,p(200,0,10),.1).pos,p(200,0,10));
});

test('playful punt is short-range and has a bounded, reversible pose', async()=>{
 const {roostPuntDistance:d,roostPuntPose:pose,ROOST_PUNT_RANGE:r,ROOST_PUNT_SECONDS:s}=await import('./chicken-arena-core.mjs');
 const p={x:1,y:0,z:0}, bird={x:0,y:0,z:0};
 assert.ok(d(p,bird)<r);
 assert.ok(d({...p,x:4},bird)>r);
 assert.equal(d({...p,y:2},bird),Infinity);
 assert.equal(pose(0).rise,0);
 assert.equal(pose(s/2).pitch,-Math.PI);
 assert.ok(pose(s/2).rise>1 && pose(s/2).slide<.5);
 assert.deepEqual(pose(s/2,true),{rise:.18,slide:0,pitch:0,done:false});
 assert.equal(pose(s).rise,0);
 assert.equal(pose(s).slide,0);
 assert.equal(pose(s).done,true);
});

test('training tracks reward clean jumps only and cap local skills',async()=>{
 const {TRACKS,newRun,tickTraining,jumpRun,trainingLevel,awardTraining,withTraining}=await import('./roost-training-core.mjs');
 const finish=(id,tries)=>{
   let run=newRun(id);
   for(let i=0;i<5000&&!run.done;i++){
     const beat=TRACKS[id].beats[run.index];
     if(tries&&beat-run.time<.36&&beat-run.time>.33)run=jumpRun(run);
     run=tickTraining(run,.02);
   }
   return run;
 };
 assert.equal(finish('speed',false).cleared,0);
 assert.equal(finish('speed',true).cleared,8);
 assert.equal(finish('agility',true).cleared,8);
 assert.equal(finish('stamina',true).cleared,10);
 let xp=awardTraining(null,finish('speed',true));
 assert.equal(trainingLevel(xp,'speed'),1);
 assert.equal(trainingLevel(xp,'stamina'),0);
 xp=awardTraining({speed:23},finish('speed',true));
 assert.equal(xp.speed,24);
 assert.equal(awardTraining(null,newRun('speed')).speed,0);
 const [bird]=draftRoostRoster(()=>.6), trained=withTraining(bird,{speed:24,agility:8,stamina:16});
 assert.equal(trained.stats.speed,bird.stats.speed+3);
 assert.equal(trained.stats.stamina,bird.stats.stamina+2);
 assert.equal(trained.practiceEvasion,.035);
 assert.equal(bird.practiceEvasion,undefined);
});

test('appearance intensity and personality cannot change a fight',async()=>{
 const {roostLook}=await import('./chicken-arena-core.mjs');
 const [bird,rival]=draftRoostRoster(()=>.6);
 const evil=roostLook({alignment:-150,temperament:-100,fear:100,intensity:190});
 const friendly=roostLook({alignment:100,temperament:100,fear:-100,intensity:100});
 assert.equal(evil.alignment,-100);
 assert.equal(evil.intensity,100);
 assert.deepEqual(runExhibition([{...bird,look:evil},rival],()=>.67),
   runExhibition([{...bird,look:friendly},rival],()=>.67));
});
