'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),{Wallet}=require('xrpl');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'roost-skill-test-'));
process.env.DATA_DIR=folder;after(()=>fs.rmSync(folder,{recursive:true,force:true}));
const {makeSkillOrders,DEST,ASSET}=require('./chicken-arena-skill-orders');
let account;
function proof(tx,hash){
 const low=(a,b)=>a.toLowerCase()<b.toLowerCase(); // either orientation in a synthetic RippleState node is supported
 const delta=(holder,from,to)=>{
   const a=low(holder,ASSET.issuer),format=value=>({currency:ASSET.currency,value:a?value:value==='0'?'0':'-'+value});
   return {ModifiedNode:{LedgerEntryType:'RippleState',
    PreviousFields:{Balance:format(from)},FinalFields:{Balance:format(to),LowLimit:{issuer:a?holder:ASSET.issuer},HighLimit:{issuer:a?ASSET.issuer:holder}}}};
 };
 return {validated:true,hash,ledger_index:110,tx_json:tx,meta:{TransactionResult:'tesSUCCESS',
   delivered_amount:tx.Amount,AffectedNodes:[delta(account,'12','9'),delta(DEST,'0','3')]}};
}
test('one verified exact KYC3 receipt trains one chosen branch of one owned bird once',async()=>{
 account=Wallet.generate().classicAddress;
 const other=Wallet.generate().classicAddress;
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE roost_birds(id TEXT PRIMARY KEY,owner TEXT NOT NULL)');
 db.prepare('INSERT INTO roost_birds VALUES(?,?)').run('owned',account);
 db.prepare('INSERT INTO roost_birds VALUES(?,?)').run('another',account);
 let configured=null,r;const successful=new Set();
 const svc=makeSkillOrders({db,price:()=>configured,lookupValidatedTx:async()=>r,claim:(hash)=>{if(successful.has(hash))return{ok:false};successful.add(hash);return{ok:true};}});
 const head={sequence:8,validatedLedger:100};
 try{
  assert.equal(svc.quote(account,'owned','speed',head).status,'price_not_set');
  configured='3';
  assert.equal(svc.quote(other,'owned','speed',head).status,'not_found');
  assert.equal(svc.quote(account,'owned','buy_wins',head).status,'invalid');
  const q=svc.quote(account,'owned','flying',head);
  assert.equal(q.transaction.Amount.value,'3');assert.equal(q.transaction.Destination,DEST);
  assert.equal(svc.quote(account,'owned','speed',head).id,q.id);
  const hash='E'.repeat(64);r=proof(q.transaction,hash);
  r.meta.delivered_amount={...r.meta.delivered_amount,value:'2'};
  assert.equal((await svc.settle(account,q.id,hash)).status,'invalid_receipt');
  r=proof(q.transaction,hash);
  assert.equal((await svc.settle(other,q.id,hash)).status,'not_found');
  assert.equal((await svc.settle(account,q.id,hash)).xp.flying,8);
  assert.equal((await svc.settle(account,q.id,hash)).xp.flying,8);
  assert.equal(svc.xpFor('owned').speed,0);assert.equal(svc.xpFor('another').flying,0);
 }finally{db.close();}
});

test('KYC3 checkout verifies issuer and recipient lines and validates signed quote before submitting',async()=>{
 const {createChickenCheckout}=require('./chicken-arena-checkout');
 const buyer=Wallet.generate();account=buyer.classicAddress;
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE roost_birds(id TEXT PRIMARY KEY,owner TEXT NOT NULL)');
 db.prepare('INSERT INTO roost_birds VALUES(?,?)').run('owned',account);
 let tx,signature,validation,submits=0,chargeAllowed=false,head=100,fee=1000000000;
 const runtime=makeSkillOrders({db,price:()=>'3',lookupValidatedTx:async()=>validation,claim:()=>({ok:true})});
 const store={...runtime,quote(owner,skill,{bird,...ctx}){
  const r=runtime.quote(owner,bird,skill,ctx);return {...r,order:runtime.ordersFor(owner).find(o=>o.id===r.id)};
 }};
 const uuid='da123456-abcd-1234-abcd-123456789abc';
 const client={async request(q){
  if(q.command==='server_info')return {result:{info:{validated_ledger:{seq:head},complete_ledgers:'1-'+head}}};
  if(q.command==='ledger')return {result:{ledger_index:head,validated:true}};
  if(q.command==='account_info')return {result:{ledger_index:100,validated:true,
   account_data:q.account===ASSET.issuer?{Account:q.account,TransferRate:fee}:{Account:q.account,Sequence:8}}};
  if(q.command==='account_lines')return {result:{account:q.account,ledger_index:100,validated:true,lines:[
    {account:ASSET.issuer,currency:ASSET.currency,limit:'100',balance:q.account===DEST?'0':'12'}]}};
  if(q.command==='submit'){assert.equal(q.tx_blob,signature.tx_blob);submits++;return {result:{engine_result:'tesSUCCESS'}};}
  throw Error(q.command);
 }};
 const runtimeApi=createChickenCheckout({store,ledger:async()=>client,salesEnabled:()=>chargeAllowed,
  sdk:()=>({payload:{
   create:async p=>{tx=p.txjson;assert.equal(p.options.submit,false);assert.equal(p.options.expire,5);return {uuid,next:{always:'https://xumm.app/sign/'+uuid}};},
   get:async()=>({meta:{uuid,resolved:true,signed:true},response:{txid:signature.hash,hex:signature.tx_blob}})
  }}),product:{currency:ASSET.currency,issuer:ASSET.issuer,recipient:DEST,orderId:/^RS[A-F0-9]{24}$/,
    ticker:'KYC3',grains:true,catalog:()=>({flying:{amount:'3'}})}});
 const run=(action,data={})=>runtimeApi.run({acct:account,action,data});
 try {
  assert.equal((await run('quote',{bird:'owned',sku:'flying'})).status,409);
  chargeAllowed=true;fee=1100000000;
  assert.equal((await run('quote',{bird:'owned',sku:'flying'})).body.error,'kyc3_receive_unavailable');
  fee=1000000000;
  const q=await run('quote',{bird:'owned',sku:'flying'});
  assert.equal(q.status,200);assert.equal(tx.Amount.value,'3');assert.equal(tx.Destination,DEST);
  assert.equal(tx.LastLedgerSequence,220);
  signature=buyer.sign({...tx,Fee:'12'});
  head=145;
  assert.equal((await run('check',{id:q.body.order.id})).body.status,'pending');assert.equal(submits,1);
  assert.equal(runtime.xpFor('owned').flying,0);
  validation={...proof(tx,signature.hash),ledger_index:146};
  assert.equal((await run('check',{id:q.body.order.id})).body.xp.flying,8);
  assert.equal((await run('check',{id:q.body.order.id})).body.xp.flying,8);
  assert.equal(submits,1);
 }finally{db.close();}
});

test('all four sliders settle one server-priced KYC3 bundle atomically and never apply it twice',async()=>{
 const {normalizeSkillLevels,priceForSkills,KYC3_LEVEL_PRICE}=require('./chicken-arena-skill-orders');
 const {createChickenCheckout}=require('./chicken-arena-checkout');
 const buyer=Wallet.generate();account=buyer.classicAddress;
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE roost_birds(id TEXT PRIMARY KEY,owner TEXT NOT NULL)');
 db.prepare('INSERT INTO roost_birds VALUES(?,?)').run('owned',account);
 db.prepare('INSERT INTO roost_birds VALUES(?,?)').run('otherBird',account);
 let tx,sig,validated,head=100,submits=0;
 const uuid='ca123456-abcd-1234-abcd-123456789abc';
 const runtime=makeSkillOrders({db,price:()=>KYC3_LEVEL_PRICE,lookupValidatedTx:async()=>validated,claim:()=>({ok:true})});
 const store={...runtime,quote(owner,sku,{bird,...ctx}){
  const q=runtime.quote(owner,bird,sku,ctx);return {...q,order:runtime.ordersFor(owner).find(o=>o.id===q.id)};
 }};
 const client={async request(q){
  if(q.command==='server_info')return {result:{info:{validated_ledger:{seq:head},complete_ledgers:'1-'+head}}};
  if(q.command==='ledger')return {result:{ledger_index:head,validated:true}};
  if(q.command==='account_info')return {result:{ledger_index:head,validated:true,account_data:{Account:q.account,Sequence:8}}};
  if(q.command==='account_lines')return {result:{account:q.account,ledger_index:head,validated:true,lines:[
    {account:ASSET.issuer,currency:ASSET.currency,limit:'100000000',balance:q.account===DEST?'0':'5000000'}]}};
  if(q.command==='submit'){assert.equal(q.tx_blob,sig.tx_blob);submits++;return{result:{engine_result:'tesSUCCESS'}};}
  throw Error(q.command);
 }};
 const service=createChickenCheckout({store,ledger:async()=>client,salesEnabled:()=>true,sdk:()=>({payload:{
  create:async p=>{tx=p.txjson;assert.match(p.custom_meta.instruction,/\+3 running.*\+2 swimming.*\+1 flying.*\+3 climbing/);return{uuid,next:{always:'https://xaman.app/sign/'+uuid}};},
  get:async()=>({meta:{uuid,resolved:true,signed:true},response:{hex:sig.tx_blob,txid:sig.hash}})
 }}),product:{grains:true,currency:ASSET.currency,issuer:ASSET.issuer,recipient:DEST,orderId:/^RS[A-F0-9]{24}$/,
   ticker:'KYC3',amountFor:(sku,d)=>priceForSkills(KYC3_LEVEL_PRICE,normalizeSkillLevels(sku,d.levels))}});
 const run=(action,data,who=account)=>service.run({acct:who,action,data});
 try{
  for(const levels of [{},{flying:-1},{flying:4},{flying:.5},{ghost:1},{flying:'2'},['flying']])
   assert.equal((await run('quote',{sku:'bundle',bird:'owned',levels})).body.error,'invalid_skill_levels');
  assert.equal(priceForSkills(KYC3_LEVEL_PRICE,normalizeSkillLevels('bundle',{speed:3,swimming:3,flying:3,climbing:3})),'3480000');
  const levels={speed:3,swimming:2,flying:1,climbing:3};
  const q=await run('quote',{sku:'bundle',bird:'owned',levels,price:'1',destination:account});
  const id=q.body.order.id;
  assert.deepEqual(q.body.order.levels,levels);
  assert.equal(tx.Amount.value,'2610000');assert.equal(tx.Destination,DEST);
  const old=await run('quote',{sku:'bundle',bird:'otherBird',levels:{flying:1}});
  assert.equal(old.body.order.id,id);assert.deepEqual(old.body.order.levels,levels);
  sig=buyer.sign({...tx,Fee:'12'});head=145;
  assert.equal((await run('check',{id},Wallet.generate().classicAddress)).status,404);
  assert.equal((await run('check',{id})).body.status,'pending');assert.equal(submits,1);
  assert.deepEqual(runtime.xpFor('owned'),{speed:0,swimming:0,flying:0,climbing:0});
  const node=(holder,delta)=>({ModifiedNode:{LedgerEntryType:'RippleState',
   PreviousFields:{Balance:{currency:ASSET.currency,value:'0'}},
   FinalFields:{Balance:{currency:ASSET.currency,value:delta},LowLimit:{issuer:holder},HighLimit:{issuer:ASSET.issuer}}}});
  validated={validated:true,hash:sig.hash,ledger_index:146,tx_json:tx,meta:{TransactionResult:'tesSUCCESS',delivered_amount:tx.Amount,AffectedNodes:[node(account,'-2610000'),node(DEST,'2610000')]}};
  assert.deepEqual((await run('check',{id})).body,{status:'paid',xp:{speed:24,swimming:16,flying:8,climbing:24},levels});
  assert.equal((await run('check',{id})).body.xp.speed,24);
  assert.equal(submits,1);assert.deepEqual(runtime.xpFor('otherBird'),{speed:0,swimming:0,flying:0,climbing:0});
  assert.equal((await run('quote',{sku:'bundle',bird:'owned',levels:{speed:1,flying:1}})).body.error,'maxed');
 }finally{db.close();}
});
