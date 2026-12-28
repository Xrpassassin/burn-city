import test from 'node:test';
import assert from 'node:assert/strict';
import {FIVE_HOLES,RIVER_REACH,SIX_HOLES,bearing,modelFor,BALL_RADIUS} from './course.mjs';
import {createPractice,WINDS,shotFeedback} from './physics.mjs';
import {predict,projection,mountMap} from './hole-map.mjs';

test('map axes match the forward camera and preserve metres on every course',()=>{
  for(const course of FIVE_HOLES){
    const {world,project}=projection(course.bounds);
    const [u,v]=project({x:1,z:1}),[cx,cy]=project({x:0,z:0});
    assert.ok(u<cx&&v<cy&&Math.abs(cx-u-(cy-v))<1e-9);
    for(const p of [course.tee,course.pin,...course.bunkers]){
      const [x,z]=world(...project(p));
      assert.ok(Math.hypot(x-p.x,z-p.z)<1e-9);
    }
  }
});

test('isolated forecast agrees with real swings, including cancellations and boundary resets',()=>{
  let off=0,rollOut=0,offCarry=0,putts=0,count=0;
  for(const course of FIVE_HOLES){
    const model=modelFor(course);
    for(const wind of WINDS)for(const spin of ['neutral','check','roll','backspin']){
      for(const [club,aim,power,lie] of [
        ['driver',0,100,course.tee],['5i',-6,91,course.tee],['7i',14,77,course.bunkers[0]],
        ['driver',92,100,course.tee],['putter',0,45,{x:course.pin.x+1,z:course.pin.z-4}],
        ['driver',22.5,92,course.tee] // Touches down past +X before the bounds check on hole one.
      ]){
        const game=createPractice({course,wind}),s=game.state;
        Object.assign(s.ball,{x:lie.x,z:lie.z,y:model.heightAt(lie.x,lie.z)+BALL_RADIUS});
        const angle=bearing(s.ball,course.pin)+aim;
        assert.ok(game.start(club,angle,power,{spin}));
        game.advance(.2);assert.ok(game.cancel());
        const before=structuredClone(s);
        const result=predict(course,s,{club,aim,power,spin});
        assert.deepEqual(before,s);
        assert.ok(game.start(club,angle,power,{spin}));
        for(let i=0;i<1800&&['moving','swing'].includes(s.phase);i++)game.advance(1/60);
        assert.equal(s.contactCount,1);assert.equal(s.strokes,1+s.penalties);
        const land=s.shot.firstLanding;
        const valid=land&&model.inside(land.x,land.z);
        assert.deepEqual(result.bounce,valid?land:null);
        assert.equal(result.out,!!s.shot.outOfBounds);
        if(result.out){
          off++;assert.equal(result.end,null);
          if(valid)rollOut++;
          if(land&&!valid)offCarry++;
        }else assert.deepEqual(result.end,{x:s.ball.x,z:s.ball.z});
        if(club==='putter'){putts++;assert.equal(result.bounce,null)}
        count++;
      }
    }
  }
  console.log({count,putts,off,rollOut,offCarry});
  assert.ok(rollOut&&offCarry&&putts);
});

test('River Reach predicts true first contact and hazard separately from returned ball, including a dry bounce into water',()=>{
 const h=RIVER_REACH,m=modelFor(h);
 for(const [aim,power,spin,first] of [[0,76,'neutral','water'],[-4,55,'roll','fairway']]){
  const g=createPractice({course:h,wind:WINDS[2]}),before=structuredClone(g.state),shot={club:'driver',aim,power,spin};
  const forecast=predict(h,g.state,shot);assert.deepEqual(g.state,before);
  assert.ok(forecast.water);assert.equal(forecast.end,null);assert.equal(forecast.out,false);assert.equal(forecast.bounce.lie,first);
  assert.equal(m.surfaceAt(forecast.water.x,forecast.water.z),'water');
  assert.deepEqual(forecast.path.at(-1),forecast.water);
  assert.ok(g.start(shot.club,bearing(g.state.ball,h.pin)+aim,power,{spin}));
  for(let i=0;i<130&&['moving','swing'].includes(g.state.phase);i++)g.advance(.25);
  const s=g.state;assert.equal(s.strokes,2);assert.equal(s.penalties,1);assert.equal(s.contactCount,1);
  assert.equal(s.phase,'ready');assert.equal(s.ball.x,h.tee.x);assert.equal(s.ball.z,h.tee.z);assert.equal(s.shot.outOfBounds,undefined);
  assert.deepEqual(forecast.water,s.shot.waterHazard);assert.deepEqual(forecast.bounce,s.shot.firstLanding);
  assert.match(s.message,/Water hazard.*penalty/);assert.equal(shotFeedback(s,h),null);
  assert.ok(g.start('driver',bearing(s.ball,h.pin)-10,88));
  for(let i=0;i<130&&['moving','swing'].includes(s.phase);i++)g.advance(.25);
  assert.equal(s.penalties,1);assert.equal(s.strokes,3);assert.equal(s.contactCount,2);assert.equal(m.surfaceAt(s.ball.x,s.ball.z),'fairway');
 }
 // Every mapped coordinate uses the exact physical river at the same metres.
 const {world,project}=projection(h.bounds);for(const p of [h.tee,h.pin,{x:0,z:76}]){
  const [x,z]=world(...project(p));assert.ok(Math.hypot(x-p.x,z-p.z)<1e-9);
 }
});


// Real predictor and forecast state; a canvas/DOM stub keeps the timer test
// deterministic and independent of any renderer/host sleep budget.
test('map exposes the current coalesced forecast, never a stale one as ready',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const ctx=new Proxy({}, {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 const canvas={getContext:()=>ctx},parts={canvas,strong:{},'.carry':{},'.total':{}};
 const attrs=new Map();let toggle;
 const button={hidden:false,querySelector:k=>parts[k],setAttribute:(k,v)=>attrs.set(k,v),
  addEventListener:(type,fn)=>{if(type==='click')toggle=fn}};
 const oldDoc=globalThis.document,oldMedia=globalThis.matchMedia;
 globalThis.document={createElement:()=>({getContext:()=>ctx})};globalThis.matchMedia=()=>({matches:false});
 try{
  const course=FIVE_HOLES[0],game=createPractice({course,wind:WINDS[0]}),life=new AbortController();
  let shot={club:'putter',aim:0,power:20,spin:'neutral'};
  const update=mountMap(button,()=>({course,state:game.state,shot,gesture:false}),life.signal);
  const label=()=>attrs.get('aria-label'),busy=()=>attrs.get('aria-busy');
  assert.equal(busy(),'true');t.mock.timers.tick(80);assert.equal(busy(),'false');
  assert.match(label(),/20% power.*Roll only.*Club: Putter.*Lie: tee/);
  // Multiple changes retain the original coalesced deadline; no stale ready signal.
  shot={club:'driver',aim:8,power:90,spin:'roll'};update();assert.equal(busy(),'true');
  t.mock.timers.tick(40);shot={club:'5i',aim:-6,power:91,spin:'check'};update();
  assert.equal(busy(),'true');assert.match(label(),/20% power/);
  t.mock.timers.tick(40);assert.equal(busy(),'false');
  assert.match(label(),/91% power.*Club: 5 Iron.*Lie: tee.*Aim: -6°.*Spin: check/);
  assert.doesNotMatch(label(),/Roll only/);
  shot={club:'driver',aim:0,power:80,spin:'neutral'};update();toggle();
  assert.equal(busy(),'false');assert.equal(label(),'Show hole map');
  t.mock.timers.tick(80);assert.equal(label(),'Show hole map');
  toggle();assert.equal(busy(),'true');assert.ok(game.start('driver',0,80));update();
  assert.equal(button.hidden,true);assert.equal(busy(),'false');t.mock.timers.tick(80);
  assert.ok(game.cancel());update();assert.equal(busy(),'true');life.abort();
  const prior=label();t.mock.timers.tick(80);assert.equal(label(),prior);
 }finally{globalThis.document=oldDoc;globalThis.matchMedia=oldMedia;}
});
