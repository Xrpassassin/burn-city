'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const data = fs.mkdtempSync(path.join(os.tmpdir(),'roost-test-'));
process.env.DATA_DIR = data;
process.env.TREASURY_ADDRESS = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
process.env.XRPL_NETWORK = 'mainnet';
const feed = require('./roost-feed'), claims = require('./treasury-tx-claims');
const owner = 'rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';
const other = 'rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY';
let calls = [], signed = { meta: { signed:false } }, tx;
feed._sdk = () => ({payload:{
  async create(input) { calls.push(input); return {uuid:'mock-' + calls.length, next:{always:'https://xaman.app/mock'}}; },
  async get() { return signed; },
}});
feed._ledger = async () => ({request: async () => ({result:tx})});
const hash = 'A'.repeat(64);
after(() => { feed._db().close(); claims._db().close(); fs.rmSync(data,{force:true,recursive:true}); });
test('server owns price, payee and network; validates ledger and only serves once', async () => {
  const duplicate = await Promise.all([feed.createOrder(owner,'port'),feed.createOrder(owner,'port')]);
  assert.equal(duplicate[0].body.order.id, duplicate[1].body.order.id);
  assert.equal(calls.length,1);
  const order = duplicate[0].body.order;
  const request = calls[0];
  assert.equal(request.txjson.Destination, process.env.TREASURY_ADDRESS);
  assert.equal(request.txjson.Account, owner);
  assert.equal(request.txjson.Amount, '50000');
  assert.equal(request.options.force_network, 'MAINNET');
  assert.equal(feed.status(null).pending, undefined);
  assert.equal(feed.status(other).pending.length,0);
  assert.equal(feed.status(owner).pending[0].id,order.id);
  assert.equal((await feed.claim(other,order.id,null)).status,404);
  assert.equal(feed.collect(owner,order.id).status,409);
  assert.equal((await feed.claim(owner,order.id,null)).status,202);
  signed = {meta:{signed:true},response:{dispatched_nodetype:'TESTNET',txid:hash}};
  assert.equal((await feed.claim(owner,order.id,null)).body.error,'wrong_network');
  signed.response.dispatched_nodetype = 'MAINNET';
  tx={ validated:false, hash,tx_json:request.txjson, meta:{TransactionResult:'tesSUCCESS',delivered_amount:'50000'} };
  assert.equal((await feed.claim(owner,order.id,null)).status,202);
  tx.validated = true;
  const reject = async (changes, error) => {
    const old = tx; tx = changes(old);
    assert.equal((await feed.claim(owner,order.id,null)).body.error,error);
    tx = old;
  };
  await reject(t => ({...t,tx_json:{...t.tx_json,Flags:0x20000}}),'partial_payment');
  await reject(t => ({...t,tx_json:{...t.tx_json,Account:other}}),'wrong_sender');
  await reject(t => ({...t,tx_json:{...t.tx_json,Destination:other}}),'wrong_destination');
  await reject(t => ({...t,tx_json:{...t.tx_json,DestinationTag:0}}),'wrong_destination_tag');
  await reject(t => ({...t,tx_json:{...t.tx_json,Memos:[]}}),'memo_mismatch');
  await reject(t => ({...t,meta:{...t.meta,delivered_amount:'1'}}),'wrong_amount');
  assert.equal((await feed.claim(owner,order.id,null)).status,200);
  assert.equal(feed.status(owner).uncollected.length,1);
  assert.equal(claims.owner(hash).product,'roost-feed');
  assert.equal(feed.collect(owner,order.id).body.celebrate,true);
  assert.equal(feed.collect(owner,order.id).body.celebrate,false);
  assert.equal(feed.status(owner).uncollected.length,0);
  assert.equal((await feed.createOrder(owner,'__proto__')).status,400);
  assert.equal((await feed.createOrder(owner,'starboard',{cfg:feed.config({ROOST_FEED_PAYMENTS:'0'})})).status,409);
});
test('no unsigned checkout writes, personalized orders are no-store, client cannot pick payer or amount', async () => {
  let account=null, result, noStore;
  const res={setHeader(k,v){if(k==='Cache-Control')noStore=v;}};
  const deps={json:(r,code,out)=>{result={code,out};},gate:()=>false,ip:'test',
    body:async()=>({pen:'starboard',price:2,account:other,destination:other,txHash:hash}),who:()=>account&&{acct:account}};
  const req=async (method, path) => { await feed.handle({method},res,new URL(path,'https://localhost'),deps);return result; };
  const status=await req('GET','/api/roost-feed');
  assert.equal(status.out.payments,true); assert.equal(noStore,'no-store');
  assert.equal((await req('POST','/api/roost-feed/order')).code,401);
  account=owner;
  const checkout=await req('POST','/api/roost-feed/order');
  assert.equal(checkout.code,200);
  assert.equal(calls.at(-1).txjson.Amount,'50000');
  assert.equal(calls.at(-1).txjson.Account,owner);
  assert.notEqual(calls.at(-1).txjson.Destination,other);
});

test('fixed BLACK purchase survives closure and late receipt, with one persistent bird', async () => {
  const {openOwnership} = require('./chicken-arena-ownership');
  const {ISSUER,CURRENCY}=require('./chicken-arena-catalog');
  const receipt = 'C'.repeat(64);
  let receiptResult, quote, lookupCount=0;
  const cfg = {file:path.join(data,'owned-birds.db'),network:'mainnet',
    lookupValidatedTx:async () => { lookupCount++;return receiptResult; }};
  let market=openOwnership(cfg);
  try {
    quote=market.quote(owner,'deluxe',{sequence:851,validatedLedger:1000,now:100});
    assert.equal(quote.transaction.Amount.value,'5');
    assert.equal(quote.transaction.Destination,ISSUER);
    assert.equal(quote.transaction.LastLedgerSequence,1020);
    const repeat=market.quote(owner,'starter',{sequence:852,validatedLedger:1001,now:200});
    assert.equal(repeat.reused,true);
    assert.deepEqual(repeat.transaction,quote.transaction);
    assert.equal((await market.settle(other,quote.order.id,receipt)).status,'not_found');
    assert.equal(lookupCount,0);
    assert.equal((await market.settle(owner,quote.order.id,receipt)).status,'pending');
    market.close();
    market=openOwnership(cfg);
    const expired=market.quote(owner,'starter',{sequence:854,validatedLedger:3000,now:9e7});
    assert.equal(expired.transaction,null);
    assert.equal(expired.order.id,quote.order.id);
    // With the buyer as LowLimit, balance is positive from the buyer's side.
    const line={ModifiedNode:{LedgerEntryType:'RippleState',
      FinalFields:{Balance:{currency:CURRENCY,value:'2'},LowLimit:{issuer:owner},HighLimit:{issuer:ISSUER}},
      PreviousFields:{Balance:{currency:CURRENCY,value:'7'}}}};
    const tx={...quote.transaction};
    receiptResult={validated:true,hash:receipt,ledger_index:1021,tx_json:tx,
      meta:{TransactionResult:'tesSUCCESS',delivered_amount:tx.Amount,AffectedNodes:[line]}};
    assert.equal((await market.settle(owner,quote.order.id,receipt)).status,'invalid_receipt');
    receiptResult.ledger_index=1018;
    receiptResult.meta.AffectedNodes=[];
    assert.equal((await market.settle(owner,quote.order.id,receipt)).status,'invalid_receipt');
    const negative=structuredClone(line);
    negative.ModifiedNode.FinalFields.Balance.value='-2';
    negative.ModifiedNode.PreviousFields.Balance.value='3';
    receiptResult.meta.AffectedNodes=[negative];
    assert.equal((await market.settle(owner,quote.order.id,receipt)).status,'invalid_receipt');
    receiptResult.meta.AffectedNodes=[line];
    // The claims DB can persist first if the app crashes during settlement.
    assert.equal(claims.claim(receipt,'roost-chicken',quote.order.id).ok,true);
    const [a,b]=await Promise.all([market.settle(owner,quote.order.id,receipt,9e7),market.settle(owner,quote.order.id,receipt,9e7+1)]);
    assert.equal(a.status,'paid');
    assert.deepEqual(a,b);
    assert.equal(a.bird.finish,'midnight');
    assert.equal(market.birdsFor(other).length,0);
    market.close();
    market=openOwnership(cfg);
    assert.equal(market.ordersFor(owner)[0].paid,true);
    assert.equal(market.birdsFor(owner).length,1);
    assert.deepEqual(market.birdsFor(owner)[0],a.bird);
    assert.equal((await market.settle(owner,quote.order.id,receipt)).bird.id,quote.order.id);
  } finally { market.close(); }
});
