import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeStreetFleet,streetFleetStyle,streetFleetEnabled} from './traffic-art.mjs';
import {VEHICLES} from './traffic-core.mjs';
const b=readFileSync(new URL('../assets/traffic/street-fleet.bin',import.meta.url));
const read=()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
test('all street meshes fit the existing collision widths and lengths, with grounded wheels',()=>{
 const bodies=decodeStreetFleet(read());
 assert.equal(bodies.length,10);
 for(const [i,g] of bodies.entries()){
  const type=VEHICLES[i===8?0:i===9?4:i];
  const dim=[0,1,2].map(k=>g.positions.filter((_,j)=>j%3===k));
  assert.ok(Math.abs(Math.max(...dim[0])-Math.min(...dim[0])-type.w)<.012,type.id);
  assert.ok(Math.abs(Math.max(...dim[2])-Math.min(...dim[2])-type.len)<.012,type.id);
  assert.ok(Math.abs(Math.min(...dim[1]))<.001,type.id);
  assert.ok(g.paint.includes(0)&&g.paint.includes(255));
  assert.ok(g.indices.length/3<3200);
  assert.ok(g.lamps[2]>0&&g.lamps[5]<0);
 }
});
test('fallback on truncated or bad assets; use rarity only for ambient styles',()=>{
 const raw=read();assert.throws(()=>decodeStreetFleet(raw.slice(0,-1)));
 new DataView(raw).setUint32(0,0,true);assert.throws(()=>decodeStreetFleet(raw));
 assert.equal(streetFleetStyle({type:0,i:1}),8);
 assert.equal(streetFleetStyle({type:4,i:10}),9);
 assert.equal(streetFleetStyle({type:4,i:10,spec:{}}),4);
 assert.equal(streetFleetStyle({type:0,i:0}),0);
 assert.equal(streetFleetStyle({type:6,i:1}),6);
});

test('new art is the default only in BURN City and existing links and escape hatch still work',()=>{
 assert.equal(streetFleetEnabled(null,'xrpl'),true);
 assert.equal(streetFleetEnabled('', 'xrpl'),false);
 assert.equal(streetFleetEnabled('0','xrpl'),false);
 assert.equal(streetFleetEnabled('1','xrpl'),true);
 for(const other of ['solana','sui','ethereum','base',undefined]){
  assert.equal(streetFleetEnabled(null,other),false);
  assert.equal(streetFleetEnabled('1',other),true);
 }
});
