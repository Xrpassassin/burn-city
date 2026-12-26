import assert from 'node:assert/strict';
import {buildMineRock,ROCK_SIDES} from './mine-rock-facade.mjs';
import {mountainColliders} from './mine-entrance-core.mjs';
for(const radius of [11,13]){
 const rock=buildMineRock(radius),again=buildMineRock(radius);
 for(const key of ['positions','colors','uvs','indices'])assert.deepEqual(rock[key],again[key]);
 const {positions:p,colors,uvs,indices,seams,triangles}=rock,n=p.length/3,c=mountainColliders({center:{x:0,z:0},radius});
 assert.equal(colors.length,n*3);assert.equal(uvs.length,n*2);assert.ok(n<1400&&triangles<2400);
 const vec=i=>Array.from(p.subarray(i*3,i*3+3)),key=v=>v.map(x=>Math.round(x*1e5)).join(',');
 const edgeCounts=new Map(),areas=[],range=[Infinity,-Infinity];let volume=0;
 for(let i=0;i<n;i++){
  const [x,y,z]=vec(i),r=Math.hypot(x,z),limit=y<=3.60001?c[0].r:y<=9.00001?c[1].r:c[2].r;
  assert.ok(y>=0&&y<=16.50001&&r<=limit+.00002,'within actual collision slab');
  assert.ok(colors.subarray(i*3,i*3+3).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  range[0]=Math.min(range[0],colors[i*3]);range[1]=Math.max(range[1],colors[i*3]);
 }
 for(const [a,b] of seams){
  assert.deepEqual(vec(a),vec(b),'exact shared xyz at UV seam');
  assert.ok(Number.isInteger(uvs[2*b]-uvs[2*a]));assert.equal(uvs[2*a+1],uvs[2*b+1]);
 }
 for(let i=0;i<indices.length;i+=3){
  const [a,b,c]=Array.from(indices.subarray(i,i+3)).map(vec),ab=b.map((x,j)=>x-a[j]),ac=c.map((x,j)=>x-a[j]);
  const cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
  const area=Math.hypot(...cross)/2;assert.ok(area>1e-5,'no degenerate triangle');areas.push(area);
  volume+=(a[0]*cross[0]+a[1]*cross[1]+a[2]*cross[2])/6;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=[key(u),key(v)].sort().join('|');edgeCounts.set(k,(edgeCounts.get(k)||0)+1);}
 }
 assert.ok([...edgeCounts.values()].every(v=>v===2),'watertight welded surface; no white sky seams');
 assert.ok(volume>0,'outward-oriented closed mesh');
 assert.ok(range[1]-range[0]>.05,'visible stone variation');
 assert.equal(seams.length,21);assert.equal(ROCK_SIDES,48);
 console.log('radius',radius,'vertices',n,'triangles',triangles,'closed edges',edgeCounts.size,'min triangle area',Math.min(...areas),'volume',volume,'linear color range',range);
}
