import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {emberHarborEnabled,paintDockTimber,emberPierRailsEnabled,fishingPierEdgeParts} from './dock-timber.mjs';
test('harbor finish is explicit opt-in for XRPL only',()=>{
  for(const q of ['','embervista=1','emberharbor=1','embervista=0&emberharbor=1','embervista=1&emberharbor=0'])assert.equal(emberHarborEnabled(new URLSearchParams(q),'xrpl'),false);
  const q=new URLSearchParams('embervista=1&emberharbor=1');
  assert.equal(emberHarborEnabled(q,'xrpl'),true);
  for(const id of ['solana','sui',undefined])assert.equal(emberHarborEnabled(q,id),false);
});
test('weathered timber changes only original vertex colors',()=>{
  const geo=new THREE.BoxGeometry(4.2,.18,.9).translate(0,1.1,-2);
  const signature=()=>Object.fromEntries(['position','normal','uv'].map(k=>[k,[...geo.attributes[k].array]]));
  const before=signature(), index=[...geo.index.array];
  assert.equal(paintDockTimber(THREE,geo,'plank',0),geo);
  assert.deepEqual(signature(),before);assert.deepEqual([...geo.index.array],index);
  assert.equal(geo.attributes.color.count,geo.attributes.position.count);
  assert.ok([...geo.attributes.color.array].every(v=>Number.isFinite(v)&&v>0&&v<=1));
  const c=geo.attributes.color,n=geo.attributes.normal;
  const top=[],below=[];for(let i=0;i<c.count;i++){if(n.getY(i)>.5)top.push(c.getX(i));if(n.getY(i)<-.5)below.push(c.getX(i));}
  assert.ok(Math.min(...top)>Math.max(...below),'sun-faded tops should be visibly distinct from sheltered underside');
  const other=paintDockTimber(THREE,geo.clone(),'plank',1),pile=paintDockTimber(THREE,geo.clone(),'pile'),edge=paintDockTimber(THREE,geo.clone(),'edge');
  assert.notDeepEqual([...c.array],[...other.attributes.color.array]);
  assert.ok(Math.max(...pile.attributes.color.array)<Math.max(...edge.attributes.color.array));
  assert.ok(Math.max(...edge.attributes.color.array)<Math.max(...c.array));
  for(const g of [other,pile,edge])assert.deepEqual([...g.attributes.position.array],before.position);
});


test('new fishing-only rail structure requires an explicit XRPL harbor sub-preview',()=>{
  for(const q of ['','emberpierrails=1','embervista=1&emberpierrails=1','embervista=1&emberharbor=1','embervista=1&emberharbor=1&emberpierrails=0'])assert.equal(emberPierRailsEnabled(new URLSearchParams(q),'xrpl'),false);
  const q=new URLSearchParams('embervista=1&emberharbor=1&emberpierrails=1');
  assert.equal(emberPierRailsEnabled(q,'xrpl'),true);
  assert.equal(emberPierRailsEnabled(q,'solana'),false);
});
test('airy posts and handrails stay entirely within the old fishing edge envelope',()=>{
  assert.deepEqual(fishingPierEdgeParts(false),[[.15,.9,22,-2.05,1.6,10,'edge'],[.15,.9,22,2.05,1.6,10,'edge']]);
  const parts=fishingPierEdgeParts(true);
  assert.equal(parts.length,24);assert.equal((parts.length-2)*12,264);
  for(const [w,h,d,x,y,z] of parts){
    const cx=Math.sign(x)*2.05, eps=1e-8;
    assert.ok(x-w/2>=cx-.075-eps&&x+w/2<=cx+.075+eps);
    assert.ok(y-h/2>=1.15-eps&&y+h/2<=2.05+eps);
    assert.ok(z-d/2>=-1-eps&&z+d/2<=21+eps);
  }
  for(const sign of [-1,1]){
    const side=parts.filter(p=>p[3]===sign*2.05);
    assert.equal(side.filter(p=>p[6]==='edge').length,10);
    assert.equal(side.filter(p=>p[6]==='rail').length,2);
    const occupied=side.reduce((sum,[w,h,d])=>sum+w*h*d,0);
    assert.ok(occupied<.35*(.15*.9*22),'most of the former wall is visually open');
  }
  const rail=paintDockTimber(THREE,new THREE.BoxGeometry(.13,.11,22),'rail');
  const c=rail.attributes.color;assert.ok([...c.array].every(v=>Number.isFinite(v)&&v>0&&v<=1));
  assert.ok(c.getZ(0)>c.getX(0),'restrained cool marine-gray rail differs from warm wood');
});
