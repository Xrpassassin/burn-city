'use strict';
// Isolated heap regression for both warm catalogs under sustained preview reads.
const assert=require('node:assert/strict');
const { createUniverseMarket }=require('../server/universe-market');
if(!global.gc)throw Error('Run with node --expose-gc');
const cfg={ethereum:{network:'eth',gas:'0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',evm:true},base:{network:'base',gas:'0x4200000000000000000000000000000000000006',evm:true},sui:{network:'sui-network',gas:'0x2::sui::SUI'},solana:{network:'solana',gas:'So11111111111111111111111111111111111111112'}};
const fixtures=Object.fromEntries(Object.entries(cfg).map(([chain,{network,gas,evm}])=>{
 const rows=Array.from({length:60},(_,i)=>({id:chain+'-project-'+i,name:chain+' project '+i,symbol:'MC'+i,market_cap:40000000-i*10000,circulating_supply:1000000,current_price:40-i*.01}));rows.push({id:evm?'ethereum':chain,name:chain,symbol:chain,market_cap:8e9,circulating_supply:2e9,current_price:4});
 const tokens=rows.map((r,i)=>{const a=i===60?gas:evm?'0x'+(i+100).toString(16).padStart(40,'0'):chain==='sui'?'0x'+(i+100).toString(16)+'::demo::COIN':String.fromCharCode(65+i%24)+String.fromCharCode(65+Math.floor(i/24))+'1'.repeat(30);
  return {id:network+'_'+a,type:'token',attributes:{address:a,coingecko_coin_id:r.id}};});
 const data=rows.slice(0,60).map((_,i)=>({attributes:{address:evm?'0x'+(i+1000).toString(16).padStart(64,'0'):'fixture-'+i,reserve_in_usd:1e6-i*1500,volume_usd:{h24:80000+i*105}},
  relationships:{base_token:{data:{id:tokens[i].id}},quote_token:{data:{id:tokens[60].id}}}}));
 return [chain,{rows,page:{data,included:tokens}}];
}));
const sample=()=>{global.gc();return process.memoryUsage();};
let now=1000,indexReads=0;
const index=Object.entries(fixtures).filter(([chain])=>!cfg[chain].evm).flatMap(([chain,f])=>
 f.page.included.map(t=>({id:t.attributes.coingecko_coin_id,platforms:{[chain]:t.attributes.address}})));
const base58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
for(let i=0;i<3000;i++){
 const n=base58[i%58]+base58[Math.floor(i/58)];
 index.push({id:'catalog-'+i,platforms:{solana:'B'+n+'1'.repeat(29),sui:'0x'+(10000+i).toString(16)+'::other::OTHER'}});
}
for(let i=0;i<17000;i++)index.push({id:'other-chain-'+i,platforms:{'other-platform':'a'.repeat(100)}});
const indexJson=JSON.stringify(index);
const fetcher=async u=>{
 const x=new URL(u), ids=x.searchParams.get('ids')||'';
 if(x.pathname.endsWith('/coins/list')){indexReads++;return new Response(indexJson);}
 const chain=Object.keys(cfg).find(k=>x.searchParams.get('category')===k+'-ecosystem'||x.pathname.includes('/networks/'+cfg[k].network+'/')||ids.includes(k+'-project-0'));
 assert.ok(chain, u);
 const f=fixtures[chain];
 return Response.json(x.pathname.startsWith('/api/v2')?f.page:f.rows);
};
(async()=>{
 // Warm up Node's lazy fetch/Response globals before taking the baseline.
 await Response.json({}).arrayBuffer();
 const reader=createUniverseMarket({now:()=>now,fetcher,poolPages:1,allowWaveTwo:true,rankedCities:true});
 const baseline=sample();
 let serializedBytes=0;
 for(let round=0;round<30;round++){
  const reads=[];
  for(const pair of [['solana','sui'],['ethereum','base']])
   reads.push(...await Promise.all(Array.from({length:100},(_,i)=>reader(pair[i%2]))));
  for(const [status,body] of reads) {assert.equal(status,200);assert.equal(body.projects.length,50);assert.equal(body.rankBasis,cfg[body.chain].evm?'pool-sample':'catalog');}
  serializedBytes=[0,1,100,101].reduce((n,i)=>n+Buffer.byteLength(JSON.stringify(reads[i][1])),0);
  now+=60*60_000;
 }
 assert.equal(indexReads,2);
 const after=sample(), retained=after.heapUsed-baseline.heapUsed;
 assert.ok(serializedBytes<=256*1024);
 assert.ok(retained<4*1024*1024,'refreshes retained more than 4 MiB of heap');
 console.log(JSON.stringify({reads:6000,indexReads,indexBytes:Buffer.byteLength(indexJson),cachedJsonBytes:serializedBytes,heapBeforeBytes:baseline.heapUsed,heapAfterBytes:after.heapUsed,rssBeforeBytes:baseline.rss,rssAfterBytes:after.rss}));
})().catch(e=>{console.error(e);process.exitCode=1;});
