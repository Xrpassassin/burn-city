import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { solidFootprint, fitSolidDressing } from '../client/arena/zombies-solid-footprint.mjs';
const Z=createRequire(import.meta.url)('../server/cod.js');

for(const mapId of ['refinery','cosmodrome']) test(mapId + ' visible solid bases match the server grid and keep doors clear',()=>{
  const room={mapId,zombies:new Map()}; Z.resetMap(room); room.open=0x7fffffff; Z.bind(room);
  const L=Z.layout(), near=.001;
  const doors=new Set(L.doors.filter(d=>!d.lv).flatMap(d=>d.cells.map(([x,z])=>z*L.gw+x)));
  let externalEdges=0;
  for(const row of L.obst){
    const [c0,c1,r0,r1]=row, f=solidFootprint(L,row);
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      assert.ok(!doors.has(r*L.gw+c),'no overlapping door');
      assert.equal(Z.walk(room,Z.WX(c),Z.WZ(r)),false,'solid prop blocks player');
    }
    for(const [x,z,c,r] of [[f.x0-near,Z.WZ(r0),c0-1,r0],[f.x1+near,Z.WZ(r1),c1+1,r1],[Z.WX(c0),f.z0-near,c0,r0-1],[Z.WX(c1),f.z1+near,c1,r1+1]]){
      const code=L.grid[r]?.[c]; if(!(code>=0&&code<100)) continue;
      assert.equal(Boolean(Z.walk(room,x,z)),true,'no hidden extra block past the visible base');
      // At the midpoint of an exposed edge, the actual player body should
      // stop at one radius from the visible face, with no invisible extra gap.
      const [dx,dz]=[c<c0?-1:c>c1?1:0,r<r0?-1:r>r1?1:0];
      assert.equal(Boolean(Z.inside(room,x+dx*.2,z+dz*.2)),false,'body may not clip into solid');
      assert.equal(Boolean(Z.inside(room,x+dx*.48,z+dz*.48)),true,'outside the radius, move cleanly along the face');
      externalEdges++;
    }
  }
  assert.ok(externalEdges>6);
  for(const d of L.doors.filter(d=>!d.lv)) assert.equal(Boolean(Z.inside(room,d.x,d.z)),true,'open doorway fits the player');
});

test('rotated dressing fits its rectangular base even on a narrow obstacle',()=>{
  const size={x:8,y:4,z:1.5};
  for(const yaw of [0,.32,.785,1.57,3.7]){
    const s=fitSolidDressing(size,8,2,yaw), c=Math.abs(Math.cos(yaw)), b=Math.abs(Math.sin(yaw));
    assert.ok(s*(size.x*c+size.z*b)<8);
    assert.ok(s*(size.x*b+size.z*c)<2);
    assert.ok(s*size.y<=1.9);
  }
});
