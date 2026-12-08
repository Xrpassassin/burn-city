'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {snapshot,createUniverseMarket}=require('../server/universe-market');
const one='0x0100::one::ONE', two='0x2::sui::SUI', three='0x300::three::THREE';
const co=(id,market_cap,circulating_supply=5)=>({id,name:id,symbol:id,market_cap,circulating_supply,current_price:1,total_supply:900,fully_diluted_valuation:4500,image:'https://coin-images.coingecko.com/coins/images/1/one.png'});
const t=(address,coingecko_coin_id)=>({type:'token',attributes:{address,coingecko_coin_id}});
const pool=(id,base,quote,tvl,vol)=>({attributes:{address:id,reserve_in_usd:tvl,volume_usd:{h24:vol}},relationships:{base_token:{data:{id:'sui-network_'+base}},quote_token:{data:{id:'sui-network_'+quote}}}});
const rows=[co('sui',20000),co('other-chain',900000),co('local-a',2200),co('local-b',null)];
const page={included:[t(one,'local-a'),t(two,'sui'),t(three,'local-b')],data:[pool('pool1',one,two,1000,25),pool('pool2',one,three,100,null),pool('pool1',one,two,1000,25)]};

test('only observed network contracts with real circulating metrics rank; no FDV, fabricated burn, or synthetic rails',()=>{
 const s=snapshot('sui',rows,[page],40);
 assert.equal(s.asOf,40);
 assert.equal(s.native.id,'sui');
 assert.deepEqual(s.projects.map(t=>[t.id,t.marketCapUsd,t.liquidityUsd,t.verifiedBurn]),[['local-a',2200,1100,null]]);
 assert.deepEqual(s.pools,[{id:'pool1',a:'local-a',b:'sui',liquidityUsd:1000,volume24hUsd:25,locked:null}]);
});
test('large provider result is capped at fifty, native excluded; logo origin is pinned',()=>{
 const r=Array.from({length:65},(_,i)=>({...co('token-'+i,i+1),image:'https://untrusted.invalid/bad'}));
 const p={data:[],included:r.map((v,i)=>t('0x'+(i+10).toString(16)+'::coin::COIN',v.id))};
 const s=snapshot('sui',r,[p],1);
 assert.equal(s.projects.length,50);
 assert.equal(s.projects[0].id,'token-64');
 assert.ok(s.projects.every(r=>r.logo===null));
});
test('parallel clients share one refresh, recent data is reused, then stale data is explicitly labeled and retries back off',async()=>{
 let calls=0, clock=1000, down=false;
 const read=createUniverseMarket({now:()=>clock,fetcher:async url=>{
  calls++;
  if(down)throw Error('no connection');
  return Response.json(url.includes('/coins/')?rows:page);
 }});
 const result=await Promise.all(Array.from({length:200},()=>read('sui')));
 assert.ok(result.every(r=>r[0]===200&&r[1].stale===false));
 assert.equal(calls,2);
 assert.equal((await read('constructor'))[0],404);
 assert.equal(calls,2);
 down=true;clock+=350000;
 assert.equal((await read('sui'))[1].stale,true);
 assert.equal((await read('sui'))[1].asOf,1000);
 assert.equal(calls,3);
 clock+=24*60*60_000;
 assert.equal((await read('sui'))[0],503);
});
test('provider bytes are bounded even on unexpected responses',async()=>{
 let attempts=0;
 const read=createUniverseMarket({fetcher:async()=>{attempts++;return new Response('x'.repeat(800000));}});
 assert.equal((await read('sui'))[0],503);
 assert.equal((await read('sui'))[0],503);
 assert.equal(attempts,1);
});
