import assert from 'node:assert/strict';
import { initMotion, stepMotion, makeGrid, avoidPush, separateCitizen, wrap, MOTION, stepCitizenChatPose, sharedSocialFrameDelta, stepSharedSocialMotion, SHARED_SOCIAL_RENDER_PACE } from './citizens-motion.mjs';
const dt = 1 / 60;
// eases in from standing: no instant full speed, reaches walking pace within ~1.5 s, feet distance = path length
{
  const a = initMotion({ x: 0, z: 0, yaw: 0 }, .5, 0, 0); stepMotion(a, 0, 0, 0, dt);
  let tz = 0, walked = 0; const v = [];
  for (let i = 0; i < 180; i++) { tz += 1.4 * dt; walked += stepMotion(a, 0, tz, 0, dt); v.push(a.v); }
  assert.ok(v[0] < .1, 'starts gently'); assert.ok(v[90] > 1.2, 'up to pace in 1.5 s: ' + v[90]);
  assert.ok(Math.abs(walked - Math.hypot(a.x, a.z)) < .01, 'walk-cycle distance equals ground covered');
  assert.ok(tz - a.z < 1.2, 'keeps up with the crowd target');
}
// a 180° reversal is a stop-and-pivot, never a single-frame snap
{
  const a = initMotion({ x: 0, z: 0, yaw: 0 }, .5, 0, 0); stepMotion(a, 0, 0, 0, dt);
  let tz = 0; for (let i = 0; i < 120; i++) { tz += 1.4 * dt; stepMotion(a, 0, tz, 0, dt); }
  let maxTurn = 0, minV = 9;
  for (let i = 0; i < 240; i++) { tz -= 1.4 * dt; const y0 = a.yaw; stepMotion(a, 0, tz, Math.PI, dt); maxTurn = Math.max(maxTurn, Math.abs(wrap(a.yaw - y0))); minV = Math.min(minV, a.v); }
  assert.ok(maxTurn <= MOTION.turnPivot * dt + 1e-9, 'turn rate limited');
  assert.ok(minV < .3, 'slows right down to pivot');
  assert.ok(Math.abs(wrap(a.yaw - Math.PI)) < .2, 'ends up facing the new way');
  assert.ok(Math.abs(a.z - tz) < 1.5, 'catches back up');
}
// stops ease out instead of freezing
{
  const a = initMotion({ x: 0, z: 0, yaw: 0 }, .5, 0, 0); stepMotion(a, 0, 0, 0, dt);
  let tz = 0; for (let i = 0; i < 120; i++) { tz += 1.4 * dt; stepMotion(a, 0, tz, 0, dt); }
  const v0 = a.v; stepMotion(a, 0, tz, 0, dt); assert.ok(a.v > v0 - .1, 'no instant stop');
  for (let i = 0; i < 120; i++) stepMotion(a, 0, tz, 0, dt);
  assert.ok(a.v < .05 && Math.abs(a.z - tz) < .4, 'comes to rest at the target');
}
// teleports (shop exits) snap instead of sprinting across the map
{
  const a = initMotion({ x: 0, z: 0, yaw: 0 }, .5, 0, 0); stepMotion(a, 0, 0, 0, dt);
  assert.equal(stepMotion(a, 20, 20, 1, dt), 0); assert.equal(a.x, 20);
}
// two people walking head-on sidestep (each to their right) instead of passing through each other
{
  const A = initMotion({ x: 0, z: 0, yaw: 0, hidden: false }, .5, 0, 0), B = initMotion({ x: 0, z: 10, yaw: Math.PI, hidden: false }, .5, .5, 0);
  stepMotion(A, 0, 0, 0, dt); stepMotion(B, 0, 10, Math.PI, dt);
  const g = makeGrid(), pa = {}, pb = {}; let ta = 0, tb = 10, minD = 99;
  for (let i = 0; i < 600; i++) {
    ta += 1.3 * dt; tb -= 1.3 * dt; g.clear(); g.add(A); g.add(B);
    avoidPush(A, g, null, pa); avoidPush(B, g, null, pb);
    stepMotion(A, 0, ta, 0, dt, pa); stepMotion(B, 0, tb, Math.PI, dt, pb);
    minD = Math.min(minD, Math.hypot(A.x - B.x, A.z - B.z));
  }
  assert.ok(minD > .55, 'kept personal space: ' + minD.toFixed(2));
  assert.ok(Math.abs(A.x) < .6 && Math.abs(B.x) < .6, 'back on their lines afterwards');
}
// variety: different paces and phases
{
  const s = new Set(); for (let i = 0; i < 20; i++) { const a = initMotion({}, Math.random(), Math.random(), Math.random()); s.add(a.pace.toFixed(3) + a.ph.toFixed(3)); }
  assert.equal(s.size, 20);
}
console.log('citizens-motion: ok');

{
  const a={x:0,z:0,crowdSlot:2}, b={x:0,z:0,crowdSlot:7}, g=makeGrid(2);
  for(let frame=0;frame<100;frame++){
    g.clear();g.add({actor:a,x:a.x,z:a.z});g.add({actor:b,x:b.x,z:b.z});
    assert.ok(separateCitizen(a,g,dt,()=>true)<=.75*dt);
    assert.ok(separateCitizen(b,g,dt,()=>true)<=.75*dt);
  }
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.65,'even exact overlap resolves without teleporting');
  assert.ok(Math.hypot(a.x+b.x,a.z+b.z)<1e-9,'the pair separates without drifting');
  g.clear();g.add({actor:b,x:a.x,z:a.z});
  const before={...a};assert.equal(separateCitizen(a,g,dt,()=>false),0);
  assert.deepEqual(a,before,'separation must not push people through geometry');
}

// Conversation yaw is presentation-only; even a turn through the wrap seam advances
// continuously and never writes the path, world position, base gait, or speed.
{
  const a = { x: 1, z: 2, yaw: 3, v: 0, ph: .4, walkWeight: 0 };
  const base = { ...a };
  const attention = { x: 0, z: .2 };
  let previous = a.yaw, peakPivot = 0;
  for (let i = 0; i < 120; i++) {
    assert.equal(stepCitizenChatPose(a, attention, dt, 1.5), true);
    assert.ok(Math.abs(wrap(a.chatYaw - previous)) <= MOTION.turnPivot * dt + 1e-9);
    previous = a.chatYaw;
    peakPivot = Math.max(peakPivot, a.chatPivotWeight);
  }
  assert.ok(Math.abs(wrap(a.chatYaw - Math.atan2(-1, -1.8))) < .01);
  assert.ok(a.chatW > .99 && peakPivot > .1 && a.chatPhase > 0);
  assert.ok(a.chatPivotWeight < .005);
  assert.deepEqual(Object.fromEntries(Object.keys(base).map(k => [k, a[k]])), base);
  for (let i = 0; i < 120; i++) stepCitizenChatPose(a, null, dt, 1.5);
  assert.equal(a.chatYaw, undefined);
  assert.equal(a.chatW, 0);
  assert.equal(a.chatPivotWeight, 0);
  assert.deepEqual(Object.fromEntries(Object.keys(base).map(k => [k, a[k]])), base);
}
// Never face sideways during a moving conversation; remote, hidden or scuffling actors
// are not actively engaged. Only explicit selected actor receives attention in caller.
{
  const a = { x: 0, z: 0, yaw: 0, v: 1 };
  assert.equal(stepCitizenChatPose(a, { x: 2, z: 0 }, dt, 1.5), true);
  assert.equal(a.chatYaw, 0);
  assert.equal(a.chatPivotWeight, 0);
  for (const flags of [{ hidden: true }, { scuffling: true }, {}]) {
    const b = { x: 0, z: 0, yaw: 0, v: 0, ...flags };
    const p = Object.keys(flags).length ? { x: 1, z: 1 } : { x: 5, z: 0 };
    assert.equal(stepCitizenChatPose(b, p, dt, 1.5), false);
    assert.equal(b.chatYaw, undefined);
  }
}

// The selected stationary citizen acknowledges once, after turning; repeated
// frames, incidental pedestrians and a distant chat do not replay the nod.
{
 const a = {x:0,z:0,yaw:Math.PI,v:0,ph:.4,walkWeight:0};
 const target = {x:0,z:1.5}, trace=[];
 for(let i=0;i<240;i++){
   stepCitizenChatPose(a,target,dt,1.5);
   trace.push(a.chatNod||0);
   if(Math.abs(wrap(a.chatYaw))>=.4)assert.ok(a.chatNod<.001,'face speaker first');
 }
 assert.ok(Math.max(...trace)>.15&&Math.max(...trace)<.2,'subtle visible head tilt');
 const starts=trace.filter((v,i)=>v>.025&&(trace[i-1]??0)<=.025);
 assert.equal(starts.length,1,'one nod per nearby conversation');
 assert.ok(trace.at(-1)<.001,'returns to neutral while chat stays open');
 for(let i=0;i<120;i++)stepCitizenChatPose(a,null,dt,1.5);
 assert.equal(a.chatNod,undefined);assert.equal(a.chatNodTime,undefined);
 const repeat=[];
 for(let i=0;i<240;i++){stepCitizenChatPose(a,target,dt,1.5);repeat.push(a.chatNod||0);}
 assert.ok(Math.max(...repeat)>.15&&repeat.at(-1)<.001,'subsequent conversation nods and settles independently');
 assert.equal(repeat.filter((v,i)=>v>.025&&(repeat[i-1]??0)<=.025).length,1);
 const b={x:0,z:0,yaw:0,v:1};
 for(let i=0;i<120;i++)stepCitizenChatPose(b,target,dt,1.5);
 assert.ok((b.chatNod||0)<.001,'no nod while walking');
 b.v=0;for(let i=0;i<20;i++)stepCitizenChatPose(b,target,dt,1.5);
 assert.ok(b.chatNod>.01,'react only after stopping');
 const before=b.chatNod;
 stepCitizenChatPose(b,null,dt,1.5);
 assert.ok(b.chatNod>0&&b.chatNod<before,'closing chat eases out');
 for(let i=0;i<120;i++)stepCitizenChatPose(b,null,dt,1.5);
 assert.equal(b.chatNod,undefined);
}

// Route pivots must not perpetuate a completed conversation overlay. A fresh
// conversation should acknowledge again even if the base actor kept turning.
{
 const a={x:0,z:0,yaw:0,v:0,ph:.4,walkWeight:0};
 const target={x:1.5,z:0};
 for(let i=0;i<180;i++)stepCitizenChatPose(a,target,dt,1.5);
 assert.equal(a.chatNodTime,.9);
 a.yaw=wrap(a.yaw+1.4*dt);
 stepCitizenChatPose(a,null,dt,1.5);
 assert.equal(a.chatNodTime,undefined,'closing resets acknowledgment independent of heading');
 for(let i=0;i<120;i++){
   a.yaw=wrap(a.yaw+1.4*dt);
   if(!stepCitizenChatPose(a,null,dt,1.5))break;
 }
 assert.equal(a.chatYaw,undefined,'aligned overlay no longer replays base route pivots');
 assert.equal(a.chatPivotWeight,0);
 assert.equal(a.chatW,0);
 assert.equal(a.ph,.4,'base gait unchanged');
 assert.equal(a.walkWeight,0);
 let peak=0;
 for(let i=0;i<240;i++){
   stepCitizenChatPose(a,target,dt,1.5);
   peak=Math.max(peak,a.chatNod||0);
 }
 assert.ok(peak>.15,'a new conversation visibly nods');
 const distant={x:10,z:10};
 let keep=false;
 for(let i=0;i<180;i++)keep=stepCitizenChatPose(a,distant,dt,1.5);
 assert.equal(keep,true,'completed timer stays tracked until actual chat close');
 assert.equal(a.chatNodTime,.9);
 assert.ok((a.chatNod||0)<.001);
 let again=0;
 for(let i=0;i<180;i++){
   stepCitizenChatPose(a,target,dt,1.5);
   again=Math.max(again,a.chatNod||0);
 }
 assert.ok(again<.001,'approaching again in the same conversation cannot replay the nod');
 for(let i=0;i<180;i++)keep=stepCitizenChatPose(a,distant,dt,1.5);
 assert.equal(keep,true);
 assert.equal(stepCitizenChatPose(a,null,dt,1.5),false,'closing a distant chat clears its timer');
 assert.equal(a.chatNodTime,undefined);
}

// Reproduce the hosted slow-frame trace: callback execution timestamps differ
// by ~50ms, but the actual rendered step uses one common animation frame clock.
// Never exceed the ordinary 1.8m/s catch-up pace, even with delayed held rows.
{
 const a={x:8.63628,z:54},b={x:12.96373,z:54},start=[a.x,b.x],frameDelta=578.1;
 const dt=sharedSocialFrameDelta(1000,1000+frameDelta);
 const steps=[stepSharedSocialMotion(a,10,54,dt),stepSharedSocialMotion(b,11.6,54,dt)];
 assert.ok(steps.every(d=>d<=1.8*dt+1e-10&&d>0));
 assert.ok(a.x-start[0]<=1.8*dt+1e-10&&start[1]-b.x<=1.8*dt+1e-10);
 assert.ok(b.x-a.x>=1.6);
 assert.ok(a.x<10&&b.x>11.6,'held authority does not teleport an approaching visible body');
 assert.equal(sharedSocialFrameDelta(1000,1000),0);
 const prior=a.x;assert.equal(stepSharedSocialMotion(a,10,54,0),0);assert.equal(a.x,prior);
 assert.equal(sharedSocialFrameDelta(1000,900),0);
 assert.equal(sharedSocialFrameDelta(1000,6000),.8);
 const far={x:0,z:0};assert.equal(stepSharedSocialMotion(far,10,0,5),.8*SHARED_SOCIAL_RENDER_PACE);
 for(let i=0;i<120;i++){
   stepSharedSocialMotion(a,10,54,1/60);stepSharedSocialMotion(b,11.6,54,1/60);
   assert.ok(b.x-a.x>=1.59);
 }
 assert.ok(Math.abs(a.x-10)<.001&&Math.abs(b.x-11.6)<.001,'both recover to same held body positions');
}
