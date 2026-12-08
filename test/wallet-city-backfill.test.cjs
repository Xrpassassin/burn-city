'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {encodeAccountID}=require('xrpl');
const {advance}=require('../scripts/wallet-city/backfill-batch.cjs');
const {MARKET_ASSETS}=require('../server/wallet-city-refresh');
const [issuer,currency]=MARKET_ASSETS.BURN;
const [wallet,pool]=[31,32].map(i=>encodeAccountID(Buffer.alloc(20,i)));
const row=(first,last)=>({token:'BURN',issuer,currency,first,last,pool,ledger_hash:'F'.repeat(64),pool_history_complete:true,
 issuer_history_complete:true,issuer_status:'blackholed',
 swaps:[{wallet,side:'Sell',ledger:first,xrp:'2.000001',hash:first.toString(16).padStart(64,'0')},
  {wallet,side:'Buy',ledger:last,xrp:'1.1',hash:(first+1e6).toString(16).padStart(64,'0')}],
 burns:[{wallet,receipt:(first+2e6).toString(16).padStart(64,'0'),amount:'0.000000001',ledger:first}]});
test('resumes from disk, shrinks incomplete windows and preserves exact amount totals',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wc-hist-'));
 try{
  let rejected=0;
  const options={dir,token:'BURN',lower:100,upper:103,step:4,captureWindow:async(_k,a,b)=>{
   if(b-a>1){rejected++;return {...row(a,b),pool_history_complete:false};}
   return row(a,b);
  }};
  let r=await advance(options);assert.equal(rejected,1);assert.equal(r.done,false);assert.equal(r.summary.last,101);
  r=await advance(options);assert.equal(r.done,true);assert.equal(r.summary.windows,2);
  assert.equal(r.summary.burners[0].amount,'0.000000002');assert.equal(r.summary.sellers[0].net_xrp,'1.800002');
  assert.equal(fs.statSync(path.join(dir,'BURN','wc-100-101.json')).mode&0o777,0o600);
  const {historyArchive}=await import('../client/js/wallet-city-history.mjs');
  assert.equal(historyArchive(r.summary,{BURN:{issuer,currency}}).last,103);
  assert.throws(()=>historyArchive(r.summary,{BURN:{issuer:wallet,currency}}));
  assert.deepEqual(await advance(options),r);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('unavailable source does not create a checkpoint or convert missing burns to zero',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wc-hist-'));
 try{
  const r=await advance({dir,token:'BURN',lower:100,upper:100,captureWindow:async()=>({...row(100,100),issuer_status:'unavailable',issuer_history_complete:false})});
  assert.deepEqual(r,{done:false,blocked_at:100,summary:null});
  assert.deepEqual(fs.readdirSync(path.join(dir,'BURN')),[]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
