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

import {pocketCourtyardEnabled,pocketCourtyardIndex,pocketCourtyardApproach,pocketCourtyardApproachCandidates,COURTYARD_ROAD_PAD,pocketCourtyardPlan,buildPocketCourtyardGeometry,pocketCourtyardMaterial,pocketCourtyardDaylightMix,POCKET_COURT_DAYLIGHT_GLSL} from './street-prop-art.mjs';
test('courtyard preview is explicitly XRPL only and picks one already-authored plaza',()=>{
 assert.equal(pocketCourtyardEnabled(new URLSearchParams(),'xrpl'),false);
 assert.equal(pocketCourtyardEnabled(new URLSearchParams('embercourtyard=1'),'solana'),false);
 assert.equal(pocketCourtyardEnabled(new URLSearchParams('embercourtyard=1'),'xrpl'),true);
 assert.equal(pocketCourtyardIndex([]),-1);
 const list=[{x:30,z:40},{x:10,z:4},{x:-10,z:-4}];
 const before=JSON.stringify(list);assert.equal(pocketCourtyardIndex(list),1);assert.equal(pocketCourtyardIndex(list,p=>p.x!==10),2);assert.equal(JSON.stringify(list),before);
});
test('stone, seat, low plant strips and pavers remain inside original plaza/bench surfaces',()=>{
 const {boxes,tiles,leaves}=pocketCourtyardPlan();
 for(const b of [...boxes,...tiles]){
   assert.ok(b.x-b.w/2>=-3.001&&b.x+b.w/2<=3.001);
   assert.ok(b.z-b.d/2>=-2.301&&b.z+b.d/2<=2.901);
   assert.ok(b.y-b.h/2>=-.001&&b.y+b.h/2<=1.091);
 }
 for(const t of tiles){assert.ok(Math.abs(t.x)+t.w/2<=2.5&&t.z-t.d/2>=-1.1&&Math.abs(t.y+t.h/2-.6)<1e-8)}
 for(const p of leaves){
   const r=Math.hypot(p.sx,p.sz);
   assert.ok(Math.abs(p.x)-r>2.5&&Math.abs(p.x)+r<3);
   assert.ok(p.z-r>=-1.1&&p.z+r<2.9&&p.y+p.sy<.70);
 }
 const bench=boxes.filter(b=>b.y>.8);
 for(const b of bench){assert.ok(b.x-b.w/2>=.699&&b.x+b.w/2<=2.501&&b.z-b.d/2>=1.749&&b.z+b.d/2<=2.251)}
 assert.equal(tiles.length,27);assert.equal(leaves.length,66);
});

test('approach uses a sampled clear side or returns null without inventing a route',()=>{
 const p={x:0,z:0,yaw:0};
 const a=pocketCourtyardApproach(p,(x,z)=>x>3.5);
 assert.deepEqual(a,{start:{x:3.8,z:-1.1},end:{x:3.8,z:2.5}});
 assert.equal(pocketCourtyardApproach(p,()=>false),null);
 assert.equal(pocketCourtyardApproach(p,(x,z)=>Math.abs(x)>3.5&&Math.abs(z)>1),null);
});

test('actual Three primitive buffers are finite, matte, bounded and small enough for a single static draw',async()=>{
 const THREE=await import('../vendor/three/build/three.module.min.js');
 const geometry=buildPocketCourtyardGeometry(THREE,parts=>{
   // Same non-indexed attributes concatenated by the renderer's merge utility.
   const g=new THREE.BufferGeometry();
   for(const name of ['position','normal','color']){
     const arrays=parts.map(p=>p.attributes[name].array);
     assert.ok(parts.every(p=>!p.index&&!p.attributes.uv&&p.attributes[name].itemSize===3));
     const a=new Float32Array(arrays.reduce((n,x)=>n+x.length,0));
     let offset=0;for(const x of arrays){a.set(x,offset);offset+=x.length;}
     g.setAttribute(name,new THREE.BufferAttribute(a,3));
   }
   return g;
 });
 geometry.computeBoundingBox();const b=geometry.boundingBox;
 assert.ok(b.min.x>=-3.02&&b.max.x<=3.02&&b.min.z>=-2.45&&b.max.z<=2.91&&b.min.y>=-.001&&b.max.y<=1.49);
 const tris=geometry.attributes.position.count/3;
 assert.ok(tris<3000&&tris>1000);
 assert.ok(Object.values(geometry.attributes).every(a=>a.array.every(Number.isFinite)));
 assert.ok(geometry.attributes.color.array.every(x=>x>=0&&x<=1));
 assert.equal(geometry.attributes.position.count,geometry.attributes.normal.count);
 geometry.dispose();
});

test('actual sidewalk is eligible but asphalt plus body clearance and real obstacles are not',()=>{
 const p={x:0,z:0,yaw:0};
 // Original plaza is 7.5m off a straight street centre. 4.8m road mask
 // includes sidewalk, so the old full mask rejected clear sidewalk routes.
 const distance=z=>Math.abs(z+7.5),road=(x,z,pad=0)=>distance(z)<4.8+pad;
 // Both flanks are blocked, but a sidewalk outside 3m asphalt margin remains.
 const c=(x,z)=>Math.abs(x)<=3.5&&!road(x,z,COURTYARD_ROAD_PAD)&&z<-2.7;
 const path=pocketCourtyardApproach(p,c);
 assert.ok(path);assert.ok(road(path.start.x,path.start.z)); // real sidewalk
 assert.ok(!road(path.start.x,path.start.z,COURTYARD_ROAD_PAD));
 assert.ok(path.start.z<=-2.9&&path.start.z>=-3.95); // ≥.6m from stair tip
 assert.ok(pocketCourtyardApproachCandidates(p).length===17);
 assert.equal(pocketCourtyardApproach(p,(x,z)=>c(x,z)&&!(z<-2.7)),null);
});

test('selected courtyard daylight is bounded, off at night and weakened by storms',()=>{
 assert.equal(pocketCourtyardDaylightMix(0,0),0);
 assert.equal(pocketCourtyardDaylightMix(.12,0),0);
 assert.equal(pocketCourtyardDaylightMix(1,0),1);
 assert.ok(Math.abs(pocketCourtyardDaylightMix(1,1)-.35)<1e-9);
 assert.ok(pocketCourtyardDaylightMix(.2,0)<pocketCourtyardDaylightMix(.5,0));
});
test('only selected material adds neutral diffuse before original fog/tone mapping; actual Three shader anchors and uniform references',async()=>{
 const THREE=await import('../vendor/three/build/three.module.min.js');
 const U={day:{value:1},storm:{value:0}},m=pocketCourtyardMaterial(THREE,U);
 const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
 m.onBeforeCompile(shader);
 assert.ok(THREE.ShaderChunk.common.includes('inverseTransformDirection'));
 assert.ok(shader.fragmentShader.includes(POCKET_COURT_DAYLIGHT_GLSL));
 assert.ok(shader.fragmentShader.indexOf('outgoingLight=mix')<shader.fragmentShader.indexOf('#include <tonemapping_fragment>'));
 assert.ok(shader.fragmentShader.indexOf('#include <tonemapping_fragment>')<shader.fragmentShader.indexOf('#include <fog_fragment>'));
 assert.equal(shader.uniforms.bcCourtDaylight,U.day);
 assert.equal(shader.uniforms.bcCourtStorm,U.storm);
 assert.equal(shader.uniforms.bcCourtGrade,m.userData.pocketCourtGrade);
 assert.equal(m.emissive.getHex(),0);
 assert.equal(m.vertexColors,true);assert.equal(m.roughness,.90);assert.equal(m.metalness,.06);
 assert.notEqual(m.customProgramCacheKey(),new THREE.MeshStandardMaterial().customProgramCacheKey());
 m.dispose();
});

import {streetRackEnabled,STREET_RACK_ENVELOPE,buildStreetRack} from './street-prop-art.mjs';
test('bike rack defaults on only in XRPL; exact rollback',()=>{
 for(const s of ['', 'streetrack=1'])assert.equal(streetRackEnabled(new URLSearchParams(s),'xrpl'),true);
 assert.equal(streetRackEnabled(new URLSearchParams('streetrack=0'),'xrpl'),false);
 for(const city of ['solana','sui',undefined])assert.equal(streetRackEnabled(new URLSearchParams(),city),false);
});
test('grounded hoops and continuous grind rail stay in previous static budget and actual rail envelope',async()=>{
 const THREE=await import('../vendor/three/build/three.module.min.js');
 const geometry=buildStreetRack(THREE,parts=>{
  assert.equal(parts.length,13);
  const g=new THREE.BufferGeometry();
  for(const name of ['position','normal','color']){
   const a=parts.flatMap(p=>Array.from(p.attributes[name].array));
   g.setAttribute(name,new THREE.Float32BufferAttribute(a,3));
  }
  // Each hoop starts/finishes beneath a footing and reaches its existing top rail.
  for(let i=0;i<12;i+=3){
   parts[i].computeBoundingBox();
   assert.ok(parts[i].boundingBox.min.y<.03);
   assert.ok(parts[i].boundingBox.max.y>.37);
   assert.ok(parts[i].boundingBox.max.y<.381);
   for(const foot of parts.slice(i+1,i+3)){
    foot.computeBoundingBox();
    assert.ok(Math.abs(foot.boundingBox.min.y)<1e-7);
    assert.ok(foot.boundingBox.max.y>.025);
   }
  }
  const rail=parts[12];rail.computeBoundingBox();
  assert.ok(Math.abs(rail.boundingBox.max.y-.4)<1e-7);
  return g;
 });
 // Original 4 TorusGeometry(.3,.03,6,12,PI) + one box = 588 tris.
 const b=geometry.boundingBox,e=STREET_RACK_ENVELOPE;
 assert.equal(geometry.attributes.position.count/3,588);
 assert.ok(b.min.x>=-e.halfX-1e-7&&b.max.x<=e.halfX+1e-7);
 assert.ok(b.min.z>=-e.halfZ-1e-7&&b.max.z<=e.halfZ+1e-7);
 assert.ok(b.min.y>=-1e-7&&b.max.y<=e.height+1e-7);
 assert.equal(geometry.attributes.position.count,geometry.attributes.normal.count);
 assert.ok(Object.values(geometry.attributes).every(a=>a.array.every(Number.isFinite)));
 // Every outward face agrees with its supplied smooth normal (no inside-out strip).
 const {position:p,normal:n}=geometry.attributes;
 for(let i=0;i<p.count;i+=3){
  const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);
  const f=b.sub(a).cross(c.sub(a)),N=new THREE.Vector3().fromBufferAttribute(n,i);
  assert.ok(f.dot(N)>0,'outward face '+i);
 }
 geometry.dispose();
});
