'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {W,syntheticReport}=require('./wallet-city-synthetic.cjs');
const {createTop,readTokens,readHolders}=require('../server/wallet-city-top');
const {fetchPoolHolders}=require('../server/wallet-city-lp');
const {createWalletCity}=require('../server/wallet-city');
const {isValidClassicAddress}=require('xrpl');
const base={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:W(120)+','+W(121)};
const tokens=Array.from({length:54},(_,i)=>({issuer:W(i+1),currency:'TST',name:'Same ticker',marketcap:90000-i,tokenType:'trustline'}));
const response={success:true,tokens:[...tokens,{...tokens[0],marketcap:1},{issuer:W(77),currency:'XRP',marketcap:1e9}]};
const asset=readTokens(response)[0],other=readTokens(response)[1],pool=W(95);
const richList=Array.from({length:50},(_,i)=>({account:i===0?pool:W(150+i),rank:i+1,balance:(5000/(i+1)).toFixed(4),name:'Do not emit',funder:{name:'Do not emit'},isAMM:i===0}));
const index={success:true,richList,length:500};
const params=(view,token)=>new URLSearchParams({view,...(token?{token}:{})});
const result=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});

test('top 50 are by indexed cap and issuer/currency, not ticker; holder reads use balance rank and whitelist fields',()=>{
 const r=readTokens(response);
 assert.equal(r.length,50);assert.equal(r[0].issuer,tokens[0].issuer);assert.notEqual(r[0].id,r[1].id);assert.equal(r[49].issuer,tokens[49].issuer);
 assert.throws(()=>readTokens({success:true,tokens:tokens.slice(0,49)}),/incomplete/);
 const list=readHolders(index,asset);
 assert.equal(list.rows.length,50);assert.deepEqual(list.rows[0],{address:pool,rank:1,balance:'5000.0000',pool_hint:true});
 assert.throws(()=>readHolders({...index,richList:richList.slice(0,49)},asset),/top_holders/);
 assert.throws(()=>readHolders({...index,richList:[richList[1],richList[0],...richList.slice(2)]},asset),/top_holder_row/);
});

test('top 50 lazily requests only a catalog token; caches safely and never forwards session or holder data',async()=>{
 let clock=0,failed=false,calls=[],pools=0;
 const top=createTop({env:base,now:()=>clock,request:async(u,opts)=>{
  calls.push([u,opts]);if(failed)throw Error('provider down');
  return result(u.includes('/tokens?')?response:index);
 },pool:async(a,s,o)=>{
  pools++;assert.equal(a,null);assert.deepEqual(s,[{issuer:asset.issuer,currency:'TST',market:asset.name}]);
  assert.equal(o.width,50);assert.equal(o.allowXrpPair,true);
  return {pool,rows:[],ledger:1};
 }});
 assert.equal((await top(params('holders',asset.id)))[0],404);
 assert.equal((await top(params('holders',W(3))))[0],400);
 const [a,b]=await Promise.all([top(params('tokens')),top(params('tokens'))]);
 assert.deepEqual(a,b);assert.equal(a[0],200);assert.equal(calls.length,1);
 assert.equal((await top(params('holders',W(121)+'_BAD')))[0],404);
 const [c,d]=await Promise.all([top(params('holders',asset.id)),top(params('holders',asset.id))]);
 assert.deepEqual(c,d);assert.equal(c[1].rows.length,50);assert.equal(calls.length,2);
 assert.ok(calls[1][0].endsWith('/'+asset.id+'?offset=0&limit=50&sort=balance&order=desc'));
 assert.deepEqual(Object.keys(calls[1][1].headers).sort(),['accept','user-agent']);
 assert.equal(calls[1][1].redirect,'error');assert.equal(calls[1][1].prio,'nft');
 assert.equal((await top(params('pool',asset.id)))[1].pool,pool);assert.equal(pools,1);
 failed=true;clock=3600001;
 assert.equal((await top(params('tokens')))[1].stale,true);
 assert.equal((await top(params('holders',asset.id)))[1].stale,true);
 clock=86400001;assert.equal((await top(params('tokens')))[0],503);
 assert.equal((await top(params('holders',asset.id)))[0],404);
});

test('ranked routes share the signed, approved Wallet City gate; guests elsewhere cannot query',async()=>{
 let went=0;
 const h=createWalletCity({env:{...base,WALLET_CITY_AUTO_REFRESH:'0'},dir:'/unused',holders:{markets:()=>[]},isClassicAddress:isValidClassicAddress,
  verifyToken:f=>({acct:f.startsWith('yes.')?W(120):W(122)}),top:async()=>{went++;return [200,{tokens:[]}]},checkFirekeeper:async()=>true});
 const call=(who,method='GET')=>new Promise(resolve=>h({method,headers:who?{authorization:'Bearer '+who+'.'+'Z'.repeat(43)}:{}},null,
  new URL('https://localhost/api/wallet-city/top?view=tokens'),(r,s,v)=>resolve(s)));
 assert.deepEqual(await Promise.all([call(),call('nft'),call('yes','POST')]),[401,403,404]);assert.equal(went,0);
 assert.equal(await call('yes'),200);assert.equal(went,1);
});

test('exact XRP pair is verified before exposing any ranked LP balances',async()=>{
 const hash='A'.repeat(64),currency='03'+'A'.repeat(38);
 const query=async(m,p)=>{
  if(m==='ledger')return {validated:true,ledger_index:500,ledger:{ledger_hash:hash,close_time:8e8}};
  if(m==='amm_info'){
   assert.deepEqual(p,{asset:{issuer:asset.issuer,currency:'TST'},asset2:{currency:'XRP'},ledger_index:500});
   return {validated:true,ledger_index:500,amm:{account:pool,lp_token:{issuer:pool,currency,value:'5000'},amount:'4000000',amount2:{issuer:asset.issuer,currency:'TST'}}};
  }
  assert.equal(p.account,pool);assert.equal(p.ledger_hash,hash);
  return {validated:true,ledger_index:500,ledger_hash:hash,account:pool,lines:richList.slice(1).map((r,i)=>({account:r.account,currency,balance:'-'+(50-i)}))};
 };
 const opts={hosts:['test'],query,allowXrpPair:true,width:50};
 const r=await fetchPoolHolders(null,[{market:asset.name,issuer:asset.issuer,currency:'TST'}],opts);
 assert.equal(r.rows.length,49);assert.equal(r.complete,true);
 await assert.rejects(fetchPoolHolders(null,[{market:other.name,issuer:other.issuer,currency:'TST'}],opts),/unavailable/);
});

test('ranked district plots 50 holders without turning balances or LP pipes into money transfers',async()=>{
 const {topDistrict}=await import('../client/js/wallet-city-top-view.mjs'),{cityGraph,traceWallet}=await import('../client/js/wallet-city-core.mjs');
 const holders={...readHolders(index,asset),token:asset.id};
 const lp={token:asset.id,pool,ledger:123,pair:[{currency:'XRP'},{issuer:asset.issuer,currency:'TST'}],rows:[
  {wallet:richList[1].account,balance:'20',share_pct:'20'},{wallet:W(99),balance:'10',share_pct:'10'}]};
 const layer=topDistrict(asset,holders,lp);
 const g=cityGraph(layer.report,{focus:layer.market,isFree:(x,z,r)=>Math.abs(z)>r+6});
 assert.equal(layer.rows.length,50);assert.equal(g.wallets.size,51);assert.equal(g.sites.length,51);
 assert.equal(g.sites.filter(s=>s.role==='pool').length,1);assert.ok(g.sites.every(s=>Math.abs(s.z)>s.size+6));
 assert.equal(g.routes.length,2);assert.ok(g.routes[0].width>g.routes[1].width);assert.equal(traceWallet(g,W(99)).routes.size,0);
 const wrong=topDistrict(other,{...holders,token:other.id},{...lp,token:other.id});
 assert.equal(wrong.pool,null);assert.equal(wrong.report.edges.length,0);
});

test('recent exits are opt-in, exact-catalog-only, and render separately from verified burns',async()=>{
 const name=asset.name,wallet=W(90),otherBurner=W(91),when=new Date().toISOString();
 const graveyard={ledger:60,as_of:when,quote:{ledger:60,xrp_per_token:'2'},wallets:[{wallet,token:'50'},{wallet:otherBurner,token:'20'}]};
 const burn_scope={quote:graveyard.quote,burners:[{wallet,amount:'100'}]};
 const top=createTop({env:base,request:async()=>result(response),lifecycle:async v=>{
  assert.equal(v.id,asset.id);
  return {ledger:60,graveyard,burn_scope};
 }});
 assert.equal((await top(params('lifecycle',asset.id)))[0],404);
 assert.equal((await top(params('tokens')))[0],200);
 assert.equal((await top(params('lifecycle','not_catalogued')))[0],404);
 const [code,box]=await top(params('lifecycle',asset.id));assert.equal(code,200);
 const {topDistrict}=await import('../client/js/wallet-city-top-view.mjs');
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const holders={token:asset.id,rows:[{address:wallet,rank:1,balance:'100'}]};
 const get=(opts={})=>{const d=topDistrict(asset,holders,null,{...box,...opts});return cityGraph(d.report,{focus:d.market});};
 const g=get(),a=g.sites.find(s=>s.key===wallet),b=g.sites.find(s=>s.key===otherBurner);
 assert.equal(a.sinkhole,false);assert.equal(a.burnTier,3);assert.ok(a.ghostHeight>0);
 assert.equal(b.sinkhole,true);assert.equal(get({stale:true}).sites.find(s=>s.key===otherBurner),undefined);
});
