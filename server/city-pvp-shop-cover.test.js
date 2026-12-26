'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {MAIN_STREET_WALLS, MAIN_STREET_FIXTURES, makeWalkInShop, worldShopPoint, shopOccludes}=require('../client/js/walk-in-shop-core.mjs');

for(const yaw of [0,Math.PI/3,-Math.PI*.73])test('authored storefront doors, walls and fixtures preserve cover at yaw '+yaw,()=>{
 for(const furniture of Object.values(MAIN_STREET_FIXTURES)){
  const shop=makeWalkInShop({x:179.3,y:1,z:-242.5},yaw,{walls:MAIN_STREET_WALLS,furniture});
  const p=(x,y,z)=>worldShopPoint(shop,x,y,z);
  assert.equal(shopOccludes(shop,p(2.6,1,-1),p(2.6,1,1)),false,'front door is open');
  assert.equal(shopOccludes(shop,p(1.1,1,-1),p(1.1,1,1)),true,'closed wall beside door');
  assert.equal(shopOccludes(shop,p(1.1,1,1),p(1.1,1,-1)),true,'blocks both ways');
  assert.equal(shopOccludes(shop,p(2.6,4,-1),p(2.6,4,1)),true,'lintel closes space above door');
  const [w,h,d,x,y,z]=furniture[0];
  assert.equal(shopOccludes(shop,p(x-w/2-.2,y,z),p(x+w/2+.2,y,z)),true,'fixture blocks');
 }
});
test('lakeside tackle shop has a +Z doorway and a solid rear wall',()=>{
 const shop=makeWalkInShop({x:-55,y:0,z:342},Math.PI/6);
 const p=(x,y,z)=>worldShopPoint(shop,x,y,z);
 assert.equal(shopOccludes(shop,p(0,1,4),p(0,1,2.5)),false);
 assert.equal(shopOccludes(shop,p(0,1,-4),p(0,1,-2.8)),true);
});
