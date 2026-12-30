import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {planCityNature} from './city-nature-plan.mjs';
import {buildNatureGeometry,natureArtEnabled,installCityNature,planTurfNature,buildTurfTexture,installTurfArt,natureDaylightMix,applyNatureDaylight} from './city-nature-render.mjs';
test('deterministic tapered geometry and bounded original horizontal envelope',()=>{
 {
  const a=buildNatureGeometry(),b=buildNatureGeometry(),p=a.attributes.position;
  assert.equal(p.count/3,15);
  for(const k of ['position','normal','color'])assert.deepEqual(a.attributes[k].array,b.attributes[k].array);
  for(let i=0;i<p.count;i++){assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=.220001&&p.getY(i)>=-.500001&&p.getY(i)<=.500001);assert.ok(a.attributes.normal.array.slice(i*3,i*3+3).every(Number.isFinite));}
  assert.equal(a.boundingBox.min.y,-.5);assert.equal(a.boundingBox.max.y,.5);a.dispose();b.dispose();
 }
});
function fixture(){
 const scene=new THREE.Scene(),turf=new THREE.InstancedMesh(new THREE.CircleGeometry(1,10).rotateX(-Math.PI/2),new THREE.MeshLambertMaterial({color:0x2f7a3a,emissive:0x0c3016}),20),m=new THREE.Matrix4();turf.name='shore-park-grass';
 for(let i=0;i<turf.count;i++)turf.setMatrixAt(i,m.compose(new THREE.Vector3(180+i*12,.06,80),new THREE.Quaternion(),new THREE.Vector3(3.2,1,2.56)));scene.add(turf);
 const estate={beach:{contains:()=>false},inLake:()=>false,inCityIsland:()=>false,roadO:{x:0,z:0},dir:{x:0,z:1}},world={groundAt:()=>0,isCitySurfaceWet:()=>false,U:{day:{value:.7},storm:{value:0}}},props={items:[],lights:[]},onRoad=()=>false,colliders=[];
 return {scene,turf,estate,world,props,onRoad,colliders,tier:'low'};
}
test('only supported authored inset turf, no fake pad, deterministic bounded limits, fail closed on missing geography',()=>{
 const f=fixture(),before=f.turf.instanceMatrix.array.slice(),a=planTurfNature(f);assert.equal(a.length,24);assert.deepEqual(planTurfNature(f),a);assert.deepEqual(f.turf.instanceMatrix.array,before);
 for(const p of a){assert.ok(Math.abs(p.y-.06)<1e-7&&p.height>=.28&&p.height<=.46&&!p.flower);const x=180+p.turf*12,z=80;assert.ok(Math.hypot((p.x-x)/3.2,(p.z-z)/2.56)<.401);}
 for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)assert.ok(Math.hypot(a[i].x-a[j].x,a[i].z-a[j].z)>=.72);
 for(const key of ['scene','estate','world','props','onRoad','colliders'])assert.deepEqual(planTurfNature({...f,[key]:null}),[]);
 for(const key of ['inLake','inCityIsland'])assert.deepEqual(planTurfNature({...f,estate:{...f.estate,[key]:()=>true}}),[]);
 assert.deepEqual(planTurfNature({...f,estate:{...f.estate,beach:{contains:()=>true}}}),[]);assert.deepEqual(planTurfNature({...f,onRoad:()=>true}),[]);
 assert.deepEqual(planTurfNature({...f,world:{...f.world,isCitySurfaceWet:()=>true}}),[]);assert.deepEqual(planTurfNature({...f,world:{...f.world,groundAt:()=>2}}),[]);
 const denied=planTurfNature({...f,colliders:[{x:180,z:80,r:2}],props:{items:[[192,80,2]],lights:[]}});assert.ok(denied.every(p=>p.turf>=2));
 f.turf.visible=false;assert.deepEqual(planTurfNature(f),[]);
});
test('explicit rollback and other chains retain original cones and exact plan; active bounded single draw and cleanup',()=>{
 const f=fixture(),nodes=[{pos:{x:180,z:0},distR:65,w:4}],opts={nodes,onRoad:f.onRoad,colliders:[],tier:'low',scene:f.scene};
 const expected=planCityNature(opts),saved=globalThis.location,savedWindow=globalThis.window;
 try{
  globalThis.window={__cityScene:'xrpl',__estate:f.estate,__props:f.props,__city:f.world};
  assert.equal(natureArtEnabled(new URLSearchParams()),true);assert.equal(natureArtEnabled(new URLSearchParams('natureart=0')),false);assert.equal(natureArtEnabled(new URLSearchParams(),'sui'),false);
  globalThis.location={search:'?natureart=0'};const old=installCityNature(opts),oldMeshes=f.scene.children.slice(1);
  assert.equal(old.count,expected.length);assert.ok(oldMeshes.every(m=>m.geometry.index.count/3===9));const matrices=oldMeshes.map(m=>m.instanceMatrix.array.slice());old.dispose();
  globalThis.location={search:''};globalThis.window.__cityScene='sui';const other=installCityNature(opts);assert.equal(other.count,expected.length);assert.deepEqual(f.scene.children.slice(1).map(m=>m.instanceMatrix.array),matrices);other.dispose();
  globalThis.window.__cityScene='xrpl';const next=installCityNature(opts),mesh=f.scene.children[1];assert.equal(next.count,24);assert.equal(next.draws,1);assert.equal(mesh.count,24);assert.equal(mesh.geometry.attributes.position.count/3,15);assert.equal(mesh.castShadow,false);assert.equal(mesh.receiveShadow,false);assert.equal(mesh.material.type,'MeshLambertMaterial');assert.equal(mesh.material.emissive.getHex(),0);assert.equal(mesh.material.transparent,false);assert.equal(mesh.material.map,null);
  next.dispose();assert.deepEqual(f.scene.children,[f.turf]);
 }finally{if(saved===undefined)delete globalThis.location;else globalThis.location=saved;if(savedWindow===undefined)delete globalThis.window;else globalThis.window=savedWindow;}
});

test('original opaque 128² turf albedo, mipmap budget and deterministic mottling; exact old geometry, narrowed material and restoration',()=>{
 const a=buildTurfTexture(),b=buildTurfTexture();assert.deepEqual(a.image.data,b.image.data);assert.equal(a.image.width,128);assert.equal(a.image.height,128);assert.equal(a.image.data.length,65536);assert.equal(a.generateMipmaps,true);assert.equal(a.minFilter,THREE.LinearMipmapLinearFilter);assert.equal(a.magFilter,THREE.LinearFilter);assert.equal(a.colorSpace,THREE.SRGBColorSpace);
 for(let i=0;i<a.image.data.length;i+=4){assert.equal(a.image.data[i+3],255);assert.ok(a.image.data[i]>=100&&a.image.data[i]<=190&&a.image.data[i+1]>=115&&a.image.data[i+1]<=190&&a.image.data[i+2]>=75&&a.image.data[i+2]<=150);}
 assert.ok(new Set(a.image.data.filter((_,i)=>i%4===0)).size>=25);a.dispose();b.dispose();
 const {scene,turf,world}=fixture(),original=turf.material,geometry=turf.geometry,matrix=turf.instanceMatrix.array.slice(),positions=geometry.attributes.position.array.slice(),index=geometry.index.array.slice();
 const art=installTurfArt(scene,world.U);assert.ok(art);assert.equal(turf.geometry,geometry);assert.deepEqual(turf.instanceMatrix.array,matrix);assert.deepEqual(geometry.attributes.position.array,positions);assert.deepEqual(geometry.index.array,index);assert.equal(turf.material.type,original.type);assert.equal(turf.material.transparent,false);assert.equal(turf.material.map.image.data.length,65536);
 for(const k of ['r','g','b'])assert.ok(turf.material.emissive[k]<=original.emissive[k]);
 assert.equal(installTurfArt(scene,world.U),null);art.dispose();assert.equal(turf.material,original);assert.equal(turf.material.map,null);
 assert.equal(natureArtEnabled(new URLSearchParams('embervista=1')),false);assert.equal(natureArtEnabled(new URLSearchParams('embervista=1&natureart=1')),true);
});

test('strict local diffuse response night zero, storm attenuation, authored albedo and material identity retained',()=>{
 const U={day:{value:.7},storm:{value:0}},grade={value:1};
 for(const d of [0,.04,.12])for(const s of [0,.3,1])assert.equal(natureDaylightMix(d,s),0);
 assert.equal(natureDaylightMix(.74,0),.86);assert.ok(Math.abs(natureDaylightMix(.74,.3)-.6923)<1e-12);assert.ok(Math.abs(natureDaylightMix(.74,1)-.301)<1e-12);
 for(const role of ['turf','blades']){
  const m=new THREE.MeshLambertMaterial({vertexColors:role==='blades'}),emissive=m.emissive.getHex();assert.equal(applyNatureDaylight(m,null,grade,role),false);assert.equal(applyNatureDaylight(m,U,grade,role),true);
  const shader={fragmentShader:THREE.ShaderLib.lambert.fragmentShader,uniforms:{}};m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.bcNatureDay,U.day);assert.equal(shader.uniforms.bcNatureStorm,U.storm);assert.equal(shader.uniforms.bcNatureGrade,grade);
  assert.ok(shader.fragmentShader.includes('outgoingLight=mix(outgoingLight,bcNatureDiffuse,bcNatureMix)'));assert.ok(shader.fragmentShader.includes('smoothstep(.12,.74,bcNatureDay)'));
  assert.equal(m.emissive.getHex(),emissive);assert.equal(m.type,'MeshLambertMaterial');m.dispose();
 }
});
