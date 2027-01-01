import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {MAUSOLEUM_KEYS,MAUSOLEUM_PROFILES,mausoleumProfile} from './civic-mausoleum.mjs';
import {companionLowCost,makeCompanionArt,companionFrontDirection,companionColumnPlan,makeCompanionColumn,makeCompanionCornice,makeCompanionPlinth,makeCompanionPediment,companionFill,companionBodyMaterial} from './civic-mausoleum-companions.mjs';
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

const img=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.IMG];
test('IMG observatory adopts exact existing key, sovereign per-profile rollback, no ticker spoof or cross-chain',()=>{
 const n={key:'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd-IMG',name:'IMG'};
 assert.equal(MAUSOLEUM_KEYS.IMG,n.key);assert.equal(mausoleumProfile(n,q(''),null),img);
 for(const flag of ['imgmausoleum=0','imgmausoleum=bad'])assert.equal(mausoleumProfile(n,q(flag),null),null);
 assert.equal(mausoleumProfile(n,q('mausoleum=0&immmausoleum=0&pyromausoleum=0'),null),img);
 assert.equal(mausoleumProfile({...n,key:'rFake-IMG'},q('imgmausoleum=1'),null),null);
 assert.equal(mausoleumProfile({...n,name:'IMG2'},q('imgmausoleum=1'),null),null);
 for(const planet of [{id:'solana'},{id:'sui'},{id:'ethereum'}])assert.equal(mausoleumProfile(n,q('imgmausoleum=1'),planet),null);
 assert.equal(mausoleumProfile({name:'BURN',key:MAUSOLEUM_KEYS.BURN},q('imgmausoleum=0'),null).ashlar,true);
});
test('observatory independent future grade trim remains bounded even on small actual footprint',()=>{
 for(const w of [1.6,4.22,6.57,12,20])for(const sides of [4,6,8]){
  const h=Math.max(12,w*2.9),plan=companionColumnPlan(img,w,h,sides),low=companionColumnPlan(img,w,h,sides,true);
  assert.ok(plan.center+plan.radius<=w*1.05);assert.ok(plan.height+plan.foot<h);
  const a=makeCompanionColumn(THREE,plan),b=makeCompanionColumn(THREE,low);
  assert.ok(a.index.count/3<600);assert.equal(a.index.count/3-b.index.count/3,3*plan.radialSegments*2);
  bounds(a,plan.radius,-plan.height/2,plan.height/2);bounds(b,plan.radius,-plan.height/2,plan.height/2);
  bounds(makeCompanionCornice(THREE,img,w*.84,sides),w*.84*1.18,-.3,.3);bounds(makeCompanionPlinth(THREE,img,w),w*2.05,-.25,.25);
  const relief=makeCompanionPediment(THREE,img,{cw:w,sh:h,top:w*.84},sides,[Math.sin(Math.PI/sides),Math.cos(Math.PI/sides)]);
  assert.ok(relief.attributes.position.count/3<220);bounds(relief,w*1.05,0,h);
 }
 assert.notDeepEqual(companionFill(img,1),companionFill(imm,1));assert.notDeepEqual(companionFill(img,1),companionFill(pyro,1));
});
test('IMG plaque has actual unique armillarys; old shared maps stay unchanged and low trim remains Lambert',()=>{
 const drawn=[],doc={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText:t=>drawn.push(t),beginPath(){},stroke(){},moveTo(){},lineTo(){},arc(){drawn.push('circle')},ellipse(){drawn.push('ellipse')}})})};
 const renderer={capabilities:{getMaxAnisotropy:()=>4}},white=new THREE.Texture(),dark=new THREE.Texture(),textures={white,dark,loaded:true};
 const art=makeCompanionArt(THREE,doc,renderer,img,textures,true);
 assert.deepEqual(drawn,['IMG','ASTRAL OBSERVATORY','circle','ellipse','circle','ellipse']);
 assert.deepEqual([art.plaque.image.width,art.plaque.image.height],[512,128]);
 for(const role of ['stone','cornice','darkStone']){assert.equal(art[role].type,'MeshLambertMaterial');assert.equal(art[role].map,role==='darkStone'?dark:white);}
 const n={w:4.22,h:27.66,pos:new THREE.Vector3(-50,0,-100)};
 const mat=companionBodyMaterial(THREE,{art,node:n,profile:img,sides:4,silhouette:0,U:{day:{value:1},flash:{value:0}},fogU:()=>({}),FOGV:'',TAIL:''});
 assert.deepEqual(mat.defines,{IMG_OBSERVATORY:''});assert.equal(mat.uniforms.radius.value,4.22);
 assert.equal(mat.uniforms.whiteStone.value,white);assert.equal(mat.uniforms.darkStone.value,dark);
 assert.match(mat.fragmentShader,/float archMask\(/);assert.match(mat.fragmentShader,/armillary medallion/);
 assert.equal(mat.uniforms.accent.value.getHex(),0x8a6bff);
 mat.dispose();for(const role of ['stone','cornice','darkStone','plaque'])art[role].dispose();white.dispose();dark.dispose();
});

const keep=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.RACC];
test('RACC keep selects only its exact issued currency and independently rolls back',()=>{
 const n={name:'RACC',key:'ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu-5241434300000000000000000000000000000000'};
 assert.equal(mausoleumProfile(n,q(''),null),keep);assert.equal(mausoleumProfile(n,q('raccmausoleum=1'),null),keep);
 for(const v of ['0','bad',''])assert.equal(mausoleumProfile(n,q('raccmausoleum='+v),null),null);
 assert.equal(mausoleumProfile({...n,key:'fake-RACC'},q('raccmausoleum=1'),null),null);
 assert.equal(mausoleumProfile({...n,name:'RACC2'},q('raccmausoleum=1'),null),null);
 for(const planet of [{id:'solana'},{id:'sui'},{id:'ethereum'}])assert.equal(mausoleumProfile(n,q('raccmausoleum=1'),planet),null);
 for(const p of [img,imm,pyro])assert.equal(mausoleumProfile({name:p.name,key:MAUSOLEUM_KEYS[p.name==='XRPyro'?'PYRO':p.name]},q('raccmausoleum=0'),null),p);
});
test('keep stepped trim and octagonal clustered supports remain inside existing envelope',()=>{
 for(const w of [1.6,4.56,6.57,12,20])for(const sides of [4,6,8]){
  const h=Math.max(12,w*2.9),plan=companionColumnPlan(keep,w,h,sides),low=companionColumnPlan(keep,w,h,sides,true);
  // Actual cylinder vertex set, corrected for the 4-sided rotated geometry.
  const a0=sides===4?Math.PI/4:0,angle=Math.PI/2-plan.phase-a0;
  assert.ok(Math.abs(angle/(Math.PI*2/sides)-Math.round(angle/(Math.PI*2/sides)))<1e-9);
  assert.ok(plan.center+plan.radius<=w*1.05);assert.ok(plan.height+plan.foot<h);
  const a=makeCompanionColumn(THREE,plan),b=makeCompanionColumn(THREE,low);
  assert.ok(a.index.count/3<600);assert.equal(a.index.count/3-b.index.count/3,3*plan.radialSegments*2);
  bounds(a,plan.radius,-plan.height/2,plan.height/2);bounds(b,plan.radius,-plan.height/2,plan.height/2);
  bounds(makeCompanionCornice(THREE,keep,w*.84,sides),w*.84*1.18,-.3,.3);bounds(makeCompanionPlinth(THREE,keep,w),w*2.05,-.25,.25);
  const relief=makeCompanionPediment(THREE,keep,{cw:w,sh:h,top:w*.84},sides,[Math.sin(Math.PI/sides),Math.cos(Math.PI/sides)]);
  assert.ok(relief.attributes.position.count/3<220);bounds(relief,w*1.05,0,h);
 }
 assert.notDeepEqual(companionFill(keep,1),companionFill(img,1));
});
test('RACC original heraldic plaque and mapped grey-green trim preserve shared maps',()=>{
 const drawn=[],doc={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText:t=>drawn.push(t),beginPath(){},stroke(){},moveTo(){},lineTo(){},closePath(){drawn.push('shield')},fill(){},arc(){drawn.push('circle')},ellipse(){drawn.push('ellipse')}})})};
 const renderer={capabilities:{getMaxAnisotropy:()=>4}},white=new THREE.Texture(),dark=new THREE.Texture(),textures={white,dark,loaded:true};
 const art=makeCompanionArt(THREE,doc,renderer,keep,textures,true);
 assert.deepEqual(drawn,['RACC','VERDANT KEEP','shield','ellipse','ellipse','circle','shield','ellipse','ellipse','circle']);
 assert.deepEqual([art.plaque.image.width,art.plaque.image.height],[512,128]);
 for(const role of ['stone','cornice','darkStone']){assert.equal(art[role].type,'MeshLambertMaterial');assert.equal(art[role].map,role==='darkStone'?dark:white);}
 const n={w:4.56,h:33.67,pos:new THREE.Vector3(-50,0,-100)};
 const mat=companionBodyMaterial(THREE,{art,node:n,profile:keep,sides:4,silhouette:0,U:{day:{value:1},flash:{value:0}},fogU:()=>({}),FOGV:'',TAIL:''});
 assert.deepEqual(mat.defines,{RACC_KEEP:''});assert.equal(mat.uniforms.radius.value,4.56);
 assert.equal(mat.uniforms.whiteStone.value,white);assert.equal(mat.uniforms.darkStone.value,dark);
 assert.match(mat.fragmentShader,/float archMask\(/);assert.match(mat.fragmentShader,/heraldic raccoon-mask relief/);
 assert.equal(mat.uniforms.accent.value.getHex(),0x00ffa8);
 mat.dispose();for(const role of ['stone','cornice','darkStone','plaque'])art[role].dispose();white.dispose();dark.dispose();
});

const fuse=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.FUSE],aviary=MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.KYC3];
test('FUSE and KYC3 admit independently only exact real issuer identities, fail closed and never leak cross chain',()=>{
 const pair=[{name:'FUSE',key:'rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt-4655534500000000000000000000000000000000'},{name:'KYC3',key:'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000'}];
 assert.deepEqual(pair.map(n=>mausoleumProfile(n,q(''),null)),[fuse,aviary]);
 assert.deepEqual(pair.map(n=>mausoleumProfile(n,q('fusemausoleum=0'),null)),[null,aviary]);
 assert.deepEqual(pair.map(n=>mausoleumProfile(n,q('kyc3mausoleum=0'),null)),[fuse,null]);
 for(const [i,n] of pair.entries()){
  const p=[fuse,aviary][i];
  for(const v of ['0','bad',''])assert.equal(mausoleumProfile(n,q(p.flag+'='+v),null),null);
  assert.equal(mausoleumProfile({...n,key:'fake-'+n.name},q(p.flag+'=1'),null),null);
  assert.equal(mausoleumProfile({...n,name:n.name+'2'},q(p.flag+'=1'),null),null);
  for(const planet of [{id:'solana'},{id:'sui'},{id:'ethereum'}])assert.equal(mausoleumProfile(n,q(p.flag+'=1'),planet),null);
 }
});
test('crucible and aviary have distinct bounded minor grade cornice and plinth geometry; future supports keep original envelope',()=>{
 for(const p of [fuse,aviary])for(const w of [1.6,4,6.57,12,20])for(const sides of [4,6,8]){
  const h=Math.max(12,w*2.9),plan=companionColumnPlan(p,w,h,sides);
  assert.ok(plan.center+plan.radius<=w*1.05);assert.ok(plan.height+plan.foot<h);
  const a=makeCompanionColumn(THREE,plan);assert.ok(a.index.count/3<600);bounds(a,plan.radius,-plan.height/2,plan.height/2);
  bounds(makeCompanionCornice(THREE,p,w*.84,sides),w*.84*1.18,-.3,.3);bounds(makeCompanionPlinth(THREE,p,w),w*2.05,-.25,.25);
  const relief=makeCompanionPediment(THREE,p,{cw:w,sh:h,top:w*.84},sides,[Math.sin(Math.PI/sides),Math.cos(Math.PI/sides)]);
  assert.ok(relief.attributes.position.count/3<220);bounds(relief,w*1.05,0,h);
 }
 assert.notDeepEqual(companionFill(fuse,1),companionFill(aviary,1));
});
test('original crucible and feather plaques, shared licensed maps and low Lambert trim remain distinct',()=>{
 for(const [p,def,crest] of [[fuse,'FUSE_CRUCIBLE','forged junction medallion'],[aviary,'KYC3_AVIARY','Engraved feather']]){
  const drawn=[],doc={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText:t=>drawn.push(t),beginPath(){},stroke(){drawn.push('stroke')},moveTo(){},lineTo(){}})})};
  const renderer={capabilities:{getMaxAnisotropy:()=>4}},white=new THREE.Texture(),dark=new THREE.Texture(),textures={white,dark,loaded:true};
  const art=makeCompanionArt(THREE,doc,renderer,p,textures,true);
  assert.deepEqual(drawn.slice(0,2),[p.name,p.title]);assert.ok(drawn.length>=6);
  assert.deepEqual([art.plaque.image.width,art.plaque.image.height],[512,128]);
  for(const role of ['stone','cornice','darkStone']){assert.equal(art[role].type,'MeshLambertMaterial');assert.equal(art[role].map,role==='darkStone'||(role==='stone'&&p===fuse)?dark:white);}
  const n={w:4.56,h:33.67,pos:new THREE.Vector3(-50,0,-100)};
  const mat=companionBodyMaterial(THREE,{art,node:n,profile:p,sides:4,silhouette:0,U:{day:{value:1},flash:{value:0}},fogU:()=>({}),FOGV:'',TAIL:''});
  assert.deepEqual(mat.defines,{[def]:''});assert.equal(mat.uniforms.radius.value,4.56);
  assert.equal(mat.uniforms.whiteStone.value,white);assert.equal(mat.uniforms.darkStone.value,dark);
  assert.ok(mat.fragmentShader.includes(crest));assert.equal(mat.uniforms.accent.value.getHex(),p.accent);
  mat.dispose();for(const role of ['stone','cornice','darkStone','plaque'])art[role].dispose();white.dispose();dark.dispose();
 }
});
