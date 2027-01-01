import assert from 'node:assert/strict';
import {test} from 'node:test';
import { landingBodies, loadLandingBodies, departureFrom, departureBody } from '../client/js/universe-flight.mjs';
import { BODIES, boundsPull, nearestPrompt, surfaceDistance, approachPoint, spaceState, advanceSpaceFlight } from '../client/js/space-roam-core.mjs';
test('routes fail closed and only known pilot planets can be enabled', async()=>{
 const sleep=async()=>{};
 assert.deepEqual(await loadLandingBodies(async()=>({ok:false}),{sleep}),[]);
 assert.deepEqual(await loadLandingBodies(async()=>{throw Error('offline')},{sleep}),[]);
 assert.deepEqual(await loadLandingBodies(async()=>({ok:true,json:async()=>({landingCities:['sui','base','__proto__']})})),[landingBodies[1]]);
});
test('routes retry aborted, failed, or empty answers so slow phones keep landable planets',async()=>{
 const ok=list=>({ok:true,status:200,json:async()=>({landingCities:list})});
 const waits=[]; const sleep=async ms=>{waits.push(ms)};
 let n=0, timeouts=[];
 const flaky=async(url,opts)=>{timeouts.push(opts.signal instanceof AbortSignal);n++; if(n===1)throw new DOMException('aborted','TimeoutError'); if(n===2)return {ok:true,status:200,json:async()=>null}; return ok(['solana','sui']);};
 assert.deepEqual(await loadLandingBodies(flaky,{sleep}),landingBodies);
 assert.equal(n,3); assert.deepEqual(waits,[400,1200]); assert.ok(timeouts.every(Boolean));
 n=0; assert.deepEqual(await loadLandingBodies(async()=>{n++;return {ok:false,status:503};},{sleep}),[]); assert.equal(n,3);
 n=0; assert.deepEqual(await loadLandingBodies(async()=>{n++;return ok([]);},{sleep}),[]); assert.equal(n,1,'a well-formed empty list is the server turning the pilot off');
 n=0; assert.deepEqual(await loadLandingBodies(async()=>{n++;return {ok:false,status:404};},{sleep}),[]); assert.equal(n,1);
 n=0; assert.deepEqual(await loadLandingBodies(async()=>{n++;throw Error('offline');},{sleep,retries:0}),[]); assert.equal(n,1);
});
test('pilot worlds are separate, selectable, and safe to approach and depart',()=>{
 assert.equal(landingBodies.length,2);
 for(const b of landingBodies){
  const departure=departureFrom(b);
  assert.equal(boundsPull(departure),0);
  assert.equal(nearestPrompt(departure,0,[...BODIES,...landingBodies])?.id,b.id);
  assert.ok(surfaceDistance(b,departure)>b.margin);
  assert.ok(Math.abs(surfaceDistance(b,approachPoint(departure,b,b.radius,70,1))-70)<1e-8);
  const f=advanceSpaceFlight(spaceState({x:b.x,y:b.y,z:b.z+10},0,0,0),.03,{},0,[...BODIES,...landingBodies]);
  assert.equal(f.bumped,true); assert.ok(surfaceDistance(b,f)>=b.margin-1e-8);
 }
});
test('XRPL has no departure body; exact civilization IDs still depart normally',()=>{
 const bodies=[...BODIES,...landingBodies];
 assert.equal(bodies.find(b=>b.city===undefined)?.id,'memes-planet','regression fixture reproduces false match');
 for(const id of [undefined,null,'','xrpl','SOLANA','unknown',0])assert.equal(departureBody(bodies,id),null);
 for(const b of landingBodies)assert.equal(departureBody(bodies,b.city),b);
 assert.equal(departureBody(BODIES,'solana'),null);
});
