import test from 'node:test';
import assert from 'node:assert/strict';
import { FORECOURT as F, terminalTrip, yieldsAtCrossing } from './airport-forecourt.mjs';

test('every pickup approaches along pavement, circulates east to west and exits in the other lane',()=>{
  for(const stop of F.pickup){
    const {path,stopAt}=terminalTrip(stop);
    assert.deepEqual(path[0],[3,F.entranceZ]);
    assert.deepEqual(path.at(-1),[-3,F.entranceZ]);
    assert.deepEqual(path[stopAt],[stop,F.curbZ-3]);
    assert(path[stopAt-1][0]>stop && path[stopAt+1][0]<stop);
    path.slice(1).forEach(([x,z],i)=>assert(x===path[i][0]||z===path[i][1],'no across-lane diagonals'));
  }
});
test('bollards leave both crossing aisles and the central approach clear',()=>{
  for(const x of [0,...F.crossings]) assert(F.bollards.every(b=>Math.abs(x-b)>4));
});
test('cars yield before the crossing to a nearby walker, not to flying, distant, or passed players',()=>{
  const z=F.curbZ-3, car={x:47,z};
  assert(yieldsAtCrossing(car,-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:8,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:.3,z:z+15},z));
  assert(!yieldsAtCrossing({...car,x:40},-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,null,z));
});

test('paint-only car park marks fit exactly within the preexisting lot and real-scale aisles',async()=>{
  const {AIRPORT_PARKING_LOT:L,airportLotPaint,airportLotPaintEnabled}=await import('./airport-forecourt.mjs');
  assert.deepEqual(L,{x:-170,z:-480,w:120,d:60});
  assert.equal(airportLotPaintEnabled(new URLSearchParams()),true);
  assert.equal(airportLotPaintEnabled(new URLSearchParams('airportlot=0')),false);
  const a=airportLotPaint();assert.deepEqual(a,airportLotPaint());
  assert.equal(a.rows.length,6);assert.equal(a.aisles.length,3);assert.equal(a.stalls,216);
  for(const [z0,z1] of a.rows)assert.ok(Math.abs((z1-z0)-5.4)<1e-8);
  for(const [z0,z1] of a.aisles)assert.ok(Math.abs((z1-z0)-7.2)<1e-8);
  assert.ok(a.quads.length<300);
  for(const p of a.quads){
    assert.equal(p.points.length,4);assert.equal(p.color.length,3);
    assert.ok(p.color.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    for(const [x,z] of p.points)assert.ok(Math.abs(x-L.x)<L.w/2&&Math.abs(z-L.z)<L.d/2);
  }
  assert.ok(a.walk[0]>L.x&&a.walk[1]<L.x+L.w/2);
});

test('lot paint uses subdued scene-linear reflectance, not light-emitting lane strips',async()=>{
  const {airportLotPaint}=await import('./airport-forecourt.mjs');
  const colors=[...new Set(airportLotPaint().quads.map(q=>q.color.join(',')))].sort();
  assert.deepEqual(colors,['0.29,0.29,0.27','0.31,0.22,0.06','0.34,0.34,0.3']);
  for(const q of airportLotPaint().quads)assert.ok(q.color.every(c=>c<=.34));
});
