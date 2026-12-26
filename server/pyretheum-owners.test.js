'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {makeGalleryOwners}=require('./pyretheum-owners');
test('gallery owners use validated pinned ledger; coalesce requests and hide failed rows',async()=>{
 const rows=[{id:'A',issuer:'issuer',taxon:5},{id:'B',issuer:'issuer',taxon:5},{id:'C',issuer:'issuer',taxon:5}];
 const wallet='rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV';
 let calls=0,now=0;
 const get=makeGalleryOwners({now:()=>now,getCatalog:async()=>({protocol:rows}),request:async(method,p)=>{
  calls++;
  if(method==='ledger')return {validated:true,ledger_index:123};
  assert.equal(p.ledger_index,123);
  return {validated:p.nft_id!=='C',nft_id:p.nft_id,issuer:'issuer',nft_taxon:5,is_burned:p.nft_id==='B',owner:wallet};
 }});
 assert.equal(await get('arbitrary'),null);
 const [a,b]=await Promise.all([get('protocol'),get('protocol')]);
 assert.equal(a,b);assert.equal(calls,4);
 assert.deepEqual(a,{ledger:123,owners:{A:{state:'owned',wallet},B:{state:'burned'}},complete:false});
 await get('protocol');assert.equal(calls,4);
 now=30_001;await get('protocol');assert.equal(calls,8);
});
