'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {W,syntheticReport}=require('./wallet-city-synthetic.cjs');
const {fetchPoolHolders,poolScope}=require('../server/wallet-city-lp');
const {createWalletCity}=require('../server/wallet-city');
const pool=W(9),A=W(1),B=W(2),hash='D'.repeat(64),lp='03'+'E'.repeat(38);
const report=syntheticReport();report.markets.BURN.swap_scope={pool};
const {issuer,currency}=report.markets.BURN;
test('LP holdings follow the exact AMM issue and one validated ledger across pages',async()=>{
 const query=async(method,p)=>{
  if(method==='ledger')return {validated:true,ledger_index:1000,ledger:{close_time:820000000,ledger_hash:hash}};
  if(method==='amm_info'){
   assert.deepEqual(p,{amm_account:pool,ledger_index:1000});
   return {validated:true,ledger_index:1000,amm:{account:pool,lp_token:{issuer:pool,currency:lp,value:'100'},
    amount:'5000000',amount2:{issuer,currency,value:'1000'}}};
  }
  assert.equal(method,'account_lines');assert.equal(p.account,pool);assert.equal(p.ledger_hash,hash);
  return {account:pool,validated:true,ledger_index:1000,ledger_hash:hash,
   lines:p.marker?[{currency:lp,account:B,balance:'-40'}]:[
    {currency:lp,account:A,balance:'-60'}, {currency:'BAD',account:W(3),balance:'-999'},
    {currency:lp,account:W(4),balance:'500'}, {currency:lp,account:W(5),balance:'0'}
   ],...(!p.marker&&{marker:'next'})};
 };
 assert.equal(poolScope(report,W(6)),null);
 const x=await fetchPoolHolders(pool,poolScope(report,pool),{query,hosts:['fixture']});
 assert.deepEqual(x.pair.map(p=>p.label),['XRP','BURN']);
 assert.deepEqual(x.rows,[{wallet:A,balance:'60',share_pct:'60'},{wallet:B,balance:'40',share_pct:'40'}]);
 assert.equal(x.complete,true);
 assert.equal((await fetchPoolHolders(pool,poolScope(report,pool),{query,hosts:['fixture'],pages:1})).complete,false);
 await assert.rejects(fetchPoolHolders(pool,poolScope(report,pool),{hosts:['fixture'],query:async(m,p)=>m==='account_lines'?{...(await query(m,p)),ledger_hash:'E'.repeat(64)}:query(m,p)}),/wrong_page/);
});
test('only invite-only members can trigger LP balance reads',async()=>{
 let queried=0;
 const env={WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_AUTO_REFRESH:'0',WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(report)).toString('base64')};
 const handler=createWalletCity({env,dir:'/unused/lp',holders:{markets:()=>[]},verifyToken:t=>({acct:t.startsWith('yes.')?A:W(8)}),checkFirekeeper:async()=>true,
  poolHolders:async(p,r)=>{assert.deepEqual(poolScope(r,p),poolScope(report,p));queried++;return [200,{pool:p}];}});
 const call=who=>new Promise(resolve=>handler({method:'GET',headers:who?{authorization:'Bearer '+who+'.'+'Z'.repeat(43)}:{}},null,
  new URL('https://localhost/api/wallet-city/pool-holders?pool='+pool),(_res,status,data)=>resolve([status,data])));
 assert.equal((await call())[0],401);assert.equal((await call('fire'))[0],403);assert.equal(queried,0);
 assert.deepEqual(await call('yes'),[200,{pool}]);assert.equal(queried,1);
});
test('LP lines scale by balance but never enter a money trace, and unsafe pool/portal plots are omitted',async()=>{
 const {lpPositionMap}=await import('../client/js/wallet-city-lp-view.mjs');
 const {cityGraph,traceWallet}=await import('../client/js/wallet-city-core.mjs');
 const snap={pool,ledger:1000,rows:[{wallet:A,balance:'60',share_pct:'60'},{wallet:B,balance:'40',share_pct:'40'}]};
 const x=lpPositionMap(report,'BURN',pool,'BURN/XRP AMM',snap);
 assert.ok(x);const g=cityGraph(x.report,{focus:'BURN'});
 assert.deepEqual(g.routes.map(r=>[r.kind,r.unit,r.receipt]),[['lpHolding','LP',''],['lpHolding','LP','']]);
 assert.ok(g.routes[0].width>g.routes[1].width);
 assert.equal(traceWallet(g,A).routes.size,0);
 const portals={...report,exchanges:{[W(8)]:'Example exchange'}};
 const unsafe=cityGraph(portals,{isFree:()=>false});
 assert.equal(unsafe.sites.length,0);assert.ok(unsafe.wallets.has(W(8)));
});
