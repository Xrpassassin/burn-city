import test from 'node:test';
import assert from 'node:assert/strict';
import {loungeGolfEnabled,mat,atMat,bayBlocked} from './penthouse-golf.mjs';
import {ROOM,VIP_CREW} from './penthouse-core.mjs';

test('only the grounded walk-up radius on this floor qualifies',()=>{
  const player={pos:{...mat},onGround:true,seated:false};
  assert.equal(atMat(player),true);
  for(const change of [{onGround:false},{seated:true},{pos:{...mat,y:0}},{pos:{...mat,z:0}}]){
    assert.equal(atMat({...player,...change}),false);
  }
});

test('tower arrival, VIP crew, main aisle and stance clear the enclosure',()=>{
  const clear=(x,z)=>assert.equal(bayBlocked(x,z,.35),false);
  assert.equal(mat.y,ROOM.y);
  for(const {vip,post} of VIP_CREW)if(vip)clear(post.x,post.z);
  for(let x=34;x<=44;x+=.1)clear(x,0);
  for(let z=0;z>=mat.z-.8;z-=.1)for(const dx of [-1,0,1])clear(mat.x+dx,z);
  assert.equal(bayBlocked(mat.x+1.6,mat.z,.35),true);
  clear(mat.x+1.6,mat.z+.7);
  assert.equal(bayBlocked(mat.x,-6.32,.35),true);
  assert.equal(bayBlocked(mat.x-2.2,mat.z,.35),true);
  assert.equal(bayBlocked(mat.x+2.5,mat.z,.35),true);
});

test('only the XRPL lounge defaults on, with explicit rollback',()=>{
  for(const query of ['', 'city=xrpl','golf=1'])assert.ok(loungeGolfEnabled(query,'xrpl'));
  for(const scene of [undefined,'solana','sui','unknown'])
    assert.equal(loungeGolfEnabled('city=xrpl&golf=1',scene),false);
  for(const query of ['city=sui','city=solana','city=other','planetary=1','penthouse=0','golf=0','golf=1&loungegolf=0'])
    assert.equal(loungeGolfEnabled(query,'xrpl'),false);
});
