'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {encodeAccountID}=require('xrpl');
const {summarizeActors,isPoolDeposit}=require('../server/wallet-city-categories');
const {sumBurns,poolQuote}=require('../server/wallet-city-burns');
const {ASSETS}=require('../server/wallet-city-refresh');
const wallet=i=>encodeAccountID(Buffer.alloc(20,i));
const A=wallet(1),B=wallet(2),POOL=wallet(9),[issuer,currency]=ASSETS.BURN;
const trade=(wallet,ledger,side,token,xrp,fee=10n,index=0)=>({wallet,side,token,drops:BigInt(xrp),fee,ledger,index,hash:ledger.toString(16).padStart(64,'0')});
test('P&L matches only buys preceding sells, allocates partial fills at cost, includes fees and excludes unknown basis',()=>{
 const a=[
  trade(A,3,'Sell','8',16000010),trade(A,1,'Sell','4',2000010),trade(A,2,'Buy','5',4999990),
  trade(A,4,'Buy','6',11999990),trade(B,1,'Buy','10',9999990),trade(B,3,'Sell','4',2000010),
 ];
 const s=summarizeActors(a,[{wallet:B,ledger:1,index:0,hash:'0'.repeat(64)}]);
 assert.equal(s.gains[0].wallet,A);assert.deepEqual([s.gains[0].matched,s.gains[0].unmatched,s.gains[0].cost,s.gains[0].proceeds,s.gains[0].pnl],['5','7','5','10','5']);
 assert.equal(s.losses[0].wallet,B);assert.deepEqual([s.losses[0].matched,s.losses[0].cost,s.losses[0].pnl],['4','4','-2']);
 assert.equal(s.providers[0].wallet,B);assert.equal(s.sellers[0].wallet,A);assert.equal(s.active[0].wallet,A);
 const unsequenced=summarizeActors([trade(A,4,'Buy','1',100000,10n,undefined),{...trade(A,4,'Sell','1',200000),index:undefined}],[]);
 assert.equal(unsequenced.gains.length,0);
 const tie=summarizeActors([trade(A,4,'Buy','1',100000),trade(A,4,'Sell','1',200000)],[]);
 assert.equal(tie.gains.length,0);
});
test('LP proof requires a deposit into this exact pair, not a withdrawal or a token transfer',()=>{
 const x={Account:A,TransactionType:'AMMDeposit',Asset:{currency:'XRP'},Asset2:{issuer,currency}};
 const m={AffectedNodes:[{ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:'1000000'},FinalFields:{Account:POOL,Balance:'4000000'}}}]};
 assert.equal(isPoolDeposit(x,m,POOL,ASSETS.BURN),true);
 for(const t of [{TransactionType:'AMMWithdraw'},{TransactionType:'Payment'},{Asset2:{issuer,currency:'IMG'}},{Asset:{currency:'USD',issuer:B}}])
  assert.equal(isPoolDeposit({...x,...t},m,POOL,ASSETS.BURN),false);
 assert.equal(isPoolDeposit(x,m,B,ASSETS.BURN),false);
});
test('burns require successful exact asset returns and a matching trust-line debit, deduplicated by validated receipt',()=>{
 const row={hash:'A'.repeat(64),validated:true,ledger_index:10,tx_json:{Account:A,Destination:issuer,TransactionType:'Payment'},
  meta:{TransactionResult:'tesSUCCESS',delivered_amount:{issuer,currency,value:'90'},
  AffectedNodes:[{ModifiedNode:{LedgerEntryType:'RippleState',FinalFields:{LowLimit:{issuer:A},HighLimit:{issuer},Balance:{currency,value:'10'}},PreviousFields:{Balance:{value:'100'}}}}]}};
 const a=sumBurns([row,row,{...row,validated:false},{...row,ledger_index:11},{...row,hash:'B'.repeat(64),tx_json:{...row.tx_json,Destination:B}},
  {...row,hash:'C'.repeat(64),meta:{...row.meta,delivered_amount:{issuer,currency,value:'100'}}}],ASSETS.BURN,9,10);
 assert.deepEqual(a,[{wallet:A,amount:'90',count:1,receipt:row.hash}]);
 const full=JSON.parse(JSON.stringify(row));full.meta.TransactionIndex=4;full.meta.delivered_amount.value='100';
 full.meta.AffectedNodes[0].ModifiedNode.FinalFields.Balance.value='0';
 assert.deepEqual(sumBurns([full],ASSETS.BURN,9,10)[0].exhausted,{ledger:10,index:4,receipt:row.hash});
 const quote={validated:true,ledger_index:10,amm:{account:POOL,amount:'500000000',amount2:{issuer,currency,value:'100000'}}};
 assert.equal(poolQuote(quote,{index:10},ASSETS.BURN).xrp_per_token,'0.005');
 assert.equal(poolQuote(quote,{index:11},ASSETS.BURN),null);
});
test('paired FIRE trades quote DRGN explicitly instead of assuming XRP',()=>{
 const {tokenPairSwaps}=require('../server/wallet-city-categories');
 const {PROJECT_ASSETS:P}=require('../server/wallet-city-roster');
 const line=(who,[issuer,currency],before,after)=>({
  ModifiedNode:{LedgerEntryType:'RippleState',FinalFields:{LowLimit:{issuer:who},HighLimit:{issuer},Balance:{currency,value:after}},PreviousFields:{Balance:{value:before}}}});
 const row={validated:true,hash:'8'.repeat(64),tx_json:{TransactionType:'OfferCreate',Account:A,date:100},
  meta:{TransactionResult:'tesSUCCESS',AffectedNodes:[
   line(A,P.FIRE,'1','3'),line(POOL,P.FIRE,'18','16'),line(A,P.DRGN,'22','16'),line(POOL,P.DRGN,'120','126'),
  ]}};
 const s=tokenPairSwaps([row,row],POOL,P.FIRE,P.DRGN,80,110);
 assert.deepEqual(s.map(x=>[x.side,x.token,x.quoted,x.xrp]),[['Buy','2','6',undefined]]);
 assert.equal(tokenPairSwaps([row],POOL,P.FIRE,P.RACC,80,110).length,0);
});

test('verified exit evidence survives a narrower refresh and suppresses a later full burn',()=>{
 const {markExitBurns}=require('../server/wallet-city-burns');
 const sale={wallet:'example',ledger:12,index:1};
 const burn={amount:'5',receipt:'A'.repeat(64),count:1};
 const saved=markExitBurns([sale],new Map([[sale.wallet,burn]]));
 assert.deepEqual(saved,[{...sale,verified_burn:burn}]);
 assert.deepEqual(markExitBurns([sale],new Map(),saved),saved);
 assert.deepEqual(markExitBurns([sale],new Map([['example',{...burn,exhausted:{ledger:12,index:2}}]])),[]);
});
