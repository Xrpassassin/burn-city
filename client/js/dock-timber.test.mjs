import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {emberHarborEnabled,paintDockTimber} from './dock-timber.mjs';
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
