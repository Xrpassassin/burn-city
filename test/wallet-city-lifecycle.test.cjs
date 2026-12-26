'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {W}=require('./wallet-city-synthetic.cjs');
const {fetchLifecycle,scan,zeroBalance}=require('../server/wallet-city-lifecycle');
const issuer=W(1),wallet=W(2),pool=W(3),next=W(4),currency='TST';
const tip=100000,position=99000,at=400000;
const xrp=(account,from,to)=>({ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:from},FinalFields:{Account:account,Balance:to}}});
const line=(who,from,to)=>({ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:from}},FinalFields:{LowLimit:{issuer:who},HighLimit:{issuer},Balance:{currency,value:to}}}});
const row=(h,ledger,i,fields,nodes,delivered_amount)=>({hash:h.repeat(64),validated:true,ledger_index:ledger,tx_json:{Account:wallet,Fee:'12',date:at,...fields},
 meta:{TransactionResult:'tesSUCCESS',TransactionIndex:i,AffectedNodes:nodes,...(delivered_amount&&{delivered_amount})}});
const sale=row('A',position,1,{TransactionType:'OfferCreate'},[
 xrp(wallet,'8000000','8999988'),xrp(pool,'9000000','8000000'),line(wallet,'5','0'),line(pool,'500','505'),
]);
const burn=row('B',position-2,1,{TransactionType:'Payment',Destination:issuer},[line(wallet,'129','5')],{issuer,currency,value:'124'});
const payment=row('C',position,2,{TransactionType:'Payment',Destination:next},[xrp(wallet,'8999988','7999976')],'1000000');
const refill=row('D',position,3,{TransactionType:'Payment'},[line(wallet,'0','5')]);
function fixture({balance='0',after=[],limit=false,unlocked=false,others=[]}={}){
 return async(method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:p.ledger_index==='validated'?tip:p.ledger_index,ledger:{close_time:at,ledger_hash:'E'.repeat(64)}};
  if(method==='amm_info')return {validated:true,ledger_index:tip,amm:{account:pool,amount:'2000000',amount2:{issuer,currency,value:'1'}}};
  if(method==='account_info')return {validated:true,ledger_index:tip,account_data:{Account:issuer,Flags:unlocked?0:0x00100000}};
  if(method==='account_lines')return {account:p.account,validated:true,ledger_index:tip,lines:[{account:issuer,currency,balance}]};
  if(method==='account_tx')return {account:p.account,validated:true,ledger_index_min:p.ledger_index_min,ledger_index_max:tip,
   transactions:p.account===wallet?[sale,payment,...after]:p.account===pool?[sale]:[burn,...others],
   ...(limit&&p.account===wallet&&{marker:p.marker?'repeated':'first'})};
  throw Error(method);
 };
}
test('checks both sides of a validated sell-out, includes later XRP receipts separately, and counts exact issuer returns',async()=>{
 const a=await fetchLifecycle({issuer,currency},{get:fixture()});
 assert.deepEqual(a.graveyard.wallets.map(r=>[r.wallet,r.token,r.xrp]),[[wallet,'5','1']]);
 assert.equal(a.graveyard.quote.xrp_per_token,'2');assert.equal(a.pool_history_complete,true);
 assert.deepEqual(a.movements.map(r=>[r.wallet,r.to,r.xrp]),[[wallet,next,'1']]);
 assert.equal(a.burn_scope.burners[0].amount,'124');
 for(const opts of [{balance:'0.001'},{after:[refill]},{limit:true}]){
  const b=await fetchLifecycle({issuer,currency},{get:fixture(opts)});
  assert.equal(b.graveyard.wallets.length,0);
  assert.equal(b.movements.length,0);
 }
 assert.equal((await fetchLifecycle({issuer,currency},{get:fixture({unlocked:true})})).burn_scope,null);
});
test('history rejects incomplete ledger bounds and zero-balance rejects malformed/unpinned responses',async()=>{
 await assert.rejects(()=>scan(async()=>({account:wallet,validated:true,ledger_index_min:5,ledger_index_max:7,transactions:[]}),wallet,1,10));
 assert.equal(await zeroBalance(async()=>({account:wallet,validated:true,ledger_index:1,lines:[]}),wallet,[issuer,currency],2),false);
 assert.equal(await zeroBalance(async()=>({account:wallet,validated:true,ledger_index:2,lines:[{account:issuer,currency,balance:'garbage'}]}),wallet,[issuer,currency],2),false);
});

test('the fifteenth burner keeps verified monument evidence without expanding the leaderboard',async()=>{
 const others=Array.from({length:14},(_,i)=>{
  const who=W(20+i),hash=(i+40).toString(16).padStart(64,'0');
  return {...burn,hash,tx_json:{...burn.tx_json,Account:who},meta:{...burn.meta,
   delivered_amount:{issuer,currency,value:'200'},AffectedNodes:[line(who,'210','10')]}};
 });
 const data=await fetchLifecycle({issuer,currency},{get:fixture({others})});
 assert.equal(data.burn_scope.burners.length,14);
 assert.ok(!data.burn_scope.burners.some(b=>b.wallet===wallet));
 assert.equal(data.graveyard.wallets[0].verified_burn.amount,'124');
 assert.equal(data.graveyard.wallets[0].verified_burn.receipt,burn.hash);
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const graph=cityGraph({ledger_index:tip,markets:{TST:{issuer,currency,leaders:[],burn_scope:data.burn_scope,
  graveyard:{...data.graveyard,as_of:new Date().toISOString()}}},edges:[],exchanges:{}},{focus:'TST'});
 const site=graph.sites.find(s=>s.key===wallet);
 assert.ok(site.soldOut);assert.equal(site.sinkhole,false);assert.equal(site.burnTier,3);assert.ok(site.ghostHeight>0);
});
