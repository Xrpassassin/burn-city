'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bc-nft-read-'));
process.env.DATA_DIR=root;
const Nft=require('../server/nft');
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

test('same-wallet ledger reads coalesce; new wallets do not queue and cache misses fail closed',async()=>{
 let resolve, scanned=0;
 const ledger=async()=>({request:async()=>{
   scanned++;
   await new Promise(r=>{resolve=r;});
   return {result:{account_nfts:[]}};
 }});
 const a=Nft.holdings('a',ledger,true),duplicate=Nft.holdings('a',ledger,true);
 const rest=[...Array(3)].map((_,i)=>Nft.holdings('rest'+i,async()=>({request:async()=>new Promise(r=>wait.push(r))}),true));
 await assert.rejects(Nft.holdings('busy',ledger,true),/read_busy/);
 assert.equal(scanned,1);
 resolve();
 for(const r of wait)r({result:{account_nfts:[]}});
 assert.deepEqual(await Promise.all([a,duplicate,...rest]),[[],[],[],[],[]]);
 assert.deepEqual(await Nft.holdings('a',()=>assert.fail('verified cache miss'),false),[]);
});
const wait=[];

test('ownership lookup detects repeated ledger pages and never caches them as complete',async()=>{
 let scans=0;
 const ledger=async()=>({request:async()=>{
  scans++;return {result:{account_nfts:[],marker:{ledger:42}}};
 }});
 await assert.rejects(Nft.holdings('incomplete',ledger,true),/nft_incomplete_inventory/);
 await assert.rejects(Nft.holdings('incomplete',ledger,false),/nft_incomplete_inventory/);
 assert.equal(scans,4);
});
