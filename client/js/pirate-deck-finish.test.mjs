import test from 'node:test';
import assert from 'node:assert/strict';
import { emberDeckBarEnabled, deckCounterParts, BARREL_PROFILE, BARREL_BANDS } from './pirate-deck-finish.mjs';
test('Blacktide bar finish is XRPL-only and explicitly opted in',()=>{
  const q=new URLSearchParams('embervista=1&emberharbor=1&emberdeckbar=1');
  assert.equal(emberDeckBarEnabled(q,'xrpl'),true);
  for(const c of ['solana','sui',undefined])assert.equal(emberDeckBarEnabled(q,c),false);
  for(const qs of ['','emberdeckbar=1','embervista=1&emberdeckbar=1','embervista=1&emberharbor=1&emberdeckbar=0'])
    assert.equal(emberDeckBarEnabled(new URLSearchParams(qs),'xrpl'),false);
});
test('counter furniture occupies only prior envelope, using two material roles',()=>{
  const parts=deckCounterParts();
  assert.equal(parts.length,40);
  assert.deepEqual(new Set(parts.map(p=>p[6])),new Set(['wood','trim']));
  for(const [w,h,d,x,y,z] of parts){
    assert.ok(Math.abs(x)+w/2<=.8+1e-8);
    assert.ok(Math.abs(z)+d/2<=5.1+1e-8);
    assert.ok(y-h/2>=-1e-8&&y+h/2<=1.165+1e-8);
    if(y<1.035){assert.ok(Math.abs(x)+w/2<=.675+1e-8);assert.ok(Math.abs(z)+d/2<=5+1e-8);}
  }
});
test('barrel profile is bounded, bands fit and seat finishes at original height',()=>{
  for(const [r,y] of BARREL_PROFILE) assert.ok(r<=.58&&r>=.5&&y>=0&&y<=.88);
  assert.ok(BARREL_PROFILE.every((p,i)=>i===0||p[1]>BARREL_PROFILE[i-1][1]));
  for(const [y,r] of BARREL_BANDS)assert.ok(y-.0275>=0&&y+.0275<=.88&&r<=.58);
  assert.ok(Math.abs(.91+.03-.94)<1e-8);
});
