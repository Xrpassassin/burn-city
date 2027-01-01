import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validateCitizen, activeEntry, resolvePlace, pickNear, minutesOf, placeOk, budgetFor, sharedResidentRequired, sharedResidentRow, sharedResidentChatAvailable, citizenChatActivity, sharedResidentReceipt, citizenRenderYaw, sharedResidentInteractable } from './citizens-core.mjs';
const root = new URL('../', import.meta.url);
const models = JSON.parse(readFileSync(new URL('assets/citizens/models.json', root)));
const ids = models.models.map(m => m.id);
assert.ok(ids.length >= 10, 'the 10 approved walker models are published');
for (const m of models.models) {
  assert.equal(m.license, 'CC-BY-4.0', m.id + ' must be CC BY 4.0');
  assert.match(m.url, /^https:\/\/sketchfab\.com\/3d-models\//); assert.ok(m.artist && m.title);
  readFileSync(new URL('assets/citizens/' + m.id + '.far.webp', root));
  const gltf = JSON.parse(readFileSync(new URL('assets/citizens/' + m.id + '.gltf', root)));
  for (const im of gltf.images || []) { readFileSync(new URL('assets/citizens/' + im.uri, root)); readFileSync(new URL('assets/citizens/' + im.uri.replace('-tex/', '-tex-512/'), root)); }
  assert.deepEqual((gltf.animations || []).map(a => a.name).sort(), ['Idle', 'Walk'], m.id + ' has Walk + Idle');
  const far = JSON.parse(readFileSync(new URL('assets/citizens/' + m.id + '.far.json', root)));
  const packed = readFileSync(new URL('assets/citizens/' + m.id + '.far.bin', root));
  assert.equal(far.nrmOffset, far.posOffset + far.verts * far.frames * 6, m.id);
  assert.equal(packed.length, far.nrmOffset + far.verts * far.frames * 3, m.id);
  assert.equal(far.idleFrame, far.walkFrames, m.id);
  assert.ok(far.strideMetersPerCycle > 0, m.id);
  const buffers = gltf.buffers.map(({ uri, byteLength }) => {
    const buffer = readFileSync(new URL('assets/citizens/' + uri, root));
    assert.equal(buffer.length, byteLength, m.id);
    return buffer;
  });
  const walk = gltf.animations.find(a => a.name === 'Walk');
  for (const { input } of walk.samplers) {
    const time = gltf.accessors[input];
    const view = gltf.bufferViews[time.bufferView];
    const offset = (view.byteOffset || 0) + (time.byteOffset || 0) + (time.count - 1) * 4;
    assert.ok(Math.abs(buffers[view.buffer].readFloatLE(offset) - far.walkCycleSec) < 1e-6, m.id);
  }
  assert.ok(far.tris <= 2000, m.id + ' far LOD <= 2k tris'); assert.ok(far.nearTris <= 10000, m.id + ' near LOD <= 10k tris');
}
const airportOfficer = JSON.parse(readFileSync(new URL('data/citizens/airport-officer.json', root)));
assert.deepEqual(validateCitizen(airportOfficer, ids), []);
for (const id of ['army-officer', 'patrol-officer']) {
  assert.equal(models.models.find(m => m.id === id)?.namedOnly, true, id + ' is reserved for named NPCs');
}
assert.ok(placeOk('airport:west') && placeOk('airport:east') && !placeOk('airport:west:extra'));
assert.deepEqual(resolvePlace('airport:east', { airport: { east: { x: -90, z: -526 } } }), { x: -90, z: -526 });
assert.equal(resolvePlace('airport:east', {}), null);
// excluded non-commercial items never appear
const all = JSON.stringify(models);
for (const banned of ['pJOHL', 'pPXzp', 'Contemplative', 'ANIMAL PACK', 'skibidi']) assert.ok(!all.includes(banned), banned);
// credits page lists every published model
const credits = readFileSync(new URL('city-credits.html', root), 'utf8');
for (const m of models.models) assert.ok(credits.includes(m.url) && credits.includes(m.artist), 'credits list ' + m.id);
// every shipped life script validates
const idx = JSON.parse(readFileSync(new URL('data/citizens/index.json', root)));
assert.ok(idx.citizens.length >= 4);
for (const id of idx.citizens) {
  const c = JSON.parse(readFileSync(new URL(`data/citizens/${id}.json`, root)));
  assert.deepEqual(validateCitizen(c, ids), [], id); assert.equal(c.id, id);
}
assert.deepEqual(validateCitizen({ schema: 'x' }).length > 3, true);
assert.equal(minutesOf('07:30'), 450); assert.ok(Number.isNaN(minutesOf('7:30'))); assert.ok(Number.isNaN(minutesOf('24:00')));
assert.ok(placeOk('shop:coffee') && placeOk('tower:BURN') && placeOk('police') && !placeOk('forest') && !placeOk('shop:bank') && !placeOk('police:x'));
const sch = [{ time: '08:00', place: 'shop:coffee' }, { time: '12:00', place: 'police' }, { time: '20:00', place: 'spawn' }];
assert.equal(activeEntry(sch, 7 * 60).place, 'spawn'); assert.equal(activeEntry(sch, 8 * 60).place, 'shop:coffee'); assert.equal(activeEntry(sch, 13 * 60).place, 'police');
const w = { spawn: { x: 0, z: 52 }, police: { door: { x: 5, z: 6 } }, shops: [{ id: 'coffee', door: { x: 10, z: 10 }, yaw: 0 }], towers: [{ name: 'BURN', pos: { x: 100, z: 52 } }], colliders: [{ x: 100, z: 52, r: 12 }] };
assert.deepEqual(resolvePlace('police', w), { x: 5, z: 6 }); assert.deepEqual(resolvePlace('shop:coffee', w), { x: 10, z: 7.8 });
assert.deepEqual(resolvePlace('tower:burn', w), { x: 85, z: 52 }); assert.equal(resolvePlace('fire', w), null); assert.equal(resolvePlace('tower:NOPE', w), null);
const ag = [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 1, z: 0, hidden: true }, { x: 9, z: 0, named: true }, { x: 50, z: 0 }];
assert.deepEqual(pickNear(ag, 0, 0, 2, 20), [3, 0]); assert.deepEqual(pickNear(ag, 0, 0, 9, 20), [3, 0, 1]);
assert.ok(budgetFor('medium', true).near <= 8 && budgetFor('high', false).near <= 24 && budgetFor('low', true).near <= 6);
console.log('citizens-core ok:', ids.length, 'models,', idx.citizens.length, 'life scripts');

// Keep the currently loaded rig when someone briefly crosses the swap boundary.
{
  const people=[{x:10.1,z:0,slot:{}},{x:9.5,z:0}];
  assert.deepEqual(pickNear(people,0,0,1,10,()=>true,true),[0]);
  people[0].x=12;
  assert.deepEqual(pickNear(people,0,0,1,10,()=>true,true),[1]);
  people[0].hidden=true;
  assert.deepEqual(pickNear(people,0,0,1,10,()=>true,true),[1]);
}

// A temporarily missing row is not a signal to turn a server-authoritative
// resident back into locally controlled scenery. Other NPCs and confirmed
// flag-off rooms retain the normal interaction path.
{
  const id='calloway', actor={authorityBound:true,hidden:false,sharedResidentState:'normal'};
  const normal=[id,-7,0,54,0,1,8,'normal'];
  assert.equal(sharedResidentRequired(id,null,undefined),false);
  assert.equal(sharedResidentRequired(id,null,false),false);
  assert.equal(sharedResidentChatAvailable(id,{},null,false),true);
  assert.equal(sharedResidentRequired(id,null,true),true);
  assert.equal(sharedResidentRequired('dex',null,true),true);
  assert.equal(sharedResidentChatAvailable('dex',{},null,true),false);
  assert.equal(sharedResidentRequired('maya',null,true),false);
  assert.equal(sharedResidentChatAvailable('maya',{},null,true),true);
  const dex=['dex',4,0,55.8,0,1,9,'normal'];
  assert.equal(sharedResidentRow([normal,dex],'dex'),dex);
  assert.equal(sharedResidentChatAvailable('dex',actor,[normal],true),false);
  assert.equal(sharedResidentChatAvailable('dex',actor,[normal,dex],true),true);
  assert.equal(sharedResidentChatAvailable('dex',actor,[normal,[...dex.slice(0,7),'startled']],true),false);
  assert.equal(sharedResidentChatAvailable('dex',{},null,false),true);
  for(const pending of [null,[],[null],[[id,-7,0,54,0,1,undefined,'normal']]]) {
    assert.equal(sharedResidentRow(pending,id),null);
    assert.equal(sharedResidentChatAvailable(id,actor,pending,true),false);
  }
  assert.equal(sharedResidentRow([normal],id),normal);
  assert.equal(sharedResidentChatAvailable(id,{...actor,authorityBound:false},[normal],true),false);
  assert.equal(sharedResidentChatAvailable(id,{...actor,hidden:true},[normal],true),false);
  assert.equal(sharedResidentChatAvailable(id,actor,[normal],true),true);
  assert.equal(sharedResidentChatAvailable(id,actor,[[...normal.slice(0,7),'startled']],true),false);
  assert.equal(sharedResidentChatAvailable(id,actor,null,false),true,'confirmed capability off allows ordinary city again');
}

// The browser may deliver a room snapshot after emitting offline, before its
// WebSocket has closed. It is not a fresh playable presence receipt.
{
  const rows=[['calloway',-7,0,54,0,1,19,'normal']];
  assert.deepEqual(sharedResidentReceipt(undefined,rows,true,true),{enabled:true,rows});
  assert.deepEqual(sharedResidentReceipt(true,rows,false,false),{enabled:true,rows:null});
  assert.deepEqual(sharedResidentReceipt(true,undefined,false,false),{enabled:true,rows:null});
  assert.deepEqual(sharedResidentReceipt(true,rows,false,true),{enabled:true,rows});
  assert.deepEqual(sharedResidentReceipt(false,undefined,true,false),{enabled:false,rows:null});
  assert.deepEqual(sharedResidentReceipt(true,undefined,true,true),{enabled:false,rows:null});
}

{
  const id='rowan-hale',normal=[id,-3,0,59,0,1,3,'normal'],duty=[id,-3,0,59,-1,0,4,'acknowledging'];
  assert.equal(sharedResidentRequired(id,null,false),true,'server-only officer never falls back locally');
  assert.equal(sharedResidentRow([duty],id),duty);
  assert.equal(sharedResidentRow([[...duty.slice(0,7),'startled']],id),null);
  assert.equal(sharedResidentRow([['calloway',-9,0,54,0,0,2,'acknowledging']],'calloway'),null);
  assert.equal(sharedResidentChatAvailable(id,{authorityBound:true,hidden:false},[normal],true),false,'duty-only preview does not invent NPC chat persona');
}

{
  const id='calloway',witness=[id,-7,0,54,1.57,0,32,'observing',4],actor={authorityBound:true,hidden:false,sharedResidentState:'observing'};
  assert.equal(sharedResidentRow([witness],id),witness);
  assert.equal(sharedResidentInteractable(witness),true);
  assert.equal(sharedResidentInteractable([...witness.slice(0,7),'startled']),false);
  assert.equal(citizenRenderYaw({...actor,yaw:witness[4],chatYaw:0}),witness[4],'server facing supersedes client-local chat gaze only during reaction');
  assert.equal(sharedResidentChatAvailable(id,actor,[witness],true),true,'watching does not suspend normal conversation');
  for(const malformed of [witness.slice(0,8),[...witness.slice(0,8),0],[...witness.slice(0,8),1.2],[...witness.slice(0,5),1,...witness.slice(6)],[...witness,9]])assert.equal(sharedResidentRow([malformed],id),null,'invalid observing cause or motion');
  assert.equal(sharedResidentRow([[...witness.slice(0,8),2]],'dex'),null);
  assert.equal(sharedResidentRow([['rowan-hale',...witness.slice(1)]],'rowan-hale'),null,'officer uses existing duty state only');
}

{
  const id='dex',row=[id,4,0,55,1.2,0,47,'reassured',9],actor={authorityBound:true,hidden:false,sharedResidentState:'reassured'};
  assert.equal(sharedResidentRow([row],id),row);assert.equal(sharedResidentChatAvailable(id,actor,[row],true),true);
  assert.equal(sharedResidentInteractable(row),true);assert.equal(citizenRenderYaw({...actor,yaw:1.2,chatYaw:0}),1.2);
  assert.equal(sharedResidentRow([[...row.slice(0,8),-1]],id),null);assert.equal(sharedResidentRow([['rowan-hale',...row.slice(1)]],'rowan-hale'),null);
}

{
  const id='rowan-hale',row=[id,-2,0,58,1.2,1,99,'responding',12,'approach'];
  assert.equal(sharedResidentRow([row],id),row);assert.equal(sharedResidentChatAvailable(id,{authorityBound:true,hidden:false},[row],true),false);
  assert.equal(sharedResidentRow([[...row.slice(0,9),'return']],id)?.[9],'return');
  const hold=[...row.slice(0,5),0,...row.slice(6,9),'check'];assert.equal(sharedResidentRow([hold],id),hold);
  for(const bad of [row.slice(0,9),[...row.slice(0,9),'unknown'],[...row.slice(0,8),0,'approach'],[...row.slice(0,9),'check'],['dex',...row.slice(1)]])assert.equal(sharedResidentRow([bad],bad[0]),null,'invalid municipal visit state');
}


// Dialogue and real-world tag share the exact accepted actor activity;
// local profiles never substitute a schedule for a stale shared receipt.
{
  const row=['dex',4,0,55,0,1,9,'normal','aion-routine',1,'role-preference'];
  const actor={authorityBound:true,hidden:false,sharedResidentRevision:9,sharedLifeActivity:'Mapping the plaza',lifeTarget:{activity:'Getting breakfast'},entry:{activity:'Home for the evening'}};
  assert.equal(citizenChatActivity('dex',actor,[row],true),'Mapping the plaza');
  assert.equal(citizenChatActivity('dex',actor,[[...row.slice(0,6),10,...row.slice(7)]],true),'','new receipt not yet rendered');
  assert.equal(citizenChatActivity('dex',actor,null,true),'','missing required row');
  assert.equal(citizenChatActivity('dex',{...actor,authorityBound:false},[row],true),'');
  assert.equal(citizenChatActivity('dex',{...actor,hidden:true},[row],true),'');
  assert.equal(citizenChatActivity('dex',actor,[[...row.slice(0,7),'startled']],true),'','paused shared actor');
  assert.equal(citizenChatActivity('calloway',actor,[row],true),'','row identity mismatch');
  assert.equal(citizenChatActivity('dex',actor,null,false),'Getting breakfast','confirmed local fallback');
  assert.equal(citizenChatActivity('maya',{entry:{activity:'Home for the evening'}},[row],true),'Home for the evening');
  assert.equal(citizenChatActivity('maya',null,null,false),'');
}

{ // ambient paint excludes genuinely offscreen head anchors; transform retains center
 const {ambientCitizenPaintable,ambientCitizenTransform}=await import('./citizens-core.mjs');
 for(const point of [{x:0,y:0,z:0},{x:-.999,y:.2,z:.99},{x:.99,y:-.99,z:-1}])assert.equal(ambientCitizenPaintable(point),true);
 for(const point of [{x:-1,y:0,z:0},{x:1.01,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1.01,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1.01},{x:NaN,y:0,z:0},{x:0,y:Infinity,z:0}])assert.equal(ambientCitizenPaintable(point),false);
 assert.equal(ambientCitizenTransform(160,100,320),'translate(160px,100px) translate(clamp(-156px,-50%,calc(156px - 100%)),-100%)');
 assert.equal(ambientCitizenTransform(5,120,320),'translate(5px,120px) translate(clamp(-1px,-50%,calc(311px - 100%)),-100%)');
 assert.equal(ambientCitizenTransform(315,120,320),'translate(315px,120px) translate(clamp(-311px,-50%,calc(1px - 100%)),-100%)');
}

{ // Collision geometry comes from the actual native shared meeting at 390x844.
 const {layoutAmbientCitizenTags}=await import('./citizens-core.mjs');
 const item=(key,x,y,w,h,distance)=>({key,x,y,w,h,distance});
 const center=[item('Morgan',195.244,332.619,74.015625,21.84375,13.787),
  item('Rowan',195.130,339.776,78.984375,21.84375,12.232),item('Dex',96.983,316.172,113.421875,13,19.840)];
 const wide=[item('Morgan',195,364.106,74.015625,21.84375,20.097),
  item('Rowan',195,369.829,78.984375,21.84375,18.529),item('Dex',158.287,348.918,113.421875,13,26.041)];
 const box=(v,p=v,W=390)=>({l:Math.max(4,Math.min(W-4-v.w,p.x-v.w/2)),t:p.y-v.h,w:v.w,h:v.h});
 const overlap=(a,b)=>Math.min(a.l+a.w,b.l+b.w)-Math.max(a.l,b.l)>0&&Math.min(a.t+a.h,b.t+b.h)-Math.max(a.t,b.t)>0;
 for(const input of [center,wide]){
  assert.ok(overlap(box(input[0]),box(input[1])),'measured natural labels overlap');
  const out=layoutAmbientCitizenTags(input,390,844),rs=input.map(v=>box(v,out.get(v.key)));
  assert.equal(out.size,3);
  assert.deepEqual(out.get('Rowan'),{x:input[1].x,y:input[1].y,dx:0,dy:0},'nearest label retains exact head anchor');
  for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++)assert.ok(!overlap(rs[i],rs[j]),'all three measured labels readable');
  for(const p of out.values()){assert.ok(Math.abs(p.dx)<=40&&p.dy>=-64&&p.dy<=0,'bounded displacement');}
  assert.deepEqual([...layoutAmbientCitizenTags(input,390,844)],[...out],'stable layout at identical projection');
 }
 const separated=[item('left',5,100,70,20,5),item('middle',160,120,60,20,4),item('right',318,140,74,22,3)];
 for(const v of separated)assert.deepEqual(layoutAmbientCitizenTags(separated,320,568).get(v.key),{x:v.x,y:v.y,dx:0,dy:0},'no collision keeps original intrinsic edge/center anchoring');
 const speaker={...item('speaker',160,170,64,20,10),fixed:true,bubble:{w:128,h:38}},quiet=item('quiet',160,150,80,20,2);
 const speechResult=layoutAmbientCitizenTags([quiet,speaker],320,568);
 assert.deepEqual(speechResult.get('speaker'),{x:160,y:170,dx:0,dy:0},'speech and tag keep original anchor even when quiet actor is nearer');
 const qb=box(quiet,speechResult.get('quiet'),320),sb=box(speaker,speaker,320),bb=box({w:128,h:38},{x:160,y:154},320);
 assert.ok(!overlap(qb,sb)&&!overlap(qb,bb),'quiet label cannot cover visible speech in available space');
 const saturated=Array.from({length:20},(_,i)=>item(i,30,18,100,15,i));
 const exhausted=layoutAmbientCitizenTags(saturated,108,100);
 assert.equal(exhausted.size,saturated.length,'unplaceable dense labels remain visible; no suppression');
 for(const p of exhausted.values())assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.dx)<=40&&p.dy>=-64&&p.dy<=0);
}

{ // Unmeasured elements retain their CSS anchor until a positive resize observation.
 const {layoutAmbientCitizenTags}=await import('./citizens-core.mjs');
 const valid={key:'valid',x:80,y:50,w:68,h:20,distance:5};
 assert.deepEqual([...layoutAmbientCitizenTags([{...valid,key:'zero',w:0},{...valid,key:'bad',h:NaN},valid],320,568)], [['valid',{x:80,y:50,dx:0,dy:0}]]);
 const a={...valid,key:'stable-A'},b={...valid,key:'stable-B'};
 // Runtime traverses the immutable canonical actor array. Exact distance ties
 // preserve that order; repeated frames do not oscillate at a tie.
 assert.deepEqual(layoutAmbientCitizenTags([a,b],320,568).get('stable-A'),{x:80,y:50,dx:0,dy:0});
 assert.deepEqual([...layoutAmbientCitizenTags([a,b],320,568)],[...layoutAmbientCitizenTags([a,b],320,568)]);
 const c={...valid,key:'near',distance:4.999},d={...valid,key:'far',distance:5.001};
 assert.deepEqual([...layoutAmbientCitizenTags([c,d],320,568)],[...layoutAmbientCitizenTags([d,c],320,568)],'non-tied priority independent of input order');
}

// Walk-up prompts use existing foot reach on the same floor only.
{
 const {citizenWalkupDistance}=await import('./citizens-core.mjs');
 const actor={x:1.5,y:0,z:0},at={x:0,y:0,z:0};
 assert.equal(citizenWalkupDistance(actor,at,true),1.5);
 assert.equal(citizenWalkupDistance(actor,{...at,y:.7},true),1.5);
 assert.equal(citizenWalkupDistance(actor,{...at,y:.701},true),Infinity);
 assert.equal(citizenWalkupDistance(actor,{...at,y:-1.5},true),Infinity);
 assert.equal(citizenWalkupDistance(actor,{...at,y:3},true),Infinity);
 assert.equal(citizenWalkupDistance(actor,at,false),Infinity);
 assert.equal(citizenWalkupDistance(actor,at,undefined),Infinity);
 assert.equal(citizenWalkupDistance({...actor,y:NaN},at,true),Infinity);
 assert.equal(citizenWalkupDistance(actor,{...at,z:Infinity},true),Infinity);
 assert.equal(citizenWalkupDistance(null,at,true),Infinity);
 assert.equal(citizenWalkupDistance(actor,null,true),Infinity);
}
