import test from 'node:test';
import assert from 'node:assert/strict';
import {FIVE_HOLES,bearing,modelFor,BALL_RADIUS} from './course.mjs';
import {createPractice,WINDS} from './physics.mjs';
import {predict,projection} from './hole-map.mjs';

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
