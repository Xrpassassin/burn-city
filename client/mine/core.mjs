// Entirely local practice economy. No wallet, real currency or server state.
// The bounded voxel grid uses depth increasing downward; both rendering and
// collision ask the very same cell() function.
export const BODY_RADIUS=.24, WALK_STEP=.08, WALK_MAX=.36;
export const CLIMB_SPEED=2.1, CLIMB_FRAME_MAX=.09, CLIMB_HANDHOLD=1.05;
const BODY_HEAD=1.35, BODY_FOOT=.75, BODY_EPS=1e-6;
export const CELL=1.5, CHUNK=8, RESET_MS=30*60*1000, EDIT_CAP=2048, BAG_CAP=12, REACH=4.8;
export const BOUNDS=Object.freeze({minX:-16,maxX:15,minD:0,maxD:29,minZ:-16,maxZ:15});
export const HUB=Object.freeze({x:0,d:2,z:0});
export const MATERIALS=Object.freeze(Object.fromEntries(Object.entries({
 empty:{label:'Open',color:0x000000,tier:0,time:0,yield:0,value:0},
 bedrock:{label:'Protected rock',color:0x263039,tier:99,time:0,yield:0,value:0},
 rock:{label:'Stone',color:0x41454a,tier:0,time:520,yield:0,value:0},
 iron:{label:'Iron',color:0x966341,tier:0,time:720,yield:3,value:4},
 copper:{label:'Copper',color:0x9c7038,tier:1,time:940,yield:2,value:8},
 gold:{label:'Gold',color:0xb2883b,tier:2,time:1160,yield:2,value:16},
 emerald:{label:'Emerald',color:0x2a735b,tier:3,time:1370,yield:2,value:28},
 diamond:{label:'Diamond',color:0x5e879e,tier:4,time:1580,yield:1,value:48}
}).map(([k,v])=>[k,Object.freeze(v)])));
export const PICKAXES=Object.freeze([
 {name:'Basic',cost:0,speed:1,color:0x939396},
 {name:'Reinforced',cost:24,speed:1.27,color:0x929da3},
 {name:'Gold-bound',cost:80,speed:1.54,color:0xc69a42},
 {name:'Emerald Edge',cost:180,speed:1.8,color:0x439f79},
 {name:'Diamond Edge',cost:350,speed:2.05,color:0x9bc4d2}
].map(Object.freeze));
const ores=Object.freeze(['iron','copper','gold','emerald','diamond']);
export const key=(x,d,z)=>x+','+d+','+z;
const integer=(x,d,z)=>[x,d,z].every(Number.isInteger);
export const inside=(x,d,z)=>integer(x,d,z)&&x>=BOUNDS.minX&&x<=BOUNDS.maxX&&z>=BOUNDS.minZ&&z<=BOUNDS.maxZ&&d>=BOUNDS.minD&&d<=BOUNDS.maxD;
const hubSquare=(x,z)=>Math.abs(x)<=2&&Math.abs(z)<=2;
export const protectedCell=(x,d,z)=>!inside(x,d,z)||x===BOUNDS.minX||x===BOUNDS.maxX||z===BOUNDS.minZ||z===BOUNDS.maxZ||d===BOUNDS.minD||d===BOUNDS.maxD||hubSquare(x,z)&&d===3;
export const inHub=p=>p.d===2&&hubSquare(p.x,p.z);
export function hashCell(x,d,z,seed=1701){let n=Math.imul(x,73856093)^Math.imul(d,19349663)^Math.imul(z,83492791)^seed;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return (n^(n>>>16))>>>0;}
export function baseCell(x,d,z,seed=1701){
 if(protectedCell(x,d,z))return 'bedrock';
 if(hubSquare(x,z)&&(d===1||d===2))return 'empty';
 // Starter seam outside the safe hub: two iron cells always permit the
 // first upgrade, so a deterministic seed never creates a dead start.
 if(z===3&&x===0&&(d===1||d===2))return 'iron';
 // Additional exposed starter seam and progressively deeper vein anchors.
 if(x===3&&z===0&&(d===1||d===2))return 'iron';
 const h=hashCell(x,d,z,seed)%100;
 if(d>=22&&h<13)return 'diamond';
 if(d>=18&&h<18)return 'emerald';
 if(d>=12&&h<23)return 'gold';
 if(d>=7&&h<29)return 'copper';
 return h<39?'iron':'rock';
}
export function lookDirection(yaw,pitch){const c=Math.cos(pitch);return [Math.sin(yaw)*c,Math.sin(pitch),Math.cos(yaw)*c];}
export function eye(p){return [p.x*CELL,-p.d*CELL+1.05,p.z*CELL];}
const unit=(a)=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)&&Math.hypot(...a)>1e-9;
const same=(a,b)=>a&&b&&a.x===b.x&&a.d===b.d&&a.z===b.z;
export const chunkKey=(x,d,z)=>key(Math.floor(x/CHUNK),Math.floor(d/CHUNK),Math.floor(z/CHUNK));
export function neighborChunks(x,d,z){
 const keys=new Set([chunkKey(x,d,z)]);
 for(const [dx,dd,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])
  if(inside(x+dx,d+dd,z+dz))keys.add(chunkKey(x+dx,d+dd,z+dz));
 return [...keys];
}
export function nearbyChunks(p){
 const a=Math.floor(p.x/CHUNK),b=Math.floor(p.d/CHUNK),c=Math.floor(p.z/CHUNK),out=[];
 for(let x=a-1;x<=a+1;x++)for(let d=b-1;d<=b+1;d++)for(let z=c-1;z<=c+1;z++)
  if(x>=Math.floor(BOUNDS.minX/CHUNK)&&x<=Math.floor(BOUNDS.maxX/CHUNK)&&d>=0&&d<=Math.floor(BOUNDS.maxD/CHUNK)&&z>=Math.floor(BOUNDS.minZ/CHUNK)&&z<=Math.floor(BOUNDS.maxZ/CHUNK))out.push(key(x,d,z));
 return out;
}
// Amanatides-Woo traversal in actual world units: one voxel identity for the
// exact first visible face. Outside is immutable bedrock, never a dig target.
export function firstHit(cell,origin,direction,reach=REACH){
 if(!unit(direction)||!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite)||!(reach>0))return null;
 const len=Math.hypot(...direction),o=[origin[0]/CELL+.5,-origin[1]/CELL+.5,origin[2]/CELL+.5],v=[direction[0]/len/CELL,-direction[1]/len/CELL,direction[2]/len/CELL],p=o.map(Math.floor),step=v.map(Math.sign);
 const delta=v.map(x=>x?1/Math.abs(x):Infinity),edge=v.map((x,i)=>x>0?(p[i]+1-o[i])/x:x<0?(p[i]-o[i])/x:Infinity);
 let dist=0;
 for(let n=0;n<64&&dist<=reach+1e-9;n++){
  const m=cell(...p);if(m!=='empty')return inside(...p)?{x:p[0],d:p[1],z:p[2],material:m,dist:Math.max(0,dist)}:null;
  const axis=edge[0]<=edge[1]&&edge[0]<=edge[2]?0:edge[1]<=edge[2]?1:2;
  dist=edge[axis];if(!Number.isFinite(dist)||dist>reach)break;
  // Simultaneous grid crossing: no spurious adjacent face at a corner.
  for(let i=0;i<3;i++)if(Math.abs(edge[i]-dist)<1e-9){p[i]+=step[i];edge[i]+=delta[i];}
 }
 return null;
}
export class Mine {
 constructor(start=0,seed=1701){
  if(!Number.isFinite(start))throw new TypeError('finite start required');
  this.seed=seed|0;this.now=start;this.deadline=start+RESET_MS;this.epoch=0;this.edits=new Set();this.pos={...HUB};this.world={x:HUB.x*CELL,z:HUB.z*CELL};this.depthM=HUB.d*CELL;this.climb=null;this.ore=Object.fromEntries(ores.map(m=>[m,0]));
  this.credits=0;this.tier=0;this.pending=null;this.note='Safe hub · earn ore, then refine or upgrade.';this.revision=0;
 }
 cell(x,d,z){return !protectedCell(x,d,z)&&this.edits.has(key(x,d,z))?'empty':baseCell(x,d,z,this.seed);}
 clear(p){return inside(p.x,p.d,p.z)&&this.cell(p.x,p.d,p.z)==='empty'&&this.cell(p.x,p.d-1,p.z)==='empty';}
 eye(){return [this.world.x,-this.depthM+1.05,this.world.z];}
 // Swept, radius-aware horizontal collision. The voxel still owns every
 // solid face, while the actual player and ray share a continuous origin.
 clearAt(x,d,z){
  if(![x,d,z].every(Number.isFinite)||!Number.isInteger(d))return false;
  const index=v=>Math.floor(v/CELL+.5);
  for(const xx of [x-BODY_RADIUS,x+BODY_RADIUS])for(const zz of [z-BODY_RADIUS,z+BODY_RADIUS])
   if(!this.clear({x:index(xx),d,z:index(zz)}))return false;
  return true;
 }
 setWorld(x,z,d=this.pos.d){this.world={x,z};this.depthM=d*CELL;this.pos={x:Math.floor(x/CELL+.5),d,z:Math.floor(z/CELL+.5)};}
 // Full occupied vertical volume for a continuously moving body. At a
 // resting cell this is the original two-cell clearance. Between cells it
 // may touch three; there is never an unchecked head or foot voxel.
 clearAtDepth(x,depth,z){
  if(![x,depth,z].every(Number.isFinite))return false;
  const index=v=>Math.floor(v/CELL+.5),top=index(depth-BODY_HEAD),bottom=index(depth+BODY_FOOT-BODY_EPS);
  for(const xx of [x-BODY_RADIUS,x+BODY_RADIUS])for(const zz of [z-BODY_RADIUS,z+BODY_RADIUS])for(let d=top;d<=bottom;d++)if(this.cell(index(xx),d,index(zz))!=='empty')return false;
  return true;
 }
 // A climb is a hand-over-hand shaft traversal, not a flying elevator:
 // require a real rock face within arm's reach throughout the full path.
 climbHandhold(depth){
  const origin=[this.world.x,-depth+.55,this.world.z],cell=(...p)=>this.cell(...p);
  return [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].some(dir=>!!firstHit(cell,origin,dir,CLIMB_HANDHOLD));
 }
 climbPath(from,to){
  const steps=Math.max(1,Math.ceil(Math.abs(to-from)/WALK_STEP));
  for(let i=0;i<=steps;i++){
   const d=from+(to-from)*i/steps;
   if(!this.clearAtDepth(this.world.x,d,this.world.z))return 'blocked';
  }
  for(let i=0;i<=steps;i++)if(!this.climbHandhold(from+(to-from)*i/steps))return 'handhold';
  return null;
 }
 beginClimb(dd,now=this.now){
  if(this.advance(now)||this.climb||![1,-1].includes(dd)||this.depthM!==this.pos.d*CELL)return false;
  const from=this.depthM,to=from+dd*CELL,reason=this.climbPath(from,to);
  if(reason){this.note=reason==='blocked'?'Blocked · excavate room for both head and feet.':'Climb beside solid rock for a handhold.';return false;}
  this.cancel();this.climb={from,to,dd,epoch:this.epoch};this.note=dd>0?'Climbing down the rock face…':'Climbing up the rock face…';return true;
 }
 climbStep(seconds,now=this.now){
  if(this.advance(now)||!this.climb||!Number.isFinite(seconds)||seconds<=0)return false;
  const c=this.climb,from=this.depthM,delta=CLIMB_SPEED*Math.min(CLIMB_FRAME_MAX,seconds),to=c.dd>0?Math.min(c.to,from+delta):Math.max(c.to,from-delta);
  if(c.epoch!==this.epoch||this.climbPath(from,to)){
   this.climb=null;const start=c.from/CELL;
   if(this.clearAtDepth(this.world.x,c.from,this.world.z))this.setWorld(this.world.x,this.world.z,start);else this.setWorld(HUB.x*CELL,HUB.z*CELL,HUB.d);
   this.note='Climb interrupted · returned to stable footing.';return true;
  }
  this.depthM=to;this.pos={...this.pos,d:Math.floor(to/CELL+.5)};
  if(to===c.to){this.climb=null;this.note='Reached stable footing.';}
  return to!==from;
 }
 walk(dx,dz,now=this.now){
  if(this.advance(now)||this.climb||![dx,dz].every(Number.isFinite))return false;
  const distance=Math.hypot(dx,dz);if(!(distance>0&&distance<=WALK_MAX+1e-9))return false;
  const start={...this.world},steps=Math.ceil(distance/WALK_STEP);
  for(let i=0;i<steps;i++){
   let {x,z}=this.world;const xx=x+dx/steps,zz=z+dz/steps;
   if(this.clearAt(xx,this.pos.d,zz)){this.setWorld(xx,zz);continue;}
   if(this.clearAt(xx,this.pos.d,z)){x=xx;this.setWorld(x,z);}
   if(this.clearAt(x,this.pos.d,zz))this.setWorld(x,zz);
  }
  const moved=Math.hypot(this.world.x-start.x,this.world.z-start.z)>1e-9;
  if(moved)this.cancel();
  this.note=moved?'':'Blocked · excavate room for both head and feet.';return moved;
 }
 target(dir){return firstHit((...p)=>this.cell(...p),this.eye(),dir);}
 bag(){return ores.reduce((n,m)=>n+this.ore[m],0);}
 worth(){return ores.reduce((n,m)=>n+this.ore[m]*MATERIALS[m].value,0);}
 cancel(){const had=!!this.pending;this.pending=null;return had;}
 advance(now){
  if(!Number.isFinite(now))throw new TypeError('finite clock required');
  this.now=Math.max(this.now,now);
  if(this.now<this.deadline)return false;
  const elapsed=1+Math.floor((this.now-this.deadline)/RESET_MS);this.deadline+=elapsed*RESET_MS;this.epoch+=elapsed;this.edits.clear();this.cancel();this.climb=null;this.setWorld(HUB.x*CELL,HUB.z*CELL,HUB.d);this.revision++;this.note='Mine regenerated · safe hub reached. Cargo, credits and tool retained.';
  return true;
 }
 move(dx,dd,dz,now=this.now){
  if(this.advance(now)||this.climb)return false;this.cancel();
  if(!integer(dx,dd,dz)||Math.abs(dx)+Math.abs(dd)+Math.abs(dz)!==1)return false;
  const next={x:this.pos.x+dx,d:this.pos.d+dd,z:this.pos.z+dz};
  const x=this.world.x+dx*CELL,z=this.world.z+dz*CELL;
  const steps=dx||dz?Math.ceil(CELL/WALK_STEP):1;
  for(let i=1;i<=steps;i++)if(!this.clearAt(this.world.x+dx*CELL*i/steps,next.d,this.world.z+dz*CELL*i/steps)){this.note='Blocked · excavate room for both head and feet.';return false;}
  this.setWorld(x,z,next.d);this.note='';return true;
 }
 surface(now=this.now){const reset=this.advance(now);this.cancel();this.climb=null;this.setWorld(HUB.x*CELL,HUB.z*CELL,HUB.d);if(!reset)this.note='Returned to safe hub · cargo preserved.';return true;}
 begin(dir,now=this.now){
  if(this.advance(now)||this.climb||this.pending)return false;
  const hit=this.target(dir);if(!hit)return false;
  const m=MATERIALS[hit.material];
  if(protectedCell(hit.x,hit.d,hit.z)||m.tier>this.tier){this.note=m.tier===99?'Protected rock cannot be mined.':m.label+' needs '+PICKAXES[m.tier].name+'.';return false;}
  if(this.edits.size>=EDIT_CAP){this.note='Practice dig limit reached · wait for regeneration.';return false;}
  if(this.bag()+m.yield>BAG_CAP){this.note='Cargo full · return to the hub to sell.';return false;}
  this.pending={hit,origin:{...this.pos},world:{...this.world},depthM:this.depthM,epoch:this.epoch,start:this.now,finish:this.now+m.time/PICKAXES[this.tier].speed};this.note='';return true;
 }
 progress(){return this.pending?Math.min(1,(this.now-this.pending.start)/(this.pending.finish-this.pending.start)):0;}
 // The pending receipt is discarded before reward, cannot be replayed, and
 // requires the same first face, same position, tool gate and edit budget.
 finish(dir,now=this.now){
  if(this.advance(now)||this.climb||!this.pending)return null;
  const p=this.pending,h=this.target(dir);if(p.epoch!==this.epoch||!same(p.origin,this.pos)||p.world.x!==this.world.x||p.world.z!==this.world.z||p.depthM!==this.depthM||!same(h,p.hit)||h.material!==p.hit.material){this.cancel();return null;}
  if(this.now<p.finish)return null;
  this.cancel();const m=MATERIALS[h.material],k=key(h.x,h.d,h.z);
  if(protectedCell(h.x,h.d,h.z)||this.edits.has(k)||m.tier>this.tier||this.edits.size>=EDIT_CAP||this.bag()+m.yield>BAG_CAP)return null;
  this.edits.add(k);if(m.yield)this.ore[h.material]+=m.yield;this.revision++;this.note=m.yield?'Recovered '+m.yield+' '+m.label.toLowerCase()+'.':'Stone cleared.';
  return {...h,dirty:neighborChunks(h.x,h.d,h.z),yield:m.yield};
 }
 sell(now=this.now){if(this.advance(now)||this.climb||!inHub(this.pos))return 0;this.cancel();const v=this.worth();ores.forEach(m=>this.ore[m]=0);this.credits+=v;this.note=v?'Refined cargo · +'+v+' practice credits.':'No ore to sell.';return v;}
 upgrade(now=this.now){if(this.advance(now)||this.climb||!inHub(this.pos)||this.tier>=PICKAXES.length-1)return false;this.cancel();const p=PICKAXES[this.tier+1];if(this.credits<p.cost){this.note='Need '+p.cost+' practice credits.';return false;}this.credits-=p.cost;this.tier++;this.note='Equipped '+p.name+'.';return true;}
 snapshot(){return {pos:{...this.pos},world:{...this.world},depthM:this.depthM,climbing:this.climb?{from:this.climb.from,to:this.climb.to,dd:this.climb.dd,progress:Math.abs(this.depthM-this.climb.from)/CELL}:null,ore:{...this.ore},credits:this.credits,tier:this.tier,bag:this.bag(),worth:this.worth(),epoch:this.epoch,deadline:this.deadline,remaining:Math.max(0,this.deadline-this.now),edits:this.edits.size,revision:this.revision,pending:!!this.pending,clear:this.clearAtDepth(this.world.x,this.depthM,this.world.z),hub:inHub(this.pos),note:this.note};}
}
