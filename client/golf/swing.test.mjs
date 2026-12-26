import test from 'node:test';
import assert from 'node:assert/strict';
import {createSwingGesture,createTrackball} from './swing.mjs';
import {createPractice,COURSE,bearing} from './physics.mjs';
function swipe({duration=220,side=0,takeaway=0,depth=.5,putter=false}={}){
  const g=createSwingGesture({putter});g.begin({x:.5,y:.32,t:0});
  g.feed({x:.5+takeaway,y:.32+depth,t:150});
  g.feed({x:.5+side/2,y:.55,t:150+duration/2});
  return g.finish({x:.5+side,y:.1,t:150+duration});
}
test('pointer power rewards a faster delivery and deeper load; symmetry curves both ways',()=>{
  const quick=swipe({duration:130}),slow=swipe({duration:480}),shallow=swipe({depth:.22});
  assert.ok(quick.power>slow.power&&quick.power>shallow.power);
  assert.equal(quick.shape,0);
  const left=swipe({side:-.17,takeaway:.12}),right=swipe({side:.17,takeaway:-.12});
  assert.ok(left.direction<0&&left.shape<0&&right.direction>0&&right.shape>0);
  assert.equal(swipe({side:.1,takeaway:-.1,putter:true}).shape,0);
});
test('short tap, incomplete windup, lost/cancelled, time reversal, duplicate release cannot shoot',()=>{
  const g=createSwingGesture();g.begin({x:.5,y:.4,t:0});
  assert.equal(g.finish({x:.5,y:.42,t:100}),null);
  g.begin({x:.5,y:.4,t:0});g.feed({x:.5,y:.9,t:50});assert.equal(g.finish({x:.5,y:.75,t:100}),null);
  g.begin({x:.5,y:.4,t:0});g.feed({x:.5,y:.9,t:70});g.reset();assert.equal(g.finish({x:.5,y:.1,t:200}),null);
  g.begin({x:.5,y:.4,t:200});assert.equal(g.feed({x:.5,y:.9,t:100}),false);g.reset();
  g.begin({x:.5,y:.4,t:0});g.feed({x:.5,y:.9,t:70});assert.ok(g.finish({x:.5,y:.1,t:220}));assert.equal(g.finish({x:.5,y:.1,t:240}),null);
});
const aim=bearing(COURSE.tee,COURSE.pin);
function shot(options={},step=1/120,wind){const g=createPractice({wind});assert.ok(g.start('5i',aim,95,options));for(let n=0;n<5000&&!['ready','holed'].includes(g.state.phase);n++)g.advance(step);assert.equal(g.state.contactCount,1);return g.state;}
test('actual landing and forward roll are controlled by spin; neutral remains unchanged',()=>{
  const [n,c,b,r]=['neutral','check','backspin','roll'].map(spin=>shot({spin}));
  for(const s of [c,b,r])assert.deepEqual(s.shot.firstLanding,n.shot.firstLanding);
  assert.ok(b.ball.z<c.ball.z&&c.ball.z<n.ball.z&&n.ball.z<r.ball.z);
  assert.ok(Math.abs(n.ball.z-129.17)<.05);assert.equal(n.strokes,1);
});
test('actual flight bends in opposite directions and stays deterministic at different tick delivery',()=>{
  const left=shot({shape:-.8}),right=shot({shape:.8}),straight=shot();
  assert.ok(left.shot.firstLanding.x<straight.shot.firstLanding.x&&right.shot.firstLanding.x>straight.shot.firstLanding.x);
  assert.ok(Math.abs(shot({shape:.5,spin:'check'},1/60).ball.x-shot({shape:.5,spin:'check'}).ball.x)<.01);
});
test('putts always remain neutral and malformed spin/shape cannot start',()=>{
  const g=createPractice();assert.equal(g.start('5i',aim,95,{spin:'fake'}),false);assert.equal(g.start('5i',aim,95,{shape:Infinity}),false);
  assert.ok(g.start('putter',aim,35,{spin:'roll',shape:.8}));assert.equal(g.state.shot.spin,'neutral');assert.equal(g.state.shot.shape,0);
});

test('the visible sphere follows both drag axes and preserves its 3D radius',()=>{
  const b=createTrackball(),initial=b.visibleDots();
  b.drag(.18,0);const horizontal=b.visibleDots();
  assert.notDeepEqual(horizontal,initial);
  b.drag(0,.21);const vertical=b.visibleDots();assert.notDeepEqual(vertical,horizontal);
  for(const d of vertical)assert.ok(Math.abs(d.x*d.x+d.y*d.y+d.z*d.z-1)<1e-10);
  b.drag(0,-.21);b.drag(-.18,0);const restored=b.visibleDots();
  assert.equal(restored.length,initial.length);
  for(let i=0;i<initial.length;i++)for(const k of ['x','y','z'])assert.ok(Math.abs(initial[i][k]-restored[i][k])<1e-10);
});

test('light wind moves carry continuously and predictably, independent of landing spin',()=>{
  const calm=shot(),head=shot({},1/120,{x:0,z:-3}),tail=shot({},1/120,{x:0,z:3}),left=shot({},1/120,{x:-3,z:0}),right=shot({},1/120,{x:3,z:0});
  assert.ok(head.shot.firstLanding.z<calm.shot.firstLanding.z&&calm.shot.firstLanding.z<tail.shot.firstLanding.z);
  assert.ok(left.shot.firstLanding.x<calm.shot.firstLanding.x&&calm.shot.firstLanding.x<right.shot.firstLanding.x);
  for(const s of [head,tail,left,right])assert.ok(Math.hypot(s.shot.firstLanding.x-calm.shot.firstLanding.x,s.shot.firstLanding.z-calm.shot.firstLanding.z)<6);
  const w={x:2.3,z:-1.4},b=shot({spin:'backspin'},1/120,w),r=shot({spin:'roll'},1/120,w);
  assert.deepEqual(b.shot.firstLanding,r.shot.firstLanding);assert.ok(b.ball.z<r.ball.z);
  assert.deepEqual(shot({shape:.5},1/120,w).shot.firstLanding,shot({shape:.5},1/60,w).shot.firstLanding);
});
test('wind never changes a putt and cannot be supplied per shot',()=>{
  function putt(wind){const g=createPractice({wind});assert.ok(g.start('putter',aim,35,{wind:{x:99,z:99}}));for(let n=0;n<3000&&!['ready','holed'].includes(g.state.phase);n++)g.advance(1/60);return g.state;}
  const a=putt({x:0,z:0}),b=putt({x:3,z:-3});assert.deepEqual(a.ball,b.ball);assert.deepEqual(b.shot.wind,{x:0,z:0});
  const g=createPractice({wind:{x:100,z:NaN}});assert.deepEqual(g.state.wind,{x:6,z:0});assert.ok(g.start('5i',aim,95,{wind:{x:-9,z:9}}));assert.deepEqual(g.state.shot.wind,{x:6,z:0});
});
