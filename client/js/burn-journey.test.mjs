import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BURN_KEY,isJourney,landmark} from './burn-journey.mjs';
import {blackHoleRadius} from './blackhole-radius.mjs';
import {blackHoleAltitude} from './blackhole-altitude.mjs';
import {initial,step,visuals,HORIZON_S,APPROACH_K} from './blackhole-dive-core.mjs';

test('one exact issuer; default profiles and burn fraction semantics retained',()=>{
 const f=(1e15-34843974557394.52)/1e15, rooftop=81.18;
 const opts={token:'BURN',key:BURN_KEY,fraction:f,status:'manual',rooftop};
 const old=landmark({...opts,preview:false}), next=landmark({...opts,preview:true});
 assert.equal(old.R,blackHoleRadius(opts));
 assert.equal(old.y,blackHoleAltitude({...opts,radius:old.R,verified:true}));
 assert.ok(next.R>61&&next.R<62);assert.ok(next.y-old.y>215&&next.y-old.y<216);
 assert.ok(next.y-next.R*1.45>rooftop+8);
 for(const token of ['IMM','XRPyro','other']) {
  assert.ok(landmark({...opts,token,preview:false}));
  assert.equal(landmark({...opts,token,preview:true}),null);
 }
 assert.equal(landmark({...opts,key:'fake',preview:true}),null);
 assert.equal(landmark({...opts,fraction:0,preview:true}),null);
 assert.equal(isJourney(new URLSearchParams('burnjourney=1')),true);
 assert.equal(isJourney(new URLSearchParams('burnjourney=1'),'sui'),false);
 for(const q of ['', 'burnjourney=0','burnjourney=yes'])assert.equal(isJourney(new URLSearchParams(q)),false);
});

test('unchanged close range and actual horizon duration; legacy default intact',()=>{
 const R=61, token='BURN', eligible=true, args={R,token,eligible};
 let s=step(initial(),{...args,dist:2.5*R,dt:.2}).s;
 assert.equal(s.phase,'idle');assert.equal(visuals(s).lens,0);assert.equal(visuals(s).warp,1);
 s=step(s,{...args,dist:APPROACH_K*R+.001,dt:.1}).s;assert.equal(s.phase,'idle');
 s=step(s,{...args,dist:1.34*R,dt:.1}).s;assert.equal(s.phase,'approach');
 assert.ok(visuals(s,{dist:1.34*R}).lens>0&&visuals(s,{dist:1.34*R}).lens<.1);
 assert.equal(step(s,{...args,dist:1.46*R,dt:.1}).s.phase,'idle');
 for(const [duration,expected] of [[undefined,HORIZON_S],[6.2,6.2],[0,HORIZON_S],[100,6.2]]){
  let h=step(s,{...args,dist:.01,dt:.1,horizonS:duration}).s;
  assert.equal(h.phase,'horizon');assert.equal(h.horizonS,expected);
  for(let i=0;i<Math.floor((expected-.1)/.1);i++)h=step(h,{dt:.1}).s;
  assert.equal(h.phase,'horizon');assert.ok(visuals(h).fade>0);
  while(h.phase==='horizon')h=step(h,{dt:.1}).s;
  assert.equal(h.phase,'past');assert.equal(step(h,{dt:.1,escape:true}).s.phase,'return');
 }
});
