'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {encodeAccountID}=require('xrpl');
const {createDistrictRanks,marks}=require('../server/wallet-city-district-ranks');
const {createWalletCity}=require('../server/wallet-city');
const {MARKET_ASSETS}=require('../server/wallet-city-refresh');
const [issuer,currency]=MARKET_ASSETS.BURN;
const W=i=>encodeAccountID(Buffer.alloc(20,i));
const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:W(1)+','+W(2)};
const token=(extra={})=>({issuer,currency,reconciled:true,realized_xrp:'0',unrealized_xrp:'-3.25',unknown_held_units:'0',known_held_units:'40',unmatched_sale_units:'0',...extra});
test('rank only eligible matched basis and exact asset; absent values are not zero',()=>{
 const marksOut=marks([
  {wallet:W(3),complete_history:true,balances_verified:true,tokens:[token()]},
  {wallet:W(4),complete_history:false,balances_verified:true,tokens:[token({realized_xrp:'100',unrealized_xrp:'0'})]},
  {wallet:W(5),complete_history:true,balances_verified:true,tokens:[token({issuer:W(3),unrealized_xrp:'999'})]},
  {wallet:W(6),complete_history:true,balances_verified:true,tokens:[token({realized_xrp:'-10',unrealized_xrp:'70',unknown_held_units:'5'})]},
  {wallet:W(7),complete_history:true,balances_verified:true,tokens:[token({realized_xrp:null,unrealized_xrp:null})]},
 ],issuer,currency);
 assert.deepEqual(marksOut.realized.map(r=>r.realized_xrp),['0','-10']);
 assert.deepEqual(marksOut.unrealized.map(r=>r.unrealized_xrp),['0','-3.25']);
});
test('cohort is bounded, cached and scans at one common ledger',async()=>{
 const calls=[],active=new Set();let max=0,tipReads=0;
 const rank=createDistrictRanks({env,now:()=>20000,query:async method=>{
  assert.equal(method,'ledger');tipReads++;return {validated:true,ledger_index:401,ledger:{ledger_hash:'F'.repeat(64),close_time:800000020}};
 },build:async (wallet,o)=>{
  assert.deepEqual(o.focusIssue,{issuer,currency});assert.equal(o.pinned.tip.index,401);assert.equal(o.maxPages,4);
  calls.push(wallet);active.add(wallet);max=Math.max(max,active.size);await new Promise(r=>setImmediate(r));active.delete(wallet);
  return {wallet,ledger:401,complete_history:true,balances_verified:true,tokens:[token({realized_xrp:'5'})]};
 }});
 const eco=async()=>[200,{issuer,currency,rows:[{address:issuer,volume_xrp:200},...Array.from({length:42},(_,i)=>({address:W(i+10),volume_xrp:100-i}))]}];
 const holders={top:()=>({issuer,currency,rows:[{address:W(80)},{address:W(81)},{address:W(82)}]})};
 const [a,b]=await Promise.all([rank('BURN',null,eco,holders),rank('BURN',null,eco,holders)]);
 assert.equal(a[0],200);assert.deepEqual(a,b);assert.equal(a[1].volume.length,42);
 assert.equal(a[1].checked,8);assert.equal(a[1].realized.length,8);assert.equal(a[1].volume_scope,'indexed_7d');
 assert.ok(calls.includes(W(82)));assert.equal(tipReads,1);assert.equal(max,2);assert.equal((await rank('BURN',null,eco,holders))[0],200);
 assert.equal((await rank('__proto__',null,eco,holders))[0],400);
});
test('district scan never runs before the existing allowlist gate',async()=>{
 let calls=0;
 const snapshot=Buffer.from(JSON.stringify({markets:{BURN:{leaders:[]}},edges:[]})).toString('base64');
 const handler=createWalletCity({env:{...env,WALLET_CITY_REPORT_B64:snapshot},dir:'/no-snapshot',verifyToken:t=>({acct:t.startsWith('ok.')?W(1):W(3)}),districtRanks:async()=>{calls++;return [200,{ok:true}];}});
 const request=token=>new Promise(resolve=>handler({method:'GET',headers:{authorization:token?'Bearer '+token+'.'+'x'.repeat(43):''}},{},
  new URL('https://example.invalid/api/wallet-city/district-ranks?market=BURN'),(_,status,body)=>resolve([status,body])));
 assert.equal((await request())[0],401);assert.equal((await request('other'))[0],403);assert.equal(calls,0);
 assert.equal((await request('ok'))[0],200);assert.equal(calls,1);
});
test('core and requested community districts are pinned and indexed by exact issuer and currency',async()=>{
 const {districtRankMarkets}=require('../server/wallet-city-district-ranks');
 const {createEcoRanks}=require('../server/wallet-city-eco-ranks');
 const names=['BURN','RACC','IMM','IMG','XRPyro','FUSE','DRGN','OURO','FIRE','KYC','KYC3','CHICKEN','BLACK','RED ROOSTER'];
 const pins=districtRankMarkets(env),requests=[];
 const eco=createEcoRanks({env,request:async input=>{
  const u=new URL(input);assert.equal(u.searchParams.get('interval'),'7d');
  const id=decodeURIComponent(u.pathname.split('/').at(-1));requests.push(id);
  return new Response(JSON.stringify({success:true,tokenId:id,interval:'7d',sortBy:'volume',offset:0,total:1,count:1,traders:[{address:W(7),trades:2,volume:10}]}));
 }});
 for(const market of names){
  const [issuer,currency]=MARKET_ASSETS[market];assert.deepEqual(pins[market],{issuer,currency});
  const q=new URLSearchParams({market,view:'traders'});
  const [status,d]=await eco(q,{district:true});
  assert.equal(status,200,market);assert.equal(d.issuer,issuer);assert.equal(d.currency,currency);
  assert.equal(requests.at(-1),issuer+'_'+currency);
 }
 assert.equal(requests.length,names.length);
 assert.equal((await eco(new URLSearchParams({market:'BLACK',view:'traders'})))[0],400,'existing endpoint roster unchanged');
 assert.equal((await eco(new URLSearchParams({market:'BLACK',view:'flows',wallet:W(7)}),{district:true}))[0],400);
 assert.deepEqual(districtRankMarkets({...env,WALLET_CITY_DISTRICT_RANKS:'0'}),{});
});
test('Crucible catalog preserves distinct issuers, includes direct launches, and skips curve P&L',async()=>{
 const {_build}=require('../server/launchpad'),a=W(60),b=W(61),c=W(62);
 const launchAssets=_build([
  {ticker:'SAME',issuer:a,status:'LAUNCHED'},
  {ticker:'SAME',issuer:b,status:'GRADUATED'},
  {ticker:'CUR',issuer:c,status:'CURVE'},
  {ticker:'SAME',issuer:a,status:'LAUNCHED'},
  {ticker:'XRP',issuer:W(63),status:'GRADUATED'},
  {ticker:'NO',issuer:'raaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',status:'LAUNCHED'},
 ],null).launchAssets;
 assert.deepEqual(launchAssets.map(x=>x.issuer),[a,b,c]);
 assert.equal(launchAssets[0].currency,'53414D4500000000000000000000000000000000');
 let queries=0,requests=0;
 const ranks=createDistrictRanks({env,launches:()=>launchAssets,query:async()=>{queries++;throw Error('unexpected ledger read');},request:async u=>{
  requests++;const id=decodeURIComponent(new URL(u).pathname.split('/').at(-1));assert.equal(id,launchAssets[2].id);
  return new Response(JSON.stringify({success:true,tokenId:id,interval:'7d',sortBy:'volume',offset:0,total:1,count:1,traders:[{address:W(90),trades:2,volume:10}]}));
 }});
 assert.equal((await ranks('launch:'+W(91)+'_CUR',null))[0],400);
 const [code,d]=await ranks('launch:'+launchAssets[2].id,null);
 assert.equal(code,200);assert.equal(d.launch_status,'CURVE');assert.equal(d.volume.length,1);assert.equal(queries,0);assert.equal(requests,1);
});
test('burn summaries use exact issuer, receipts and non-overlapping interpretation',()=>{
 const {rankedBurns}=require('../server/wallet-city-district-ranks'),wallet=W(6),other=W(7);
 const h='A'.repeat(64),q='B'.repeat(64);
 const snapshot={issuer,currency,burn_scope:{first:7,scanned_from:9,last:20,burners:[{wallet,amount:'25',receipt:h},{wallet:other,amount:'8',receipt:q}]}};
 const results=[{wallet,burn:{amount:'30',receipt:q,last:30,source:'wallet_scan'}},{wallet:W(8),burn:{amount:'900',receipt:'invalid'}}];
 assert.deepEqual(rankedBurns(snapshot,results,issuer,currency).map(x=>[x.burned,x.source,x.first,x.last]),
  [['30','wallet_scan',null,30],['8','district_snapshot',9,20]]);
 assert.deepEqual(rankedBurns(snapshot,[],W(24),currency),[]);
});
