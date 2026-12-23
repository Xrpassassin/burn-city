import assert from 'node:assert/strict';
import test from 'node:test';
import {emberFurnitureEnabled,LEGACY_FURNITURE_PALETTE,furniturePalette,planterSoil,foliageShade,NATURAL_FURNITURE_MATERIAL,useNaturalFurnitureMaterial} from './street-prop-art.mjs';
test('furniture art is explicitly opt-in and XRPL only',()=>{
 for(const s of ['','embervista=0&emberfurniture=1','emberfurniture=1','embervista=1','embervista=1&emberfurniture=0'])assert.equal(emberFurnitureEnabled(new URLSearchParams(s),'xrpl'),false);
 const q=new URLSearchParams('embervista=1&emberfurniture=1');assert.equal(emberFurnitureEnabled(q,'xrpl'),true);
 for(const city of ['solana','sui',undefined])assert.equal(emberFurnitureEnabled(q,city),false);
});
test('legacy palette and recognizable utility colors preserved',()=>{
 assert.deepEqual(furniturePalette(false),{metal:0x3a3f48,steel:0xb9c0c8,conc:0xcfc6bb,wood:0xa8633a,leaf:0x3fae7a,leaf2:0x6fd08c,trunk:0x5a3a28,glass:0x9fd8ff,red:0xe0442a,cyan:0x5fe6ff,orange:0xff8a2a,dark:0x22252b,white:0xeef2f6});
 const p=furniturePalette(true);
 for(const role of ['glass','red','orange','dark','white'])assert.equal(p[role],LEGACY_FURNITURE_PALETTE[role]);
 for(const role of ['leaf','leaf2','wood','conc','cyan','metal','steel'])assert.notEqual(p[role],LEGACY_FURNITURE_PALETTE[role]);
 assert.equal(planterSoil(false),LEGACY_FURNITURE_PALETTE.trunk);assert.notEqual(planterSoil(true),p.trunk);
});
test('leaf shading deterministic and bounded; pure legacy path',()=>{
 const samples=[];
 for(let i=0;i<20;i++){const x=i/3,y=i*.23,z=i*.13,ny=Math.sin(i);const v=foliageShade(true,x,y,z,ny);
  assert.ok(v>.70&&v<1.07);assert.equal(foliageShade(true,x,y,z,ny),v);assert.equal(foliageShade(false,x,y,z,ny),1);samples.push(v)}
 assert.ok(new Set(samples).size>15);
});
test('matte treatment only for natural material models, no other lamps/utility/glass',()=>{
 assert.ok(NATURAL_FURNITURE_MATERIAL.roughness>.8&&NATURAL_FURNITURE_MATERIAL.metalness<.1);
 for(const k of ['planter','bench','plaza']){assert.equal(useNaturalFurnitureMaterial(true,k),true);assert.equal(useNaturalFurnitureMaterial(false,k),false)}
 for(const k of ['lamp','hydrant','bin','rack','shelter','shelterGlass','flames'])assert.equal(useNaturalFurnitureMaterial(true,k),false);
});
