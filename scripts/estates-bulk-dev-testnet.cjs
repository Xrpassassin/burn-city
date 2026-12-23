'use strict';
// Explicit XRPL TESTNET proof for the draft DEV bulk checkout + automatic distribution.
// Fresh faucet-funded throwaway wallets only. Fixed Testnet endpoint, network_id 1 check.
// No mainnet host, production keys, Xaman, payouts or treasury changes. Not run by CI.
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {Client,Wallet}=require('xrpl');
const {createEstateBulkDevCheckout}=require('../server/estate-bulk-dev-checkout');
const ENDPOINT='wss://s.altnet.rippletest.net:51233/';
const terms={version:'testnet-bulk-dev-v1',digest:'A'.repeat(64)};
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=i=>'r'+'Z'.repeat(23)+alphabet[Math.floor(i/58)%58]+alphabet[i%58];

function open(file){const db=new DatabaseSync(file);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 db.exec(`CREATE TABLE IF NOT EXISTS estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,purchase_tx TEXT NOT NULL UNIQUE,
  purchase_amount_drops INTEGER NOT NULL,share_units INTEGER NOT NULL,purchased_at INTEGER NOT NULL);`);return db;}

async function run(){
 if(process.argv.slice(2).join(' ')!=='--send-testnet')throw Error('requires --send-testnet (fresh faucet-funded Testnet wallets only)');
 const dir=mkdtempSync(join(tmpdir(),'bulk-dev-testnet-')),file=join(dir,'e.db');
 const client=new Client(ENDPOINT,{connectionTimeout:15000});
 const check=async()=>{const info=(await client.request({command:'server_info'})).result.info;
  assert.equal(info.network_id,1,'Not XRPL Testnet; abort');return info.validated_ledger;};
 let db=open(file);
 try{
  await client.connect();await check();
  const dev=Wallet.generate(),treasury=Wallet.generate();
  const funded=await client.fundWallet(dev,{amount:'400',faucetHost:'faucet.altnet.rippletest.net',faucetPath:'/accounts'});
  assert.equal(funded.wallet.address,dev.address);
  const issuer=addr(50);
  const holders=Array.from({length:12},(_,i)=>({kind:'wallet',wallet:addr(100+i),issuer,currency:'DEV',balance:String(1000-i)}));
  const amm={kind:'amm',wallet:addr(900),issuer,currency:'DEV',balance:'999999'};
  const ledger=(await client.request({command:'ledger',ledger_index:'validated'})).result.ledger_index;
  const snapshot={issuer,currency:'DEV',ledgerIndex:ledger,complete:true,rows:[amm,...holders]};
  const config={network:'testnet',testnetRehearsal:true,treasury:treasury.address,requiredTerms:terms,client,maxPerTier:1000,
   holderSnapshot:async()=>snapshot,
   devReceipts:d=>d===dev.address?[{buyer:d,kind:'primary',state:'settled',currency:'XRP',validated:true,hash:'D'.repeat(64),amountDrops:'75000000'}]:[]};
  let co=createEstateBulkDevCheckout(db,config);

  // Checkout 1: 25 lots, distributed to the top 10 holders (AMM excluded).
  const a=await co.checkout({dev:dev.address,key:'testnet-top10-checkout-01',quantity:25,distribution:{mode:'top',top:10},terms});
  assert.equal(a.lots.length,25);
  assert.ok(!a.distribution.assignments.some(x=>x.wallet===amm.wallet));
  const pa=await co.prepare({id:a.batchId,dev:dev.address});
  assert.equal(pa.txjson.Amount,'75000000');assert.equal(pa.txjson.Destination,treasury.address);
  // Before payment, nothing is owned.
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_bulk_titles').get().n,0);
  const fee=(await client.request({command:'fee'})).result.drops.open_ledger_fee;
  const signed=dev.sign({...pa.txjson,Fee:fee});
  const hashA=signed.hash.toUpperCase();
  console.log(JSON.stringify({network:'XRPL Testnet',submitting:hashA}));
  const res=await client.submitAndWait(signed.tx_blob);
  assert.equal(res.result.validated,true);assert.equal(res.result.meta.TransactionResult,'tesSUCCESS');
  const onLedger=(await client.request({command:'tx',transaction:hashA})).result;
  assert.equal(onLedger.validated,true);
  const settled=await co.settle({id:a.batchId,dev:dev.address,hash:hashA});
  assert.equal(settled.created,true);assert.equal(settled.titles.length,25);
  const top10=holders.slice(0,10).map(h=>h.wallet);
  assert.deepEqual(top10.map(w=>co.ownedBy(w).length),Array(10).fill(1));
  assert.equal(co.ownedBy(dev.address).length,15);
  const delivered=onLedger.meta.delivered_amount;

  // Duplicate receipt: same hash again issues nothing; same hash on another checkout is refused.
  const replay=await co.settle({id:a.batchId,dev:dev.address,hash:hashA});
  assert.equal(replay.replay,true);assert.equal(replay.created,false);

  // Checkout 2: 3 lots kept by the DEV, left pending across a restart.
  const b=await co.checkout({dev:dev.address,key:'testnet-keep-checkout-002',quantity:3,terms});
  await co.prepare({id:b.batchId,dev:dev.address});
  await assert.rejects(co.settle({id:b.batchId,dev:dev.address,hash:hashA}),/payment_already_used|mismatch/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_bulk_titles').get().n,25);

  // Restart: close and reopen the database file.
  db.close();db=open(file);co=createEstateBulkDevCheckout(db,config);
  assert.deepEqual(co.recover(),[]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_bulk_titles').get().n,25);
  assert.equal(co.view(b.batchId,dev.address).phase,'pending');
  const pb={txjson:co.intent({id:b.batchId,dev:dev.address})};
  assert.equal(pb.txjson.Amount,'9000000');
  const signedB=dev.sign({...pb.txjson,Fee:fee});
  const hashB=signedB.hash.toUpperCase();
  const resB=await client.submitAndWait(signedB.tx_blob);
  assert.equal(resB.result.meta.TransactionResult,'tesSUCCESS');
  const sb=await co.settle({id:b.batchId,dev:dev.address,hash:hashB});
  assert.equal(sb.created,true);assert.equal(co.ownedBy(dev.address).length,18);
  const replayB=await co.settle({id:b.batchId,dev:dev.address,hash:hashB});
  assert.equal(replayB.created,false);
  const all=db.prepare('SELECT property_id FROM estate_bulk_titles').all().map(r=>r.property_id);
  assert.equal(all.length,28);assert.equal(new Set(all).size,28);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
  console.log(JSON.stringify({network:'XRPL Testnet',endpoint:ENDPOINT,dev:dev.address,treasuryFixture:treasury.address,
   checkoutTop10:{batchId:a.batchId,hash:hashA,ledgerIndex:onLedger.ledger_index,deliveredDrops:delivered,lots:25,recipientOwners:10,devKept:15},
   duplicateReceipt:{sameCheckoutReplayCreated:false,reuseOnOtherCheckout:'rejected'},
   restart:{titlesAfterRestart:25,pendingOrderSurvived:true},
   checkoutAfterRestart:{batchId:b.batchId,hash:hashB,ledgerIndex:resB.result.ledger_index,lots:3},
   totalTitles:all.length,legacyOwnershipRows:0},null,1));
 }finally{try{db.close();}catch{}if(client.isConnected())await client.disconnect();}
}
run().catch(e=>{console.error('Bulk DEV Testnet proof stopped:',e.message);process.exitCode=1;});
