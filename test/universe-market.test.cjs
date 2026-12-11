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
const evm=hex=>'0x'+hex.padStart(40,'0');
const ethGas='0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2';
const baseGas='0x4200000000000000000000000000000000000006';
const asset=evm('a11');
const evmPool=(net,key,a,b)=>({attributes:{address:key,reserve_in_usd:'10000',volume_usd:{h24:'42'}},relationships:{base_token:{data:{id:net+'_'+a}},quote_token:{data:{id:net+'_'+b}}}});
test('Ethereum and Base are opt-in, have distinct pool namespaces and map only canonical WETH to ETH',async()=>{
 const payload={
  eth:{included:[t(ethGas,'weth'),t(asset,'only-eth'),t(baseGas,'erc20-other')],data:[evmPool('eth',evm('456'),ethGas,asset),evmPool('base',evm('457'),baseGas,asset),evmPool('eth',evm('458'),asset,baseGas)]},
  base:{included:[t(baseGas,'weth'),t(asset,'only-base')],data:[evmPool('base',evm('456'),baseGas,asset.toUpperCase().replace('0X','0x'))]},
 };
 const market=[co('ethereum',30000),co('only-eth',5100),co('only-base',6100),co('erc20-other',600),co('weth',5000)];
 const mocks=async url=>Response.json(url.includes('/coins/')?market:url.includes('/networks/eth/')?payload.eth:payload.base);
 const off=createUniverseMarket({fetcher:async()=>{assert.fail('disabled chain attempted provider load');}});
 assert.equal((await off('ethereum'))[0],404);
 assert.equal((await off('base'))[0],404);
 const read=createUniverseMarket({fetcher:mocks,allowWaveTwo:true});
 const [[a,eth],[b,base]]=await Promise.all([read('ethereum'),read('base')]);
 assert.equal(a,200);assert.equal(b,200);
 assert.equal(base.native.id,'ethereum');assert.equal(base.native.marketCapUsd,30000);
 assert.deepEqual(eth.projects.map(p=>p.id),['only-eth','erc20-other']);
 assert.deepEqual(base.projects.map(p=>p.id),['only-base']);
 assert.deepEqual(base.pools.map(p=>[p.a,p.b,p.wrappedNative]),[['ethereum','only-base','WETH']]);
 assert.deepEqual(eth.pools.map(p=>[p.a,p.b,p.wrappedNative]),[['ethereum','only-eth','WETH'],['only-eth','erc20-other',undefined]]);
});
test('conflicting provider definitions for an exact token address are excluded',()=>{
 const pages=[{included:[t(one,'local-a'),t(one,'other-chain'),t(two,'sui')],data:[pool('pool1',one,two,100,25)]}];
 assert.deepEqual(snapshot('sui',rows,pages,1).projects,[]);
});
test('reports partial cold-start coverage on a later pool page error; preserves complete recent cache',async()=>{
 const twenty={...page,data:Array(20).fill(page.data[0])};
 let trouble=true, clock=1000;
 const fetcher=async url=>{
  if(url.includes('/coins/'))return Response.json(rows);
  if(url.endsWith('page=1'))return Response.json(twenty);
  return trouble?new Response('',{status:429}):Response.json(page);
 };
 const partial=await createUniverseMarket({fetcher,now:()=>clock})('sui');
 assert.ok(partial[1].partial);assert.equal(partial[1].poolPagesRead,1);
 trouble=false;
 const read=createUniverseMarket({fetcher,now:()=>clock});
 assert.equal((await read('sui'))[1].partial,false);
 clock+=350000;trouble=true;
 const stale=await read('sui');
 assert.ok(stale[1].stale);assert.equal(stale[1].poolPagesRead,2);
});

test('the production web pilot opens only Sol and Sui with Starline; kill switches win', () => {
  const {universeRelease} = require('../server/universe-release');
  const prod = {FLY_APP_NAME:'burn-city-game'};
  const closed = {landingCities:[],railCities:[]};
  assert.deepEqual(universeRelease({}).routes,closed);
  assert.deepEqual(universeRelease({...prod,DRY_RUN:'true'}).routes,closed);
  assert.deepEqual(universeRelease({...prod,BURN_UNIVERSE_PILOT:'0',BURN_UNIVERSE_RAIL:'1'}).routes,closed);
  assert.deepEqual(universeRelease(prod), {
    pilot:true,waveTwo:false,routes:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui']},
  });
  assert.deepEqual(universeRelease({...prod,BURN_UNIVERSE_RAIL:'0'}).routes,{landingCities:['solana','sui'],railCities:[]});
  const wave = universeRelease({BURN_UNIVERSE_PILOT:'1',BURN_UNIVERSE_RAIL:'1',BURN_UNIVERSE_WAVE_TWO:'1'}).routes;
  assert.deepEqual(wave.landingCities, ['solana','sui','ethereum','base']);
  assert.deepEqual(wave.railCities, ['xrpl',...wave.landingCities]);
  assert.deepEqual(universeRelease({BURN_UNIVERSE_PILOT:'0',BURN_UNIVERSE_WAVE_TWO:'1'}).routes, {landingCities:[],railCities:[]});
});

test('ranked pilot shares one contract catalog across Sol and Sui and ranks past the sampled pools',async()=>{
 const sets=Object.fromEntries(['solana','sui'].map(chain=>[chain,Array.from({length:58},(_,i)=>co(chain+'-'+i,i+1))]));
 const solAddr=i=>('A'+'123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[i]).padEnd(32,'a');
 const idx=Object.entries(sets).flatMap(([chain,coins])=>coins.map(({id},i)=>({id,platforms:{[chain]:chain==='sui'?'0x'+(400+i).toString(16)+'::rank::RANK':solAddr(i)}})));
 // The fake top row is present in the category but has no network identity.
 const onlySol=solAddr(57);
 const invalidSui='0x1c9::rank::RANK';
 const capless={...co('sui-60',null),fully_diluted_valuation:1e10};
 idx.push({id:capless.id,platforms:{sui:'0x999::rank::RANK'}});
 let reads=0, poolError=false, rankError=false, at=1000;
 const read=createUniverseMarket({rankedCities:true,now:()=>at,fetcher:async input=>{
  const u=new URL(input),chain=u.searchParams.get('category')?.replace('-ecosystem','');
  if(u.pathname==='/api/v3/coins/list'){reads++;return Response.json(idx);}
  if(chain){if(rankError)return new Response('',{status:429});return Response.json([co(chain,1000),co('wrong-network',9e9),capless,...sets[chain]]);}
  if(u.hostname==='api.geckoterminal.com'){
   if(poolError)return new Response('',{status:429});
   return Response.json(u.pathname.includes('/sui-network/')?{
    included:[t(invalidSui,'wrong-network')],data:[pool('conflicting',invalidSui,two,100,25)],
   }:{included:[t(onlySol,'solana-57')],data:[evmPool('solana','observed-sol-pool',onlySol,'So11111111111111111111111111111111111111112')]});
  }
  assert.fail(input);
 }});
 const [[a,sol],[b,sui]]=await Promise.all([read('solana'),read('sui')]);
 assert.equal(a,200);assert.equal(b,200);assert.equal(reads,1);
 for(const [chain,s] of [['solana',sol],['sui',sui]]){
  assert.equal(s.rankBasis,'catalog');assert.equal(s.marketCapScope,'global');
  assert.equal(s.projects.length,50);assert.equal(s.projects[0].id,chain+'-57');
  assert.ok(s.projects.every(p=>p.verifiedBurn===null));
 }
 assert.deepEqual(sol.pools.map(p=>[p.a,p.b]),[['solana-57','solana']]);
 assert.deepEqual(sui.pools,[]);
 assert.equal(sol.projects[0].marketAddress,onlySol);
 assert.equal(sol.projects[1].marketAddress,null);
 assert.equal(sui.projects.find(p=>p.id==='sui-57').marketAddress,null);
 at+=350000;rankError=true;poolError=true;
 const [status,stale]=await read('sui');
 assert.equal(status,200);assert.equal(stale.stale,true);assert.equal(stale.projects.length,50);
});

test('provider pool failure still shows ranked towers with no fabricated liquidity',async()=>{
 const index=[{id:'one',platforms:{sui:'0x100::one::ONE'}},{id:'other',platforms:{solana:'A'.repeat(32)}}];
 const read=createUniverseMarket({rankedCities:true,fetcher:async input=>Response.json(
  input.includes('/coins/list')?index:input.includes('/coins/markets')?[co('one',10),co('sui',100)]:{}, {status:input.includes('/networks/')?429:200})});
 const [status,result]=await read('sui');
 assert.equal(status,200);assert.equal(result.partial,true);assert.equal(result.poolPagesRead,0);
 assert.equal(result.projects[0].liquidityUsd,null);assert.deepEqual(result.pools,[]);
});

test('trade identity is present only for a unique observed contract',()=>{
 const clean=snapshot('sui',rows,[page],40);
 assert.equal(clean.projects[0].marketAddress,'0x100::one::ONE');
 assert.equal(clean.native.marketAddress,null);
 const another={included:[t('0x101::one::ONE','local-a')],data:[]};
 const ambiguous=snapshot('sui',rows,[page,another],40);
 assert.equal(ambiguous.projects[0].marketAddress,null);
});
