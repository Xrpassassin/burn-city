import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {MAUSOLEUM_KEYS,MAUSOLEUM_PROFILES,mausoleumProfile,columnPlan,makeClassicalColumn,makeClassicalCornice,makeClassicalPlinth,flatMausoleumShaft,mausoleumEntranceDirection,burnPedimentEnabled,burnPedimentPlan,makeBurnPediment,makeBurnPedimentParts,burnDoorReliefPixels} from './civic-mausoleum.mjs';
test('only verified full issued-currency identity adopts memorials, retains independent rollback',()=>{const q=s=>new URLSearchParams(s),burn={name:'BURN',key:MAUSOLEUM_KEYS.BURN};assert.equal(mausoleumProfile(burn,q(''),null).title,'PYRETHEUM');assert.equal(mausoleumProfile(burn,q(''),null).ashlar,true);assert.equal(mausoleumProfile(burn,q('mausoleum=bad'),null),null);assert.equal(mausoleumProfile({...burn,key:'rFake-BURN'},q(''),null),null);assert.equal(mausoleumProfile({...burn,name:'IMM'},q(''),null),null);assert.equal(mausoleumProfile(burn,q(''),{id:'solana'}),null);assert.equal(mausoleumProfile(burn,q('mausoleum=0'),null),null);assert.equal(mausoleumProfile(burn,q('mausoleum=1'),null).title,'PYRETHEUM');assert.equal(mausoleumProfile({...burn,key:'rFake-BURN'},q('mausoleum=1'),null),null);assert.equal(mausoleumProfile({...burn,name:'IMM'},q('mausoleum=1'),null),null);assert.equal(mausoleumProfile(burn,q('mausoleum=1'),{id:'solana'}),null);for(const key of [MAUSOLEUM_KEYS.IMM,MAUSOLEUM_KEYS.PYRO]){const p=MAUSOLEUM_PROFILES[key];assert.equal(p.enabled,true);assert.equal(mausoleumProfile({key,name:p.name},q('mausoleum=1'),null),p);assert.equal(mausoleumProfile({key,name:p.name},q(p.flag+'=1'),null),p);assert.equal(mausoleumProfile({key,name:p.name},q(p.flag+'=0'),null),null);assert.equal(mausoleumProfile({key,name:p.name},q(p.flag+'=bad'),null),null);}});
test('original fluted column stays inside the existing data-scaled collider for every tested scale',()=>{for(const w of [1.6,4,7.56,12,20])for(const sides of [4,6,8]){const h=23.352,plan=columnPlan(w,h,sides),geo=makeClassicalColumn(THREE,plan),p=geo.attributes.position;assert.ok(plan.center+plan.radius<=w*1.05);assert.ok(plan.foot>=0&&plan.foot+plan.height<h);assert.ok(geo.index.count/3<600);for(let i=0;i<p.count;i++){assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=plan.radius+1e-6);assert.ok(Math.abs(p.getY(i))<=plan.height/2+1e-5);}for(const a of Object.values(geo.attributes))assert.ok([...a.array].every(Number.isFinite));geo.dispose();}});
test('licensed albedos stay verified and compact; original geometry remains the source',()=>{const src=[['marble003-color.webp','a2e4019a7fb6946f265073a6efbc5bb97cdc50d046902aeba760b69f858fc750'],['marble006-color.webp','054be113dacfa7ecd8ba816407b9be753707148424fd42e3b79e3b89e4eaf7c5']];let bytes=0;for(const [name,hash] of src){const b=readFileSync(new URL('../assets/mausoleum/'+name,import.meta.url));bytes+=b.length;assert.equal(createHash('sha256').update(b).digest('hex'),hash);}assert.ok(bytes<90*1024);const notice=readFileSync(new URL('../assets/mausoleum/NOTICE.txt',import.meta.url),'utf8');assert.match(notice,/CC0 1.0/);assert.match(notice,/ambientcg.com\/a\/Marble003/);assert.match(notice,/ambientcg.com\/a\/Marble006/);});

test('stepped cornice and plinth stay in original radial and height envelope',()=>{for(const [g,r,h] of [[makeClassicalCornice(THREE,6.35,8),6.35*1.18,.6],[makeClassicalPlinth(THREE,7.56),7.56*2.05,.5]]){const p=g.attributes.position;for(let i=0;i<p.count;i++){assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=r+1e-5);assert.ok(Math.abs(p.getY(i))<=h/2+1e-5);}g.dispose();}});

test('shaft facet shading changes normals only, exact original triangles and city-facing direction',()=>{for(const sides of [4,6,8]){const g=new THREE.CylinderGeometry(.84,1,1,sides,1);if(sides===4)g.rotateY(Math.PI/4);const baseline=g.toNonIndexed(),flat=flatMausoleumShaft(g);assert.deepEqual(flat.attributes.position.array,baseline.attributes.position.array);assert.equal(flat.attributes.position.count,baseline.attributes.position.count);const [x,z]=mausoleumEntranceDirection(sides);assert.ok(Math.abs(Math.hypot(x,z)-1)<1e-10);assert.ok(z>=0&&x>0);g.dispose();baseline.dispose();flat.dispose();}});

test('ceremonial relief defaults on for exact BURN only and has independent rollback',()=>{
 const BURN={name:'BURN',key:MAUSOLEUM_KEYS.BURN};
 for(const f of ['mausoleum=0','burnpediment=0','mausoleum=0&burnpediment=1','mausoleum=1&burnpediment=bad'])assert.equal(burnPedimentEnabled(BURN,new URLSearchParams(f),null),false);
 for(const f of ['','mausoleum=1','burnpediment=1','burnashlar=0'])assert.equal(burnPedimentEnabled(BURN,new URLSearchParams(f),null),true);
 const q=new URLSearchParams('mausoleum=1&burnpediment=1&immmausoleum=1&pyromausoleum=1');
 assert.equal(burnPedimentEnabled(BURN,q,null),true);
 assert.equal(burnPedimentEnabled({...BURN,key:'rFake-BURN'},q,null),false);
 assert.equal(burnPedimentEnabled({name:'IMM',key:MAUSOLEUM_KEYS.IMM},q,null),false);
 assert.equal(burnPedimentEnabled(BURN,q,{id:'sui'}),false);
});
function mergeActualParts(parts){
 const g=new THREE.BufferGeometry();
 for(const name of ['position','normal','uv']){
   assert.ok(parts.every(p=>!p.index&&Object.keys(p.attributes).join()==='position,normal,uv'));
   const arrays=parts.map(p=>p.attributes[name].array),a=new Float32Array(arrays.reduce((n,x)=>n+x.length,0));
   let offset=0;for(const x of arrays){a.set(x,offset);offset+=x.length;}
   g.setAttribute(name,new THREE.BufferAttribute(a,name==='uv'?2:3));
 }return g;
}
test('actual BURN prior native fixture: true recessed, symmetric, dimensioned stone above plaque, within existing collider',()=>{
 for(const top of [7.56,7.56*.84]){
   const plan=burnPedimentPlan({cw:7.56,sh:23.352,top},8);assert.ok(plan);
   assert.ok(plan.beamBottom>plan.plaqueTop&&plan.peakY<23.352&&plan.frontR>plan.insetR&&plan.insetR>plan.backR&&plan.reliefR>plan.frontR);
   const g=makeBurnPediment(THREE,plan,mergeActualParts),p=g.attributes.position;
   let minY=Infinity,maxY=-Infinity,minU=Infinity,maxU=-Infinity,maxR=0,rs=new Set();
   for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),u=x*plan.front[1]-z*plan.front[0],r=x*plan.front[0]+z*plan.front[1];
     minY=Math.min(minY,y);maxY=Math.max(maxY,y);minU=Math.min(minU,u);maxU=Math.max(maxU,u);maxR=Math.max(maxR,Math.hypot(x,z));rs.add(r.toFixed(3));}
   assert.ok(minY>=plan.beamBottom-1e-5&&maxY<=plan.peakY+1e-5);
   assert.ok(Math.abs(minU+maxU)<1e-5&&maxR<=plan.colliderR+1e-5);
   assert.ok(rs.size>=5&&p.count/3<500&&p.count/3>60);
   assert.ok(Object.values(g.attributes).every(a=>a.array.every(Number.isFinite)));
   g.dispose();
 }
});
test('relief safely falls back at very short bases; remains inside changing tower-scale envelopes',()=>{
 assert.equal(burnPedimentPlan({cw:7.56,sh:3,top:6.4},8),null);
 for(const w of [1.6,4,7.56,12,20])for(const sides of [4,6,8])for(const taper of [.75,.84,1]){
   const plan=burnPedimentPlan({cw:w,sh:Math.max(15,w*3),top:w*taper},sides);if(!plan)continue;
   const g=makeBurnPediment(THREE,plan,mergeActualParts),p=g.attributes.position;
   for(let i=0;i<p.count;i++){assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=w*1.05+1e-5);assert.ok(p.getY(i)>=plan.plaqueTop&&p.getY(i)<plan.h);}
   g.dispose();
 }
});

test('layered contrast retains three existing marble material roles and all 168 triangles',()=>{
 const p=burnPedimentPlan({cw:7.56,sh:23.352,top:7.56*.84},8);
 const parts=makeBurnPedimentParts(THREE,p,mergeActualParts);
 assert.deepEqual(Object.keys(parts),['frame','recess','flame']);
 assert.equal(Object.values(parts).reduce((n,g)=>n+g.attributes.position.count/3,0),168);
 for(const g of Object.values(parts)){assert.ok(g.attributes.position.count>0);g.dispose();}
});

test('ashlar defaults on with separate immutable rollback for exact BURN identity',()=>{
 const b={name:'BURN',key:MAUSOLEUM_KEYS.BURN},q=s=>new URLSearchParams(s);
 const original=MAUSOLEUM_PROFILES[b.key],candidate=mausoleumProfile(b,q('mausoleum=1&burnashlar=1'),null);
 assert.notEqual(candidate,original);assert.deepEqual(candidate,{...original,ashlar:true});assert.ok(Object.isFrozen(candidate));
 assert.equal(mausoleumProfile(b,q(''),null),candidate);assert.equal(mausoleumProfile(b,q('mausoleum=1'),null),candidate);
 for(const f of ['burnashlar=0','mausoleum=1&burnashlar=0','mausoleum=1&burnashlar=anything'])assert.equal(mausoleumProfile(b,q(f),null),original);
 assert.equal(original.ashlar,undefined);
 assert.equal(mausoleumProfile(b,q('mausoleum=0&burnashlar=1'),null),null);
 assert.equal(mausoleumProfile({...b,key:'rFAKE-BURN'},q('mausoleum=1&burnashlar=1'),null),null);
 assert.equal(mausoleumProfile(b,q('mausoleum=1&burnashlar=1'),{id:'sui'}),null);
 for(const key of [MAUSOLEUM_KEYS.IMM,MAUSOLEUM_KEYS.PYRO]){const p=MAUSOLEUM_PROFILES[key];assert.equal(mausoleumProfile({key,name:p.name},q(p.flag+'=1&burnashlar=1'),null),p);}
});

test('BURN bronze entry detail defaults on, independent of ashlar, and only changes exact XRPL BURN',()=>{
 const BURN={key:MAUSOLEUM_KEYS.BURN,name:'BURN'},q=s=>new URLSearchParams(s);
 for(const flag of ['','burndoor=1','burnashlar=0','burnpediment=0'])assert.equal(mausoleumProfile(BURN,q(flag),null).entryDetail,true);
 for(const flag of ['burndoor=0','burndoor=bad','burnashlar=0&burndoor=0'])assert.equal(mausoleumProfile(BURN,q(flag),null).entryDetail,false);
 assert.equal(mausoleumProfile(BURN,q('mausoleum=0&burndoor=1'),null),null);
 for(const planet of [{id:'solana'},{id:'sui'}])assert.equal(mausoleumProfile(BURN,q('burndoor=1'),planet),null);
 for(const key of [MAUSOLEUM_KEYS.IMM,MAUSOLEUM_KEYS.PYRO]){const p=MAUSOLEUM_PROFILES[key];assert.equal(mausoleumProfile({key,name:p.name},q(p.flag+'=1&burndoor=1'),null),p);assert.equal(p.entryDetail,undefined);}
});

test('local bronze relief is bounded, deterministic, only paints inside paired leaves',()=>{
 const a=burnDoorReliefPixels(),b=burnDoorReliefPixels();
 assert.equal(a.width,128);assert.equal(a.height,256);assert.equal(a.pixels.byteLength,128*256*4);
 assert.deepEqual(a.pixels,b.pixels);
 const alpha=(u,y)=>a.pixels[(Math.floor(y/3.2*a.height)*a.width+Math.floor((u+1)*.5*a.width))*4+3];
 assert.equal(alpha(0,.95),0);assert.equal(alpha(.2,2.8),0);
 assert.ok(alpha(.5,.75)>20&&alpha(-.5,1.69)>20&&alpha(.115,.96)>120);
 let occupied=0;for(let i=3;i<a.pixels.length;i+=4)if(a.pixels[i])occupied++;
 assert.ok(occupied>a.width*a.height*.1&&occupied<a.width*a.height*.6);
});

test('upper Gothic registers are exact-BURN-only, independently reversible and bounded',async()=>{
 const {burnLancetsEnabled,burnLancetWidth,mausoleumBodyMaterial}=await import('./civic-mausoleum.mjs');
 const burn={name:'BURN',key:MAUSOLEUM_KEYS.BURN,w:10,h:70,pos:new THREE.Vector3()};
 const q=s=>new URLSearchParams(s);
 for(const f of ['','burnlancets=1','burnashlar=0','burndoor=0','burnpediment=0'])assert.equal(burnLancetsEnabled(burn,q(f),null),true);
 for(const f of ['burnlancets=0','burnlancets=bad','mausoleum=0'])assert.equal(burnLancetsEnabled(burn,q(f),null),false);
 assert.equal(burnLancetsEnabled({...burn,key:'rFake-BURN'},q(''),null),false);
 assert.equal(burnLancetsEnabled({name:'IMM',key:MAUSOLEUM_KEYS.IMM},q('immmausoleum=1'),null),false);
 assert.equal(burnLancetsEnabled(burn,q(''),{id:'solana'}),false);
 assert.equal(burnLancetWidth(.60),.29);assert.ok(burnLancetWidth(.90)<1e-10);
 assert.equal(burnLancetWidth(.59,true),.235);assert.ok(burnLancetWidth(.86,true)<1e-10);
 for(let i=0;i<=100;i++){
  const y=i/100,o=burnLancetWidth(y),inside=burnLancetWidth(y,true);
  assert.ok(o>=-1e-10&&o<=.29);assert.ok(inside>=-1e-10&&inside<=.235&&inside<=o+1e-10);
 }
 const material=mausoleumBodyMaterial(THREE,{art:{},node:burn,profile:mausoleumProfile(burn,q(''),null),sides:8,silhouette:0,U:{day:{value:.85},flash:{value:0}},fogU:()=>({}),FOGV:'',TAIL:''});
 assert.equal(material.uniforms.upperLancets.value,1);
 assert.match(material.fragmentShader,/if\(upperLancets>.5\)/);assert.match(material.fragmentShader,/\(1.-vCap\)\*\(1.-lower\)/);assert.match(material.fragmentShader,/accent\*amber\*inner\*\(\.12\+\.15\*\(1.-day\)\)/);
 material.dispose();
});
