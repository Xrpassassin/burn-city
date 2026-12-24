import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {decodeStreetFleet} from './traffic-art.mjs';
import {emberBeachFleetEnabled,beachFleetSlots,fitBeachFleetPart,bakeBeachFleetColors} from './beach-fleet-art.mjs';
const bytes=readFileSync(new URL('../assets/traffic/street-fleet.bin',import.meta.url));
const raw=()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const decoded=decodeStreetFleet(raw());
test('beach art is explicit XRPL-only and preserves exact existing five parking spaces',()=>{
 const q=new URLSearchParams('embervista=1&emberharbor=1&emberbeachfleet=1');
 assert.equal(emberBeachFleetEnabled(q,'xrpl'),true);
 for(const id of ['solana','sui',undefined])assert.equal(emberBeachFleetEnabled(q,id),false);
 for(const qs of ['','emberbeachfleet=1','embervista=1&emberbeachfleet=1','embervista=1&emberharbor=1&emberbeachfleet=0'])assert.equal(emberBeachFleetEnabled(new URLSearchParams(qs),'xrpl'),false);
 assert.deepEqual(beachFleetSlots().map(s=>[s.slot,s.x,s.z,s.paintIndex]),[0,1,3,4,5].map(i=>[i,(i-2.5)*6.2,-4,i%4]));
 assert.equal(new Set(beachFleetSlots().map(s=>s.type)).size,5,'five distinct existing fleet models');
});
test('all original fleet vertices and paint samples stay intact; car fits existing display footprint and rests on asphalt',()=>{
 let count=0;
 for(const {type} of beachFleetSlots()){
  const part=decoded[type],before=part.positions.slice(),beforeColor=part.color.slice();
  const pos=fitBeachFleetPart(part),col=bakeBeachFleetColors(part,[.2,.5,.8]);
  assert.equal(pos.length,part.positions.length);assert.equal(col.length,part.color.length);
  for(let i=0;i<pos.length;i+=3){assert.ok(Math.abs(pos[i])<=1.25+1e-7);assert.ok(pos[i+1]>=0&&pos[i+1]<=1.46+1e-7);assert.ok(Math.abs(pos[i+2])<=2.2+1e-7);}
  assert.equal(Math.min(...Array.from(pos).filter((_,i)=>i%3===1)),0);
  for(let i=0;i<col.length;i++)if(!part.paint[Math.floor(i/3)])assert.equal(col[i],part.color[i],'unpainted glass, wheels, hardware retain color');
  assert.deepEqual(part.positions,before);assert.deepEqual(part.color,beforeColor);
  count+=part.indices.length/3;
 }
 assert.ok(count<9000,'bounded total static triangle count');
 const arriving=fitBeachFleetPart(decoded[0],{maxWidth:2.2,maxHeight:1.275,maxDepth:4});
 for(let i=0;i<arriving.length;i+=3){assert.ok(Math.abs(arriving[i])<=1.1+1e-6&&arriving[i+1]<=1.275+1e-6&&Math.abs(arriving[i+2])<=2+1e-6);}
});
test('memoized street asset fetch is shared but decoded data independent; failed or malformed requests recover',async()=>{
 const old=globalThis.fetch;let requests=0,mode='network';
 globalThis.fetch=async url=>{
  assert.ok(url.pathname.endsWith('/assets/traffic/street-fleet.bin'));requests++;
  if(mode==='network')throw Error('network unavailable');
  return {ok:true,arrayBuffer:async()=>mode==='malformed'?raw().slice(0,-7):raw()};
 };
 try{
  const {loadStreetFleetData}=await import('./traffic-art.mjs?beach-fleet-loader-rehearsal');
  await assert.rejects(loadStreetFleetData(),/network unavailable/);
  mode='malformed';await assert.rejects(loadStreetFleetData(),/Bad street fleet size/);
  mode='valid';const [a,b]=await Promise.all([loadStreetFleetData(),loadStreetFleetData()]);
  assert.equal(requests,3);assert.equal(a.length,b.length);
  a[0].positions[0]=123;assert.notEqual(b[0].positions[0],123);
  const c=await loadStreetFleetData();assert.equal(requests,3);assert.notEqual(c[0].positions[0],123);
 }finally{globalThis.fetch=old;}
});
