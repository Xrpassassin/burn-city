import assert from 'node:assert/strict';
import {buildMineRock,ROCK_SIDES,ROCK_PEAK,mineSurfaceHeight,mineSurfaceEdge} from './mine-rock-facade.mjs';
import {mountainColliders} from './mine-entrance-core.mjs';
for(const radius of [11,13]){
 const rock=buildMineRock(radius),again=buildMineRock(radius);
 for(const key of ['positions','colors','uvs','indices'])assert.deepEqual(rock[key],again[key]);
 const {positions:p,colors,uvs,indices,seams,triangles,surface}=rock,n=p.length/3;
 const site={center:{x:123.4,z:-89.3},radius,yaw:1.234};
 const [c]=mountainColliders(site,surface);
 assert.equal(c.r,radius);assert.equal(c.h,ROCK_PEAK);
 assert.equal(colors.length,n*3);assert.equal(uvs.length,n*2);assert.ok(n<1400&&triangles<2400);
 const vec=i=>Array.from(p.subarray(i*3,i*3+3)),key=v=>v.map(x=>Math.round(x*1e5)).join(',');
 const edgeCounts=new Map(),areas=[],range=[Infinity,-Infinity];let volume=0;
 for(let i=0;i<n;i++){
  const [x,y,z]=vec(i),r=Math.hypot(x,z);
  assert.ok(y>=0&&y<=ROCK_PEAK+.00001&&r<=radius+.00002,'inside same validated dry footprint');
  assert.ok(colors.subarray(i*3,i*3+3).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  range[0]=Math.min(range[0],colors[i*3]);range[1]=Math.max(range[1],colors[i*3]);
 }
 for(const [a,b] of seams){
  assert.deepEqual(vec(a),vec(b),'exact shared xyz at UV seam');
  assert.ok(Number.isInteger(uvs[2*b]-uvs[2*a]));assert.equal(uvs[2*a+1],uvs[2*b+1]);
 }
 const world=(x,y,z)=>({x:site.center.x+x*Math.cos(site.yaw)+z*Math.sin(site.yaw),y,z:site.center.z-x*Math.sin(site.yaw)+z*Math.cos(site.yaw)});
 let topTriangles=0;
 for(let i=0;i<indices.length;i+=3){
  const [a,b,d]=Array.from(indices.subarray(i,i+3)).map(vec),ab=b.map((x,j)=>x-a[j]),ac=d.map((x,j)=>x-a[j]);
  const cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
  const area=Math.hypot(...cross)/2;assert.ok(area>1e-5,'no degenerate triangle');areas.push(area);
  volume+=(a[0]*cross[0]+a[1]*cross[1]+a[2]*cross[2])/6;
  for(const [u,v] of [[a,b],[b,d],[d,a]]){const k=[key(u),key(v)].sort().join('|');edgeCounts.set(k,(edgeCounts.get(k)||0)+1);}
  if(cross[1]>1e-4){
   topTriangles++;
   // All upward-facing triangle interiors agree with the exact physics
   // query and its rotated world transform, including across diagonals.
   for(const [u,v,w] of [[1/3,1/3,1/3],[.1,.1,.8],[.13,.79,.08]]){
    const p=a.map((x,j)=>x*u+b[j]*v+d[j]*w),q=world(...p);
    assert.ok(Math.abs(mineSurfaceHeight(surface,p[0],p[2])-p[1])<2e-5);
    assert.ok(Math.abs(c.mineRock.heightAt(q.x,q.z)-p[1])<2e-5);
   }
  }
 }
 assert.ok(topTriangles>=800);
 assert.ok([...edgeCounts.values()].every(v=>v===2),'watertight welded surface; no white sky seams');
 assert.ok(volume>0,'outward-oriented closed mesh');
 assert.ok(range[1]-range[0]>.05,'visible stone variation');
 assert.equal(seams.length,2);assert.equal(ROCK_SIDES,48);
 // A dense sample of every sector and radial contour proves no holes,
 // raised invisible shelves or topology re-entrant ambiguity. This also
 // tests the monotone radial assumption of the collision binary solve.
 let samples=0;
 for(let i=0;i<1440;i++){
  const a=i*Math.PI*2/1440,ux=Math.sin(a),uz=Math.cos(a),e=mineSurfaceEdge(surface,ux,uz);
  let prev=Infinity;
  for(let j=0;j<100;j++){
   const r=e.r*j/100,h=mineSurfaceHeight(surface,ux*r,uz*r);
   assert.ok(Number.isFinite(h)&&h<=prev+1e-5,'every radial triangle is contiguous and outward monotone');
   prev=h;samples++;
  }
  const eh=mineSurfaceHeight(surface,ux*e.r*.999999,uz*e.r*.999999);assert.ok(Math.abs(eh-e.h)<.001);
  assert.equal(mineSurfaceHeight(surface,ux*(e.r+.015),uz*(e.r+.015)),null);
  const embedded=world(ux*e.r*.55,0,uz*e.r*.55);
  assert.ok(c.mineRock.pushOut(embedded));const h=c.mineRock.heightAt(embedded.x,embedded.z);
  assert.ok(h===null||h<=embedded.y+.05,'radial collision solved to actual contour');
  const air=world(ux*e.r*.4,ROCK_PEAK+1,uz*e.r*.4),before={...air};
  assert.equal(c.mineRock.pushOut(air),false);assert.deepEqual(air,before,'flight above actual surface remains clear');
 }
 assert.ok(mineSurfaceEdge(surface,0,1).h>4.15,'front cut visibly supports sign and doorway');
 assert.ok(mineSurfaceEdge(surface,0,-1).h<.55);
 assert.ok(Math.abs(mineSurfaceHeight(surface,radius*.55,0)-mineSurfaceHeight(surface,-radius*.55,0))>4.5,'asymmetric ridge slope, not stacked rings');
 // Portal's ground collider must stop the avatar outside visible rock with
 // the standard .38 capsule margin, and leave the original approach intact.
 const front=mineSurfaceEdge(surface,0,1),impact=world(0,0,front.r-.001);
 assert.ok(c.mineRock.pushOut(impact));assert.ok(Math.abs(Math.hypot(impact.x-site.center.x,impact.z-site.center.z)-front.r-.38)<1e-6);
 assert.equal(c.mineRock.heightAt(impact.x,impact.z),null);
 const free=world(0,0,radius+2.2);assert.equal(c.mineRock.pushOut(free),false);
 // Nearby third-person camera cannot slide into the rock behind the player.
 const player=world(0,0,radius+1),cam={...world(0,2.2,radius-4),set(x,y,z){this.x=x;this.y=y;this.z=z}};
 c.mineRock.clipCamera(player,cam);assert.ok(c.mineRock.heightAt(cam.x,cam.z)===null,'camera clipped before rock cut');
 console.log('radius',radius,'vertices',n,'triangles',triangles,'closed edges',edgeCounts.size,'min triangle area',Math.min(...areas),'volume',volume,'linear color range',range,'exact surface samples',samples,'top triangles',topTriangles);
}
