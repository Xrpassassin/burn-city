'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {W,syntheticReport,MARKER}=require('./wallet-city-synthetic.cjs');
const {MARKET_ASSETS}=require('../server/wallet-city-refresh');
const {createEcoRanks,readTraders}=require('../server/wallet-city-eco-ranks');
const {scanEcoMoves}=require('../server/wallet-city-eco-moves');
const {createWalletCity}=require('../server/wallet-city');
const [issuer,currency]=MARKET_ASSETS.BURN;
const market='BURN', asset={market,issuer,currency};
const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:W(120)+','+W(121)};
const time=1800000000000,iso=new Date(time).toISOString();
const holders={...asset,rows:[{address:W(1),balance:'900',rank:1},{address:W(2),balance:'10',rank:2}],ledger:12,as_of:iso,total:2};
const traderData={success:true,tokenId:crypto.createHash('md5').update([issuer,currency].join('_')).digest('hex'),interval:'7d',sortBy:'volume',offset:0,total:2,count:2,
 traders:[{address:W(1),volume:30,trades:5,profit:9000,name:MARKER,suspiciousActivity:true},{address:W(3),volume:20,trades:12}]};
test('ecosystem keeps its own exact issuer roster, ledger holder ranks, and volume not allegations or P&L',async()=>{
 let calls=0,scan=0;
 const rank=createEcoRanks({env,now:()=>time,holders:{top:m=>m===market?holders:null},request:async(u,opts)=>{
  calls++;assert.match(u,new RegExp('/traders/token-traders/'+issuer+'_'+currency+'\\?interval=7d'));assert.equal(opts.prio,'nft');
  return new Response(JSON.stringify(traderData));
 },moves:async(...args)=>{scan++;assert.deepEqual(args.slice(0,3),[W(3),market,[issuer,currency]]);return {wallet:W(3),movements:[]};}});
 const q=(view,market='BURN',wallet)=>new URLSearchParams({view,market,...(wallet&&{wallet})});
 assert.equal((await rank(q('traders','CHICKEN')))[0],400);assert.equal(calls,0);
 assert.equal((await rank(q('holders')))[1].source,'validated_ledger');
 assert.equal((await rank(q('flows',market,W(3))))[0],404);
 const r=(await rank(q('traders')))[1];assert.deepEqual(r.rows,[{address:W(1),rank:1,volume_xrp:30,trades:5},{address:W(3),rank:2,volume_xrp:20,trades:12}]);
 assert.equal(calls,1);assert.equal((await rank(q('flows',market,W(9))))[0],404);assert.equal(scan,0);
 assert.equal((await rank(q('flows',market,W(3))))[0],200);assert.equal(scan,1);
 assert.throws(()=>readTraders({...traderData,tokenId:'ambiguous_name'},asset),/eco_traders/);
 assert.throws(()=>readTraders({...traderData,traders:[traderData.traders[1],traderData.traders[0]]},asset),/eco_trader_row/);
});
test('private gate runs before any ecosystem ranking or ledger reads',async()=>{
 let hit=0;
 const h=createWalletCity({env:{...env,WALLET_CITY_AUTO_REFRESH:'0'},holders:{markets:()=>[]},verifyToken:t=>({acct:t.startsWith('yes.')?W(120):W(125)}),
   ecoRanks:async()=>{hit++;return [200,{rows:[]}]},dir:'/unused'});
 const call=(a)=>new Promise(resolve=>h({method:'GET',headers:a?{authorization:'Bearer '+a+'.'+'Z'.repeat(43)}:{}},null,
  new URL('https://localhost/api/wallet-city/eco-ranks?market=BURN&view=flows'),(_,status)=>resolve(status)));
 assert.equal(await call(),401);assert.equal(await call('nft'),403);assert.equal(hit,0);assert.equal(await call('yes'),200);assert.equal(hit,1);
});
test('fresh wallet flow permits only validated exact-asset or direct XRP payments; cap and receipt survive',async()=>{
 const wallet=W(2),p=W(5),close=810000000,h=i=>i.toString(16).repeat(64),ledger=90;
 const payment=(i,over={})=>({validated:true,ledger_index:89,hash:h(i),tx_json:{Account:wallet,Destination:p,TransactionType:'Payment',date:close-200,...(over.tx||{})},
   meta:{TransactionResult:'tesSUCCESS',delivered_amount:over.amount??'4000000',AffectedNodes:[]}});
 const txs=[payment(1),payment(2,{amount:{issuer,currency,value:'17'}}),payment(3,{amount:{issuer:W(99),currency,value:'30'}}),
 payment(4,{tx:{Paths:[[]]}}),{...payment(5),validated:false},payment(6,{tx:{date:close-8*86400}})];
 const query=async(m,q)=>{
  if(m==='ledger')return {validated:true,ledger_index:ledger,ledger:{close_time:close,ledger_hash:h(7)}};
  if(m==='amm_info')throw Error('no pool');
  return {account:wallet,validated:true,ledger_index_max:ledger,transactions:txs.slice(0,5),marker:'more'};
 };
 const x=await scanEcoMoves(wallet,market,[issuer,currency],{query,pages:1,hosts:['test']});
 assert.deepEqual(x.movements.map(r=>[r.kind,r.amount,r.unit,r.receipt]),[['XRP transfer','4','XRP','https://xrpscan.com/tx/'+h(1)],['Token transfer','17','BURN','https://xrpscan.com/tx/'+h(2)]]);
 assert.equal(x.reached_boundary,false);
});
test('rank visual deduplicates both lists; focuses only real receipts, never creates fake links',async()=>{
 const {ecoDistrict}=await import('../client/js/wallet-city-eco-view.mjs');
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const report=syntheticReport();
 const traders={...asset,...readTraders(traderData,asset)};
 const d=ecoDistrict(report,asset,holders,traders);
 const g=cityGraph(d.report,{focus:market});
 assert.equal(g.sites.filter(s=>s.key===W(1)).length,1);
 assert.deepEqual(g.sites.filter(s=>s.rankRole).map(s=>s.rankRole),['both','holder','trader']);
 assert.ok(g.routes.every(r=>r.receipt.startsWith('https://xrpscan.com/tx/')));
 assert.equal(ecoDistrict(report,{...asset,issuer:W(98)},holders,traders).rows.length,0);
 const focused=ecoDistrict(report,asset,holders,traders,'both',W(1));
 assert.ok(focused.rows.every(r=>r.source===W(1)||r.destination===W(1)));
 const withScan=ecoDistrict(report,asset,holders,traders,'both',W(1),{...asset,wallet:W(1),movements:[{...report.edges[0]}]});
 assert.equal(withScan.rows.length,focused.rows.length);
});
