import assert from 'node:assert/strict';
import {createEstatesIslandRenderer} from './estates-island-renderer.mjs';
class Geometry { constructor(...args){this.args=args;this.disposed=false;} dispose(){this.disposed=true;} }
class Group { constructor(){this.children=[];this.name='';this.position={set(){}};this.rotation={x:0};this.scale={set(){}};} add(x){this.children.push(x);x.parent=this;} remove(x){this.children=this.children.filter(y=>y!==x);} traverse(fn){fn(this);for(const x of this.children)x.traverse?x.traverse(fn):fn(x);} }
class Mesh { constructor(geometry,material){this.geometry=geometry;this.material=material;this.position={set:(x,y,z)=>{this.xyz=[x,y,z];}};this.rotation={x:0};this.scale={set(){}};this.userData={};this.name='';} }
class LineSegments extends Mesh {}
class Mat { constructor(options){this.options=options;this.color={set:value=>{this.options.color=value;}};this.disposed=false;} dispose(){this.disposed=true;} }
const THREE={Group,Mesh,LineSegments,MeshStandardMaterial:Mat,LineBasicMaterial:Mat,BoxGeometry:Geometry,CylinderGeometry:Geometry,ConeGeometry:Geometry,CircleGeometry:Geometry,RingGeometry:Geometry,EdgesGeometry:Geometry,DoubleSide:2};
const scene=new Group();
const manifest={objects:[
{id:'ground',kind:'terrain',position:{x:0,y:0,z:0},dimensions:{width:100,depth:120},material:'grass'},
{id:'lake',kind:'water',position:{x:0,y:-1,z:0},dimensions:{width:200,depth:220},material:'lake-water'},
{id:'road-x',kind:'road',orientation:'x',position:{x:0,y:0,z:0},dimensions:{width:3,length:40,height:.2},material:'asphalt'},
{id:'road-z',kind:'road',orientation:'z',position:{x:0,y:0,z:0},dimensions:{width:4,length:30,height:.2},material:'asphalt'},
{id:'bridge',kind:'bridge',position:{x:0,y:0,z:0},dimensions:{width:8,length:24,height:.8},material:'weathered-concrete'},
{id:'bridge-z',kind:'bridge',orientation:'z',position:{x:0,y:0,z:0},dimensions:{width:8,length:24,height:.8},material:'weathered-concrete'},
{id:'lot',propertyId:'starter-01',kind:'property-lot',position:{x:10,y:0,z:12},dimensions:{width:20,depth:18},material:'lot-boundary',tier:'starter',buildingFootprint:{width:8,depth:7,height:5}},
{id:'gate',kind:'entrance-trigger',position:{x:0,y:0,z:30},dimensions:{radius:5,height:4},destinationId:'estates-island'},
{id:'welcome-kiosk',kind:'landmark',style:'kiosk',position:{x:0,y:0,z:40},dimensions:{width:4,depth:3,height:2.5},material:'timber'}
]};
let interactions=0;
const renderer=createEstatesIslandRenderer({THREE,scene,manifest,onInteract:()=>interactions++});
assert.equal(scene.children.length,1);
assert.equal(renderer.objectCount,9,'renderer registers every manifest object, including each blockout type');
assert.equal(renderer.neighborhood.fixtureCount,0,'legacy manifests without furniture render safely');
assert(renderer.getObject('welcome-kiosk').length>=6,'public kiosk renders a counter, posts, roof, and sign as separate meshes');
assert.ok(renderer.getObject('lot').length>=3);
assert.deepEqual(renderer.getObject('road-x')[0].geometry.args,[40,.2,3],'X-oriented road must put length on X and width on Z');
assert.deepEqual(renderer.getObject('road-z')[0].geometry.args,[4,.2,30],'Z-oriented road must put width on X and length on Z');
assert.deepEqual(renderer.getObject('bridge')[0].geometry.args,[24,.8,8],'bridge length must run along X');
assert.deepEqual(renderer.getObject('bridge-z')[0].geometry.args,[8,.8,24],'explicit Z-oriented bridge must put its length along Z');
const boundary=renderer.getObject('lot')[0];
renderer.setOwnership([{propertyId:'starter-01',owner:'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb'}]);assert.equal(boundary.material.options.color,0x4a9fff);assert.equal(boundary.userData.owned,true);
renderer.setAppearance([{propertyId:'starter-01',level:2}]);assert.equal(boundary.material.options.color,0x4a9fff,'appearance previews retain the ownership border');
renderer.setOwnership([]);assert.equal(boundary.material.options.color,0xe5b45d);
renderer.setOwnership([{propertyId:'starter-01',owner:'forged'}]);assert.equal(boundary.material.options.color,0xe5b45d);
const gate=renderer.getObject('gate')[0];
gate.userData.interact();assert.equal(interactions,1);
assert.equal(renderer.dispose(),true);
assert.equal(renderer.dispose(),false);
assert.equal(scene.children.length,0);
assert.throws(()=>createEstatesIslandRenderer({scene,manifest}),/Three.js constructor required/);

// Real three.js: lot borders are a flat lit frame mesh (no 1-px GL lines that
// crawl when the camera moves) and the shoreline ring no longer z-fights the
// grass (Dec 2, 2026, Derrik: "a bunch of lines moving" on Estates island).
{
  const {registerHooks}=await import('node:module');
  registerHooks({resolve(s,c,n){if(s==='three')return{url:new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return n(s,c);}});
  const T=await import('three');
  const realScene=new T.Scene();
  const real=createEstatesIslandRenderer({THREE:T,scene:realScene,manifest:{objects:[
    {id:'ground',kind:'terrain',position:{x:0,y:0,z:0},dimensions:{width:100,depth:120},material:'grass'},
    {id:'shore',kind:'shoreline',position:{x:0,y:0,z:0},dimensions:{innerRadius:49,outerRadius:60}},
    manifest.objects.find(o=>o.id==='lot')]},onInteract:()=>{}});
  const lines=[];realScene.traverse(n=>{if(n.isLine||n.isLineSegments)lines.push(n.name);});
  assert.deepEqual(lines,[],'island draws no GL line primitives (they alias into moving lines without MSAA)');
  const border=real.getObject('lot')[0];
  assert.ok(border.isMesh&&!border.isLineSegments&&border.userData.lotBorder,'lot border is a mesh frame');
  assert.ok(border.material.isMeshStandardMaterial&&border.material.polygonOffset,'border is lit and polygon-offset over the grass');
  assert.ok(border.material.transparent&&border.material.depthWrite===false,'far fade blends over the grass');
  assert.equal(border.material.customProgramCacheKey(),real.getObject('lot')[0].material.customProgramCacheKey(),'one shared program key');
  const aB=border.geometry.getAttribute('aBorder');assert.ok(aB&&aB.itemSize===3&&aB.count===16,'per-vertex across direction + inner flag');
  {const sh={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
   border.material.onBeforeCompile(sh);
   assert.ok(/bcK=clamp\(uBorderMinPx/.test(sh.vertexShader)&&/transformed\+=bcAcross/.test(sh.vertexShader),'vertex shader widens sub-pixel strips');
   assert.ok(/diffuseColor\.a\*=vBorderA/.test(sh.fragmentShader),'fragment shader fades widened strips');
   assert.ok(sh.uniforms.uBorderVp&&sh.uniforms.uBorderMinPx&&!/uniform vec2 uBorderVp/.test(sh.fragmentShader),'uniforms declared in the vertex stage only');}
  {const pos=border.geometry.getAttribute('position'),idx=border.geometry.index.array;
   for(let t=0;t<idx.length;t+=3){const a=new T.Vector3().fromBufferAttribute(pos,idx[t]),b=new T.Vector3().fromBufferAttribute(pos,idx[t+1]),c=new T.Vector3().fromBufferAttribute(pos,idx[t+2]);
    assert.ok(b.sub(a).cross(c.sub(a)).y>0,'every border triangle faces up');}}
  border.geometry.computeBoundingBox();const bb=border.geometry.boundingBox;
  assert.ok(Math.abs(bb.max.x-bb.min.x-20)<1e-6&&Math.abs(bb.max.z-bb.min.z-18)<1e-6&&bb.max.y-bb.min.y<1e-6,'flat 20x18 frame');
  assert.ok(border.position.y>0.01&&border.position.y<0.1,'border sits just above the grass, under roads (top 0.16)');
  assert.equal(border.geometry.index.count,24,'4 sides x 2 triangles, one draw per lot');
  real.setOwnership([{propertyId:'starter-01',owner:'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb'}]);
  assert.equal(border.material.color.getHex(),0x4a9fff,'ownership still recolours the border');
  const shore=real.getObject('shore')[0],ground=real.getObject('ground')[0];
  assert.ok(shore.position.y-ground.position.y>=0.015&&shore.material.polygonOffset,'shoreline ring is lifted off the grass plane (no z-fighting)');
  real.dispose();
  // For Sale yard signs: one instanced draw per part, not 3 meshes per lot
  // (browser-inventory keeps the 33-lot island under 250 draw calls).
  const {createEstateOwnerMarkers}=await import('./estates-owner-markers.mjs');
  const g=new T.Group(),lotsFS=[0,1,2].map(i=>({id:'l'+i,propertyId:'p'+i,tier:'starter',position:{x:i*22,y:0,z:0},dimensions:{width:20,depth:18},buildingFootprint:{width:8,depth:7,height:5}}));
  const markers=createEstateOwnerMarkers({THREE:T,parent:g,lots:lotsFS});markers.setOwners([]);
  const fs=markers.root.children.filter(n=>/^for-sale-/.test(n.name));
  assert.equal(fs.length,3,'post, board and cap are one draw each');
  assert.ok(fs.every(n=>n.isInstancedMesh&&n.count===3),'one instance per unsold lot');
  markers.setOwners([{propertyId:'p1',owner:'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb'}]);
  assert.ok(markers.root.children.filter(n=>/^for-sale-/.test(n.name)).every(n=>n.count===2),'sold lot drops its sign');
  markers.dispose();
}
console.log('estates-island-renderer: all tests passed');
