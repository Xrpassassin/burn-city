import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {MAUSOLEUM_KEYS,MAUSOLEUM_PROFILES,mausoleumProfile} from './civic-mausoleum.mjs';
import {companionLowCost,makeCompanionArt,companionFrontDirection,companionColumnPlan,makeCompanionColumn,makeCompanionCornice,makeCompanionPlinth,makeCompanionPediment,companionFill} from './civic-mausoleum-companions.mjs';
const imm=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.IMM],pyro=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.PYRO],q=s=>new URLSearchParams(s);
test('independent exact IMM/PYRO defaults and isolated explicit rollback',()=>{const nodes=[{name:'BURN',key:MAUSOLEUM_KEYS.BURN},{name:'IMM',key:MAUSOLEUM_KEYS.IMM},{name:'XRPyro',key:MAUSOLEUM_KEYS.PYRO}];for(const [flag,name] of [['mausoleum','BURN'],['immmausoleum','IMM'],['pyromausoleum','XRPyro']]){assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q(['mausoleum','immmausoleum','pyromausoleum'].map(f=>f+'='+(f===flag?'1':'0')).join('&')),null)?.name||null),nodes.map(n=>n.name===name?name:null));assert.ok(nodes.every(n=>mausoleumProfile(n,q(flag+'=1'),{id:'solana'})===null));}assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q(''),null)?.name||null),['BURN','IMM','XRPyro']);assert.equal(mausoleumProfile(nodes[0],q(''),null).ashlar,true);assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q('immmausoleum=0'),null)?.name||null),['BURN',null,'XRPyro']);assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q('pyromausoleum=0'),null)?.name||null),['BURN','IMM',null]);assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q('mausoleum=0'),null)?.name||null),[null,'IMM','XRPyro']);assert.ok(nodes.every(n=>mausoleumProfile(n,q('mausoleum=0&immmausoleum=0&pyromausoleum=0'),null)===null));assert.equal(mausoleumProfile({...nodes[1],key:'rFAKE-IMM'},q('immmausoleum=1'),null),null);assert.equal(mausoleumProfile({...nodes[2],name:'IMM'},q('pyromausoleum=1'),null),null);assert.deepEqual(nodes.map(n=>mausoleumProfile(n,q('mausoleum=1&immmausoleum=1&pyromausoleum=1'),null).name),nodes.map(n=>n.name));});
function bounds(g,r,lo,hi){const p=g.attributes.position;for(let i=0;i<p.count;i++){assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=r+2e-5);assert.ok(p.getY(i)>=lo-2e-5&&p.getY(i)<=hi+2e-5);}for(const a of Object.values(g.attributes))assert.ok([...a.array].every(Number.isFinite));g.dispose();}
test('distinct Ionic/Doric columns, cornices, plinths and actual pediment stay in envelopes',()=>{for(const profile of [imm,pyro])for(const w of [1.6,4,6.57,7.06,12,20])for(const sides of [4,6,8]){const h=Math.max(12,w*2.9),plan=companionColumnPlan(profile,w,h,sides);assert.ok(plan.center+plan.radius<=w*1.05);assert.ok(plan.height+plan.foot<h);const col=makeCompanionColumn(THREE,plan);assert.ok(col.index.count/3<600);bounds(col,plan.radius,-plan.height/2,plan.height/2);bounds(makeCompanionCornice(THREE,profile,w*.84,sides),w*.84*1.18,-.3,.3);bounds(makeCompanionPlinth(THREE,profile,w),w*2.05,-.25,.25);const ped=makeCompanionPediment(THREE,profile,{cw:w,sh:h,top:w*.84},sides,[Math.sin(Math.PI/sides),Math.cos(Math.PI/sides)]);assert.ok(ped.attributes.position.count/3<100);bounds(ped,w*1.05,0,h);}});
test('styles have distinct geometry, front faces actual city center, restrained fill',()=>{const a=companionColumnPlan(imm,7,20,8),b=companionColumnPlan(pyro,7,20,8);assert.notDeepEqual(a,b);const x=makeCompanionColumn(THREE,a),y=makeCompanionColumn(THREE,b);assert.notEqual(x.attributes.position.count,y.attributes.position.count);x.dispose();y.dispose();for(const [node,profile] of [[{pos:{x:175,z:0}},imm],[{pos:{x:123.74,z:-123.74}},pyro]])for(const sides of [4,6,8]){const d=companionFrontDirection(node,sides),r=Math.hypot(node.pos.x,node.pos.z);assert.ok(Math.abs(Math.hypot(...d)-1)<1e-10);assert.ok((-node.pos.x*d[0]-node.pos.z*d[1])/r>=Math.cos(Math.PI/sides)-1e-10);assert.ok(companionFill(profile,0).stone<companionFill(profile,1).stone);}assert.notDeepEqual(companionFill(imm,1),companionFill(pyro,1));});

test('low-only companion trim is independently reversible, preserves both actual textures and uses one albedo sample',()=>{
 const doc={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
 const renderer={capabilities:{getMaxAnisotropy:()=>4}},textures={white:new THREE.Texture(),dark:new THREE.Texture(),loaded:true};
 for(const tier of ['low','medium','high'])for(const flag of ['','companionlite=0','companionlite=1','companionlite=bad']){
  const low=companionLowCost(tier,q(flag));assert.equal(low,tier==='low'&&(flag===''||flag==='companionlite=1'));
  for(const profile of [imm,pyro]){
   const original=makeCompanionArt(THREE,doc,renderer,profile,textures),candidate=makeCompanionArt(THREE,doc,renderer,profile,textures,low);
   for(const role of ['stone','cornice','darkStone']){
    const a=original[role],b=candidate[role];assert.equal(b.type,low?'MeshLambertMaterial':'MeshStandardMaterial');
    assert.equal(b.map,a.map);assert.equal(b.emissiveMap,a.emissiveMap);assert.equal(b.color.getHex(),a.color.getHex());assert.equal(b.emissive.getHex(),a.emissive.getHex());assert.equal(b.emissiveIntensity,a.emissiveIntensity);
    if(low&&b.emissiveMap===b.map){const shader={fragmentShader:THREE.ShaderLib.lambert.fragmentShader};b.onBeforeCompile(shader);assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance *= sampledDiffuseColor.rgb;'));assert.ok(!shader.fragmentShader.includes('#include <emissivemap_fragment>'));assert.ok(THREE.ShaderChunk.map_fragment.includes('vec4 sampledDiffuseColor = texture2D( map, vMapUv )'));assert.ok(shader.fragmentShader.indexOf('#include <map_fragment>')<shader.fragmentShader.indexOf('totalEmissiveRadiance *= sampledDiffuseColor.rgb;'));}
    a.dispose();b.dispose();
   }
   original.plaque.dispose();candidate.plaque.dispose();
  }
 }
 textures.white.dispose();textures.dark.dispose();
});
test('low detail eliminates only selected column rings, retaining radial capital/shaft style and exact envelope',()=>{
 for(const profile of [imm,pyro])for(const w of [1.6,4,6.57,7.06,12,20])for(const sides of [4,6,8]){
  const h=Math.max(12,w*2.9),a=companionColumnPlan(profile,w,h,sides),b=companionColumnPlan(profile,w,h,sides,true);
  assert.deepEqual({...b,low:false},a);const full=makeCompanionColumn(THREE,a),lite=makeCompanionColumn(THREE,b);
  assert.equal(full.index.count/3-lite.index.count/3,3*a.radialSegments*2);
  full.computeBoundingBox();lite.computeBoundingBox();assert.ok(full.boundingBox.min.distanceTo(lite.boundingBox.min)<1e-6&&full.boundingBox.max.distanceTo(lite.boundingBox.max)<1e-6);
  bounds(full,a.radius,-a.height/2,a.height/2);bounds(lite,b.radius,-b.height/2,b.height/2);
 }
});
