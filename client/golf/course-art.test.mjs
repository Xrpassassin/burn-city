import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSE,surfaceAt,heightAt} from './course.mjs';
import {courseGroundArt,ART_WIDTH,ART_HEIGHT,FIRST_CUT_M,artTreeProfile,crownRadius,cypressTreeProfile,cypressCrownVertex} from './course-art.mjs';
test('every texel samples the unchanged real lie; only rough next to fairway shows visual first cut',()=>{
 const a=courseGroundArt(),b=courseGroundArt(),{bounds}=COURSE,labels=['rough','fairway','green','tee','sand'];
 assert.deepEqual(a,b);assert.equal(a.pixels.length,ART_WIDTH*ART_HEIGHT*4);
 assert.ok(a.pixels.length<=512*1024);
 assert.ok(a.firstCut>500&&a.firstCut<ART_WIDTH*ART_HEIGHT*.15);
 const stats=new Map();let y=0;
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const k=j*ART_WIDTH+i,x=bounds.minX+(i+.5)*(bounds.maxX-bounds.minX)/ART_WIDTH,z=bounds.minZ+(j+.5)*(bounds.maxZ-bounds.minZ)/ART_HEIGHT;
  assert.equal(labels[a.lies[k]],surfaceAt(x,z));assert.equal(a.pixels[k*4+3],255);
  if(a.lies[k]===1)assert.equal(a.dist[k],0);
  if(a.lies[k]===0&&a.dist[k]<FIRST_CUT_M)assert.equal(surfaceAt(x,z),'rough');
  stats.set(a.lies[k],(stats.get(a.lies[k])||0)+1);y+=heightAt(x,z);
 }
 assert.ok(Number.isFinite(y));assert.equal(stats.size,5);
 console.log('exact lie texels',Object.fromEntries(stats),'first-cut rough texels',a.firstCut,'texture bytes',a.pixels.length);
});
test('bounded original tree families and crown deformation; no unbounded foliage scale',()=>{
 const all=Array.from({length:84},(_,i)=>artTreeProfile(i));
 assert.deepEqual(all,Array.from({length:84},(_,i)=>artTreeProfile(i)));
 assert.ok(all.some(t=>t.slender)&&all.some(t=>!t.slender));
 assert.ok(all.some(t=>t.secondX<0)&&all.some(t=>t.secondX>0));
 for(const t of all){assert.ok(t.width>.2&&t.width<.4&&t.height>.3&&t.height<.53&&t.secondScale>=.62&&t.secondScale<.86)}
 for(let i=0;i<12;i++)for(let j=0;j<12;j++){const a=i*Math.PI/6,b=j*Math.PI/6,x=Math.sin(a)*Math.cos(b),y=Math.cos(a),z=Math.sin(a)*Math.sin(b);for(const side of [false,true])assert.ok(crownRadius(x,y,z,side)>.69&&crownRadius(x,y,z,side)<1.32)}
});

test('Cypress grove has tapered varied evergreen silhouettes and shaded normalized normals at the same vertices',()=>{
 const rows=Array.from({length:84},(_,i)=>cypressTreeProfile(i));assert.deepEqual(rows,Array.from({length:84},(_,i)=>cypressTreeProfile(i)));
 assert.ok(new Set(rows.map(r=>r.width.toFixed(3))).size>20);
 for(const r of rows){assert.ok(r.width>.15&&r.width<.26&&r.depth>.145&&r.depth<.24&&r.height>.45&&r.height<.61&&Math.abs(r.lean)<.04);assert.ok(r.secondScale>=.5&&r.secondScale<.61&&r.lightness>=.15&&r.lightness<.206)}
 for(let i=0;i<20;i++)for(let j=0;j<20;j++){
  const a=i*Math.PI/20,b=j*Math.PI/10,x=Math.sin(a)*Math.cos(b),y=Math.cos(a),z=Math.sin(a)*Math.sin(b);
  for(const secondary of [false,true]){
   const v=cypressCrownVertex(x,y,z,secondary);assert.equal(v.position[1],y);assert.ok(v.position.every(Number.isFinite));assert.ok(Math.hypot(v.position[0],v.position[2])<=1.22);assert.ok(Math.abs(Math.hypot(...v.normal)-1)<1e-9);assert.ok(v.shade>=.57&&v.shade<=1);
  }
 }
 assert.ok(cypressCrownVertex(0,-1,0).shade<cypressCrownVertex(0,1,0).shade);
});
