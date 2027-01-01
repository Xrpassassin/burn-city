import test from 'node:test';
import assert from 'node:assert/strict';
import {createPractice,CLUBS,COURSE,heightAt,surfaceAt,distance,bearing,recommend,readBest,saveBest,IMPACT_TIME,shotFeedback,greenRead,greenReadText} from './physics.mjs';
import {cityReturnFrom,commitCityReturn,RETURN_KEY} from './return.mjs';
import {FOUR_HOLES} from './course.mjs';
function settle(g,step=1/60){
  for(let n=0;n<5000&&!['ready','holed'].includes(g.state.phase);n++)g.advance(step);
  assert.ok(['ready','holed'].includes(g.state.phase),'all actual shots stop or hole');
}
const edge=bearing(COURSE.tee,COURSE.pin);
test('green read is actual pin rise and local fall relative to aim, never a shot mutation',()=>{
  for(const [i,c] of FOUR_HOLES.entries()){
    const s={phase:'ready',ball:{x:c.pin.x,z:c.pin.z-3}},before=JSON.stringify(s);
    const r=greenRead(s,'putter',0,c);
    assert.ok(Math.abs(r.pinRiseCm-(i===3?4.2:.6))<1e-9);
    assert.ok(Math.abs(r.fallRightPct-(i===3?-.4:-.3))<1e-9);
    assert.ok(Math.abs(greenRead(s,'putter',180,c).fallRightPct+r.fallRightPct)<1e-9);
    assert.ok(greenRead({...s,ball:{x:c.pin.x,z:c.pin.z+3}},'putter',0,c).pinRiseCm<0);
    assert.equal(greenRead(s,'driver',0,c),null);
    assert.equal(greenRead(s,'putter',NaN,c),null);
    assert.equal(greenRead({...s,phase:'moving'},'putter',0,c),null);
    assert.equal(greenRead({...s,ball:c.tee},'putter',0,c),null);
    assert.equal(JSON.stringify(s),before);
  }
  assert.equal(greenReadText({pinRiseCm:0,fallRightPct:0}),'Pin level · Fall level');
});
test('17 clubs and shared course surfaces',()=>{
  assert.equal(CLUBS.length,17);assert.equal(new Set(CLUBS.map(c=>c.id)).size,17);
  assert.equal(surfaceAt(0,0),'tee');assert.equal(surfaceAt(1,80),'fairway');assert.equal(surfaceAt(32,80),'rough');assert.equal(surfaceAt(18,125),'sand');assert.equal(surfaceAt(5,132),'green');
  for(const b of COURSE.bunkers)assert.ok(heightAt(b.x,b.z)<heightAt(b.x+b.rx,b.z));
  const g=createPractice();assert.equal(recommend(g.state.ball),'5i');
});
test('cancel before real impact, exactly one stroke and fixed tick outcome',()=>{
  const g=createPractice(),b={...g.state.ball};assert.equal(g.start('nope',0,10),false);
  assert.equal(g.start('driver',NaN,10),false);assert.equal(g.start('driver',0,-1),false);
  assert.equal(g.start('5i',edge,95),true);assert.equal(g.start('5i',edge,95),false);
  g.advance(.25);assert.equal(g.cancel(),true);assert.deepEqual(g.state.ball,b);assert.equal(g.state.strokes,0);assert.equal(g.state.contactCount,0);
  g.start('5i',edge,95);for(let i=0;i<Math.ceil(IMPACT_TIME*120);i++)g.advance(1/120);
  assert.equal(g.state.strokes,1);assert.equal(g.state.contactCount,1);assert.equal(g.cancel(),false);settle(g);
  const h=createPractice();h.start('5i',edge,95);settle(h,1/120);assert.ok(distance(g.state.ball,h.state.ball)<.001);
});
test('real drive/approach, rolling putt and 2 stroke birdie',()=>{
  const g=createPractice();g.start('5i',edge,95);settle(g);
  assert.equal(g.state.phase,'ready');assert.equal(g.state.strokes,1);assert.ok(distance(g.state.ball,COURSE.pin)<3);assert.equal(recommend(g.state.ball),'putter');
  const toward=bearing(g.state.ball,COURSE.pin);g.start('putter',toward-1.5,41);
  settle(g);assert.equal(g.state.phase,'holed');assert.equal(g.state.strokes,2);assert.equal(g.state.contactCount,2);
  assert.equal(g.start('putter',0,41),false);
});
test('overshoot returns exact prior lie and counts penalty',()=>{
 const g=createPractice();g.start('driver',edge,100);settle(g);assert.equal(g.state.penalties,1);assert.equal(g.state.strokes,2);assert.equal(g.state.contactCount,1);assert.equal(g.state.ball.x,0);assert.equal(g.state.ball.z,0)
});
test('score local-only and safe city return',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 assert.equal(readBest(storage),null);assert.equal(saveBest(storage,3),true);assert.equal(saveBest(storage,4),false);assert.equal(saveBest(storage,2),true);assert.equal(readBest(storage),2);
 const base='https://site.test/burn-city/',pose={m:'explore',p:[104,0,5],c:[1,2,3],yaw:.7};
 const href=base+'?golf=1&mode=explore&pos=1%2C2%2C3&q=low';
 storage.setItem(RETURN_KEY,JSON.stringify({href,pose}));
 const target=commitCityReturn(storage,base);assert.equal(target,base+'?golf=1&q=low');assert.deepEqual(JSON.parse(storage.getItem('bc_ret')),pose);assert.equal(storage.getItem(RETURN_KEY),undefined);
 storage.setItem(RETURN_KEY,JSON.stringify({href:'https://other.test/a',pose}));assert.equal(cityReturnFrom(storage,base).pose,null);assert.equal(cityReturnFrom(storage,base).href,base+'?golf=1');
 storage.setItem(RETURN_KEY,JSON.stringify({href,pose:{...pose,p:[1,'0',2]}}));assert.equal(cityReturnFrom(storage,base).pose,null);
});


test('measured shot report uses actual carry and final lie, handles putt, cancel and penalty',()=>{
  const g=createPractice();assert.equal(shotFeedback(g.state),null);
  g.start('5i',edge,95);assert.equal(shotFeedback(g.state),null);
  g.advance(.25);assert.equal(g.cancel(),true);assert.equal(shotFeedback(g.state),null);
  g.start('5i',edge,95);g.advance(.25);assert.equal(shotFeedback(g.state),null);settle(g);
  const shot=g.state.shot,carry=distance(shot.origin,shot.firstLanding),total=distance(shot.origin,g.state.ball);
  assert.equal(shotFeedback(g.state),'Carry '+Math.round(carry)+' m · Total '+Math.round(total)+' m · Green');
  assert.ok(carry>0&&total>0);
  g.start('putter',bearing(g.state.ball,COURSE.pin)-1.5,41);settle(g);
  assert.equal(g.state.phase,'holed');assert.equal(shotFeedback(g.state),'Putt '+distance(g.state.shot.origin,g.state.ball).toFixed(1)+' m · Holed');
  const out=createPractice();out.start('driver',edge,100);settle(out);
  assert.equal(out.state.penalties,1);assert.equal(shotFeedback(out.state),null);assert.match(out.state.message,/Out of bounds/);
});
