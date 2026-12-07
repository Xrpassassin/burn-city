'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'roost-checkout-test-'));
process.env.DATA_DIR=folder;after(()=>fs.rmSync(folder,{recursive:true,force:true}));
const {Wallet}=require('xrpl');
const {openOwnership}=require('./chicken-arena-ownership');
const {createChickenCheckout}=require('./chicken-arena-checkout');
const {createRoostFlockHttp}=require('./chicken-arena-checkout-http');
const {ISSUER,CURRENCY}=require('./chicken-arena-catalog');
const fixture=()=>Wallet.generate();
test('sign-in checkout binds exact BLACK quote, submits only checked signature and awards exactly one bird',async()=>{
 const wallet=fixture(),acct=wallet.classicAddress,wrong=fixture().classicAddress;
 const uuid='acbd1234-abcd-1234-abcd-123456789abc';
 let txjson,signature,validated,submitted=0,head=100,unbound=false,enabled=true;
 const client={async request(q){
  switch(q.command){
   case 'ledger':return {result:{validated:true,ledger_index:head}};
   case 'server_info':return {result:{info:{validated_ledger:{seq:head},complete_ledgers:'1-'+head}}};
   case 'account_info':return {result:{validated:true,ledger_index:100,account_data:{Account:acct,Sequence:8}}};
   case 'account_lines':return {result:{validated:true,ledger_index:100,account:acct,lines:[{account:ISSUER,currency:CURRENCY,balance:'10'}]}};
   case 'submit':
    assert(!unbound);assert.equal(q.tx_blob,signature.tx_blob);
    submitted++;
    return {result:{engine_result:'tesSUCCESS'}};
   default:throw Error(q.command);
  }
 }};
 const store=openOwnership({file:':memory:',network:'mainnet',lookupValidatedTx:async hash=>hash===signature?.hash?validated:null});
 const sdk=()=>({payload:{
  create:async x=>{
   txjson=x.txjson;assert.equal(x.options.submit,false);assert.equal(x.options.expire,5);assert.equal(x.options.force_network,'MAINNET');
   assert.equal(txjson.Amount.value,'1');assert.equal(txjson.Destination,ISSUER);
   return {uuid,next:{always:'https://xaman.app/sign/'+uuid}};
  },
  get:async u=>{assert.equal(u,uuid);return {meta:{uuid:unbound?'another-id':uuid,resolved:true,signed:true},response:{hex:signature.tx_blob,txid:signature.hash}};}
 }});
 const service=createChickenCheckout({store,ledger:async()=>client,sdk,salesEnabled:()=>enabled});
 const run=(action,data={},who=acct)=>service.run({acct:who,action,data});
 try {
  enabled=false;assert.equal((await run('quote',{sku:'starter'})).status,409);
  enabled=true;
  const q=await run('quote',{sku:'starter',destination:wrong,amount:'0.1'});
  const id=q.body.order.id;assert.equal(q.status,200);
  assert.match(q.body.link,/^https:\/\/xaman\.app\/sign\//);
  assert.equal((await run('check',{id},wrong)).status,404);
  assert.equal((await run('status')).body.birds.length,0);
  signature=wallet.sign({...txjson,Fee:'12'});
  unbound=true;assert.equal((await run('check',{id})).body.status,'pending');assert.equal(submitted,0);
  head=145; // Signing, switching apps and returning can take several minutes.
  unbound=false;await run('check',{id});await run('check',{id});assert.equal(submitted,1);
  assert.equal((await run('status')).body.birds.length,0);
  validated={hash:signature.hash,validated:true,ledger_index:146,tx_json:txjson,
   meta:{TransactionResult:'tesSUCCESS',delivered_amount:txjson.Amount,AffectedNodes:[{ModifiedNode:{LedgerEntryType:'RippleState',
    PreviousFields:{Balance:{currency:CURRENCY,value:'10'}},FinalFields:{Balance:{currency:CURRENCY,value:'9'},LowLimit:{issuer:acct},HighLimit:{issuer:ISSUER}}}}]}};
  enabled=false;
  const r=await run('check',{id});assert.equal(r.body.status,'paid');assert.equal(r.body.bird.owner,acct);
  assert.equal((await run('check',{id})).body.status,'paid');
  assert.equal((await run('status')).body.birds.length,1);
  assert.equal((await run('wardrobe',{id,revision:0,patch:{name:'Penny'}})).body.bird.name,'Penny');
 }finally{store.close();}
});
test('public and non-mainnet endpoints cannot start or submit a real transaction',async()=>{
 for(const opt of [{C:{NETWORK:'mainnet',XRPL_WSS:'wss://xrplcluster.com',DRY_RUN:false},who:()=>null,code:401},
                   {C:{NETWORK:'testnet',XRPL_WSS:'wss://xrplcluster.com',DRY_RUN:false},who:()=>({acct:fixture().classicAddress}),code:409}]){
  let r;
  const http=createRoostFlockHttp({config:opt.C,pay:{ledger(){throw Error('must not contact ledger');}},env:{ROOST_BLACK_CHECKOUT:'1'}});
  assert.equal(await http.handle({method:'POST'},{setHeader:(k,v)=>assert.equal(v,'no-store')},
    new URL('https://example.com/api/roost-flock/quote'),{json:(_,s,x)=>{r={s,x}},gate:()=>false,ip:'test',body:async()=>({sku:'starter'}),who:opt.who}),true);
  assert.equal(r.s,opt.code);
 }
});
