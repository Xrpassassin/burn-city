import test from 'node:test';
import assert from 'node:assert/strict';
import {buildEstateExpansion} from './estates-expansion-layout.mjs';
import {cedarYardFor} from './estates-expansion-cedar-yards.mjs';

const first=buildEstateExpansion({released:{trailer:160}});
const grown=buildEstateExpansion({released:{trailer:1000}});
function points(grid){
 const [ox,oz,flat]=grid.row,out=[];
 for(let i=0;i<flat.length;i+=3)out.push({x:flat[i],z:flat[i+1],level:flat[i+2],wx:ox+flat[i],wz:oz+flat[i+1]});
 return out;
}
test('all 150 Cedar lots have disjoint buildable yards, clear of houses and driveways',()=>{
 const world=new Set();
 for(const b of first.blocks)for(const p of b.lots){
  const g=cedarYardFor(b,p.propertyId,first.connectorRoads),cells=points(g),{width,depth}=p.dimensions,h=p.buildingFootprint;
  for(const c of cells){
   const k=c.wx+':'+c.wz;
   assert(!world.has(k),p.propertyId+' overlaps '+k);world.add(k);
   assert(Math.abs(c.x)+.5<width/2&&Math.abs(c.z)+.5<depth/2);
   assert(Math.abs(c.x)-.5>=h.width/2||Math.abs(c.z)-.5>=h.depth/2,'no house intersection');
   for(const d of b.cedar.driveways)
    assert(c.wx+.5<=Math.min(d.x1,d.x2)||c.wx-.5>=Math.max(d.x1,d.x2)||Math.abs(c.wz-d.z)-.5>=d.width/2,'no driveway intersection');
   for(const bulb of b.cedar.turnarounds){
    const dx=Math.max(Math.abs(c.wx-bulb.x)-.5,0),dz=Math.max(Math.abs(c.wz-bulb.z)-.5,0);
    assert(Math.hypot(dx,dz)>bulb.radius,'no turning circle intersection');
   }
  }
  assert(cells.filter(c=>c.level===0).length>=18,p.propertyId+' starter yard');
  for(let level=0;level<=5;level++){
   assert(cells.some(c=>c.level===level),'every prestige expands the yard');
   const allowed=new Set(cells.filter(c=>c.level<=level).map(c=>c.x+':'+c.z));
   const candidates=[cells[0]],found=new Set([candidates[0].x+':'+candidates[0].z]);
   for(const {x,z} of candidates)for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const id=(x+a)+':'+(z+b);
    if(allowed.has(id)&&!found.has(id)){found.add(id);candidates.push({x:x+a,z:z+b});}
   }
   assert.equal(found.size,allowed.size,'all yards remain contiguous');
  }
 }
});
test('surveying to 1,000 total keeps every original Cedar yard coordinate and unlock level',()=>{
 for(const b of first.blocks)for(const p of b.lots){
  assert.deepEqual(cedarYardFor(grown.blocks[b.index],p.propertyId,grown.connectorRoads),
                   cedarYardFor(b,p.propertyId,first.connectorRoads));
 }
 for(const b of grown.blocks)for(const p of b.lots)
  assert(cedarYardFor(b,p.propertyId,grown.connectorRoads));
 assert.equal(cedarYardFor(first.blocks[0],'trailer-01'),null);
});
