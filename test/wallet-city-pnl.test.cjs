'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {encodeAccountID}=require('xrpl');
const {calculate,normalizedRow,createWalletPnl,buildWalletPnl}=require('../server/wallet-city-pnl');
const {createWalletCity}=require('../server/wallet-city');
const wallet=i=>encodeAccountID(Buffer.alloc(20,i));
const [W,A,B,M,X]=[31,32,33,34,35].map(wallet),currency='COI',asset=i=>({issuer:i,currency});
function line(i,before,after){
 return {ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:String(before)}},FinalFields:{Balance:{currency,value:String(after)},LowLimit:{issuer:W},HighLimit:{issuer:i}}}};
}
function row(n,i,before,after,{x=0,type='OfferCreate',from=W,fee='10'}={}){
 const t={Account:from,TransactionType:type,Fee:fee,date:820000000+n,TakerGets:after>before?'10000000':asset(i),TakerPays:after>before?asset(i):'10000000'};
 const roots=x?[{ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:'100000000'},FinalFields:{Account:W,Balance:String(100000000+x)}}}]:[];
 return {validated:true,ledger_index:1000+n,hash:n.toString(16).padStart(64,'0'),tx_json:t,meta:{TransactionResult:'tesSUCCESS',TransactionIndex:0,AffectedNodes:[...roots,line(i,before,after)]}};
}
const catalog={MATCH:[A,currency]},hold=(i,n)=>new Map([[i+':'+currency,{issuer:i,currency,units:BigInt(n)*10n**120n}]]);
test('FIFO admits exact issuer buys/sells, fees, zero balance, and never assumes gift basis or cross-issuer match',()=>{
 const entries=[
  row(4,A,60,0,{x:17999990}),row(2,A,100,130,{type:'Payment',from:B}),
  row(1,A,0,100,{x:-20000010}),row(3,A,130,60,{x:20999990}),
  row(9,B,0,5,{type:'AMMWithdraw'}),
 ];
 const result=calculate(W,entries,hold(B,5),{catalog});
 const a=result.tokens.find(t=>t.issuer===A),b=result.tokens.find(t=>t.issuer===B);
 assert.equal(a.status,'former');assert.equal(a.balance,'0');assert.equal(a.label,'MATCH');
 assert.equal(a.matched_sale_units,'100');assert.equal(a.unmatched_sale_units,'30');
 assert.equal(a.bought_xrp,'20.00001');assert.equal(a.sold_xrp,'38.99998');
 assert.equal(a.realized_xrp,'9.999975');
 assert.equal(b.status,'held');assert.equal(b.balance,'5');assert.equal(b.unknown_held_units,'5');assert.equal(b.realized_xrp,null);
});
test('partial history/opening inventory stays unknown, transfers consume lots without claiming a sale',()=>{
 const rows=[row(1,A,10,20,{x:-10000010}),row(2,A,20,15,{type:'Payment'}),row(3,A,15,5,{x:19999990})];
 const a=calculate(W,rows,hold(A,5),{catalog}).tokens[0];
 assert.equal(a.status,'held');assert.equal(a.known_held_units,'5');assert.equal(a.matched_sale_units,'5');assert.equal(a.unmatched_sale_units,'5');
 assert.equal(a.realized_xrp,'4.99999');
 assert.equal(calculate(W,rows,hold(A,8)).tokens[0].known_held_units,'0','unreconciled inventory has no inferred basis');
 assert.equal(normalizedRow(row(2,A,10,0,{type:'Payment',x:3999990}),W).trade,null,'not a self swap');
 assert.equal(normalizedRow(row(2,A,10,0,{type:'AMMDeposit',x:3999990}),W).trade,null);
});
test('ledger queries pin the snapshot, mark known unsold units, and do not claim lifetime treatment without activation',async()=>{
 const hash='F'.repeat(64), index=1020;
 const query=async(method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:index,ledger:{ledger_hash:hash,close_time:820000020}};
  if(method==='account_tx'){assert.equal(p.ledger_index_max,index);return {account:W,validated:true,ledger_index_min:325,ledger_index_max:index,transactions:[row(1,A,0,10,{x:-10000010})]};}
  if(method==='account_lines'){assert.equal(p.ledger_hash,hash);return {account:W,validated:true,ledger_hash:hash,ledger_index:index,lines:[{account:A,currency,balance:'10'}]};}
  assert.equal(method,'amm_info');assert.equal(p.ledger_index,index);assert.deepEqual(p.asset2,asset(A));
  return {validated:true,ledger_index:index,amm:{amount:'30000000',amount2:{...asset(A),value:'20'}}};
 };
 const r=await buildWalletPnl(W,{query});
 assert.equal(r.complete_history,false);assert.equal(r.balances_verified,true);
 assert.equal(r.tokens[0].unrealized_xrp,'4.99999');
 assert.equal(r.tokens[0].realized_xrp,null);
 assert.doesNotThrow(()=>JSON.stringify(r));
});
test('endpoint is behind the same invite gate; a Firekeeper-only wallet cannot trigger a history query',async()=>{
 let requested=0;
 const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_AUTO_REFRESH:'0'};
 const handle=createWalletCity({env,dir:'/unused/pnl',verifyToken:t=>({acct:t.startsWith('invite.')?A:X}),checkFirekeeper:async()=>true,
  holders:{markets:()=>[],read:()=>[503,{}]},pnl:async key=>{requested++;return [200,{wallet:key}];}});
 const send=(token,chain='')=>new Promise(resolve=>handle({method:'GET',headers:token?{authorization:'Bearer '+token+'.'+'Z'.repeat(43)}:{}},null,
  new URL('https://localhost/api/wallet-city/pnl?wallet='+W+chain),(_res,s,d)=>resolve([s,d])));
 assert.equal((await send())[0],401);assert.equal((await send('nft'))[0],403);
 assert.equal((await send(null,'&chain_market=COI'))[0],401);assert.equal((await send('nft','&chain_market=COI'))[0],403);assert.equal(requested,0);
 assert.deepEqual(await send('invite'),[200,{wallet:W}]);assert.equal(requested,1);
});
test('history lookups reject invalid addresses and limit concurrent work and retry pressure',async()=>{
 let pending;const pnl=createWalletPnl({env:{FLY_APP_NAME:'burn-city-game'},build:()=>new Promise(resolve=>{pending=resolve;})});
 assert.equal((await pnl('not-wallet',A))[0],400);
 const job=pnl(W,A);await Promise.resolve();assert.equal((await pnl(M,A))[0],429);
 pending({wallet:W});assert.equal((await job)[0],200);assert.equal((await pnl(W,A))[0],200);
});

test('passive offer execution requires the wallet’s changed exact-pair offer, not merely an incoming XRP payment',()=>{
 const r=row(4,A,10,0,{x:10000000,type:'Payment',from:B});
 assert.equal(normalizedRow(r,W).trade,null);
 r.meta.AffectedNodes.push({ModifiedNode:{LedgerEntryType:'Offer',PreviousFields:{TakerGets:{...asset(A),value:'10'}},
  FinalFields:{Account:W,TakerGets:{...asset(A),value:'0'},TakerPays:'0'}}});
 assert.deepEqual(normalizedRow(r,W).trade,{gross:10000000n,fee:0n,side:'sell'});
 r.meta.AffectedNodes[2].ModifiedNode.FinalFields.TakerGets={...asset(B),value:'0'};
 assert.equal(normalizedRow(r,W).trade,null);
});

test('sell-out follows the last balance movement and never counts a refill, transfer, or unverified zero',()=>{
 const exit=row(1,A,10,0,{x:4999990}),refill=row(2,A,0,8,{type:'Payment',from:B}),send=row(3,A,8,0,{type:'Payment',from:W});
 const empty=new Map();
 assert.equal(calculate(W,[exit],empty).tokens[0]._exit.xrp,'4.99999');
 assert.equal(calculate(W,[exit],empty).tokens[0]._exit.token,'10');
 assert.equal(calculate(W,[exit,refill],hold(A,8)).tokens[0]._exit,null);
 assert.equal(calculate(W,[exit,refill,send],empty).tokens[0]._exit,null);
 assert.equal(calculate(W,[send],empty).tokens[0]._exit,null);
 assert.equal(calculate(W,[exit],null).tokens[0]._exit,null);
});
test('historical verified exit gets a separate current XRP quote at the pinned ledger',async()=>{
 const [I,C]=require('../server/wallet-city-refresh').MARKET_ASSETS.BURN, index=1050, hash='B'.repeat(64);
 const direct=row(1,I,10,0,{x:4999990});
 direct.tx_json.TakerGets={issuer:I,currency:C};
 direct.meta.AffectedNodes[1].ModifiedNode.FinalFields.Balance.currency=C;
 const query=async(method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:index,ledger:{ledger_hash:hash,close_time:820000020}};
  if(method==='account_tx')return {account:W,validated:true,ledger_index_min:300,ledger_index_max:index,transactions:[direct],marker:{ledger:900}};
  if(method==='account_lines')return {account:W,validated:true,ledger_hash:hash,ledger_index:index,lines:[]};
  assert.deepEqual(p.asset2,{issuer:I,currency:C});assert.equal(p.ledger_index,index);
  return {validated:true,ledger_index:index,amm:{amount:'30000000',amount2:{issuer:I,currency:C,value:'20'}}};
 };
 const data=await buildWalletPnl(W,{query,maxPages:1});
 assert.equal(data.complete_history,false);
 assert.equal(data.tokens[0].exit.ghost_xrp,'15');
 assert.equal(data.tokens[0].exit.xrp,'4.99999');
 assert.equal(data.tokens[0].exit.ledger,1001);
});

test('newest-first ledger pages keep oldest-first FIFO despite repeated boundary records',async()=>{
 const txs=[row(1,A,0,100,{x:-20000010}),row(2,A,100,130,{type:'Payment',from:B}),row(3,A,130,60,{x:20999990}),row(4,A,60,0,{x:17999990})];
 const hash='F'.repeat(64),index=1020,asked=[];
 const query=async(method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:index,ledger:{ledger_hash:hash,close_time:820000020}};
  if(method==='account_lines')return {account:W,validated:true,ledger_hash:hash,ledger_index:index,lines:[]};
  if(method==='account_tx'){
   asked.push(p.marker?.page??null);
   return {account:W,validated:true,ledger_index_min:300,ledger_index_max:index,
    ...(p.marker?{transactions:[txs[2],txs[1],txs[0]]}:{transactions:[txs[3],txs[2]],marker:{page:2}})};
  }
  throw Error('no quote');
 };
 const p=await buildWalletPnl(W,{query});
 assert.deepEqual(asked,[null,2]);
 assert.equal(p.transactions,4);
 assert.equal(p.complete_history,false);
 assert.equal(p.tokens[0].realized_xrp,'9.999975');
 assert.equal(p.tokens[0].exit.hash,txs[3].hash);
});
test('checked issuer returns render separately from sales and deduplicate paginated proof',async()=>{
 const base=row(1,A,10,2,{type:'Payment',x:-10});
 base.tx_json.Destination=A;base.meta.delivered_amount={...asset(A),value:'8'};
 const update=row(2,A,2,1,{type:'Payment',x:-10});
 update.tx_json.Destination=B;update.meta.delivered_amount={...asset(A),value:'1'};
 const tip={index:1020,hash:'F'.repeat(64),time:820000020};
 const query=async(m,p)=>m==='account_tx'?{account:W,validated:true,ledger_index_min:1,ledger_index_max:tip.index,transactions:[base,base,update]}:
  {account:W,validated:true,ledger_index:tip.index,ledger_hash:tip.hash,lines:[{account:A,currency,balance:'1'}]};
 const opts={query,pinned:{tip,host:'fixture'},focusIssue:asset(A)};
 const checked=await buildWalletPnl(W,{...opts,verifyBurns:true});
 assert.equal(checked.burn.amount,'8');assert.equal(checked.burn.count,1);assert.equal(checked.burn.receipt,base.hash.toUpperCase());
 assert.equal(checked.tokens[0].sold_xrp,'0');assert.equal(checked.tokens[0].realized_xrp,null);
 assert.equal((await buildWalletPnl(W,opts)).burn,undefined);
});

test('activation-chain P&L uses one pinned ledger, exact issue and conservative subtotals',async()=>{
 const {lineage}=require('../server/wallet-city-lineage');
 const exchange=Object.keys(require('../server/wallet-city-trails').EXCHANGES)[0],Z=wallet(39),Y=wallet(40);
 const edge=(source,destination,h,kind='Activation')=>({source,destination,kind,unit:'XRP',receipt:'https://xrpscan.com/tx/'+h.repeat(64)});
 const report={ledger_index:1000,markets:{COIN:{issuer:A,currency,leaders:[{role:'Pool',key:X}]}},edges:[
  edge(B,W,'A'),edge(B,W,'A'),edge(W,M,'B'),edge(M,Z,'C'),edge(B,Y,'D'),edge(exchange,B,'E'),edge(W,X,'F'),edge(W,Y,'3','XRP transfer')]};
 const scope=lineage(report,W,A,currency);
 assert.deepEqual(scope.members.map(m=>[m.wallet,m.relation,m.depth]),[[W,'selected',0],[B,'ancestor',1],[M,'descendant',1],[Z,'descendant',2]]);
 assert.equal(lineage(report,exchange,A,currency),null);
 const ledger=1200,calls=[];
 const pnl=createWalletPnl({env:{FLY_APP_NAME:'burn-city-game'},hosts:['fixture'],query:async method=>{
  assert.equal(method,'ledger');return {validated:true,ledger_index:ledger,ledger:{ledger_hash:'F'.repeat(64),close_time:820000020}};
 },build:async (address,opts)=>{
  calls.push(address);assert.equal(opts.pinned.tip.index,ledger);assert.equal(opts.maxPages,3);assert.deepEqual(opts.focusIssue,{issuer:A,currency});
  if(address===Z)throw Error('unavailable');
  return {wallet:address,ledger:address===M?ledger-1:ledger,history_clean:true,complete_history:address===W,balances_verified:true,tokens:[
   {issuer:A,currency,reconciled:true,status:'held',realized_xrp:address===W?'2.000001':'-0.000002',unrealized_xrp:'1.5',unmatched_sale_units:'0',unknown_held_units:address===W?'0':'3'},
   {issuer:B,currency,reconciled:true,realized_xrp:'99.99'}]};
 }});
 assert.equal((await pnl(W,A,{market:'missing',report}))[0],400);
 const [status,data]=await pnl(W,A,{market:'COIN',report});
 assert.equal(status,200);assert.deepEqual(calls,[W,B,M,Z]);
 assert.equal(data.realized_xrp,'1.999999');assert.equal(data.unrealized_xrp,'3');
 assert.equal(data.scanned,2);assert.equal(data.limited,3);assert.equal(data.members[1].receipt,report.edges[0].receipt);
 assert.equal((await pnl(W,A,{market:'COIN',report}))[0],200);assert.equal(calls.length,4);
});

test('an inspected historical sale keeps burn proof only for a verified black-holed issuer',async()=>{
 const index=1050,h='B'.repeat(64), burn=row(1,A,35,10,{type:'Payment'}),sale=row(2,A,10,0,{x:4999990});
 burn.tx_json.Destination=A;burn.meta.delivered_amount={...asset(A),value:'25'};
 const query=locked=>async (method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:index,ledger:{ledger_hash:h,close_time:820000020}};
  if(method==='account_tx')return {account:W,validated:true,ledger_index_min:300,ledger_index_max:index,transactions:[sale,burn]};
  if(method==='account_lines')return {account:W,validated:true,ledger_hash:h,ledger_index:index,lines:[]};
  if(method==='account_info'){
   assert.equal(p.account,A);assert.equal(p.ledger_index,index);
   return {validated:true,ledger_index:index,account_data:{Account:A,Flags:locked?0x00100000:0}};
  }
  return {validated:true,ledger_index:index,amm:{amount:'30000000',amount2:{...asset(A),value:'20'}}};
 };
 const verified=await buildWalletPnl(W,{query:query(true),maxPages:1});
 const open=await buildWalletPnl(W,{query:query(false),maxPages:1});
 assert.equal(verified.tokens[0].exit.verified_burn.amount,'25');
 assert.equal(verified.tokens[0].exit.verified_burn.receipt,burn.hash.toUpperCase());
 assert.equal(open.tokens[0].exit.verified_burn,undefined);
});
