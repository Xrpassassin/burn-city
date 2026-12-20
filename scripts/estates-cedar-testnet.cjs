'use strict';
// Explicit, public XRPL Testnet smoke. No user wallets, credentials, real
// treasury, production config, persisted seeds, webhooks, payouts or gift sends.
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {Client,Wallet,xrpToDrops}=require('xrpl');
const {createEstateBatchPreparation}=require('../server/estate-bulk-preparation');
const {finalizeCedarFixture}=require('./estates-cedar-title-fixture.cjs');
const ENDPOINT=process.argv.includes('--use-honeycluster')?'wss://testnet.honeycluster.io/':'wss://s.altnet.rippletest.net:51233/';
const TERM={version:'testnet-cedar-150',digest:'A'.repeat(64)};
async function run(){
 if(!['--send-testnet','--send-testnet --use-honeycluster'].includes(process.argv.slice(2).join(' ')))throw Error('requires --send-testnet (fresh faucet-funded wallets only)');
 const {previewEstateExpansion}=await import('../client/js/estates-expansion-layout.mjs');
 const catalog=require('../client/data/estate-catalog.json');
 const preview=previewEstateExpansion(catalog,{trailer:160});
 const properties=new Map(preview.properties.map(p=>[p.id,p]));
 const lotIds=[...properties.keys()];
 assert.equal(lotIds.length,150);
 assert.equal(preview.blocks.length,4);
 assert.equal(lotIds[0],'trailer-0011');
 assert.equal(lotIds.at(-1),'trailer-0160');
 const client=new Client(ENDPOINT,{connectionTimeout:12000,timeout:18000});
 const db=new DatabaseSync(':memory:');
 const checkTestnet=async()=>{
  const info=(await client.request({command:'server_info'})).result.info;
  assert.equal(info.network_id,1,'Wrong network or missing Testnet network identity; abort');
  assert(Number.isSafeInteger(info.validated_ledger?.seq),'Missing a validated Testnet ledger');
  return info.validated_ledger;
 };
 try{
  await client.connect();await checkTestnet();
  const sender=Wallet.generate(),receiving=Wallet.generate();
  await client.fundWallet(sender,{amount:'500',faucetHost:'faucet.altnet.rippletest.net',faucetPath:'/accounts'});
  const account=(await client.request({command:'account_info',account:sender.address,ledger_index:'validated'})).result;
  assert(account.validated===true&&account.account_data.Account===sender.address);
  assert.equal(account.account_data.OwnerCount,0,'Fresh Testnet wallet must not own ledger objects');
  db.exec(`PRAGMA foreign_keys=ON;
   CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,
    purchase_tx TEXT UNIQUE,purchase_amount_drops INTEGER,share_units INTEGER,purchased_at INTEGER);`);
  const api=createEstateBatchPreparation(db,{network:'testnet',testnetRehearsal:true,treasury:receiving.address,requiredTerms:TERM,
   client,properties,maxPerTier:150});
  const cart=api.reserve({buyer:sender.address,key:'cedar-testnet-cart-001',lotIds,terms:TERM});
  const intent=(await api.prepare({id:cart.batchId,buyer:sender.address})).txjson;
  assert.equal(intent.Amount,'450000000');assert.equal(intent.Account,sender.address);assert.equal(intent.Destination,receiving.address);
  const ledger=await checkTestnet();
  const fee=(await client.request({command:'fee'})).result.drops.open_ledger_fee;
  assert(typeof fee==='string'&&/^\d+$/.test(fee)&&BigInt(fee)>0n&&BigInt(fee)<=1000n,'Testnet fee exceeds fixture ceiling');
  assert.equal(typeof ledger.reserve_base_xrp,'number','Missing validated Testnet base reserve');
  const reserve=BigInt(xrpToDrops(String(ledger.reserve_base_xrp)));
  assert(reserve>0n,'Invalid validated Testnet base reserve');
  const required=BigInt(intent.Amount)+reserve+BigInt(fee);
  assert(BigInt(account.account_data.Balance)>=required,'Faucet balance does not cover amount, reserve, and fee; no payment submitted');
  const signed=sender.sign({...intent,Fee:fee});
  const hash=signed.hash.toUpperCase();
  // Record only the public Testnet hash before any possible ambiguous response.
  console.log(JSON.stringify({network:'XRPL Testnet',submissionHash:hash}));
  const validated=await client.submitAndWait(signed.tx_blob);
  const status=validated.result;
  assert.equal(status.validated,true);assert.equal(status.meta.TransactionResult,'tesSUCCESS');
  const paid=await api.recordVerifiedReceipt({id:cart.batchId,buyer:sender.address,hash});
  assert.equal(paid.paymentTx,hash);
  const titlePlan={batchId:cart.batchId,buyer:sender.address,expectedIds:lotIds};
  const saved=finalizeCedarFixture(db,titlePlan),replay=finalizeCedarFixture(db,titlePlan);
  assert.equal(saved.titleCount,150);assert.equal(saved.receiptDrops,'450000000');assert.equal(replay.created,false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
  console.log(JSON.stringify({network:'XRPL Testnet',hash,ledgerIndex:saved.ledgerIndex,titles:saved.titleCount,
   receiptDrops:saved.receiptDrops,replayCreated:false,scope:'isolated title fixture, no game account or payout changes'}));
 }finally{
  db.close();if(client.isConnected())await client.disconnect();
 }
}
if(require.main===module)run().catch(error=>{console.error('Cedar Testnet rehearsal stopped:',error.message);process.exitCode=1;});
