import assert from 'node:assert/strict';
import {Mine,HUB,CELL,CHUNK,BOUNDS,RESET_MS,EDIT_CAP,BAG_CAP,PICKAXES,MATERIALS,baseCell,lookDirection,protectedCell,firstHit,eye,chunkKey,nearbyChunks,neighborChunks} from './core.mjs';
import {meshChunk} from './mesh.mjs';
const forward=lookDirection(0,0),down=[0,-1,0],frontFoot=lookDirection(0,-Math.PI/4),side=[1,0,0];
const mine=new Mine(0);
const hit=(h,x,d,z,material)=>assert.deepEqual([h.x,h.d,h.z,h.material],[x,d,z,material]);
function dig(m,dir){assert.ok(m.begin(dir,m.now+1),m.note);const t=m.pending.finish,r=m.finish(dir,t);assert.ok(r,'actual same first face clears after held duration');assert.equal(m.finish(dir,t+1),null,'receipt cannot replay');return r;}
function move(m,x,d,z,ok=true){assert.equal(m.move(x,d,z,m.now+1),ok);}
assert.deepEqual(mine.snapshot().pos,HUB);assert.ok(mine.clear(HUB));assert.equal(mine.snapshot().bag,0);
for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){for(const d of [1,2])assert.equal(mine.cell(x,d,z),'empty');for(const d of [0,3])assert.ok(protectedCell(x,d,z)&&mine.cell(x,d,z)==='bedrock');}
hit(mine.target(forward),0,1,3,'iron');hit(mine.target(down),0,3,0,'bedrock');
assert.equal(mine.begin(down),false);assert.equal(mine.edits.size,0);
assert.ok(mine.begin(forward,1));assert.equal(mine.finish(forward,300),null);assert.equal(mine.edits.size,0);assert.ok(mine.cancel());assert.equal(mine.finish(forward,1200),null);assert.equal(mine.bag(),0);
assert.ok(mine.begin(forward,1201));assert.equal(mine.finish(side,2200),null,'turning cancels mismatched ray');assert.equal(mine.bag(),0);
const first=dig(mine,forward);assert.equal(first.yield,3);assert.equal(mine.cell(0,1,3),'empty');assert.equal(mine.bag(),3);
move(mine,0,0,1);move(mine,0,0,1);move(mine,0,0,1,false);assert.deepEqual(mine.pos,{x:0,d:2,z:2});
hit(mine.target(frontFoot),0,2,3,'iron');dig(mine,frontFoot);assert.equal(mine.bag(),6);move(mine,0,0,1);assert.ok(mine.clear(mine.pos));
assert.equal(mine.sell(),0,'only hub refines');assert.equal(mine.upgrade(),false);
const preserved=mine.snapshot();mine.surface();assert.deepEqual(mine.pos,HUB);assert.deepEqual(mine.ore,preserved.ore);assert.equal(mine.sell(),24);assert.equal(mine.credits,24);assert.equal(mine.upgrade(),true);assert.equal(mine.tier,1);assert.equal(mine.credits,0);
hit(mine.target(side),3,1,0,'iron');dig(mine,side);assert.equal(mine.bag(),3);
assert.ok(mine.begin([0,0,-1],mine.now+1));const before=mine.snapshot();assert.ok(mine.advance(mine.deadline));const after=mine.snapshot();assert.deepEqual(after.pos,HUB);assert.deepEqual(after.ore,before.ore);assert.equal(after.credits,before.credits);assert.equal(after.tier,before.tier);assert.equal(after.epoch,1);assert.equal(after.edits,0);assert.equal(after.pending,false);assert.equal(mine.finish([0,0,-1],mine.now+2000),null);hit(mine.target(forward),0,1,3,'iron');
const epoch=mine.epoch;assert.ok(mine.advance(mine.deadline+RESET_MS*2+19));assert.equal(mine.epoch,epoch+3);assert.ok(mine.snapshot().remaining>0&&mine.snapshot().remaining<=RESET_MS);
const now=mine.now;mine.advance(now-999999);assert.equal(mine.now,now,'clock rollback never extends or rewinds a hold');
// Find a deterministic real downward route (no synthetic cell/state edits)
// whose depth 3–6 is stone and depth 7 is a copper face. Use actual dig+climb.
let seed=0;for(let n=1;n<100000;n++){if([3,4,5,6].every(d=>baseCell(0,d,3,n)==='rock')&&baseCell(0,7,3,n)==='copper'){seed=n;break;}}
assert.ok(seed,'deeper deterministic route');
const deep=new Mine(0,seed);dig(deep,forward);move(deep,0,0,1);move(deep,0,0,1);dig(deep,frontFoot);move(deep,0,0,1);
for(let d=3;d<=6;d++){hit(deep.target(down),0,d,3,'rock');dig(deep,down);move(deep,0,1,0);assert.equal(deep.pos.d,d);assert.ok(deep.clear(deep.pos));}
hit(deep.target(down),0,7,3,'copper');assert.equal(deep.begin(down),false);move(deep,0,1,0,false);
move(deep,0,-1,0);assert.equal(deep.pos.d,5);deep.surface();assert.equal(deep.bag(),6);assert.equal(deep.sell(),24);assert.ok(deep.upgrade());move(deep,0,0,1);move(deep,0,0,1);move(deep,0,0,1);for(let d=3;d<=6;d++)move(deep,0,1,0);dig(deep,down);assert.equal(deep.ore.copper,2);move(deep,0,1,0);assert.ok(deep.clear(deep.pos));
assert.ok(PICKAXES.every((p,i)=>i===0||p.speed>PICKAXES[i-1].speed&&p.cost>PICKAXES[i-1].cost));assert.equal(MATERIALS.diamond.tier,4);
// Earn every tier from actual starter seams over repeated epochs, including
// the fixed cargo cap. This CPU loop advances the same injected clock and
// never grants credits, edits or tools directly.
const ladder=new Mine(0);let refined=0;const sideFoot=[1,-1,0];
for(let cycle=0;cycle<15&&ladder.tier<4;cycle++){
 dig(ladder,forward);move(ladder,0,0,1);move(ladder,0,0,1);dig(ladder,frontFoot);ladder.surface();
 dig(ladder,side);move(ladder,1,0,0);move(ladder,1,0,0);dig(ladder,sideFoot);ladder.surface();assert.equal(ladder.bag(),12);
 const sale=ladder.sell();assert.equal(sale,48);refined+=sale;
 while(ladder.tier<4&&ladder.credits>=PICKAXES[ladder.tier+1].cost)assert.ok(ladder.upgrade());
 ladder.advance(ladder.deadline);
}
assert.equal(ladder.tier,4);assert.equal(refined-ladder.credits,PICKAXES.reduce((n,p)=>n+p.cost,0));
const depths={copper:7,gold:12,emerald:18,diamond:22},seen=new Set();
for(let d=0;d<=29;d++)for(let x=-15;x<15;x++)for(let z=-15;z<15;z++){const m=baseCell(x,d,z);if(m in depths){assert.ok(d>=depths[m]);seen.add(m);}}
assert.equal(seen.size,4);

// Unit boundary faults: deliberately fill cargo/edit cap to exercise refusal;
// these are explicit guard tests, not a claim of native gameplay.
const cap=new Mine(0);cap.ore.iron=BAG_CAP;assert.equal(cap.begin(forward),false);assert.equal(cap.edits.size,0);
cap.ore.iron=0;for(let i=0;i<EDIT_CAP;i++)cap.edits.add('guard'+i);assert.equal(cap.begin(forward),false);assert.equal(cap.edits.size,EDIT_CAP);
assert.equal(firstHit((...p)=>cap.cell(...p),[0,0,0],[NaN,0,1]),null);assert.equal(firstHit((...p)=>cap.cell(...p),eye(HUB),[0,0,0]),null);
assert.ok(nearbyChunks(HUB).length<=27);assert.ok(nearbyChunks({x:15,d:28,z:15}).length<=27);assert.ok(neighborChunks(7,8,7).includes(chunkKey(8,8,7)));assert.ok(neighborChunks(7,8,7).includes(chunkKey(7,7,7)));
// Exact mesh/collision face identity, correct face winding and no hidden
// interior triangles. All chunks stay bounded and seam changes propagate.
const meshWorld=new Mine(0);const cell=(...p)=>meshWorld.cell(...p),collect=()=>{const all=[];
 for(let cx=Math.floor(BOUNDS.minX/CHUNK);cx<=Math.floor(BOUNDS.maxX/CHUNK);cx++)for(let cd=0;cd<=Math.floor(BOUNDS.maxD/CHUNK);cd++)for(let cz=Math.floor(BOUNDS.minZ/CHUNK);cz<=Math.floor(BOUNDS.maxZ/CHUNK);cz++){
  const m=meshChunk(cell,cx,cd,cz);assert.equal(m.positions.length,m.faces*12);assert.equal(m.indices.length,m.faces*6);
  for(const [i,f] of m.cells.entries()){assert.notEqual(cell(f.x,f.d,f.z),'empty');assert.equal(cell(f.x+f.offset[0],f.d+f.offset[1],f.z+f.offset[2]),'empty');const n=m.normals.slice(i*12,i*12+3),p=m.positions.slice(i*12,i*12+12);
   const a=[p[3]-p[0],p[4]-p[1],p[5]-p[2]],b=[p[6]-p[0],p[7]-p[1],p[8]-p[2]],cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
   assert.ok(cross.reduce((s,v,k)=>s+v*n[k],0)>0,'face winding agrees with outward normal');all.push(f.x+','+f.d+','+f.z+':'+f.offset.join(','));
  }
 }
 assert.equal(new Set(all).size,all.length,'one exposed face per actual neighboring empty cell');return all.sort();
};
const mesh0=collect();assert.equal(mesh0.length,90,'initial 5x2x5 hub exposed faces');assert.ok(mesh0.includes('0,1,3:0,0,-1'));
dig(meshWorld,forward);const mesh1=collect();assert.ok(!mesh1.includes('0,1,3:0,0,-1'));assert.ok(mesh1.includes('0,1,4:0,0,-1'));assert.ok(!meshWorld.target(forward),'actual first-hit reach agrees after removed wall');
meshWorld.advance(meshWorld.deadline);assert.deepEqual(collect(),mesh0,'regenerated terrain and visible faces exactly match base');
console.log('Mine core + mesh PASS: actual first-face hold/cancel, two-cell collision, deep dig/climb, gated tools, earned credits, monotonic epochs, capacity, protected hub, chunk seams and exact exposed faces.');
